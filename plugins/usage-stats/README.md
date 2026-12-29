# usage-stats

在 Claude Code 終端機的 statusline 顯示 token 用量，以及依 API 牌價換算的等值金額。

## 安裝

```sh
claude plugin install usage-stats@chugiau
```

## 使用

- 資料來自本機的 Claude Code transcript（`~/.claude/projects`），不會連線到外部服務。其他電腦與 claude.ai 網頁的用量不包含在內。
- `/usage-stats` 顯示各期間與各模型的明細，以及可用的顯示項目。
- `/usage-stats today month` 只顯示今天和本月。
- `/usage-stats cost tokens` 同時顯示金額與 token 總和。
- `/usage-stats input output tokens` 分開顯示輸入、輸出與總和。輸入包含快取讀取與快取寫入。

期間與金額／token 是兩組獨立的設定，沒有指定的那一組維持不變。

Claude Code 會定期刪除舊 transcript。已統計的每日用量另外保存，因此「全部」會從首次執行時仍存在的 transcript 開始累計。

標題產生等背景請求不會逐筆寫入 transcript，只在 session 結束時以總額記錄，因此進行中的 session 會略微低估。
