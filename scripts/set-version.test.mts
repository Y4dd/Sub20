// set-version.mjs on copies of the three files it writes: the version
// changes in each and nothing else does.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const script = join(root, 'scripts', 'set-version.mjs')
const FILES = ['package.json', 'src-tauri/tauri.conf.json', 'Cargo.toml']

describe('set-version', () => {
  let work: string

  before(() => {
    work = mkdtempSync(join(tmpdir(), 'sub20-version-'))
    for (const file of FILES) {
      mkdirSync(dirname(join(work, file)), { recursive: true })
      copyFileSync(join(root, file), join(work, file))
    }
    execFileSync(process.execPath, [script, '12.34.56-rc.1', '--files-only'], { cwd: work, stdio: 'pipe' })
  })

  after(() => rmSync(work, { recursive: true, force: true }))

  it('writes the version into each file, changing one line', () => {
    for (const file of FILES) {
      const before = readFileSync(join(root, file), 'utf8').split('\n')
      const now = readFileSync(join(work, file), 'utf8').split('\n')
      assert.equal(now.length, before.length, file)
      const changed = now.filter((line, i) => line !== before[i])
      assert.equal(changed.length, 1, `${file}: ${changed.join(' / ')}`)
      assert.match(changed[0], /^\s*"?version"?\s*[:=]\s*"12\.34\.56-rc\.1"/, file)
    }
  })

  it('writes the workspace version, not a dependency\'s', () => {
    const cargo = readFileSync(join(work, 'Cargo.toml'), 'utf8')
    assert.match(cargo, /\[workspace\.package\][^[]*\nversion = "12\.34\.56-rc\.1"/)
  })

  it('refuses something that is not a version', () => {
    const result = spawnSync(process.execPath, [script, 'v1.2', '--files-only'], { cwd: work, encoding: 'utf8' })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /usage/)
  })
})
