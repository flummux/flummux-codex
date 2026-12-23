#!/bin/sh
# Install a fresh copy without changing the user's Codex profile.
set -eu
CODEX_HOME=$(mktemp -d)
export CODEX_HOME
trap 'rm -rf "$CODEX_HOME"' EXIT
codex plugin marketplace add "$PWD" --json
codex plugin add flummux@flummux --json
codex mcp list --json | node --input-type=module -e '
  import assert from "node:assert/strict"
  import { readFileSync } from "node:fs"
  const server = JSON.parse(readFileSync(0)).find(s => s.name === "flummux")
  assert.ok(server.enabled)
  assert.equal(server.transport.command, "flummux")
  assert.deepEqual(server.transport.args, ["mcp"])
  assert.deepEqual(server.transport.env_vars, ["FLUMMUX", "FLUMMUX_PANE"])
'
