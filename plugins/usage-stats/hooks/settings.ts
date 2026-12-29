import type { Display, Metric } from '../types'
import { PERIODS } from './periods'

const METRICS: readonly Metric[] = ['cost', 'input', 'output', 'tokens']

export const DISPLAY_ITEMS = [...PERIODS.map(({ name }) => name), ...METRICS]

export const DEFAULT_DISPLAY: Display = {
  periods: PERIODS.map(({ id }) => id),
  metrics: ['cost'],
}

export const displayItemNames = ({ periods, metrics }: Display) => [
  ...PERIODS.filter(({ id }) => periods.includes(id)).map(({ name }) => name),
  ...METRICS.filter(metric => metrics.includes(metric)),
]

export function selectItems(
  current: Display,
  names: string[],
): { display: Display } | { unknown: string[] } {
  const unknown = names.filter(name => !DISPLAY_ITEMS.includes(name))
  if (unknown.length > 0) return { unknown }

  const periods = PERIODS.filter(({ name }) => names.includes(name)).map(({ id }) => id)
  const metrics = METRICS.filter(metric => names.includes(metric))
  return {
    display: {
      periods: periods.length > 0 ? periods : current.periods,
      metrics: metrics.length > 0 ? metrics : current.metrics,
    },
  }
}
