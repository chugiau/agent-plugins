export type Usage = {
  input: number
  output: number
  cacheRead: number
  cacheWrite5m: number
  cacheWrite1h: number
  webSearches: number
  usd: number
}

export type UsageByModel = Record<string, Usage>

export const NO_USAGE: Usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  webSearches: 0,
  usd: 0,
}

const FIELDS = Object.keys(NO_USAGE) as (keyof Usage)[]

function combine(a: Usage, b: Usage, op: (x: number, y: number) => number): Usage {
  const out = { ...NO_USAGE }
  for (const field of FIELDS) out[field] = op(a[field], b[field])
  return out
}

export const addUsage = (a: Usage, b: Usage) => combine(a, b, (x, y) => x + y)

export const excessUsage = (total: Usage, counted: Usage) =>
  combine(total, counted, (x, y) => Math.max(0, x - y))

export const inputTokensWithCache = (usage: Usage) =>
  usage.input + usage.cacheRead + usage.cacheWrite5m + usage.cacheWrite1h

export function addToModel(byModel: UsageByModel, model: string, usage: Usage): void {
  byModel[model] = addUsage(byModel[model] ?? NO_USAGE, usage)
}
