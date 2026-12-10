// What to watch after launch (plan 5's 5.10): stars, downloads per release and per file, and the
// issues and discussions opened since a date, by title. Run with `npm run stats`, or
// `npm run stats -- --since 2026-12-20 --repo Y4dd/Sub20`.
//
// One set of calls per run (the repository, its releases, its issues, and the discussions), never a
// loop and never a retry: the account's API limit was used up once by workers polling. A call the
// limit refuses stops the run and says when it resets. A token (GITHUB_TOKEN, or the one `gh` holds)
// lifts the limit and is needed for discussions, which GitHub serves only over GraphQL; with none,
// the rest still prints.

import { execFileSync } from 'node:child_process'

export interface Asset {
  name: string
  size: number
  download_count: number
}
export interface Release {
  tag_name: string
  name: string | null
  draft: boolean
  prerelease: boolean
  published_at: string | null
  assets: Asset[]
}
export interface Issue {
  number: number
  title: string
  state: string
  created_at: string
  html_url?: string
  pull_request?: unknown
}
export interface Discussion {
  number: number
  title: string
  createdAt: string
  url?: string
}

/** Files that aren't a download someone chose: the updater's feed and signatures, and the checksums. */
const notInstaller = (name: string) => name === 'latest.json' || name === 'SHA256SUMS.txt' || name.endsWith('.sig')

/** GitHub's download counts, summed per release and overall. Drafts have none to count. */
export function downloads(releases: Release[]) {
  const rows = releases
    .filter((r) => !r.draft)
    .map((r) => ({
      tag: r.tag_name,
      prerelease: r.prerelease,
      published: r.published_at?.slice(0, 10) ?? '',
      total: r.assets.reduce((sum, a) => sum + a.download_count, 0),
      installers: r.assets.filter((a) => !notInstaller(a.name)).reduce((sum, a) => sum + a.download_count, 0),
      files: r.assets.map((a) => ({ name: a.name, count: a.download_count })).sort((a, b) => b.count - a.count),
    }))
  return { rows, total: rows.reduce((sum, r) => sum + r.total, 0), installers: rows.reduce((sum, r) => sum + r.installers, 0) }
}

/** Issues (never pull requests) created on or after `since` (YYYY-MM-DD), oldest first. GitHub's
 * own `since` filter is about updates, so an old issue someone commented on comes back and is dropped here. */
export function issuesSince(items: Issue[], since: string): Issue[] {
  return items
    .filter((i) => !i.pull_request && i.created_at.slice(0, 10) >= since)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export function discussionsSince(items: Discussion[], since: string): Discussion[] {
  return items.filter((d) => d.createdAt.slice(0, 10) >= since).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export interface Stats {
  repo: string
  stars: number
  releases: Release[]
  issues: Issue[]
  /** null when there was no token to ask with. */
  discussions: Discussion[] | null
  since: string
}

export function format(s: Stats): string {
  const d = downloads(s.releases)
  const out = [`${s.repo}: ${s.stars} stars`, '', `Downloads, by release (${d.total} in all, ${d.installers} of them installers: the rest are the update feed, signatures and checksums):`]
  for (const r of d.rows) {
    out.push(`  ${r.tag}${r.prerelease ? ' (pre-release)' : ''}, ${r.published}: ${r.total} (${r.installers} installers)`)
    for (const f of r.files) out.push(`    ${String(f.count).padStart(5)}  ${f.name}`)
  }
  out.push('', `Issues opened since ${s.since}: ${s.issues.length}`)
  for (const i of s.issues) out.push(`  #${i.number} ${i.title} (${i.state}, ${i.created_at.slice(0, 10)})`)
  if (s.discussions === null) {
    out.push('', `Discussions: not read (they need a token that can see them: set GITHUB_TOKEN or sign in with gh).`)
  } else {
    out.push('', `Discussions opened since ${s.since}: ${s.discussions.length}`)
    for (const x of s.discussions) out.push(`  #${x.number} ${x.title} (${x.createdAt.slice(0, 10)})`)
  }
  return out.join('\n')
}

export interface Reply {
  status: number
  body: unknown
  /** x-ratelimit-reset, seconds since the epoch. */
  reset?: number
}
/** One HTTP call; injected so the test needs no network. `body` is for POST (GraphQL). */
export type Call = (url: string, body?: unknown) => Promise<Reply>

export class Refused extends Error {}

export async function ask<T>(call: Call, url: string, body?: unknown): Promise<T> {
  const r = await call(url, body)
  if (r.status === 403 || r.status === 429) {
    const when = r.reset ? ` It resets at ${new Date(r.reset * 1000).toISOString()}.` : ''
    throw new Refused(`GitHub refused ${url} (${r.status}): the API limit may be used up.${when} Nothing was retried.`)
  }
  if (r.status === 401) throw new Error(`GitHub refused the token for ${url} (401): unset GITHUB_TOKEN or sign in again with gh auth login.`)
  if (r.status !== 200) throw new Error(`GitHub answered ${r.status} for ${url}`)
  return r.body as T
}

/** One set of calls. shortcut: the first 100 releases and issues and the latest 50 discussions only; past that, page them. */
export async function collect(call: Call, repo: string, since: string, token: boolean): Promise<Stats> {
  const api = `https://api.github.com/repos/${repo}`
  const info = await ask<{ stargazers_count: number }>(call, api)
  const releases = await ask<Release[]>(call, `${api}/releases?per_page=100`)
  const issues = await ask<Issue[]>(call, `${api}/issues?state=all&since=${since}T00:00:00Z&per_page=100`)
  let discussions: Discussion[] | null = null
  if (token) {
    const [owner, name] = repo.split('/')
    const query = `query { repository(owner: "${owner}", name: "${name}") { discussions(first: 50, orderBy: {field: CREATED_AT, direction: DESC}) { nodes { number title createdAt url } } } }`
    const data = await ask<{ data?: { repository?: { discussions?: { nodes: Discussion[] } } } }>(call, 'https://api.github.com/graphql', { query })
    // GraphQL answers 200 with `errors` when the token can't see discussions: say so, keep the rest.
    discussions = data.data?.repository?.discussions?.nodes ?? null
  }
  return { repo, stars: info.stargazers_count, releases, issues: issuesSince(issues, since), discussions: discussions && discussionsSince(discussions, since), since }
}

export function token(): string | undefined {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined
  } catch {
    return undefined
  }
}

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

if (import.meta.main) {
  const repo = arg('repo') ?? 'Y4dd/Sub20'
  const since = arg('since') ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)
  if (!/^\d{4}-\d\d-\d\d$/.test(since) || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    console.error('Usage: npm run stats -- [--since YYYY-MM-DD] [--repo owner/name]')
    process.exit(1)
  }
  const key = token()
  const call: Call = async (url, body) => {
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'sub20-stats', ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const reset = Number(res.headers.get('x-ratelimit-reset')) || undefined
    return { status: res.status, body: res.status === 200 ? await res.json() : null, reset }
  }
  try {
    console.log(format(await collect(call, repo, since, !!key)))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
