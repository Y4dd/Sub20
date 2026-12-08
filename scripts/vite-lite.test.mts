// Lite's build keeps Mediabunny's MPL-2.0 notice (owner's condition for using
// it). Builds a small bundle that imports Mediabunny through Vite with Lite's
// plugin, minified as the real build is, and looks for the notice in it.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { build, type Rolldown } from 'vite'
// @ts-expect-error: a plain script.
import { lite } from './vite-lite.mjs'

const mediabunny = join(process.cwd(), 'node_modules', 'mediabunny', 'dist', 'modules', 'src', 'index.js')

describe('Lite build', () => {
  const work = mkdtempSync(join(tmpdir(), 'sub20-lite-'))
  after(() => rmSync(work, { recursive: true, force: true }))

  it("keeps Mediabunny's licence notice on the chunk that holds it", async () => {
    const entry = join(work, 'entry.js')
    // Used, so the bundler keeps Mediabunny instead of shaking it all away.
    writeFileSync(entry, `import * as m from ${JSON.stringify(mediabunny.replace(/\\/g, '/'))}\nglobalThis.mediabunny = m\n`)
    const result = (await build({
      configFile: false,
      logLevel: 'silent',
      plugins: [lite()],
      build: { write: false, minify: true, rolldownOptions: { input: entry } },
    })) as Rolldown.RolldownOutput
    const chunks = result.output.filter((file) => file.type === 'chunk')
    const notice = readFileSync(mediabunny, 'utf8').match(/^\/\*![\s\S]*?\*\//)?.[0]
    assert.ok(notice?.includes('Mozilla Public'), "Mediabunny's own header changed; read it again")
    assert.ok(chunks.length > 0)
    for (const chunk of chunks) {
      assert.ok(chunk.code.startsWith(notice), `${chunk.fileName} lacks the notice`)
      assert.match(chunk.code, /^\/\*! Mediabunny \d+\.\d+\.\d+, unmodified\. Source: https:\/\/github\.com\/Vanilagy\/mediabunny \*\/$/m)
    }
  })
})
