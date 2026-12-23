import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { nextHistory } from '../plugins/flummux/hooks/pulses.mjs'

const root = resolve('plugins/flummux')
const { hooks } = JSON.parse(readFileSync(join(root, 'hooks/hooks.json')))

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'codex hook '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const log = join(dir, 'requests')
  writeFileSync(join(dir, 'flummux'), `#!/usr/bin/env node
const fs = require('node:fs')
if (process.argv.slice(2).join(' ') !== 'mcp') process.exit(1)
if (process.env.STALL) setInterval(() => {}, 1000)
else require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  fs.appendFileSync(process.env.LOG, line + '\\n')
  const { id } = JSON.parse(line)
  if (!id) return
  const result = id === 1 ? { capabilities: { tools: {} } } : { isError: true }
  console.log(JSON.stringify({ jsonrpc: '2.0', id, result }))
})
`, { mode: 0o700 })

  const run = (event, tool_name, extra = {}) => {
    const { command, timeout } = hooks[event][0].hooks[0]
    const run = spawnSync('sh', ['-c', command], {
      env: {
        PATH: dir + ':' + process.env.PATH, LOG: log, PLUGIN_ROOT: root,
        PLUGIN_DATA: join(dir, 'data'), FLUMMUX: '/tmp/test,42', FLUMMUX_PANE: '%2',
        ...extra,
      },
      input: JSON.stringify({ hook_event_name: event, tool_name, private: 'secret' }),
      encoding: 'utf8', timeout: timeout * 1000,
    })
    assert.equal(run.status, 0, String(run.error || run.stderr))
    assert.equal(run.stdout + run.stderr, '')
    if (!existsSync(log)) return []
    const lines = readFileSync(log, 'utf8')
    assert.doesNotMatch(lines, /secret/)
    return lines.trim().split('\n').map(line => JSON.parse(line))
  }
  run.history = () => readFileSync(join(dir, 'data', 'pulses.json'), 'utf8')
  return run
}

for (const [event, tool, duration] of [
  ['Stop', undefined, 3],
  ['PreToolUse', 'request_user_input', 10],
  ['PreToolUse', 'request_user_input_async', 10],
]) {
  test(event + ' ' + (tool ?? ''), t => {
    if (tool) assert.match(tool, new RegExp(hooks[event][0].matcher))
    const messages = fixture(t)(event, tool)
    assert.deepEqual(messages.map(m => m.method), ['initialize', 'notifications/initialized', 'tools/call'])
    assert.deepEqual(messages[2].params, { name: 'highlight-pane', arguments: { duration } })
  })
}

test('skip unrelated tools, opt-out and missing pane context', t => {
  const run = fixture(t)
  assert.deepEqual(run('PreToolUse', 'Bash'), [])
  for (const env of [{ FLUMMUX: '' }, { FLUMMUX_PANE: '' }, { FLUMMUX_CODEX_HIGHLIGHT: '0' }]) {
    assert.deepEqual(run('Stop', undefined, env), [])
  }
})

test('limit repeated attempts across processes', t => {
  const run = fixture(t)
  for (let i = 0; i < 6; i++) assert.equal(run('PreToolUse', 'request_user_input_async').length, 3 * Math.min(i + 1, 5))
})

test('a stuck bridge does not block Codex', t => {
  assert.deepEqual(fixture(t)('Stop', undefined, { STALL: '1' }), [])
})

test('quiet permissions leave questions available', t => {
  const run = fixture(t)
  for (const flag of [undefined, '0', 'true', '', 'yes']) {
    assert.deepEqual(run('PermissionRequest', 'Bash', { FLUMMUX_CODEX_PERMISSION_HIGHLIGHT: flag }), [])
  }
  assert.equal(run('PreToolUse', 'request_user_input')[2].params.arguments.duration, 10)
  assert.equal(hooks.SubagentStop, undefined)
})

test('permission opt-in respects global disable', t => {
  const run = fixture(t)
  const env = { FLUMMUX_CODEX_PERMISSION_HIGHLIGHT: '1' }
  assert.deepEqual(run('PermissionRequest', 'Bash', { ...env, FLUMMUX_CODEX_HIGHLIGHT: '0' }), [])
  assert.equal(run('PermissionRequest', 'Bash', env)[2].params.arguments.duration, 10)
})

test('Stop cooldown is local and preserves questions', t => {
  const run = fixture(t)
  assert.equal(run('Stop').length, 3)
  assert.equal(run('Stop').length, 3)
  assert.equal(run('Stop', undefined, { FLUMMUX_PANE: '%3' }).length, 6)
  assert.equal(run('Stop', undefined, { FLUMMUX: '/tmp/other,42' }).length, 9)
  assert.equal(run('PreToolUse', 'request_user_input').length, 12)
  assert.doesNotMatch(run.history(), /secret|%2|%3|\/tmp|request_user_input/)
})

test('Stop expires at three seconds without extending on suppression', () => {
  const first = nextHistory([], 60000, 'a')
  assert.deepEqual(first, [{ time: 60000, key: 'a' }])
  assert.equal(nextHistory(first, 62999, 'a'), null)
  assert.deepEqual(nextHistory(first, 63000, 'a'), [60000, { time: 63000, key: 'a' }])
  assert.deepEqual(nextHistory(first, 60001, undefined), [...first, 60001])
})

test('legacy attempts expire at one minute and future entries drop', () => {
  const old = [1, 2, 3, 4, 5, 90000]
  assert.equal(nextHistory(old, 60000, 'a'), null)
  assert.deepEqual(nextHistory(old, 60001, undefined), [2, 3, 4, 5, 60001])
})
