# smart-mcp

Roblox Studio control for AI agents, built to run beside ROTEX. A fork of
[Chrrxs/robloxstudio-mcp](https://github.com/Chrrxs/robloxstudio-mcp) (MIT),
itself based on [boshyxd/robloxstudio-mcp](https://github.com/boshyxd/robloxstudio-mcp).

**Status:** repository set up. Not yet benchmarked, and not yet tried in a live
Studio session.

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

**Known gap:** `execute_luau`, `set_properties` and `import_rbxm` can still
change script source without ROTEX validating it. Agents are told not to;
nothing enforces it.

## Where the changes live

| Path | Purpose |
|---|---|
| `packages/core/src/tools/smart-profile.ts` | Every tool and guidance difference |
| `packages/core/src/__tests__/smart-profile.test.ts` | Checks the removed tools stay hidden and refused |
| `packages/smart-mcp/` | The server entry point |

The core only gained two optional settings, `instructions` and `toolGuide`. The
upstream editions still build from this repository unchanged, so they can serve
as the baseline.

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
