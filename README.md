# claude-plugins

我自用的 [Claude Code](https://code.claude.com/docs/en/plugins) plugin marketplace。

> 這是個人用途的 repo，公開僅供參考，不接受外部 issue 與 PR。

## 使用

```sh
claude plugin marketplace add chugiau/claude-plugins
claude plugin install <plugin>@chugiau
```

## 新增 plugin

1. 建立 `plugins/<name>/.claude-plugin/plugin.json`，並在 `plugins/<name>/` 下放 `skills/`、`agents/`、`hooks/` 等元件。
2. 在 `.claude-plugin/marketplace.json` 的 `plugins` 加入：

   ```json
   { "name": "<name>", "source": "./plugins/<name>", "description": "..." }
   ```

3. 執行 `claude plugin validate .` 與 `claude plugin validate ./plugins/<name>` 驗證。

## 授權

[MIT](LICENSE)
