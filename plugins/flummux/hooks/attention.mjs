import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { nextHistory } from './pulses.mjs'

// Flummux counts highlights per connection. Keep a short rolling history
// across hook processes, without storing pane names or hook payloads.
function reservePulse(directory, stopKey) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const file = join(directory, 'pulses.json')
  let history = []
  try {
    history = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const next = nextHistory(history, Date.now(), stopKey)
  if (!next) return false
  const temp = file + '.' + process.pid
  writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' })
  renameSync(temp, file)
  return true
}

function duration(event, permissionFlag) {
  switch (event.hook_event_name) {
    case 'Stop':
      return 3
    case 'PermissionRequest':
      return permissionFlag === '1' ? 10 : undefined
    case 'PreToolUse':
      if (['request_user_input', 'request_user_input_async'].includes(event.tool_name)) return 10
  }
}

// Command hooks cannot borrow Codex's MCP connection. Use a short-lived
// bridge so the server enforces [agents] and resolves its own pane.
async function highlight(seconds) {
  const bridge = spawn('flummux', ['mcp'], {
    stdio: ['pipe', 'pipe', 'ignore'],
    timeout: 1500,
    killSignal: 'SIGKILL',
  })
  const lines = createInterface({ input: bridge.stdout })
  const close = () => lines.close()
  bridge.on('error', close)
  bridge.stdin.on('error', close)
  function send(message) {
    bridge.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
  }

  try {
    send({
      id: 1, method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'codex-attention', version: '0.1.0' },
      },
    })
    let initialized = false
    for await (const line of lines) {
      const reply = JSON.parse(line)
      if (reply.id === 2 || reply.error) break
      if (initialized || reply.id !== 1 || !reply.result?.capabilities?.tools) continue
      initialized = true
      send({ method: 'notifications/initialized' })
      send({
        id: 2, method: 'tools/call',
        params: { name: 'highlight-pane', arguments: { duration: seconds } },
      })
    }
  } finally {
    bridge.stdin.end()
    bridge.kill()
  }
}

// Never forward hook input (which may contain private commands or messages)
// or print a decision to Codex, including when the bridge fails.
try {
  const { FLUMMUX, FLUMMUX_PANE, FLUMMUX_CODEX_HIGHLIGHT } = process.env
  if (FLUMMUX_CODEX_HIGHLIGHT !== '0' && /^.+,\d+$/.test(FLUMMUX) && /^%\d+$/.test(FLUMMUX_PANE)) {
    const event = JSON.parse(readFileSync(0, 'utf8'))
    const seconds = duration(event, process.env.FLUMMUX_CODEX_PERMISSION_HIGHLIGHT)
    const stopKey = event.hook_event_name === 'Stop'
      ? createHash('sha256').update(JSON.stringify([FLUMMUX, FLUMMUX_PANE])).digest('hex')
      : undefined
    if (seconds && reservePulse(process.env.PLUGIN_DATA, stopKey)) await highlight(seconds)
  }
} catch {
  // Attention is best effort. Leave the normal Codex UI in control.
}
