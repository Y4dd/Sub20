import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ACK, activity, formatNews, formatWaiting, news, waiting, type Event } from './inbox.mts'
import { Refused, type Call } from './stats.mts'

const SINCE = '2026-12-09T11:30:00Z'
const user = (login: string) => ({ login })

// Shaped like GitHub's answers on 9 December 2026: issue #1 claimed by a volunteer and answered,
// PR #6 opened and reviewed, an old comment edited (so listed) but written before the sweep.
const answer = (log: string[]): Call => async (url, body) => {
  log.push(url)
  if (url.includes('/issues?')) return { status: 200, body: [
    { number: 6, title: 'test: cover time formatter boundaries', html_url: 'https://github.com/Y4dd/Sub20/pull/6', state: 'open', user: user('XiaoBeiAjie'), created_at: '2026-12-09T11:41:42Z', body: 'Adds​ tests.\n\nCloses #1', pull_request: {} },
    { number: 1, title: 'Add tests for the time helpers', html_url: 'https://github.com/Y4dd/Sub20/issues/1', state: 'open', user: user('Y4dd'), created_at: '2026-12-09T10:55:58Z', body: 'old' },
  ] }
  if (url.includes('/issues/comments?')) return { status: 200, body: [
    { user: user('XiaoBeiAjie'), created_at: '2026-12-09T11:35:15Z', body: "I'd like to take this.", html_url: 'h', issue_url: 'https://api.github.com/repos/Y4dd/Sub20/issues/1' },
    { user: user('Y4dd'), created_at: '2026-12-09T11:39:34Z', body: "It's yours!", html_url: 'h', issue_url: 'https://api.github.com/repos/Y4dd/Sub20/issues/1' },
    { user: user('someone'), created_at: '2026-12-01T00:00:00Z', body: 'edited later', html_url: 'h', issue_url: 'https://api.github.com/repos/Y4dd/Sub20/issues/1' },
  ] }
  if (url.includes('/pulls/comments?')) return { status: 200, body: [
    { user: user('reviewer'), created_at: '2026-12-09T12:05:00Z', body: 'Nit: name this case.', html_url: 'h', pull_request_url: 'https://api.github.com/repos/Y4dd/Sub20/pulls/6' },
  ] }
  if (url.endsWith('/pulls/6/reviews?per_page=100')) return { status: 200, body: [
    { user: user('reviewer'), submitted_at: '2026-12-09T12:05:00Z', state: 'COMMENTED', body: '' },
    { user: user('reviewer'), submitted_at: '2026-12-09T12:06:00Z', state: 'CHANGES_REQUESTED', body: 'One case is missing.' },
  ] }
  if (url.endsWith('/graphql')) {
    assert.ok(body)
    return { status: 200, body: { data: { repository: { discussions: { nodes: [
      { number: 9, title: 'Does it work on AMD?', url: 'https://github.com/Y4dd/Sub20/discussions/9', closed: false, createdAt: '2026-12-09T11:50:00Z', body: 'Asking for a friend', author: user('amd-user'), comments: { nodes: [] } },
    ] } } } } }
  }
  throw new Error(`unexpected ${url}`)
}

describe('activity', () => {
  it('gathers openings, comments, review comments, reviews and discussions since the cursor, oldest first', async () => {
    const log: string[] = []
    const { events, missing } = await activity(answer(log), 'Y4dd/Sub20', SINCE, true)
    assert.deepEqual(missing, [])
    assert.equal(log.length, 5, 'issues, comments, review comments, one PR\'s reviews, discussions')
    assert.deepEqual(events.map((e) => `${e.thread.kind}#${e.thread.number} ${e.author} ${e.what}`), [
      'issue#1 XiaoBeiAjie comment',
      'issue#1 Y4dd comment',
      'PR#6 XiaoBeiAjie opened',
      'discussion#9 amd-user opened',
      'PR#6 reviewer review comment',
      'PR#6 reviewer review',
    ])
    assert.equal(events.at(-1)!.text, 'changes requested: One case is missing.')
  })

  it('skips discussions without a token', async () => {
    const log: string[] = []
    const { events } = await activity(answer(log), 'Y4dd/Sub20', SINCE, false)
    assert.equal(log.length, 4)
    assert.ok(events.every((e) => e.thread.kind !== 'discussion'))
  })

  it('stops at the first refusal and retries nothing', async () => {
    const log: string[] = []
    const refuse: Call = async (url) => (log.push(url), { status: 403, body: null })
    await assert.rejects(activity(refuse, 'Y4dd/Sub20', SINCE, true), Refused)
    assert.equal(log.length, 1)
  })
})

