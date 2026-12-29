import type { EngineInterface, Register } from 'claude-code'
import { atom, read, update } from 'claude-code'

import type { Display } from '../types'
import { appendItems, formatDisplayHelp, formatReport, statusItems } from './display'
import { summarize } from './periods'
import { updateLedger } from './scan'
import { DEFAULT_DISPLAY, DISPLAY_ITEMS, selectItems } from './settings'

const REFRESH_MS = 60_000
const TRANSCRIPT_FLUSH_MS = 1_500
const DISPLAY_KEY = 'display'

const summary = atom({ plugin: 'usage-stats', key: 'summary' } as const, null, {
  shape: 'summary-2',
})
const display = atom({ plugin: 'usage-stats', key: 'display' } as const, DEFAULT_DISPLAY, {
  shape: 'display-1',
})

let isRefreshing = false

async function loadDisplay($: EngineInterface): Promise<Display> {
  const saved = ((await $.store.get(DISPLAY_KEY)) as Display | undefined) ?? DEFAULT_DISPLAY
  if (JSON.stringify(saved) !== JSON.stringify(await read($, display))) {
    await update($, display, () => saved)
  }
  return saved
}

async function refresh($: EngineInterface) {
  if (isRefreshing) return
  isRefreshing = true
  try {
    await loadDisplay($)
    const current = summarize(await updateLedger($), await $.clock.now())
    if (JSON.stringify(current) !== JSON.stringify(await read($, summary))) {
      await update($, summary, () => current)
    }
  } finally {
    isRefreshing = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'usage-stats',
      description: '顯示 token 用量與等值 API 金額明細，或選擇 statusline 的顯示項目',
      argumentHint: `[${DISPLAY_ITEMS.join(' ')}]`,
      immediate: true,
    })
    if (e.isInteractive) {
      $.clock.after(0, () => refresh($))
      $.clock.every(REFRESH_MS, () => refresh($))
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    $.clock.after(TRANSCRIPT_FLUSH_MS, () => refresh($))
    return result
  })

  on('command.run', { command: 'usage-stats' }, async ($, e) => {
    const current = await loadDisplay($)
    const names = e.args.split(/[\s,]+/).filter(Boolean)
    if (names.length === 0) {
      return { text: formatReport(await updateLedger($), await $.clock.now(), current) }
    }

    const selection = selectItems(current, names)
    if ('unknown' in selection) {
      return {
        text: `不支援的項目：${selection.unknown.join(' ')}\n${formatDisplayHelp(current)}`,
        exitCode: 1,
      }
    }
    await $.store.set(DISPLAY_KEY, selection.display)
    return { text: formatDisplayHelp(await loadDisplay($)) }
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const current = await read($, summary)
    const items = current ? statusItems(current, await read($, display)) : []
    if (items.length === 0) return next(e)
    return next({ ...e, props: { ...e.props, text: appendItems(e.props.text, items, e.props) } })
  })
}
