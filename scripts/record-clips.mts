// Runs real clips through the app's engine (plan 3's 3.2, P3-T2) and prints one row of
// `docs/plans/record.md` per file: what kind of video it is, then how it came out.
//
//   node scripts/record-clips.mts FOLDER [--mb 20] [--out DIR]
//
// Every video directly in FOLDER goes through `cargo run -p sub20-core --example compress --json`,
// whose engine finds the machine's own FFmpeg as the app does, history off. The frame-rate mode is
// read with the `ffprobe` on PATH. Results go to --out, by default a new folder under the system's
// temp folder, so the clips' own folder is left as it was; keep them for the Discord sitting. Name
// the files after their kind ("obs-mic-track.mkv", "iphone-hdr.mov"): the name is the row's first
// column.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** What the engine's probe says of a source (the fields the row uses, as `MediaInfo` serializes). */
export type Source = {
  duration: number
  displayWidth: number
  displayHeight: number
  rotation: number
  fps: number | null
  videoCodec: string | null
  audioTracks: number
  hdr: 'pq' | 'hlg' | null
}

/** One line of the example's `--json` output. */
export type Entry = {
  file: string
  targetMb: number
  source: Source | null
  result: { sizeBytes: number; encoder: string; attempts: number; fellBackFrom: string | null; width: number; height: number } | null
  error: string | null
}

const VIDEO = /\.(mp4|m4v|mov|mkv|webm|avi|ts|mts|m2ts|flv|wmv|3gp)$/i

/** A frame rate as FFprobe writes it ("30000/1001"; a rotated stream adds a trailing comma), in frames a second. */
export function rate(text: string): number {
  const [n, d = '1'] = text.trim().split(',')[0].split('/')
  const value = Number(n) / Number(d)
  return Number.isFinite(value) ? value : 0
}

/** "constant" when the stream's base rate and its average agree, "variable" when they don't, "?" when
 *  either is unknown.
 *  shortcut: a heuristic from the two rates FFprobe reports, which a constant stream with a
 *  dropped frame can fail; read every frame's timestamps if a row ever looks wrong. */
export function frameRateMode(base: string, average: string): 'constant' | 'variable' | '?' {
  const [b, a] = [rate(base), rate(average)]
  if (b <= 0 || a <= 0) return '?'
  return Math.abs(b - a) / b < 0.01 ? 'constant' : 'variable'
}

/** "1:12", or "9.5 s" under a minute. */
export function length(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)} s`
  const s = Math.floor(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const HEADER =
  '| File | Kind | HDR | Sound tracks | Rotation | Size against the limit | Encoder | Attempts |\n| --- | --- | --- | --- | --- | --- | --- | --- |'

/** The record's row for one file. */
export function row(entry: Entry, mode: string): string {
  const name = basename(entry.file.replaceAll('\\', '/'))
  const s = entry.source
  const kind = s
    ? `${s.videoCodec ?? 'no video'}, ${s.displayWidth}×${s.displayHeight}, ${s.fps ? Math.round(s.fps * 100) / 100 : '?'} fps ${mode}, ${length(s.duration)}`
    : 'unreadable'
  const facts = s ? [s.hdr ? s.hdr.toUpperCase() : 'no', String(s.audioTracks), s.rotation ? `${s.rotation}°` : 'none'] : ['?', '?', '?']
  const r = entry.result
  const outcome = r
    ? [
        `${(r.sizeBytes / 1048576).toFixed(2)} of ${entry.targetMb} MB (${((r.sizeBytes / (entry.targetMb * 1048576)) * 100).toFixed(1)}%), ${r.width}×${r.height}`,
        r.fellBackFrom ? `${r.encoder} (from ${r.fellBackFrom})` : r.encoder,
        String(r.attempts),
      ]
    : [`failed: ${(entry.error ?? 'no result').replaceAll('|', '/').replaceAll('\n', ' ')}`, '', '']
  return `| ${name} | ${kind} | ${[...facts, ...outcome].join(' | ')} |`
}

function main(args: string[]) {
  const option = (name: string) => {
    const at = args.indexOf(`--${name}`)
    if (at < 0) return undefined
    const [value] = args.splice(at, 2).slice(1)
    return value
  }
  const mb = option('mb') ?? '20'
  const out = resolve(option('out') ?? mkdtempSync(join(tmpdir(), 'sub20-record-')))
  const folder = args[0]
  if (!folder) throw new Error('usage: node scripts/record-clips.mts FOLDER [--mb 20] [--out DIR]')
  const files = readdirSync(folder)
    .filter((name) => VIDEO.test(name))
    .sort()
    .map((name) => resolve(folder, name))
  if (!files.length) throw new Error(`no videos in ${folder}`)

  const modes = new Map(
    files.map((file) => {
      const probe = (entry: string) =>
        execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', `stream=${entry}`, '-of', 'csv=p=0', file], {
          encoding: 'utf8',
        })
      try {
        return [file, frameRateMode(probe('r_frame_rate'), probe('avg_frame_rate'))]
      } catch (error) {
        console.error(`ffprobe could not read ${basename(file)}'s frame rate: ${(error as Error).message.split('\n')[0]}`)
        return [file, '?']
      }
    }),
  )
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  let printed: string
  let crashed: unknown
  try {
    printed = execFileSync(
      process.execPath,
      ['scripts/cargo.mjs', 'run', '-q', '-p', 'sub20-core', '--example', 'compress', '--', '--json', '--mb', mb, '--out', out, ...files],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 },
    )
  } catch (error) {
    // Keep the rows of the clips that finished before the crash: each can take minutes.
    crashed = error
    printed = String((error as { stdout?: string }).stdout ?? '')
  }
  const entries: Entry[] = printed
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line))
  console.log(HEADER)
  for (const entry of entries) console.log(row(entry, modes.get(entry.file) ?? '?'))
  console.log(`\nResults in ${out}`)
  if (crashed) throw crashed
}

if (import.meta.main) main(process.argv.slice(2))
