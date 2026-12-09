import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { frameRateMode, length, rate, row, type Entry } from './record-clips.mts'

describe('record-clips', () => {
  it('reads frame rates and tells a variable one', () => {
    assert.equal(rate('30000/1001').toFixed(3), '29.970')
    assert.equal(rate('0/0'), 0)
    assert.equal(rate('30/1,\n'), 30, "a rotated stream's trailing comma")
    assert.equal(frameRateMode('30000/1001', '30000/1001'), 'constant')
    assert.equal(frameRateMode('60/1', '3517/118'), 'variable')
    assert.equal(frameRateMode('0/0', '30/1'), '?', 'unknown is not variable')
  })

  it('writes lengths the way the record does', () => {
    assert.equal(length(9.54), '9.5 s')
    assert.equal(length(72.4), '1:12')
    assert.equal(length(3725), '62:05')
  })

  const source = {
    duration: 12.3,
    displayWidth: 1080,
    displayHeight: 1920,
    rotation: 90,
    fps: 29.97,
    videoCodec: 'hevc',
    audioTracks: 1,
    hdr: 'hlg' as const,
  }

  it('gives a row per file: its kind, then how it came out', () => {
    const entry: Entry = {
      file: String.raw`C:\clips\iphone-hdr.mov`,
      targetMb: 20,
      source,
      result: { sizeBytes: 19.4 * 1048576, encoder: 'libx264', attempts: 2, fellBackFrom: 'h264_nvenc', width: 720, height: 1280 },
      error: null,
    }
    assert.equal(
      row(entry, 'variable'),
      '| iphone-hdr.mov | hevc, 1080×1920, 29.97 fps variable, 12.3 s | HLG | 1 | 90° | 19.40 of 20 MB (97.0%), 720×1280 | libx264 (from h264_nvenc) | 2 |',
    )
  })

  it('says a failure in the row, without breaking the table', () => {
    const entry: Entry = { file: '/clips/medal.mp4', targetMb: 20, source: { ...source, hdr: null, rotation: 0 }, result: null, error: 'over | the\nlimit' }
    assert.match(row(entry, 'constant'), /\| no \| 1 \| none \| failed: over \/ the limit \|  \|  \|$/)
  })
})
