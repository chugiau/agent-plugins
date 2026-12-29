# vocab-coach

從自己寫過的 prompt，找出可以換成專業術語的描述。每個詞附上中英對照、原話、意思、使用界線、改寫後的 prompt 與查證過的來源。術語借自其他語言時，另附原文。

構想來自 Cursor 的 [reframe](https://github.com/cursor/plugins/blob/main/pstack/skills/reframe/SKILL.md)。reframe 針對一份描述，這裡針對累積的對話紀錄。

## 安裝

```sh
claude plugin install vocab-coach@chugiau
```

需要 Perl。Git for Windows 與 macOS 已內建。

## 使用

```text
/vocab-coach:review              當前 session
/vocab-coach:review 7d           最近 7 天的所有專案
/vocab-coach:review all          本機留存的所有 session
/vocab-coach:review khekpo 30d   指定專案與期間
/vocab-coach:review 網路          指定主題
```

## 資料

- prompt 來自本機的 Claude Code transcript。Claude Code 會定期刪除舊 transcript，也不包含其他電腦與 claude.ai 網頁的對話。
- 選定範圍內的 prompt 會送進當前 session 的模型，包含其他專案的內容。
- 查證術語時會搜尋網路。skill 要求只搜尋通用技術詞。
- 教過的詞記在 plugin 資料目錄的 `glossary.md`，用來避免重複並追蹤是否已掌握。移除 plugin 時，這個檔案可能一併刪除。
