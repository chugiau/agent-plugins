import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const NOW = new Date(2026, 11, 30, 12).getTime()
const DAY = 86_400_000
const HOME = '/home/me'
const FILE = 'project/session.jsonl'

function response(id: string, at: number, outputTokens: number, model = 'claude-opus-5-6') {
  return JSON.stringify({
    type: 'assistant',
    timestamp: new Date(at).toISOString(),
    message: { id, model, usage: { input_tokens: 0, output_tokens: outputTokens } },
  })
}

function sessionTotal(outputTokens: number, costUSD: number) {
  const modelUsage = { 'claude-opus-5-6': { outputTokens, costUSD } }
  return JSON.stringify({ type: 'cost-state', modelUsage })
}

const belowProjects = (path: string) =>
  path.replaceAll('\\', '/').replace(/^.*\/projects\/?/, '')

function engine(on: On, files: Record<string, string>) {
  const clock = mock.clock(on, { now: NOW })
  const drawn: (string | null)[] = []
  on('ui.render', { component: 'StatusLine' }, (_, e, next) => {
    drawn.push(e.props.text)
    return next(e)
  })
  mock.store(on)
  mock.env(on, { HOME })
  on('command.register', () => ({ value: { command: 'usage-stats' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.list', (_, e) => {
    const folder = belowProjects(e.path)
    const prefix = folder ? `${folder}/` : ''
    const names = new Set(
      Object.keys(files).filter(path => path.startsWith(prefix)).map(path => path.slice(prefix.length).split('/')[0] ?? ''),
    )
    return {
      value: [...names].map(name => {
        const text = files[prefix + name]
        const kind = text === undefined ? ('dir' as const) : ('file' as const)
        return { name, kind, size: new TextEncoder().encode(text ?? '').length, mtimeMs: NOW, isLink: false }
      }),
    }
  })
  on('fs.read', (_, e) => {
    const { offset = 0, length = Infinity } = e as { offset?: number; length?: number }
    const text = files[belowProjects(e.path)] ?? ''
    const bytes = new TextEncoder().encode(text).slice(offset, offset + length)
    return { value: { base64: bytes.toBase64() } }
  })
  return { clock, lastDrawn: () => drawn.at(-1) }
}

const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const

const statusLine = (text: string | null, maxRows = 5, columns = 120) =>
  ({
    plugin: 'usage-stats',
    surface: 'terminal',
    component: 'StatusLine',
    requestId: 'status',
    props: { text, isManaged: false, isWorking: false, maxRows, columns },
  }) as const

const command = (args: string) => ({
  command: 'usage-stats',
  args,
  origin: { kind: 'composer' as const },
  presentation: { isFullscreen: true, columns: 120 },
})

const HISTORY = [
  response('today-1', NOW, 1_000_000),
  response('today-1', NOW, 1_000_000),
  response('week', NOW - 3 * DAY, 1_000_000),
  response('month', NOW - 20 * DAY, 1_000_000),
  response('last-month', NOW - 29 * DAY - DAY, 1_000_000),
  '',
].join('\n')

test('每則回應只計一次，並依期間加總', async ($, on) => {
  const { clock, lastDrawn } = engine(on, { [FILE]: HISTORY })
  await $.session.start(START)
  await clock.advance(1)

  const ui = await $.ui.mount(statusLine('model | branch'))
  expect(lastDrawn()).toContain(
    '今天 $20.00 | 近 7 天 $40.00 | 近 30 天 $60.00 | 本月 $60.00 | 全部 $80.00',
  )
  expect(lastDrawn()).toStartWith('model | branch\n')
  await ui.unmount()
})

test('指令選擇的期間與指標會套用到 statusline，未指定的一組不變', async ($, on) => {
  const { clock, lastDrawn } = engine(on, { [FILE]: HISTORY })
  await $.session.start(START)
  await clock.advance(1)

  await $.command.run(command('today month'))
  const afterPeriods = await $.ui.mount(statusLine(null))
  expect(lastDrawn()).toBe('今天 $20.00 | 本月 $60.00')
  await afterPeriods.unmount()

  await $.command.run(command('cost tokens'))
  await clock.advance(60_000)
  const both = await $.ui.mount(statusLine(null))
  expect(lastDrawn()).toBe('今天 $20.00 (1.0M) | 本月 $60.00 (3.0M)')
  await both.unmount()

  await $.command.run(command('tokens'))
  const tokensOnly = await $.ui.mount(statusLine(null))
  expect(lastDrawn()).toBe('今天 1.0M | 本月 3.0M')
  await tokensOnly.unmount()
})

test('分開顯示輸入、輸出與總和，輸入包含快取', async ($, on) => {
  const usage = {
    input_tokens: 1_000,
    cache_read_input_tokens: 5_000,
    cache_creation_input_tokens: 4_000,
    output_tokens: 2_000,
  }
  const message = { id: 'cached', model: 'claude-opus-5-6', usage }
  const line = JSON.stringify({ timestamp: new Date(NOW).toISOString(), message })
  const { clock, lastDrawn } = engine(on, { [FILE]: `${line}\n` })
  await $.session.start(START)
  await clock.advance(1)

  await $.command.run(command('today cost input output tokens'))
  const all = await $.ui.mount(statusLine(null))
  expect(lastDrawn()).toBe('今天 $0.07 (輸入 10.0K / 輸出 2.0K / 總和 12.0K)')
  await all.unmount()

  await $.command.run(command('output'))
  const outputOnly = await $.ui.mount(statusLine(null))
  expect(lastDrawn()).toBe('今天 輸出 2.0K')
  await outputOnly.unmount()
})

test('不支援的項目不會改變設定', async ($, on) => {
  engine(on, { [FILE]: HISTORY })
  const { text } = await $.command.run(command('today yesterday'))
  expect(text).toContain('不支援的項目：yesterday')
  expect(text).toContain('目前顯示：today 7d 30d month all cost')
})

test('增量讀取、未寫完的行與 session 總額都不重複計算', async ($, on) => {
  const partial = response('b', NOW, 1_000_000)
  const files = { [FILE]: `${response('a', NOW, 1_000_000)}\n${partial.slice(0, 50)}` }
  const { clock, lastDrawn } = engine(on, files)
  await $.session.start(START)
  await clock.advance(1)

  const total = sessionTotal(2_500_000, 50)
  files[FILE] = [response('a', NOW, 1_000_000), partial, total, total, ''].join('\n')
  await clock.advance(60_000)
  await clock.advance(60_000)

  const ui = await $.ui.mount(statusLine(null))
  expect(lastDrawn()).toContain('今天 $50.00')
  await ui.unmount()
})

test('transcript 刪除後保留已統計的用量', async ($, on) => {
  const files: Record<string, string> = { [FILE]: HISTORY }
  const { clock, lastDrawn } = engine(on, files)
  await $.session.start(START)
  await clock.advance(1)
  delete files[FILE]
  files['project/other.jsonl'] = `${response('new', NOW, 1_000_000)}\n`
  await clock.advance(60_000)

  const ui = await $.ui.mount(statusLine(null))
  expect(lastDrawn()).toContain('全部 $100.00')
  await ui.unmount()
})

test('列數不足時接在最短的一列後面', async ($, on) => {
  const { clock, lastDrawn } = engine(on, { [FILE]: HISTORY })
  await $.session.start(START)
  await clock.advance(1)

  const ui = await $.ui.mount(statusLine('a long first line\nshort', 2))
  expect(lastDrawn()).toStartWith('a long first line\nshort | 今天')
  await ui.unmount()
})

test('/usage-stats 列出期間與模型明細', async ($, on) => {
  engine(on, { [FILE]: HISTORY })
  const { text } = await $.command.run(command(''))
  expect(text).toContain('claude-opus-5-6')
  expect(text).toContain('$80.00')
})
