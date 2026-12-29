export type PeriodTotal = { usd: number; inputTokens: number; outputTokens: number }

export type Summary = {
  today: PeriodTotal
  last7Days: PeriodTotal
  last30Days: PeriodTotal
  thisMonth: PeriodTotal
  allTime: PeriodTotal
}

export type Metric = 'cost' | 'input' | 'output' | 'tokens'

export type Display = { periods: (keyof Summary)[]; metrics: Metric[] }

declare module 'claude-code' {
  interface PluginState {
    'usage-stats': { summary: Shaped<Summary | null>; display: Shaped<Display> }
  }
}
