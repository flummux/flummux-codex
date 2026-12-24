# flummux-codex

Use [Flummux](https://github.com/flummux/flummux) panes from local Codex.
The plugin registers `flummux mcp`, adds a skill for working with terminals
and floating questions, and includes optional pane attention hooks.

## Install

Use a Codex CLI with plugin and hook support (tested with 0.180.0).
Put a build of Flummux with the default `mcp` feature on Codex's PATH.
The optional hooks also need Node.js 22 or newer. No npm install is needed.

From the root of this checkout, run

```sh
codex plugin marketplace add "$PWD"
codex plugin add flummux@flummux
codex mcp list
```

Keep this checkout in place as the local marketplace. Start a new Codex
session in a Flummux pane. Check `/mcp` for flummux. To enable attention
signals, review and trust the bundled hooks in `/hooks` and configure
Flummux as described below. Review them again after script changes.

Try these requests in Codex.

- “List my Flummux windows and panes without reading their contents.”
- “Run the project tests in a new Flummux split beside Codex. Keep focus here and report the exit status.”
- “Ask me which suite to run in a floating Flummux box.”

Flummux shows a floating box only when Codex's pane is out of view, even
if you explicitly request a box. If you can see the pane, Codex asks which
suite to run in the session and offers the same options.

Inside a pane, the bridge uses the server and pane named by `FLUMMUX`
and `FLUMMUX_PANE`. Outside Flummux, it may start the default server.
Use `flummux attach` to view a detached session on that server.

## Optional attention signals and questions

Flummux normally refuses highlights on a pane the agent didn't create
and denies floating questions. To enable both, merge only the permissions
you want into the existing Flummux config and reload the server's config.

```toml
[agents]
allow = ["pane.highlight", "client.prompt"]
```

These grants apply to **all agents on that server**. The first permits
highlighting any pane. The second lets an agent display a box that takes
keyboard input and returns your answer to the agent. Keep secrets out of
these boxes. For a confirmation before each question, put `client.prompt`
in `request` instead of `allow`.

- The Stop hook requests a 3-second pulse. Codex question tools request
  10 seconds before the dialog appears, including in headless runs.
- Permission requests are silent by default. Set
  `FLUMMUX_CODEX_PERMISSION_HIGHLIGHT=1` before launching Codex for a
  10-second pulse on both manual and automatically reviewed requests.
  Codex still handles approvals as usual. Setting `FLUMMUX_CODEX_HIGHLIGHT=0`
  disables all pulses even when permission highlights are enabled.
- Each hook uses a short-lived MCP connection and sends only a highlight
  request after initialization. It never answers an approval. Missing pane
  context, refusals and bridge failures are silent. A best-effort limit of
  five attempts per minute is shared across the plugin installation.
  Repeated Stop events in the same pane on the same server are ignored
  for three seconds. Questions bypass this cooldown and still count
  toward the shared limit.
- The plugin data directory stores timestamps and a hash of the server
  and pane for recent Stop events. Expired hashes are removed on the next
  successful reservation and can remain on disk while idle.
- Floating questions use the skill and Flummux's `prompt-user` and
  `await-prompt` tools. Ask Codex to use them explicitly. This doesn't
  mirror or dismiss Codex's native dialogs. When the pane is visible,
  Codex uses its own question tool if available or asks in chat. If
  Flummux is unavailable, Codex asks in chat.

## Troubleshooting and permissions

If the bridge is missing, check `codex mcp list` and `flummux mcp --help`
from the environment that launches Codex. Use `/mcp` for connection
diagnostics. If highlights are missing, check `/hooks`, Node on PATH,
the two Flummux environment variables, and the server log for
`codex-attention` and `pane.highlight`.

The bridge exposes Flummux's [MCP tools and agent policy](https://github.com/flummux/flummux/blob/main/docs/mcp.md).
Pane commands execute as your user on the Flummux host and may have access
outside Codex's shell sandbox. The Flummux agent policy governs MCP calls.
It does not govern direct shell access to the Flummux CLI. Enable the
plugin only where you trust this access.

## Development

From the repository root, run `node tests/watch.mjs` while editing.
It runs the quick tests immediately and after saves to plugin, marketplace,
test, workflow and top-level documentation files. Stop it with Ctrl+C.
For a single run, use `node --test tests/quick/*.test.mjs`.

The **Plugin tests** check runs the full suite on GitHub Actions. To run
it locally, use Node.js 22 or newer and the Codex CLI on your PATH.

```sh
node --test tests/quick/*.test.mjs tests/*.test.mjs
sh tests/install.sh
```

The quick tests check plugin metadata, hook matchers and pulse history.
The hook integration tests use a stand-in bridge, including for timeouts
and malformed replies. The install check uses a temporary `CODEX_HOME`
and verifies the installed files, MCP server and environment forwarding.
See the Codex guides for [plugin packaging](https://developers.openai.com/codex/plugins/build)
and [hook events](https://developers.openai.com/codex/hooks).
