import { dayOf, daysBefore } from './days'
import type { TranscriptPart } from './transcript'
import type { UsageByModel } from './usage'
import { addToModel, excessUsage, NO_USAGE } from './usage'

export type FileProgress = { offset: number; lastRequestId?: string }

export type Ledger = {
  days: Record<string, UsageByModel>
  files: Record<string, FileProgress>
  countedBySession: Record<string, UsageByModel>
  requestIdsByDay: Record<string, string>
}

export type ScannedFile = {
  path: string
  offset: number
  modifiedAt: number
  part: TranscriptPart
}

const REQUEST_ID_DAYS = 45
const SHORT_ID_LENGTH = 10

export const emptyLedger = (): Ledger => ({
  days: {},
  files: {},
  countedBySession: {},
  requestIdsByDay: {},
})

const sessionOf = (path: string) => (path.split('/')[1] ?? path).replace(/\.jsonl$/, '')

const shortId = (id: string) => id.slice(-SHORT_ID_LENGTH).padStart(SHORT_ID_LENGTH, '_')

function knownRequestIds(ledger: Ledger): Set<string> {
  const known = new Set<string>()
  for (const ids of Object.values(ledger.requestIdsByDay)) {
    for (let i = 0; i < ids.length; i += SHORT_ID_LENGTH) {
      known.add(ids.slice(i, i + SHORT_ID_LENGTH))
    }
  }
  return known
}

function countRequests(ledger: Ledger, scanned: ScannedFile[], oldestTrackedDay: string) {
  const isBackfill = Object.keys(ledger.files).length === 0
  const known = knownRequestIds(ledger)

  for (const { path, offset, part } of scanned) {
    const lastRequestId = ledger.files[path]?.lastRequestId
    const counted = (ledger.countedBySession[sessionOf(path)] ??= {})

    for (const { id, at, model, usage } of part.requests) {
      if (id === lastRequestId) continue
      addToModel(counted, model, usage)

      const day = dayOf(at)
      const isTracked = day >= oldestTrackedDay
      if (known.has(shortId(id)) || (!isTracked && !isBackfill)) continue
      known.add(shortId(id))
      addToModel((ledger.days[day] ??= {}), model, usage)
      if (isTracked) {
        ledger.requestIdsByDay[day] = (ledger.requestIdsByDay[day] ?? '') + shortId(id)
      }
    }
    ledger.files[path] = {
      offset,
      lastRequestId: part.requests.at(-1)?.id ?? lastRequestId,
    }
  }
}

function countBackgroundRequests(ledger: Ledger, scanned: ScannedFile[]) {
  for (const { path, modifiedAt, part } of scanned) {
    if (!part.sessionTotal) continue
    const counted = (ledger.countedBySession[sessionOf(path)] ??= {})
    const day = dayOf(part.requests.at(-1)?.at ?? modifiedAt)

    for (const [model, total] of Object.entries(part.sessionTotal)) {
      const uncounted = excessUsage(total, counted[model] ?? NO_USAGE)
      if (Object.values(uncounted).every(amount => amount === 0)) continue
      addToModel(counted, model, uncounted)
      addToModel((ledger.days[day] ??= {}), model, uncounted)
    }
  }
}

function forgetDeletedFiles(ledger: Ledger, existingPaths: ReadonlySet<string>) {
  for (const path of Object.keys(ledger.files)) {
    if (!existingPaths.has(path)) delete ledger.files[path]
  }
  const liveSessions = new Set(Object.keys(ledger.files).map(sessionOf))
  for (const session of Object.keys(ledger.countedBySession)) {
    if (!liveSessions.has(session)) delete ledger.countedBySession[session]
  }
}

export function recordScan(
  previous: Ledger,
  scanned: ScannedFile[],
  existingPaths: ReadonlySet<string>,
  now: number,
): Ledger {
  const ledger = JSON.parse(JSON.stringify(previous)) as Ledger
  const oldestTrackedDay = daysBefore(now, REQUEST_ID_DAYS)

  countRequests(ledger, scanned, oldestTrackedDay)
  countBackgroundRequests(ledger, scanned)
  forgetDeletedFiles(ledger, existingPaths)
  for (const day of Object.keys(ledger.requestIdsByDay)) {
    if (day < oldestTrackedDay) delete ledger.requestIdsByDay[day]
  }
  return ledger
}
