# agent-plugins

我自用的 [Claude Code](https://code.claude.com/docs/en/plugins) plugin marketplace。

> 這是個人用途的 repo，公開僅供參考，不接受外部 issue 與 PR。

## 使用

```sh
claude plugin marketplace add chugiau/agent-plugins
claude plugin install <plugin>@chugiau
```

## 新增 plugin

1. 建立 `plugins/<name>/.claude-plugin/plugin.json`，並在 `plugins/<name>/` 下放 `skills/`、`agents/`、`hooks/` 等元件。
2. 在 `.claude-plugin/marketplace.json` 的 `plugins` 加入：

   ```json
   { "name": "<name>", "source": "./plugins/<name>", "description": "..." }
   ```

3. 執行 `claude plugin validate .` 與 `claude plugin validate ./plugins/<name>` 驗證。

## 開發環境

需要 [mise](https://mise.jdx.dev)。clone 後執行一次，啟用以 [betterleaks](https://github.com/betterleaks/betterleaks) 掃描 secret 的 Git hooks：

```sh
mise trust
mise install
git config core.hooksPath .githooks
```

commit 前會掃描已暫存的變更，push 前會掃描遠端還沒有的 commit。找到 secret 或無法執行掃描時，操作會中止。確認是誤判時，在該行加上 `betterleaks:allow` 註解。

## 授權

[MIT](LICENSE)
