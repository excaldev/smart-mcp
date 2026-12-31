# smart-mcp: benchmark plan

**Status: built, and the pilot is done. The 36 counted runs have not started.** How to use it: [benchmarks/README.md](../benchmarks/README.md).

## Question

For the same Roblox Studio work, does smart-mcp use fewer tokens than the
original robloxstudio-mcp, without getting less of it right?

Startup size is already estimated (about 10,400 tokens against 11,700). It says
nothing about real tasks, where script reads, retries and tool results add up.

## What is compared

| Name | Server | ROTEX plugin |
|---|---|---|
| Original | `packages/robloxstudio-mcp/dist/index.js` | not connected |
| smart-mcp | `packages/smart-mcp/dist/index.js` | connected |

Both come from the same commit and use the same Studio plugin, so only the tools
and guidance differ. ROTEX's own MCP server stays off for both.

**Later, if wanted:** Roblox's built-in Studio MCP. It needs its own setup and
would add half as many runs again, so it waits until the first result is in.

## Test place

A made-up local place, built by a script in this repository. Never a real game
and never published.

- 40 scripts across the usual services, including one of about 1,400
  lines, so finding and reading code costs something.
- Shared modules used from several scripts, a shop, a round system and some UI.
- Known bugs placed on purpose for the tasks.

Every run opens a fresh copy and closes it without saving.

## Tasks

| # | Task | Kind | Passes when |
|---|---|---|---|
| 1 | "Players sometimes get charged twice in the shop. Fix it." | Script | One purchase takes the price once, and a second purchase still works |
| 2 | Rename a shared module's function everywhere it is used | Script | No old name left, and a playtest has no errors |
| 3 | Add a daily reward using the existing data and remote modules | Script | The reward is given once per day and refused the second time |
| 4 | Lay out a small obby from given sizes and positions | Studio only | Parts, sizes and positions match |
| 5 | Build a settings menu to a given description | Studio only | The named UI exists with the right properties |
| 6 | "The round never ends. Find out why and fix it." | Mixed | A playtest reaches the end of a round |

Tasks 4 and 5 use no script tools. They are there so the set does not simply
favour smart-mcp. Prompts never name a tool or a server.

A fixed script decides pass or fail after the agent stops. The agent does not
see those checks, and no AI judges the result.

## How a run works

1. Open a fresh copy of the place. For smart-mcp, connect ROTEX to it.
2. Start Claude Code without a chat window (`claude -p`), with one server only.
3. Give it the task and let it finish or hit the limit.
4. Run the pass/fail check, save the log, stop the server, close the place.

Kept the same in every run:

- One fixed model, `claude-sonnet-5-6`, at one effort level.
- `--strict-mcp-config` and `--restricted`, so personal settings and other MCP
  servers do not leak in, and no built-in file or shell tools.
- Both servers are registered under the same name, `studio`.
- The same spending limit per run (`--max-budget-usd`). Reaching it is a fail.
- The order alternates between servers, so neither always goes first.

Only one Studio place and one server run at a time, because both servers use
port 58741.

## What is recorded

| Measure | Why |
|---|---|
| Pass or fail | Saving tokens on broken work is worthless |
| Tokens: new input, cache write, cache read, output | Kept apart because they are priced differently |
| Cost reported by Claude Code | One number that weighs those four fairly |
| Tool calls, failed calls and size of tool results | Shows where a difference comes from |
| Time taken | Reported, but Studio start-up is left out |

## Size

6 tasks x 2 servers x 3 repeats = **36 runs**, after a pilot of **4 runs**
(tasks 1 and 4, once on each server).

The pilot must settle these before the other runs are worth paying for:

- Usage per run, which gives a real estimate for the 36.
- Whether Claude Code loads MCP tools up front or on demand. On demand would
  shrink the startup difference. Use the normal behaviour and report which it is.
- Whether ROTEX needs Connect pressed for every fresh copy. If so, someone has
  to be there for all 18 smart-mcp runs.
- That each task can be passed, and that its check fails on the untouched place.

Pilot runs are not counted in the result.

### Pilot results (2026-12-31)

Not counted. One run each, so the costs are not a comparison.

| Task | Server | Passed | Cost | Tool calls | Result size (chars) | Seconds |
|---|---|---|---|---|---|---|
| 1, double charge | original | yes | $0.183 | 21 | 45,701 | 85 |
| 1, double charge | smart-mcp | yes | $0.170 | 24 | 31,246 | 199 |
| 4, obby | original | yes | $0.027 | 2 | 1,212 | 8 |
| 4, obby | smart-mcp | yes | $0.028 | 2 | 1,216 | 9 |

- **Usage:** $0.41 in total.
- **Tool loading:** Claude Code loaded tools on demand. The first request was
  about 5,000 tokens for both servers, so the startup saving mostly disappears.
- **ROTEX:** needs Connect for every fresh copy. The places are unpublished, and
  ROTEX does not remember those.
- **Slow playtests:** starting and stopping the playtest timed out in the
  smart-mcp run, and stopping it timed out in the original's. The agents spent
  extra calls waiting. Both servers use the same playtest tool, so this is noise.
  Do the counted runs with other heavy programs closed.

### Discarded first attempt (2026-12-31)

The counted set was stopped after 5 of 36 runs ($0.77), and none of them count.
The runner had two faults, and both hurt only smart-mcp:

- ROTEX lists a place for about 3 minutes after its window closes. The runner
  took that for a connection, so run 5 (task 3, smart-mcp) could not edit and
  failed.
- The agent could start before ROTEX had read every script. In runs 1 and 4 the
  first search covered about 10 of 41 scripts.

The other four runs passed. The runner now needs a place seen since the window
opened, with every script read, and does not count a run that loses ROTEX.

This also shows a real weakness: right after Connect, the script tools give
partial results without saying so.

## Reading the result

- Compare the middle (median) run for each task, and show all runs, not only
  the middle one.
- **smart-mcp wins** if it passes at least as many runs and costs at least 10%
  less overall.
- **Too close to call** if the cost difference is under 10%.
- **smart-mcp loses** if it passes fewer runs, whatever it saves.
- Report script and Studio-only tasks separately as well as together.

Three repeats can show a large difference, not a small one. The result also
holds only for this model, client and place.

These rules are fixed before the first counted run. A task changed after that
is run again on both servers.

## Safety

- Local place only: not published, no uploads, no real game.
- `ROBLOSECURITY` and `ROBLOX_OPEN_CLOUD_API_KEY` stay unset.
- Tools that upload, generate assets or change live products are not approved
  for the agent. They stay listed, so startup size is unaffected, but calls are
  refused.
- Logs stay out of git. Only the summary table is committed.

## Order of work

1. Build the test place and the pass/fail checks.
2. Build the runner and the summary script, in `benchmarks/`.
3. Run the 4-run pilot. **Stop and report usage.**
4. Run the 36 counted runs, only after a separate go-ahead.
5. Write up the result in `docs/`, including any task where smart-mcp did worse.

## Needs approval

- [x] Building steps 1 and 2.
- [x] The pilot: it uses the Claude plan's allowance and takes over Studio while
      it runs.
- [ ] The 36 runs, once the pilot shows what they use.
