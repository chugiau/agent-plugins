#!/bin/sh
set -eu

src="${CLAUDE_PLUGIN_ROOT:?}/rust"
data="${CLAUDE_PLUGIN_DATA:?}"

case "$(uname -s)" in
MINGW* | MSYS* | CYGWIN*) exe=statusline.exe ;;
*) exe=statusline ;;
esac

stamp=$(cat "$src/Cargo.toml" "$src/Cargo.lock" "$src"/src/*.rs | cksum)
if [ -x "$data/bin/$exe" ] && [ "$(cat "$data/stamp" 2>/dev/null)" = "$stamp" ]; then
    exit 0
fi

# CARGO_HOME/bin 不一定在 PATH 上。
PATH="$PATH:$HOME/.cargo/bin"
if [ -n "${CARGO_HOME:-}" ]; then
    cargo_home=$CARGO_HOME
    if command -v cygpath >/dev/null 2>&1; then cargo_home=$(cygpath -u "$cargo_home"); fi
    PATH="$PATH:$cargo_home/bin"
fi
export PATH
if ! command -v cargo >/dev/null 2>&1; then
    echo "statusline: 找不到 cargo，請先安裝 Rust（https://rustup.rs）" >&2
    exit 1
fi

mkdir -p "$data/bin"
# 每次使用獨立的 target 目錄，多個 session 同時編譯才不會互相干擾。
target="$data/target.$$"
trap 'rm -rf "$target"' EXIT
cargo build --release --locked --quiet --manifest-path "$src/Cargo.toml" --target-dir "$target" >&2

# Windows 無法覆寫執行中的 exe，但可以改名。
rm -f "$data/bin/$exe".old.* 2>/dev/null || true
if [ -e "$data/bin/$exe" ]; then mv -f "$data/bin/$exe" "$data/bin/$exe.old.$$"; fi
mv -f "$target/release/$exe" "$data/bin/$exe"
rm -f "$data/bin/$exe".old.* 2>/dev/null || true
printf '%s\n' "$stamp" >"$data/stamp"
