"""比較 statusline 指令的執行時間與記憶體用量（僅支援 Windows，只用標準函式庫）。

用法：python bench.py <工作目錄> <次數> <指令> [<指令> ...]

每次執行都放進獨立的 Job Object，因此數值包含 git 等子行程：
  peak commit  整個行程樹同時使用的 committed memory 峰值
  peak WS      主行程的 working set 峰值
"""

import ctypes
import json
import os
import statistics
import subprocess
import sys
import time
from ctypes import wintypes

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
ntdll = ctypes.WinDLL("ntdll")
k32.CreateJobObjectW.restype = wintypes.HANDLE
k32.CreateJobObjectW.argtypes = [wintypes.LPVOID, wintypes.LPCWSTR]
k32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
k32.QueryInformationJobObject.argtypes = [
    wintypes.HANDLE, ctypes.c_int, wintypes.LPVOID, wintypes.DWORD, wintypes.LPVOID]
k32.K32GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD]
k32.CloseHandle.argtypes = [wintypes.HANDLE]
ntdll.NtResumeProcess.argtypes = [wintypes.HANDLE]

CREATE_SUSPENDED = 0x4
SIZE_T = ctypes.c_size_t


class Accounting(ctypes.Structure):
    _fields_ = [("times", ctypes.c_int64 * 4), ("faults", wintypes.DWORD),
                ("total_processes", wintypes.DWORD), ("active", wintypes.DWORD),
                ("terminated", wintypes.DWORD)]


class ExtendedLimits(ctypes.Structure):
    _fields_ = [("times", ctypes.c_int64 * 2), ("flags", wintypes.DWORD),
                ("min_ws", SIZE_T), ("max_ws", SIZE_T), ("active_limit", wintypes.DWORD),
                ("affinity", SIZE_T), ("priority", wintypes.DWORD),
                ("scheduling", wintypes.DWORD), ("io", ctypes.c_uint64 * 6),
                ("process_limit", SIZE_T), ("job_limit", SIZE_T),
                ("peak_process", SIZE_T), ("peak_job", SIZE_T)]


class MemoryCounters(ctypes.Structure):
    _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD),
                ("peak_ws", SIZE_T), ("rest", SIZE_T * 7)]


def check(ok):
    if not ok:
        raise ctypes.WinError(ctypes.get_last_error())


def run(command, payload, cwd):
    job = k32.CreateJobObjectW(None, None)
    check(job)
    start = time.perf_counter()
    proc = subprocess.Popen(command, cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, creationflags=CREATE_SUSPENDED)
    handle = int(proc._handle)
    check(k32.AssignProcessToJobObject(job, handle))
    ntdll.NtResumeProcess(handle)
    out, _ = proc.communicate(payload)
    elapsed = (time.perf_counter() - start) * 1000

    limits, usage, mem = ExtendedLimits(), Accounting(), MemoryCounters()
    check(k32.QueryInformationJobObject(job, 9, ctypes.byref(limits), ctypes.sizeof(limits), None))
    check(k32.QueryInformationJobObject(job, 1, ctypes.byref(usage), ctypes.sizeof(usage), None))
    mem.cb = ctypes.sizeof(mem)
    check(k32.K32GetProcessMemoryInfo(handle, ctypes.byref(mem), mem.cb))
    k32.CloseHandle(job)
    if proc.returncode or not out:
        sys.exit(f"執行失敗（exit {proc.returncode}）：{command}")
    return elapsed, limits.peak_job / 2**20, mem.peak_ws / 2**20, usage.total_processes


def main():
    cwd, count, commands = os.path.abspath(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]
    os.environ["COLUMNS"] = "160"
    payload = json.dumps({
        "model": {"display_name": "Opus"}, "version": "2.0.0", "session_id": "bench",
        "workspace": {"current_dir": cwd, "project_dir": cwd},
        "context_window": {"used_percentage": 42, "total_input_tokens": 84000,
                           "current_usage": {"input_tokens": 10, "output_tokens": 500,
                                             "cache_read_input_tokens": 80000}},
        "cost": {"total_cost_usd": 1.23, "total_duration_ms": 3600000},
    }).encode()

    samples = {c: [] for c in commands}
    for i in range(count + 1):
        for command in commands:  # 交錯執行，讓系統負載的影響平均分攤
            result = run(command, payload, cwd)
            if i:  # 第一輪為暖機
                samples[command].append(result)

    for command, rows in samples.items():
        times, commit, ws, procs = zip(*rows)
        p95 = sorted(times)[max(0, round(len(times) * 0.95) - 1)]
        print(command)
        print(f"  時間         中位數 {statistics.median(times):.1f} ms，p95 {p95:.1f} ms")
        print(f"  peak commit  {statistics.median(commit):.1f} MiB（整個行程樹）")
        print(f"  peak WS      {statistics.median(ws):.1f} MiB（主行程）")
        print(f"  行程數       {statistics.median(procs):g}")


main()
