// fetch-ffmpeg.mjs refuses a download whose SHA-256 isn't the pinned one.
// Nothing leaves the machine: a copy of the script, with pins of its own,
// fetches from a server on 127.0.0.1.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('fetch-ffmpeg', () => {
  let work: string
  let requests = 0
  const server = createServer((_, response) => {
    requests++
    response.end('not the archive that was pinned')
  })

  before(async () => {
    work = mkdtempSync(join(tmpdir(), 'sub20-fetch-'))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  })

  after(() => {
    server.close()
    rmSync(work, { recursive: true, force: true })
  })

  it('refuses an archive with the wrong SHA-256 and keeps nothing', async () => {
    const { port } = server.address() as AddressInfo
    mkdirSync(join(work, 'scripts'))
    copyFileSync(join(root, 'scripts', 'fetch-ffmpeg.mjs'), join(work, 'scripts', 'fetch-ffmpeg.mjs'))
    const target = 'x86_64-unknown-linux-gnu'
    writeFileSync(
      join(work, 'scripts', 'ffmpeg.json'),
      JSON.stringify({
        version: 'test',
        targets: {
          [target]: {
            builder: 'test',
            source: 'test',
            archive: { url: `http://127.0.0.1:${port}/ffmpeg.tar.xz`, sha256: '0'.repeat(64) },
          },
        },
      }),
    )
    // The download cache lives under the system temp folder; point that here.
    const temp = join(work, 'temp')
    mkdirSync(temp)
    const run = promisify(execFile)(process.execPath, [join(work, 'scripts', 'fetch-ffmpeg.mjs'), target], {
      env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
    })
    await assert.rejects(run, (error: { stderr: string }) => {
      assert.match(error.stderr, /SHA-256 is [0-9a-f]{64}, expected 0{64}/)
      return true
    })
    assert.equal(requests, 1)
    assert.deepEqual(readdirSync(join(temp, 'sub20-ffmpeg')), [], 'the bad download was kept in the cache')
    assert.deepEqual(readdirSync(join(work, 'src-tauri', 'binaries')), [])
    assert.ok(!existsSync(join(work, 'src-tauri', 'ffmpeg-notice', 'FFMPEG.txt')))
  })
})
