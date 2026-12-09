// ci-passed.mjs: whether a tagged commit counts as tested by CI, from its
// history and CI's runs as `gh run list` gives them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { decide, ignored, ignoredPaths } from './ci-passed.mjs'

const PATTERNS = ['**.md', 'docs/**', 'LICENSE', 'site/**', '.github/workflows/pages.yml']
const sha = (n: number) => String(n).padStart(40, '0')
const run = (databaseId: number, createdAt: string, status: string, conclusion = '') => ({ databaseId, createdAt, status, conclusion })
const passed = run(1, '2026-12-08T10:00:00Z', 'completed', 'success')
const commit = (n: number, ...files: string[]) => ({ sha: sha(n), files })

describe('ci-passed', () => {
  it('reads the ignore list from ci.yml itself', () => {
    const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
    assert.deepEqual(ignoredPaths(ci), PATTERNS)
  })

  it('matches paths the way ci.yml means them', () => {
    for (const path of ['CHANGELOG.md', 'docs/plans/record.md', 'src/notes.md', 'LICENSE', 'site/src/pages/index.astro', '.github/workflows/pages.yml']) {
      assert.ok(ignored(path, PATTERNS), path)
    }
    for (const path of ['package.json', 'src/App.svelte', 'LICENSE.txt', 'licenses/FFmpeg-GPL-3.0.txt', 'documents/a.txt', '.github/workflows/release.yml', 'Cargo.lock']) {
      assert.ok(!ignored(path, PATTERNS), path)
    }
  })

  it('passes a commit whose own CI run passed', () => {
    assert.deepEqual(decide([commit(2, 'package.json')], new Map([[sha(2), [passed]]]), PATTERNS), { ok: true })
  })

  it('passes a changelog edit after a tested version bump', () => {
    const commits = [commit(3, 'CHANGELOG.md'), commit(2, 'package.json', 'Cargo.toml')]
    assert.deepEqual(decide(commits, new Map([[sha(2), [passed]]]), PATTERNS), { ok: true, from: sha(2) })
  })

  it('refuses when an untested commit between changes code', () => {
    const commits = [commit(4, 'CHANGELOG.md'), commit(3, 'src/App.svelte'), commit(2, 'package.json')]
    const found = decide(commits, new Map([[sha(2), [passed]]]), PATTERNS)
    assert.equal(found.ok, false)
    assert.match(found.why ?? '', /No CI run for 0000000, which changes src\/App\.svelte/)
    assert.equal(found.soon, false, 'an older commit will not get a run by waiting')
  })

  it('gives a just-pushed tagged commit time for its run to appear', () => {
    const found = decide([commit(3, 'package.json'), commit(2, 'src/App.svelte')], new Map([[sha(2), [passed]]]), PATTERNS)
    assert.equal(found.ok, false)
    assert.equal(found.soon, true)
  })

  it('refuses when the tested ancestor failed', () => {
    const commits = [commit(3, 'docs/a.md'), commit(2, 'package.json')]
    const found = decide(commits, new Map([[sha(2), [run(7, '2026-12-08T10:00:00Z', 'completed', 'failure')]]]), PATTERNS)
    assert.equal(found.ok, false)
    assert.match(found.why ?? '', /ended "failure" \(run 7\)/)
  })

  it('refuses a failed or cancelled run on the commit itself', () => {
    for (const conclusion of ['failure', 'cancelled', 'timed_out']) {
      const found = decide([commit(2, 'package.json')], new Map([[sha(2), [run(7, '2026-12-08T10:00:00Z', 'completed', conclusion)]]]), PATTERNS)
      assert.equal(found.ok, false, conclusion)
      assert.match(found.why ?? '', new RegExp(`"${conclusion}" \\(run 7\\)`))
    }
  })

  it('refuses when no commit within reach was tested', () => {
    const found = decide([commit(3, 'README.md'), commit(2, 'docs/a.md')], new Map(), PATTERNS)
    assert.equal(found.ok, false)
    assert.match(found.why ?? '', /No CI run on 0000000 or the 1 commits before it/)
  })

  it('waits for a run still going', () => {
    const going = new Map([[sha(2), [run(9, '2026-12-08T10:00:00Z', 'in_progress')]]])
    assert.deepEqual(decide([commit(3, 'CHANGELOG.md'), commit(2, 'package.json')], going, PATTERNS), { wait: 9 })
  })

  it('goes by the latest run, so a passing rerun after a cancel passes', () => {
    const rerun = new Map([[sha(2), [run(2, '2026-12-08T11:00:00Z', 'completed', 'success'), run(1, '2026-12-08T10:00:00Z', 'completed', 'cancelled')]]])
    assert.deepEqual(decide([commit(2, 'package.json')], rerun, PATTERNS), { ok: true })
    const failedRerun = new Map([[sha(2), [run(1, '2026-12-08T10:00:00Z', 'completed', 'success'), run(2, '2026-12-08T11:00:00Z', 'completed', 'failure')]]])
    assert.equal(decide([commit(2, 'package.json')], failedRerun, PATTERNS).ok, false)
  })
})
