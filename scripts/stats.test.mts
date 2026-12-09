import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { collect, discussionsSince, downloads, format, issuesSince, Refused, type Call, type Release } from './stats.mts'

// A saved response of GET /repos/Y4dd/Sub20/releases?per_page=100 (9 December 2026), cut to the fields
// the script reads: `gh api … --jq '[.[] | {tag_name, name, draft, prerelease, published_at, assets: [.assets[] | {name, size, download_count}]}]'`.
const releases: Release[] = JSON.parse(readFileSync(new URL('./fixtures/releases.json', import.meta.url), 'utf8'))

describe('downloads', () => {
  it('sums GitHub\'s counts per release and in all, from a saved response', () => {
    const d = downloads(releases)
    assert.deepEqual(d.rows.map((r) => [r.tag, r.total]), [
      ['v0.9.6', 56], ['v0.9.5', 35], ['v0.9.4', 45], ['v0.9.3', 27], ['v0.9.2', 41], ['v0.9.1', 40], ['v0.9.0', 53], ['ffmpeg-9.0.2-1', 54],
    ])
    assert.equal(d.total, 351)
    // Without the update feed (latest.json), the signatures and the checksums: what people chose to download.
    assert.deepEqual(d.rows.map((r) => r.installers), [11, 10, 16, 13, 23, 23, 34, 52])
    assert.equal(d.installers, 182)
    for (const r of d.rows) assert.equal(r.files.reduce((sum, f) => sum + f.count, 0), r.total, `${r.tag}'s files add up to it`)
    const [first] = d.rows[0].files
    assert.ok(d.rows[0].files.every((f) => f.count <= first.count), 'files are listed most downloaded first')
  })

  it('leaves out drafts, which have nothing to count', () => {
    const draft = { tag_name: 'v1.0.0', name: null, draft: true, prerelease: false, published_at: null, assets: [{ name: 'a', size: 1, download_count: 9 }] }
    assert.equal(downloads([draft]).total, 0)
  })
})

describe('issuesSince', () => {
  const item = (number: number, created_at: string, extra = {}) => ({ number, title: `t${number}`, state: 'open', created_at, ...extra })
  it('keeps issues created on or after the date, never pull requests, oldest first', () => {
    const got = issuesSince(
      [item(3, '2026-12-20T10:00:00Z'), item(1, '2026-12-01T00:00:00Z'), item(2, '2026-12-10T00:00:00Z', { pull_request: {} }), item(4, '2026-12-05T08:00:00Z')],
      '2026-12-05',
    )
    assert.deepEqual(got.map((i) => i.number), [4, 3])
  })
  it('does the same for discussions', () => {
    const got = discussionsSince([{ number: 2, title: 'b', createdAt: '2026-12-09T00:00:00Z' }, { number: 1, title: 'a', createdAt: '2026-11-01T00:00:00Z' }], '2026-12-01')
    assert.deepEqual(got.map((d) => d.number), [2])
  })
})

describe('collect', () => {
  const answer = (log: string[]): Call => async (url, body) => {
    log.push(url)
    if (url.endsWith('/releases?per_page=100')) return { status: 200, body: releases }
    if (url.includes('/issues?')) return { status: 200, body: [{ number: 7, title: 'It crashed', state: 'open', created_at: '2026-12-10T00:00:00Z' }] }
    if (url.endsWith('/graphql')) {
      assert.ok(body)
      return { status: 200, body: { data: { repository: { discussions: { nodes: [{ number: 2, title: 'How do I?', createdAt: '2026-12-11T00:00:00Z' }] } } } } }
    }
    return { status: 200, body: { stargazers_count: 12 } }
  }

  it('makes one set of calls, four with a token and three without, and prints them', async () => {
    const log: string[] = []
    const stats = await collect(answer(log), 'Y4dd/Sub20', '2026-12-01', true)
    assert.equal(log.length, 4)
    const text = format(stats)
    assert.match(text, /Y4dd\/Sub20: 12 stars/)
    assert.match(text, /Downloads, by release \(351 in all, 182 of them installers/)
    assert.match(text, /#7 It crashed/)
    assert.match(text, /#2 How do I\?/)

    const bare: string[] = []
    const without = await collect(answer(bare), 'Y4dd/Sub20', '2026-12-01', false)
    assert.equal(bare.length, 3)
    assert.equal(without.discussions, null)
    assert.match(format(without), /Discussions: not read/)
  })

  it('stops at the first refusal, says when the limit resets, and retries nothing', async () => {
    const log: string[] = []
    const refuse: Call = async (url) => {
      log.push(url)
      return { status: 403, body: null, reset: 1_800_000_000 }
    }
    await assert.rejects(collect(refuse, 'Y4dd/Sub20', '2026-12-01', true), (e: Error) => e instanceof Refused && /resets at 2027-01-15T08:00:00\.000Z/.test(e.message))
    assert.equal(log.length, 1)
  })
})

describe('discussions the token cannot see', () => {
  it('keeps the rest of the report when GraphQL answers 200 with errors', async () => {
    const call: Call = async (url) => {
      if (url.endsWith('/graphql')) return { status: 200, body: { data: { repository: null }, errors: [{ message: 'Resource not accessible' }] } }
      if (url.endsWith('/releases?per_page=100')) return { status: 200, body: releases }
      if (url.includes('/issues?')) return { status: 200, body: [] }
      return { status: 200, body: { stargazers_count: 3 } }
    }
    const stats = await collect(call, 'Y4dd/Sub20', '2026-12-01', true)
    assert.equal(stats.discussions, null)
    assert.match(format(stats), /3 stars/)
  })
})
