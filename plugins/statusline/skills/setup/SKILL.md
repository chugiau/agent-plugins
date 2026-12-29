---
name: setup
description: 編譯 statusline 並設定到使用者的 settings.json
disable-model-invocation: true
---

將此 plugin 的 statusline 設為 Claude Code 的主狀態列。

1. 用 Bash 執行以下指令。首次編譯可能需要約一分鐘，timeout 請設為 300000。

   ```sh
   CLAUDE_PLUGIN_ROOT='${CLAUDE_PLUGIN_ROOT}' CLAUDE_PLUGIN_DATA='${CLAUDE_PLUGIN_DATA}' sh '${CLAUDE_PLUGIN_ROOT}/scripts/build.sh'
   ```

   失敗時回報錯誤訊息並停止，不要修改設定。若找不到 cargo，請使用者自行安裝 Rust。

2. 確認執行檔存在：`${CLAUDE_PLUGIN_DATA}/bin/statusline`，Windows 為 `statusline.exe`。

3. 讀取使用者的 `settings.json`（位於 `$CLAUDE_CONFIG_DIR`，未設定時為 `~/.claude`），只修改 `statusLine`，其他內容保持不變：

   ```json
   "statusLine": { "type": "command", "command": "<執行檔的絕對路徑>", "padding": 0 }
   ```

   路徑一律使用正斜線。路徑含空白時，需在 `command` 內加上引號。

4. 回報原本的 `statusLine` 設定，方便使用者還原。
