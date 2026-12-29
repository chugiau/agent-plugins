# statusline

以 Rust 實作的 Claude Code statusline，顯示模型、git 狀態、context 與用量限制、費用等資訊。內容依終端機寬度排成最多 5 行，空間不足時先捨棄較不重要的項目。

## 安裝

需要 [Rust](https://rustup.rs)（含 `cargo`）；Windows 另需 Git Bash。

```sh
claude plugin install statusline@chugiau
```

接著在 Claude Code 執行 `/statusline:setup`。Plugin 無法自行宣告主 statusline，因此需要這一步寫入 `settings.json`，只需執行一次。

此 repo 不提供 binary。`setup` 會在本機編譯，並將執行檔放在 plugin 的資料目錄（`~/.claude/plugins/data/statusline-chugiau/bin/`）。之後 plugin 更新時，`SessionStart` hook 會在背景重新編譯；原始碼沒有變更就略過。

移除 plugin 時會一併刪除執行檔，請同時移除 `settings.json` 的 `statusLine`。

## 效能

與原本的 PowerShell 7 版本比較，各執行 30 次，時間與記憶體皆為中位數：

| 情境 | 指標 | PowerShell | Rust |
| --- | --- | ---: | ---: |
| 沒有已追蹤的變更 | 時間 | 548.6 ms | 39.1 ms |
| | 主行程 peak working set | 108.5 MiB | 5.4 MiB |
| | peak commit | 44.6 MiB | 4.4 MiB |
| 有 staged 與 modified | 時間 | 615.8 ms | 76.5 ms |
| | 主行程 peak working set | 112.2 MiB | 5.4 MiB |
| | peak commit | 48.2 MiB | 7.4 MiB |

測試環境為 Windows 11、Rust 1.101.0。Rust 的 peak commit 包含 git 子行程；PowerShell 的 git 子行程未被 Job Object 納入，因此實際用量高於表中數字。

改善來自免除 PowerShell 的啟動成本，以及減少 git 呼叫：多數情況只需一次 `git status`，有變更時才另外執行 `git diff`。

重新測量（僅限 Windows）：

```sh
python bench/bench.py <工作目錄> 30 "<舊指令>" "<新指令>"
```

## 開發

```sh
cd rust
cargo test
cargo clippy --all-targets -- -D warnings
```

設定環境變數 `CLAUDE_STATUSLINE_COLS` 可指定寬度，方便測試排版。
