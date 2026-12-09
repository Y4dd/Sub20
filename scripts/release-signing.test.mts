// release.yml's Windows signing (plan 3's 3.8): Authenticode on the program before it is packed, on the
// installers after, and the updater's .sig made again from the signed installer. An updater signature made
// before Authenticode would fail every update, so the order is checked here, not left to a reader.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const workflow = readFileSync(join(root, '.github', 'workflows', 'release.yml'), 'utf8').replace(/\r\n/g, '\n')

/** The build job's steps, in order, each as its own text. */
function steps(): { name: string; text: string }[] {
  const job = workflow.slice(workflow.indexOf('\n  build:\n'), workflow.indexOf('\n  feed:\n'))
  assert.ok(job.length > 100, 'the build job was not found in release.yml')
  return job
    .split('\n      - ')
    .slice(1)
    .map((text) => ({ name: /(?:^|\n\s*)name: (.+)/.exec(text)?.[1].trim() ?? text.split('\n')[0], text }))
}

const at = (name: string) => {
  const i = steps().findIndex((step) => step.name === name)
  assert.ok(i >= 0, `release.yml has no step named "${name}"`)
  return i
}

const SIGNING = ["Stamp the program as the NSIS build's", 'Hand the program to SignPath', 'Sign the program', 'Put the signed program in place', 'Hand the installers to SignPath', 'Sign the installers', 'Sign the updates again']

describe('release signing', () => {
  it('signs the program, packs it, signs the installers, then makes the updater signature again', () => {
    const order = [
      'Compile',
      // Before signing: the bundler's own stamp, written after, would break the program's signature.
      "Stamp the program as the NSIS build's",
      'Sign the program',
      'Put the signed program in place',
      'Package the download without FFmpeg',
      'Package the download with FFmpeg',
      'Sign the installers',
      'Sign the updates again',
      'Collect the downloads',
      'Upload to the draft',
    ]
    const places = order.map(at)
    assert.deepEqual([...places].sort((a, b) => a - b), places, `out of order: ${order.join(' → ')}`)
  })

  it('collects nothing before the updater signature is made again', () => {
    const again = at('Sign the updates again')
    const collects = steps().flatMap((step, i) => (step.text.includes('collect-release.mjs collect') ? [i] : []))
    assert.ok(collects.length > 0)
    assert.ok(collects.every((i) => i > again), 'a download is collected (with its .sig) before the installers are signed')
  })

  it('binds the new signature to the version, as the bundler does', () => {
    const text = steps()[at('Sign the updates again')].text
    assert.match(text, /tauri signer sign --app-version "\$VERSION"/)
    assert.match(text, /VERSION: \$\{\{ needs\.draft\.outputs\.version \}\}/)
  })

  it('signs only on Windows and only with the token, and says when it does not', () => {
    for (const name of SIGNING) {
      assert.match(steps()[at(name)].text, /if: runner\.os == 'Windows' && env\.SIGNING == 'true'/, name)
    }
    assert.match(workflow, /SIGNING: \$\{\{ secrets\.SIGNPATH_API_TOKEN != '' \}\}/)
    assert.match(steps()[at('Code signing')].text, /if: runner\.os == 'Windows' && env\.SIGNING != 'true'[\s\S]*::notice::/)
  })

  it('hands the SignPath token only to the steps that sign', () => {
    assert.doesNotMatch(workflow, /SIGNPATH_API_TOKEN: \$\{\{ secrets/, 'the token is in an env block, so every step sees it')
    const handed = steps().filter((step) => step.text.includes('secrets.SIGNPATH_API_TOKEN }}')).map((step) => step.name)
    assert.deepEqual(handed, ['Sign the program', 'Sign the installers'])
  })

  it("stamps the program with the NSIS build's package type before it is signed, as the bundler would after", () => {
    const text = steps()[at("Stamp the program as the NSIS build's")].text
    assert.match(text, /__TAURI_BUNDLE_TYPE_VAR_UNK/)
    assert.match(text, /__TAURI_BUNDLE_TYPE_VAR_NSS/)
  })

  it("pins SignPath's action to a commit, since it is handed the API token", () => {
    const uses = [...workflow.matchAll(/uses: (signpath\/[^\s@]+)@(\S+)/g)]
    assert.equal(uses.length, 2)
    for (const [, , ref] of uses) assert.match(ref, /^[0-9a-f]{40}$/)
  })
})
