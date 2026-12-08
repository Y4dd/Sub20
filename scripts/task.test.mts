import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { taskContext } from './task.mts'

const phase = {
  file: 'phase-9.md',
  text: [
    '# Phase 9: Demo',
    '## Goal',
    'Do the thing.',
    '## Out of scope',
    'Everything else.',
    '## Tasks',
    '**Order:** noise.',
    '### P9-T1: First [done 2026-12-01]',
    '**Depends on:** none.',
    'First body.',
    '### P9-T2: Second',
    '**Depends on:** P9-T1 and P9-T3 (shapes). **Model:** Opus.',
    'Second body.',
    '### P9-T3: Third',
    '**Depends on:** none.',
    'Third body.',
    '## Open questions',
    'Later.',
  ].join('\n'),
}

describe('taskContext', () => {
  it('gives the intro, the task and its dependencies only', () => {
    const out = taskContext('P9-T2', [phase])
    assert.ok(out.includes('Everything else.'))
    assert.ok(!out.includes('noise'))
    assert.ok(out.includes('Second body.'))
    assert.ok(out.includes('First body.'))
    assert.ok(out.includes('Third body.'))
    assert.ok(!out.includes('Later.'))
  })

  it('stops a section at the next heading and skips "none"', () => {
    const out = taskContext('P9-T1', [phase])
    assert.ok(out.includes('First body.'))
    assert.ok(!out.includes('Second body.'))
    assert.ok(!out.includes('# Depends on'))
  })

  it('throws on an unknown task and names a missing dependency', () => {
    assert.throws(() => taskContext('P9-T9', [phase]), /P9-T9/)
    const text = phase.text.replace('P9-T1 and', 'P8-T4 and')
    assert.ok(taskContext('P9-T2', [{ file: 'p.md', text }]).includes('no section found for P8-T4'))
  })
})
