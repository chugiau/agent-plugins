import type { Display, Metric, PeriodTotal, Summary } from '../types'
import type { Ledger } from './ledger'
import { PERIODS, usageByModel, usageSince } from './periods'
import { DISPLAY_ITEMS, displayItemNames } from './settings'
import type { Usage } from './usage'
import { inputTokensWithCache } from './usage'

const SEPARATOR = ' | '
const ESCAPE_SEQUENCES = /\x1b\[[0-9;]*m|\x1b\]8;[^\x07\x1b]*(?:\x07|\x1b\\)/g
const WIDE_CHARACTER =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Emoji_Presentation}\u{3000}-\u{303f}\u{ff00}-\u{ff60}]/u

export function displayWidth(text: string): number {
  let width = 0
  for (const character of text.replace(ESCAPE_SEQUENCES, '')) {
    width += WIDE_CHARACTER.test(character) ? 2 : 1
  }
  return width
}

const formatUsd = (usd: number) => `$${usd.toFixed(2)}`

export function formatTokens(tokens: number): string {
  if (tokens < 1_000) return String(tokens)
  if (tokens < 999_950) return `${(tokens / 1e3).toFixed(1)}K`
  if (tokens < 999_950_000) return `${(tokens / 1e6).toFixed(1)}M`
  return `${(tokens / 1e9).toFixed(2)}B`
}

function formatTokenMetrics(total: PeriodTotal, metrics: Metric[]): string {
  const input = `輸入 ${formatTokens(total.inputTokens)}`
  const output = `輸出 ${formatTokens(total.outputTokens)}`
  const sum = formatTokens(total.inputTokens + total.outputTokens)
  const parts = [
    ...(metrics.includes('input') ? [input] : []),
    ...(metrics.includes('output') ? [output] : []),
  ]
  if (metrics.includes('tokens')) parts.push(parts.length > 0 ? `總和 ${sum}` : sum)
  return parts.join(' / ')
}

export function statusItems(summary: Summary, { periods, metrics }: Display): string[] {
  return PERIODS.filter(({ id }) => periods.includes(id)).map(({ id, label }) => {
    const tokens = formatTokenMetrics(summary[id], metrics)
    if (!metrics.includes('cost')) return `${label} ${tokens}`
    const cost = `${label} ${formatUsd(summary[id].usd)}`
    return tokens ? `${cost} (${tokens})` : cost
  })
}

function wrapItems(items: string[], columns: number): string[] {
  const lines: string[] = []
  for (const item of items) {
    const joined = lines.length > 0 ? lines.at(-1) + SEPARATOR + item : item
    if (lines.length > 0 && displayWidth(joined) <= columns) lines[lines.length - 1] = joined
    else lines.push(item)
  }
  return lines
}

export function appendItems(
  text: string | null,
  items: string[],
  { columns, maxRows }: { columns: number; maxRows: number },
): string {
  const existing = text?.trimEnd() ? text.trimEnd().split('\n') : []
  const added = wrapItems(items, columns)
  const stacked = [...existing, ...added].join('\n')
  if (existing.length === 0 || existing.length + added.length <= maxRows) return stacked

  const widths = existing.map(displayWidth)
  const roomiest = widths.indexOf(Math.min(...widths))
  const merged = [existing[roomiest], ...items].join(SEPARATOR)
  if (displayWidth(merged) > columns) return stacked
  return existing.with(roomiest, merged).join('\n')
}

function formatTable(rows: string[][]): string {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map(row => displayWidth(row[column] ?? ''))),
  )
  return rows
    .map(row =>
      row
        .map((cell, column) => {
          const padding = ' '.repeat((widths[column] ?? 0) - displayWidth(cell))
          return column === 0 ? cell + padding : padding + cell
        })
        .join('  '),
    )
    .join('\n')
}

const usageCells = (usage: Usage) => [
  formatUsd(usage.usd),
  formatTokens(inputTokensWithCache(usage) + usage.output),
  formatTokens(inputTokensWithCache(usage)),
  formatTokens(usage.output),
  formatTokens(usage.cacheRead),
  formatTokens(usage.cacheWrite5m + usage.cacheWrite1h),
]

const USAGE_HEADINGS = ['金額', 'token 總和', '輸入', '輸出', '快取讀取', '快取寫入']

export const formatDisplayHelp = (display: Display) =>
  [
    `statusline 目前顯示：${displayItemNames(display).join(' ')}`,
    `可用項目：${DISPLAY_ITEMS.join(' ')}`,
    '範例：/usage-stats today month 只顯示今天和本月。/usage-stats cost input output tokens 顯示金額，以及輸入、輸出與總和 token。',
  ].join('\n')

export function formatReport(ledger: Ledger, now: number, display: Display): string {
  const periods = PERIODS.map(({ label, firstDay }) => [
    label,
    ...usageCells(usageSince(ledger, firstDay(now))),
  ])
  const models = Object.entries(usageByModel(ledger, ''))
    .sort(([, a], [, b]) => b.usd - a.usd)
    .map(([model, usage]) => [model, ...usageCells(usage)])
  const firstDay = Object.keys(ledger.days).sort()[0] ?? '尚無資料'

  return [
    formatTable([['期間', ...USAGE_HEADINGS], ...periods]),
    formatTable([['模型（全部期間）', ...USAGE_HEADINGS], ...models]),
    `統計起始日：${firstDay}。僅含這台電腦的 Claude Code 用量。金額依 API 牌價估算，不是帳單。`,
    '輸入包含快取讀取與快取寫入。',
    formatDisplayHelp(display),
  ].join('\n\n')
}
