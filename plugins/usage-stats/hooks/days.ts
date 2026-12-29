const pad = (value: number) => String(value).padStart(2, '0')

const format = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export const dayOf = (at: number) => format(new Date(at))

export function daysBefore(at: number, days: number): string {
  const date = new Date(at)
  return format(new Date(date.getFullYear(), date.getMonth(), date.getDate() - days))
}

export const firstDayOfMonth = (at: number) => `${dayOf(at).slice(0, 7)}-01`
