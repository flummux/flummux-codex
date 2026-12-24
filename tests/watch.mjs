import { spawnSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'

// Poll this small tree so atomic saves and new files work even without
// native filesystem events (for example, inside a sandbox).
function snapshot() {
  const files = ['README.md', 'AGENTS.md']
  for (const dir of ['plugins', '.agents/plugins', 'tests', '.github/workflows']) {
    try {
      for (const file of readdirSync(dir, { recursive: true })) files.push(dir + '/' + file)
    } catch (error) {
      // A branch switch can remove a watched directory, even mid-scan.
      if (error.code !== 'ENOENT') throw error
    }
  }
  return JSON.stringify(files.sort().map(file => [file, statSync(file, { throwIfNoEntry: false })?.mtimeMs]))
}

let previous
function check() {
  const current = snapshot()
  if (current === previous) return
  previous = current
  console.log('Running quick tests…')
  const result = spawnSync(process.execPath, ['--test', 'tests/quick/*.test.mjs'], { stdio: 'inherit' })
  if (result.error) console.error(result.error)
}

check()
setInterval(check, 500)
