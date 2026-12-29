import type { Usage } from './usage'

type Rate = { input: number; output: number; cacheRead: number }

// 美元／百萬 token：https://platform.claude.com/docs/en/about-claude/pricing
const RATES: Record<string, Rate> = {
  'fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'mythos-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'fable-5-1': { input: 10, output: 50, cacheRead: 0.25 },
  'mythos-5-1': { input: 10, output: 50, cacheRead: 0.25 },
  'fable-5': { input: 10, output: 50, cacheRead: 1 },
  'mythos-5': { input: 10, output: 50, cacheRead: 1 },
  'opus-5-6': { input: 4, output: 20, cacheRead: 0.2 },
  'opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'opus-5': { input: 5, output: 25, cacheRead: 0.5 },
  'opus-4-8': { input: 5, output: 25, cacheRead: 0.5 },
  'opus-4-7': { input: 5, output: 25, cacheRead: 0.5 },
  'opus-4-6': { input: 5, output: 25, cacheRead: 0.5 },
  'opus-4-5': { input: 5, output: 25, cacheRead: 0.5 },
  'opus-4-1': { input: 15, output: 75, cacheRead: 1.5 },
  'opus-4': { input: 15, output: 75, cacheRead: 1.5 },
  'sonnet-5-6': { input: 2, output: 10, cacheRead: 0.1 },
  'sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
  'sonnet-4-6': { input: 3, output: 15, cacheRead: 0.3 },
  'sonnet-4-5': { input: 3, output: 15, cacheRead: 0.3 },
  'sonnet-4': { input: 3, output: 15, cacheRead: 0.3 },
  'haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
  'haiku-4-5': { input: 1, output: 5, cacheRead: 0.1 },
}

const CACHE_WRITE_5M_MULTIPLIER = 1.25
const CACHE_WRITE_1H_MULTIPLIER = 2
const FAST_MODE_MULTIPLIER = 2
const US_INFERENCE_MULTIPLIER = 1.1
const WEB_SEARCH_USD = 0.01
const HAIKU_5_5_LONG_PROMPT_TOKENS = 100_000
const HAIKU_5_5_LONG_PROMPT_MULTIPLIER = 5

function modelKey(model: string): string | undefined {
  const [, family, major, minor] =
    /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(model) ?? []
  if (!family) return undefined
  return [family, major, minor].filter(Boolean).join('-')
}

function newestOfFamily(key: string): Rate | undefined {
  const family = key.split('-')[0]
  return Object.entries(RATES).find(([known]) => known.startsWith(`${family}-`))?.[1]
}

export type RequestTraits = { isFast: boolean; isUsInference: boolean }

export function priceRequest(model: string, usage: Usage, traits: RequestTraits): number {
  const key = modelKey(model)
  const rate = key && (RATES[key] ?? newestOfFamily(key))
  if (!rate) return 0

  const promptTokens =
    usage.input + usage.cacheRead + usage.cacheWrite5m + usage.cacheWrite1h
  const isLongHaikuPrompt =
    key === 'haiku-5-5' && promptTokens > HAIKU_5_5_LONG_PROMPT_TOKENS
  const multiplier =
    (isLongHaikuPrompt ? HAIKU_5_5_LONG_PROMPT_MULTIPLIER : 1) *
    (traits.isFast ? FAST_MODE_MULTIPLIER : 1) *
    (traits.isUsInference ? US_INFERENCE_MULTIPLIER : 1)
  const perMillion =
    usage.input * rate.input +
    usage.cacheWrite5m * rate.input * CACHE_WRITE_5M_MULTIPLIER +
    usage.cacheWrite1h * rate.input * CACHE_WRITE_1H_MULTIPLIER +
    usage.cacheRead * rate.cacheRead +
    usage.output * rate.output

  return (perMillion * multiplier) / 1e6 + usage.webSearches * WEB_SEARCH_USD
}
