import type { EngineInterface } from 'claude-code'

import type { Ledger, ScannedFile } from './ledger'
import { emptyLedger, recordScan } from './ledger'
import { parseTranscript } from './transcript'

const LEDGER_KEY = 'ledger'
const CHUNK_BYTES = 2 * 1024 * 1024
const MAX_DEPTH = 6
const MAX_ATTEMPTS = 3
const NEWLINE = 0x0a

type TranscriptFile = { path: string; size: number; modifiedAt: number }

async function projectsFolder($: EngineInterface): Promise<string> {
  const configFolder = await $.env.get('CLAUDE_CONFIG_DIR')
  if (configFolder) return `${configFolder}/projects`
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  return `${home}/.claude/projects`
}

async function listTranscripts(
  $: EngineInterface,
  root: string,
  folder = '',
  depth = 0,
): Promise<TranscriptFile[]> {
  const entries = await $.fs.list(root + folder).catch(() => [])
  const found: TranscriptFile[] = []
  for (const { name, kind, size, mtimeMs } of entries) {
    const path = `${folder}/${name}`
    if (kind === 'file' && name.endsWith('.jsonl')) {
      found.push({ path: path.slice(1), size, modifiedAt: mtimeMs })
    } else if (kind === 'dir' && name !== 'tool-results' && depth < MAX_DEPTH) {
      found.push(...(await listTranscripts($, root, path, depth + 1)))
    }
  }
  return found
}

async function readCompleteLines($: EngineInterface, path: string, from: number, size: number) {
  let offset = from
  let text = ''
  while (offset < size) {
    const length = Math.min(CHUNK_BYTES, size - offset)
    const { base64 } = await $.fs.read(path, { as: 'bytes', offset, length })
    const bytes = Uint8Array.fromBase64(base64)
    const end = bytes.lastIndexOf(NEWLINE) + 1
    const isOversizedLine = end === 0 && bytes.length === CHUNK_BYTES
    if (end === 0 && !isOversizedLine) break
    if (!isOversizedLine) text += new TextDecoder().decode(bytes.subarray(0, end))
    offset += isOversizedLine ? bytes.length : end
  }
  return { offset, text }
}

async function scanChangedFiles(
  $: EngineInterface,
  root: string,
  transcripts: TranscriptFile[],
  ledger: Ledger,
): Promise<ScannedFile[]> {
  const scanned: ScannedFile[] = []
  for (const { path, size, modifiedAt } of transcripts) {
    const known = ledger.files[path]?.offset ?? 0
    const from = size < known ? 0 : known
    if (size === from) continue
    const read = await readCompleteLines($, `${root}/${path}`, from, size).catch(() => undefined)
    if (!read || read.offset === known) continue
    scanned.push({ path, offset: read.offset, modifiedAt, part: parseTranscript(read.text) })
  }
  return scanned
}

export async function updateLedger($: EngineInterface): Promise<Ledger> {
  const root = await projectsFolder($)
  let ledger = emptyLedger()

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const held = await $.store.get(LEDGER_KEY, { isVersioned: true })
    ledger = (held.value as Ledger | undefined) ?? emptyLedger()
    const transcripts = await listTranscripts($, root)
    const scanned = await scanChangedFiles($, root, transcripts, ledger)
    if (scanned.length === 0) return ledger

    const existingPaths = new Set(transcripts.map(({ path }) => path))
    const next = recordScan(ledger, scanned, existingPaths, await $.clock.now())
    const { isSet } = await $.store.set(LEDGER_KEY, next, { ifVersion: held.version })
    if (isSet) return next
  }
  return ledger
}
