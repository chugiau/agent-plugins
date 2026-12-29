import { priceRequest } from './pricing'
import type { Usage, UsageByModel } from './usage'
import { NO_USAGE } from './usage'

export type Request = { id: string; at: number; model: string; usage: Usage }

export type TranscriptPart = {
  requests: Request[]
  sessionTotal: UsageByModel | undefined
}

type RawUsage = {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  cache_creation?: { ephemeral_1h_input_tokens?: number } | null
  server_tool_use?: { web_search_requests?: number } | null
  speed?: string | null
  inference_geo?: string | null
}

type RawSessionUsage = {
  inputTokens?: number
  outputTokens?: number
  cacheReadInputTokens?: number
  cacheCreationInputTokens?: number
  cacheCreationEphemeral1hInputTokens?: number
  webSearchRequests?: number
  costUSD?: number
}

type RawLine = {
  type?: string
  timestamp?: string
  message?: { id?: string; model?: string; usage?: RawUsage }
  modelUsage?: Record<string, RawSessionUsage>
}

function parseLine(line: string): RawLine | undefined {
  try {
    return JSON.parse(line) as RawLine
  } catch {
    return undefined
  }
}

function toRequest(line: RawLine): Request | undefined {
  const { id, model, usage: raw } = line.message ?? {}
  const at = Date.parse(line.timestamp ?? '')
  if (!id || !model || !raw || model === '<synthetic>' || Number.isNaN(at)) return undefined

  const cacheWrite1h = raw.cache_creation?.ephemeral_1h_input_tokens ?? 0
  const usage: Usage = {
    input: raw.input_tokens ?? 0,
    output: raw.output_tokens ?? 0,
    cacheRead: raw.cache_read_input_tokens ?? 0,
    cacheWrite5m: Math.max(0, (raw.cache_creation_input_tokens ?? 0) - cacheWrite1h),
    cacheWrite1h,
    webSearches: raw.server_tool_use?.web_search_requests ?? 0,
    usd: 0,
  }
  usage.usd = priceRequest(model, usage, {
    isFast: raw.speed === 'fast',
    isUsInference: raw.inference_geo === 'us',
  })
  return { id, at, model, usage }
}

function toSessionTotal(byModel: Record<string, RawSessionUsage>): UsageByModel {
  return Object.fromEntries(
    Object.entries(byModel).map(([model, raw]) => {
      const cacheWrite1h = raw.cacheCreationEphemeral1hInputTokens ?? 0
      return [
        model,
        {
          ...NO_USAGE,
          input: raw.inputTokens ?? 0,
          output: raw.outputTokens ?? 0,
          cacheRead: raw.cacheReadInputTokens ?? 0,
          cacheWrite5m: Math.max(0, (raw.cacheCreationInputTokens ?? 0) - cacheWrite1h),
          cacheWrite1h,
          webSearches: raw.webSearchRequests ?? 0,
          usd: raw.costUSD ?? 0,
        },
      ]
    }),
  )
}

export function parseTranscript(text: string): TranscriptPart {
  const requests = new Map<string, Request>()
  let sessionTotal: UsageByModel | undefined

  for (const line of text.split('\n')) {
    if (line.includes('"type":"cost-state"')) {
      const total = parseLine(line)
      if (total?.type === 'cost-state' && total.modelUsage) {
        sessionTotal = toSessionTotal(total.modelUsage)
      }
    } else if (line.includes('"usage":')) {
      const parsed = parseLine(line)
      const request = parsed && toRequest(parsed)
      // Claude Code 將一則回應的每個 content block 各寫一行，message.id 相同。
      const previous = request && requests.get(request.id)
      if (request && (!previous || request.usage.output >= previous.usage.output)) {
        requests.set(request.id, request)
      }
    }
  }
  return { requests: [...requests.values()], sessionTotal }
}
