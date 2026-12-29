import type { PeriodTotal, Summary } from '../types'
import { dayOf, daysBefore, firstDayOfMonth } from './days'
import type { Ledger } from './ledger'
import type { Usage, UsageByModel } from './usage'
import { addToModel, addUsage, inputTokensWithCache, NO_USAGE } from './usage'

export type Period = {
  id: keyof Summary
  name: string
  label: string
  firstDay: (now: number) => string
}

export const PERIODS: readonly Period[] = [
  { id: 'today', name: 'today', label: '今天', firstDay: dayOf },
  { id: 'last7Days', name: '7d', label: '近 7 天', firstDay: now => daysBefore(now, 6) },
  { id: 'last30Days', name: '30d', label: '近 30 天', firstDay: now => daysBefore(now, 29) },
  { id: 'thisMonth', name: 'month', label: '本月', firstDay: firstDayOfMonth },
  { id: 'allTime', name: 'all', label: '全部', firstDay: () => '' },
]

export function usageByModel(ledger: Ledger, firstDay: string): UsageByModel {
  const byModel: UsageByModel = {}
  for (const [day, models] of Object.entries(ledger.days)) {
    if (day < firstDay) continue
    for (const [model, usage] of Object.entries(models)) addToModel(byModel, model, usage)
  }
  return byModel
}

export function usageSince(ledger: Ledger, firstDay: string): Usage {
  return Object.values(usageByModel(ledger, firstDay)).reduce(addUsage, NO_USAGE)
}

export function summarize(ledger: Ledger, now: number): Summary {
  const totals = PERIODS.map(({ id, firstDay }) => {
    const usage = usageSince(ledger, firstDay(now))
    const total: PeriodTotal = {
      usd: usage.usd,
      inputTokens: inputTokensWithCache(usage),
      outputTokens: usage.output,
    }
    return [id, total]
  })
  return Object.fromEntries(totals) as Summary
}
