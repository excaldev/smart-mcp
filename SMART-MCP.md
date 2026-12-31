# smart-mcp

Roblox Studio control for AI agents, with ROTEX's script tools built in. A fork of
[Chrrxs/robloxstudio-mcp](https://github.com/Chrrxs/robloxstudio-mcp) (MIT),
itself based on [boshyxd/robloxstudio-mcp](https://github.com/boshyxd/robloxstudio-mcp).

**Status:** offline tests pass, and so did
[live tests](docs/smart-mcp-live-test.md) of the Studio and script tools on a
Baseplate. Benchmarked on a small made-up game, not on a large one.

## What it does

| Job | Tools |
|---|---|
| Find, read, edit and validate scripts; call sites; dependencies | The script tools below, through ROTEX |
| Instances, properties, `execute_luau`, playtests, runtime eval, logs, input, capture, profiling, Creator Store assets, uploads | Upstream's tools |
| Developer products, game passes, experience settings | None; use the upstream edition |

**Script tools:** `list_scripts`, `search_scripts`, `read_script`, `edit_script`,
`validate_code`, `call_sites`, `dependency_map`, `studio_sessions`,
`studio_connect`.

smart-mcp passes each call to the ROTEX installed on the same computer. ROTEX is
a separate program and none of its code is in this repository. That means:

- ROTEX must be installed. smart-mcp looks for `ROTEX_BIN`, then
  `%LOCALAPPDATA%\ROTEX\rotex.exe`, then `rotex` on `PATH`, and starts it on the
  first script call. Without ROTEX, every other tool still works.
- Press Connect in the ROTEX plugin for the place, as well as connecting the
  smart-mcp plugin. With several places open, make sure both use the same one.
- ROTEX's own MCP server is unchanged and still has its library and component
  tools. Turn it off in the client for sessions that only need smart-mcp, or the
  agent pays for the script tools twice.

Removed from the upstream tool set:

- **Replaced by the script tools:** `get_script_source`, `set_script_source`,
  `edit_script_lines`, `insert_script_lines`, `delete_script_lines`,
  `grep_scripts`, `find_and_replace_in_scripts`
- **Change live products or settings:** `manage_monetization`, `manage_experience`

Removed tools are neither listed nor callable, over stdio or HTTP.

**Shorter results.** smart-mcp trims what ROTEX returns, to cost less per call:

- `list_scripts` groups scripts by parent and class. On the 41-script benchmark
  place that is 1,463 characters instead of 4,182.
- Script hashes are 12 characters instead of 64. smart-mcp keeps the full one and
  sends that to ROTEX, so the check for a changed script is as strict as before.

**Script source guard.** Three upstream tools could write script source without
`edit_script` validating it. smart-mcp now handles each one, over stdio and HTTP:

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

## Compared with Roblox's own Studio MCP

From both tool lists on 2026-12-31. Neither column was tested against the other.

| Only Roblox's has a tool for | Only smart-mcp has a tool for |
|---|---|
| Saving the open place | Validating a script before it is written |
| Generating textures, materials, animations, scenes, procedural models and avatars; rigging and splitting models | Call sites and module dependencies |
| Seeing, clicking and typing in plugin windows | Playtests with several clients |
| Searching your own and your group's assets | Breakpoints, script and frame profilers, memory breakdown |
| Any Open Cloud request | Simulated lag and packet loss |
| Walking the character to a point | Screenshots across several device sizes in one call |
| A screenshot from a chosen camera position | Exporting and importing `.rbxm` files |
| Creator guides and current best practices | Launching and closing Studio, and older place versions |

`execute_luau` can do some of these without a tool of their own, on both sides.

## Where the changes live

| Path | Purpose |
|---|---|
| `packages/core/src/tools/smart-profile.ts` | Tool and guidance differences, and the server half of the source guard |
| `packages/core/src/tools/rotex-link.ts` | The script tools and the connection to ROTEX |
| `studio-plugin/src/modules/SourceWatch.ts`, `handlers/SourceGuardHandlers.ts` | Compare script source before and after `execute_luau` |
| `packages/core/src/__tests__/smart-profile.test.ts` | Checks the removed tools stay hidden and refused |
| `packages/core/src/__tests__/smart-source-guard.test.ts` | Checks the source guard, and that upstream requests are unchanged |
| `packages/smart-mcp/` | The server entry point |

The core gained four optional settings: `instructions`, `toolGuide`,
`createTools` and `toolHandlers`. The plugin gained one endpoint and one request flag that only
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
has one owner for each job.

## Baseline for benchmarks

Done, and too close to call: smart-mcp cost 9.2% less with every run passing. See the
[results](docs/smart-mcp-benchmark-results.md) and the [plan](docs/smart-mcp-benchmark-plan.md).

| Run | Server | ROTEX plugin |
|---|---|---|
| Baseline | `packages/robloxstudio-mcp/dist/index.js` | not connected |
| smart-mcp | `packages/smart-mcp/dist/index.js` | connected |

Keep ROTEX's own MCP server off in the client for both runs.

Run them one at a time. Both use port 58741, and a second server forwards to
whichever started first.

## Updating from upstream

```sh
git fetch upstream
git merge upstream/main
```

Keep the version in `packages/smart-mcp/package.json` equal to the core version:
the Studio plugin must match its server. Run the tests after each merge, and
check whether any new upstream tool overlaps with the script tools.
