# smart-mcp: first live test

**Run on 2026-12-29: all 13 checks passed** (Studio 0.751, smart-mcp 3.7.0,
Windows). See [Results](#results). About 15 minutes. It checks that smart-mcp works in a real
Studio beside ROTEX, not how fast or how good it is.

## Needs your OK first

- [ ] Install the smart-mcp plugin into your Studio Plugins folder. It replaces
      an installed robloxstudio-mcp plugin and leaves other plugins alone.
- [ ] Open a throwaway place in Studio.

No Claude Desktop config change is needed: the session running the test starts
the server and calls it over local HTTP. Roblox's own Studio MCP can stay
enabled; just don't use it during the test. Leave `ROBLOSECURITY` and
`ROBLOX_OPEN_CLOUD_API_KEY` unset. Nothing here uploads.

## Set up

1. Close Studio. Note the files in `%LOCALAPPDATA%\Roblox\Plugins`.
2. Build and install:

   ```powershell
   npm run build
   ```
   ```powershell
   npm run build:plugin:artifact
   ```
   ```powershell
   node packages/smart-mcp/dist/index.js --install-plugin
   ```
3. Open Studio with a new **Baseplate**. Do not publish it. Turn on
   **Allow HTTP Requests** if the plugin asks. Close every other place.
4. Press Connect in the ROTEX plugin for this place.
5. Start the server on port 58741 and connect the smart-mcp plugin.

## Checks

| # | Do | Pass when |
|---|---|---|
| 1 | `get_connected_instances` | Exactly one Studio, role `edit`, the Baseplate. Plugin and server are both 3.7.0. |
| 2 | `studio_sessions` in ROTEX | The same place is connected to ROTEX. |
| 3 | `set_properties` on `game.Workspace.Baseplate`: `Transparency` 0.5, then read it back | It reads 0.5 and looks see-through in Studio. Ctrl+Z restores it. |
| 4 | ROTEX `edit_script` with `create`: Script `SmartTest` in ServerScriptService containing `print("smart-mcp v1")` | Applied, and visible in Studio. |
| 5 | ROTEX `read_script`, then `edit_script` to `print("smart-mcp v2")` | Applied with a new hash. |
| 6 | `solo_playtest` start, `get_runtime_logs`, then stop | The log shows `smart-mcp v2` once and never `v1`. Studio returns to edit mode. |
| 7 | `capture_screenshot` in edit mode | A clear picture of the Baseplate viewport. |

## Source guard checks

| # | Do | Pass when |
|---|---|---|
| 8 | `set_properties` with `Source` on `SmartTest` | Refused. ROTEX still reads v2. |
| 9 | `execute_luau` with `game.ServerScriptService.SmartTest.Source = "x"` | Refused. ROTEX still reads v2. |
| 10 | The same write spelled `["Sou" .. "rce"]` | It runs, and the result names `SmartTest` as edited. Put v2 back with ROTEX. |
| 11 | `execute_luau` with `return 1` | No warning. Note how long it took. |
| 12 | `export_rbxm` of `SmartTest` to a temp file, then `import_rbxm` of it | Refused. No second `SmartTest`. |
| 13 | `export_rbxm` and `import_rbxm` of the Baseplate part | Imported. |

Check 11 is small on a Baseplate. The before-and-after comparison reads every
script, so time it again on a copy of a large game before relying on it there.

## Clean up

1. Stop the server and close Studio without saving.
2. To remove the plugin, delete `MCPPlugin.rbxmx` from the Plugins folder.

Stop at the first failure and keep the Output window text and server log.

## Results

2026-12-29, one unpublished Baseplate, ROTEX connected to the same place.
All 13 checks passed. Undo in check 3 was run through `ChangeHistoryService`,
not by pressing Ctrl+Z.

- **First launch timed out.** Studio took about 100 seconds to open the place,
  so `manage_instance` launch with a 100 second limit gave up and closed it. The
  second launch connected within 30 seconds. Allow several minutes for a first
  launch, with `wait_for_connection: false`.
- **ROTEX lags after a create.** `read_script` and `edit_script` failed straight
  after `edit_script` created the first script in an empty service. The next
  try, about 10 seconds later, worked. This is in ROTEX, not smart-mcp.
- **`execute_luau` took about 0.1 seconds** with the source comparison on. A
  Baseplate has almost no scripts, so large games are still untimed.
- Use `C:/...` paths for `export_rbxm`. A Git Bash path such as `/c/Users/...`
  creates a `C:\c` folder.

### Built-in script tools

2026-12-31, a new unpublished Baseplate, Studio 0.751. Every script call went
through smart-mcp; ROTEX's own MCP server was not used.

| Check | Result |
|---|---|
| `edit_script` creates a ModuleScript and a Script that requires it | Passed |
| `list_scripts`, `search_scripts` (`greet\|nothing`), `read_script` | Passed |
| `edit_script` changes the Script | Passed; Studio holds the new source |
| Edit with an old hash | Refused with `conflict` |
| Edit that calls a method Roblox does not have, and one that does not parse | Both refused by validation, with the line and a fix |
| `validate_code`, `call_sites`, `dependency_map` | Passed |
| `execute_luau` writes source, then only mentions a source write | Refused, then ran |
| Playtest | Logged the edited script's output once |

- The first playtest start took longer than the test script allowed for, and the
  script stopped it early. A clean second start took 13 seconds and passed. When
  `solo_playtest` returns `pending`, wait with `get_request_status`.
- A new script could be read about 5 seconds after it was created.
- Studio updated itself on the first launch, which ended that launch.
- `studio_connect` was not tested; it needs two places open.
