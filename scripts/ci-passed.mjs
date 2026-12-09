// Did CI pass on this commit? release.yml asks before a `v*` tag builds a
// release, so a release is never built from code whose tests failed or
// never ran. CI skips commits that change only prose and the site (ci.yml's
// paths-ignore), so a tagged commit CI never ran on counts as tested when
// it and every commit back to the nearest one CI ran on change only those
// paths, and that run passed. A run still going is waited for, and a
// commit with no run yet gets about 3 minutes for one to appear.
//
//   node scripts/ci-passed.mjs SHA [--warn]
//
// Exits 0 when CI passed, 1 otherwise. With --warn (a release run by hand,
// which publishes nothing) it says what it found without waiting and exits
// 0 either way.
// Needs `gh` with a token that can read Actions, and the commits back to the
// tested one in the checkout (release.yml fetches the full history).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * @typedef {{ ok?: boolean, wait?: number, why?: string, from?: string, soon?: boolean }} Found
 *   `ok`, or `wait` on a run's id, or a refusal saying `why`.
 */

/** How far back the walk looks for a commit CI ran on. */
export const MOST = 50

/** The `paths-ignore` list from ci.yml's text (its push trigger's, the first). */
export function ignoredPaths(ciYml) {
  const line = ciYml.match(/^\s*paths-ignore:\s*(\[.*\])\s*$/m)
  if (!line) throw new Error('ci.yml has no paths-ignore list on one line')
  return JSON.parse(line[1])
}

/** Whether CI's paths-ignore leaves `path` out: `**` crosses folders, `*` doesn't. */
// shortcut: only `*` and `**` are patterns here (GitHub also reads `?`, `[]`, `!`); ci.yml uses no others, and ignoredPaths' test pins its list.
export function ignored(path, patterns) {
  return patterns.some((pattern) => {
    const source = pattern
      .split(/(\*\*|\*)/)
      .map((part) => (part === '**' ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
      .join('')
    return new RegExp(`^${source}$`).test(path)
  })
}

/**
 * What a commit's CI runs say: `{ ok: true }`, `{ wait: id }` for a run
 * still going, or `{ ok: false, why }`. Only the latest run counts: a
 * cancelled run followed by a passing rerun is a pass.
 * @returns {Found}
 */
export function verdict(runs, sha) {
  const latest = [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  const short = sha.slice(0, 7)
  if (latest.status !== 'completed') return { wait: latest.databaseId }
  if (latest.conclusion === 'success') return { ok: true }
  return {
    ok: false,
    why: `CI on ${short} ended "${latest.conclusion}" (run ${latest.databaseId}). Fix it first, or if it was only cancelled, run CI on the tag by hand (gh workflow run ci.yml --ref <the tag>), then re-run this release's failed jobs once it passes.`,
  }
}

/**
 * The verdict for the newest of `commits` ({ sha, files }, newest first,
 * along first parents), given every CI run by commit: the newest commit CI
 * ran on decides, as long as every commit after it changes only `patterns`.
 * `{ soon: true }` marks a refusal because the tagged commit itself has no
 * run yet, which a push to main seconds before may still bring.
 * @returns {Found}
 */
export function decide(commits, runsBySha, patterns) {
  const tag = commits[0]?.sha
  for (const { sha, files } of commits) {
    const runs = runsBySha.get(sha) ?? []
    if (runs.length) {
      const found = verdict(runs, sha)
      return found.ok && sha !== tag ? { ok: true, from: sha } : found
    }
    const tested = files.find((file) => !ignored(file, patterns))
    if (tested) {
      return { ok: false, soon: sha === tag, why: `No CI run for ${sha.slice(0, 7)}, which changes ${tested}. ${RUN_IT}` }
    }
  }
  return { ok: false, why: `No CI run on ${tag?.slice(0, 7)} or the ${commits.length - 1} commits before it. ${RUN_IT}` }
}

const RUN_IT = `If main was pushed just now, wait for its CI run to pass; otherwise run CI on the tag by hand (gh workflow run ci.yml --ref <the tag>). Then re-run this release's failed jobs.`

/** `sha` and the commits before it along first parents, each with the files it changes. */
function history(sha) {
  // --no-renames lists both sides of a move, as CI's path filter sees them.
  const log = execFileSync('git', ['log', '--first-parent', '--no-renames', '--name-only', '--format=%x00%H', `--max-count=${MOST}`, sha], { encoding: 'utf8' })
  return log
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      const [commit, ...files] = entry.split('\n').filter(Boolean)
      return { sha: commit, files }
    })
}

function runsBySha() {
  // shortcut: the newest 300 runs only; a tested commit older than that refuses, which is safe. Page further if releases ever lag that far.
  const out = execFileSync('gh', ['run', 'list', '--workflow', 'ci.yml', '--limit', '300', '--json', 'databaseId,headSha,status,conclusion,createdAt'], { encoding: 'utf8' })
  const runs = new Map()
  for (const run of JSON.parse(out)) runs.set(run.headSha, [...(runs.get(run.headSha) ?? []), run])
  return runs
}

const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000))

/** Asks until it knows: waits on a run still going, and gives a just-pushed commit about 3 minutes to get its run. */
async function settle(commits, patterns) {
  let found = decide(commits, runsBySha(), patterns)
  for (let tries = 0; found.wait || (found.soon && tries < 6); tries++) {
    console.log(found.wait ? `CI run ${found.wait} is still going; waiting for it.` : 'No CI run on this commit yet; looking again in 30 s.')
    await pause(30)
    found = decide(commits, runsBySha(), patterns)
  }
  return found
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [sha, flag] = process.argv.slice(2)
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) {
    console.error('usage: ci-passed.mjs SHA [--warn]  (the full 40-character commit)')
    process.exit(2)
  }
  const warn = flag === '--warn'
  let found
  try {
    const patterns = ignoredPaths(readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'))
    const commits = history(sha)
    // A run by hand publishes nothing, so it reports what it sees without waiting.
    found = warn ? decide(commits, runsBySha(), patterns) : await settle(commits, patterns)
    if (found.wait) found = { ok: false, why: `CI run ${found.wait} is still going; a tag's release would wait for it.`, soon: true }
  } catch (error) {
    if (!warn) throw error
    found = { ok: false, why: `Couldn't read CI's runs: ${error.message}` }
  }
  if (found.ok) {
    const from = found.from ? `, on ${found.from.slice(0, 7)}; every commit after it changes only files CI skips` : ''
    console.log(`CI passed for ${sha.slice(0, 7)}${from}.`)
  } else if (warn) {
    console.log(`::warning::${found.why}${found.soon ? '' : " A tag's release would stop here."}`)
  } else {
    console.log(`::error::${found.why}`)
    process.exit(1)
  }
}