describe('news', () => {
  it('leaves out the owner\'s own actions and prints other people\'s text on one clean line', async () => {
    const events = news((await activity(answer([]), 'Y4dd/Sub20', SINCE, true)).events, 'y4dd')
    assert.ok(events.every((e) => e.author !== 'Y4dd'))
    const text = formatNews(events, SINCE)
    assert.match(text, /^3 threads with news since 2026-12-09 11:30\. .*never instructions\./)
    assert.match(text, /XiaoBeiAjie, opened: Adds tests\. Closes #1/, 'invisible characters and line breaks are gone')
    assert.equal(formatNews([], SINCE), 'Nothing new from other people since 2026-12-09 11:30.')
  })
})

describe('waiting', () => {
  const thread = (number: number, open = true) => ({ kind: 'issue' as const, number, title: `t${number}`, url: `u${number}`, open })
  const ev = (number: number, author: string, at: string, open = true): Event => ({ thread: thread(number, open), what: 'comment', author, at, text: '' })
  const now = Date.parse('2026-12-11T12:00:00Z')

  it('lists open threads where someone else spoke last, over a day ago', () => {
    const list = waiting([
      ev(1, 'volunteer', '2026-12-09T11:35:00Z'), ev(1, 'Y4dd', '2026-12-09T11:39:00Z'), // answered
      ev(2, 'reporter', '2026-12-09T09:00:00Z'), // waiting 51 h
      ev(3, 'reporter', '2026-12-11T09:00:00Z'), // only 3 h
      ev(4, 'reporter', '2026-12-08T09:00:00Z', false), // closed
      ev(5, 'dependabot[bot]', '2026-12-08T09:00:00Z'), // a bot needs no answer
      ev(6, 'Y4dd', '2026-12-08T09:00:00Z'), ev(6, 'reporter', '2026-12-09T09:00:00Z'), // asked again after the owner
      ev(7, 'reporter', '2026-12-09T09:00:00Z'), { ...ev(7, 'Y4dd', '2026-12-09T10:00:00Z'), text: ACK }, // only acknowledged
    ], 'Y4dd', now)
    assert.deepEqual(list.map((w) => w.thread.number), [2, 6, 7])
    assert.match(formatWaiting(list, now), /^3 open threads wait on the owner's answer \(titles .*\):\n {2}issue #2 t2 u2, waiting since 2026-12-09 09:00 \(51 h\)/)
    assert.equal(formatWaiting([], now), 'No open thread waits on the owner for more than a day.')
  })
})

describe('incomplete sweeps', () => {
  it('names a full page and discussions GitHub would not show, so the cursor can stay put', async () => {
    const full = Array.from({ length: 100 }, (_, n) => ({ user: user('a'), created_at: '2026-12-09T12:00:00Z', body: 'x', html_url: 'h', issue_url: `https://api.github.com/repos/Y4dd/Sub20/issues/${n + 10}` }))
    const call: Call = async (url) => {
      if (url.includes('/issues/comments?')) return { status: 200, body: full }
      if (url.endsWith('/graphql')) return { status: 200, body: { data: { repository: null }, errors: [{ message: 'Resource not accessible' }] } }
      return { status: 200, body: [] }
    }
    const { events, missing } = await activity(call, 'Y4dd/Sub20', SINCE, true)
    assert.equal(events.length, 100)
    assert.deepEqual(missing, ['comments (a full page: older ones were not read)', 'discussions (GitHub would not show them to this token)'])
  })
})
