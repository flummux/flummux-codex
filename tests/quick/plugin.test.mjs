import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

const json = file => JSON.parse(readFileSync(file, 'utf8'))
const marketplace = json('.agents/plugins/marketplace.json')
const entry = marketplace.plugins.find(plugin => plugin.name === 'flummux')
const root = entry.source.path
const manifest = json(join(root, '.codex-plugin/plugin.json'))

test('marketplace resolves a local plugin with a discoverable skill', () => {
  assert.equal(marketplace.name, 'flummux')
  assert.equal(entry.source.source, 'local')
  assert.equal(manifest.name, entry.name)
  const skill = readFileSync(join(root, manifest.skills, manifest.name, 'SKILL.md'), 'utf8')
  assert.match(skill, /^---\r?\nname: flummux\r?\ndescription: .+\r?\n---\r?\n[\s\S]*\S/)
})

test('the bridge inherits only the Flummux server and pane identifiers', () => {
  assert.deepEqual(json(join(root, manifest.mcpServers)).mcpServers, {
    flummux: { command: 'flummux', args: ['mcp'], env_vars: ['FLUMMUX', 'FLUMMUX_PANE'] },
  })
})

test('only the expected events and question tools trigger the attention hook', () => {
  const { hooks } = json(join(root, manifest.hooks))
  assert.deepEqual(Object.keys(hooks).sort(), ['PermissionRequest', 'PreToolUse', 'Stop'])
  for (const [name, groups] of Object.entries(hooks)) {
    assert.equal(groups.length, 1)
    assert.equal(groups[0].hooks.length, 1)
    const hook = groups[0].hooks[0]
    assert.equal(hook.type, 'command')
    assert.ok(hook.timeout > 1.5 && hook.timeout <= 3)
    if (name !== 'PreToolUse') assert.equal(groups[0].matcher, undefined)
  }
  const matcher = new RegExp(hooks.PreToolUse[0].matcher)
  for (const tool of ['request_user_input', 'request_user_input_async']) {
    assert.match(tool, matcher)
    assert.doesNotMatch('other_' + tool, matcher)
    assert.doesNotMatch(tool + '_extra', matcher)
  }
  assert.doesNotMatch('Bash', matcher)
})
