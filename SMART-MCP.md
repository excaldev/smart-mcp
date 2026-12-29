# smart-mcp

Roblox Studio control for AI agents, built to run beside ROTEX. A fork of
[Chrrxs/robloxstudio-mcp](https://github.com/Chrrxs/robloxstudio-mcp) (MIT),
itself based on [boshyxd/robloxstudio-mcp](https://github.com/boshyxd/robloxstudio-mcp).

**Status:** offline tests pass, and so did the
[first live test](docs/smart-mcp-live-test.md) on a Baseplate. Not yet
benchmarked or timed on a large game.

## Who does what

| Job | Owner |
|---|---|
| Find, read and edit scripts; validation; library context | ROTEX |
| Instances, properties, `execute_luau`, playtests, runtime eval, logs, input, capture, profiling, Creator Store assets, uploads | smart-mcp |
| Developer products, game passes, experience settings | Neither; use the upstream edition |

Removed from the upstream tool set:

- **Owned by ROTEX:** `get_script_source`, `set_script_source`,
  `edit_script_lines`, `insert_script_lines`, `delete_script_lines`,
  `grep_scripts`, `find_and_replace_in_scripts`
- **Change live products or settings:** `manage_monetization`, `manage_experience`

Removed tools are neither listed nor callable, over stdio or HTTP. The server's
instructions and tool guide point to ROTEX instead.

**Script source guard.** Three remaining tools could write script source without
ROTEX validating it. smart-mcp now handles each one, over stdio and HTTP:

| Tool | What happens |
|---|---|
| `set_properties` | Refuses `Source` and `LinkedSource`. Nothing is written. |
| `import_rbxm` | The plugin loads the file detached and refuses it if it holds any script, at any depth. Nothing is imported. |
| `execute_luau` | Refuses code that plainly writes source (`.Source =`, `["Source"] =`, `UpdateSourceAsync`, `EditTextAsync`). Otherwise the plugin compares every script before and after the code runs, and the result names any that changed. |

**Known gap:** `execute_luau` runs arbitrary code, so its check is not a lock.

- Source written in a way the text check misses is reported, not prevented or undone.
- A write made after the code returns (`task.delay`, an event handler) is not reported.
- An edit by you or ROTEX during the call is reported as if the code made it.
- Scripts Roblox does not let the plugin read are skipped.
- Playtests are not compared, because their changes are discarded.

Two routes are not checked: `generate_model` output, and a `PackageLink` in an
imported file, which can bring in scripts when the package updates. Another MCP
server on the same port, such as the upstream edition, is not guarded either.

Creating, moving, renaming and deleting script instances is still allowed.

## Where the changes live

| Path | Purpose |
|---|---|
| `packages/core/src/tools/smart-profile.ts` | Every tool and guidance difference, and the server half of the source guard |
| `studio-plugin/src/modules/SourceWatch.ts`, `handlers/SourceGuardHandlers.ts` | Compare script source before and after `execute_luau` |
| `packages/core/src/__tests__/smart-profile.test.ts` | Checks the removed tools stay hidden and refused |
| `packages/core/src/__tests__/smart-source-guard.test.ts` | Checks the source guard, and that upstream requests are unchanged |
| `packages/smart-mcp/` | The server entry point |

The core gained three optional settings: `instructions`, `toolGuide` and
`createTools`. The plugin gained one endpoint and one request flag that only
smart-mcp uses. The upstream editions send the same requests as before, so they
can serve as the baseline.

Use the plugin built from this checkout. With upstream's own plugin,
`import_rbxm` fails and `execute_luau` results say source was not checked.

## Build and run

Needs Node.js 22 or later.

```sh
npm ci
npm ci --prefix studio-plugin
npm run build
npm run build:plugin:artifact
```

`build:plugin:artifact` only builds the Studio plugin. To install it, close
Studio and run `node packages/smart-mcp/dist/index.js --install-plugin`. That
replaces any installed robloxstudio-mcp plugin.

Client entry (use the full path to your checkout):

```json
{
  "mcpServers": {
    "smart-mcp": {
      "command": "node",
      "args": ["C:/path/to/smart-mcp/packages/smart-mcp/dist/index.js"]
    }
  }
}
```

Run Roblox's own Studio MCP or smart-mcp for a session, not both, so the agent
has one owner for each job. ROTEX uses its own plugin and port and stays enabled.

## Baseline for benchmarks

| Run | Server | ROTEX |
|---|---|---|
| Baseline | `packages/robloxstudio-mcp/dist/index.js` | off |
| smart-mcp | `packages/smart-mcp/dist/index.js` | on |

Run them one at a time. Both use port 58741, and a second server forwards to
whichever started first.

## Updating from upstream

```sh
git fetch upstream
git merge upstream/main
```

Keep the version in `packages/smart-mcp/package.json` equal to the core version:
the Studio plugin must match its server. Run the tests after each merge, and
check whether any new upstream tool overlaps with ROTEX.
