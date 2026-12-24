import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'

test('watcher keeps running across branch switches without workflows', { timeout: 10000 }, async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'watch-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const dir of ['plugins', '.agents/plugins', 'tests/quick', '.github/workflows']) {
    mkdirSync(join(cwd, dir), { recursive: true })
  }
  const workflows = join(cwd, '.github/workflows')
  const saved = join(cwd, 'saved')
  writeFileSync(join(workflows, 'tests.yml'), '')
  writeFileSync(join(cwd, 'tests/quick/example.test.mjs'), "console.log('fixture ran')")

  const watcher = spawn(process.execPath, [resolve('tests/watch.mjs')], {
    cwd, stdio: ['ignore', 'pipe', 'inherit'],
    // Let the watcher launch a separate Node test runner.
    env: { ...process.env, NODE_TEST_CONTEXT: undefined },
  })
  t.after(() => watcher.kill())
  const lines = createInterface({ input: watcher.stdout })
  let runs = 0
  for await (const line of lines) {
    if (!line.includes('fixture ran')) continue
    runs++
    if (runs === 1) renameSync(workflows, saved)
    else if (runs === 2) renameSync(saved, workflows)
    else break
  }
  assert.equal(runs, 3)
})
