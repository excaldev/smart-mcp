# smart-mcp benchmark

Compares the original robloxstudio-mcp with smart-mcp on the same six Studio
tasks. The rules are in the [benchmark plan](../docs/smart-mcp-benchmark-plan.md).

## Before you start

- `npm run build`, and the Studio plugin built from this checkout is installed.
- Close every place in Studio. Runs need port 58741 to themselves.
- For smart-mcp runs, ROTEX is running, and you press Connect in its plugin when
  asked.
- `claude` works in a terminal and is signed in.

## Commands

| Command | What it does | Uses Claude |
|---|---|---|
| `node benchmarks/run.mjs plan` | Lists the runs | No |
| `node benchmarks/run.mjs verify` | Shows that each check fails on the untouched place and passes once solved | No |
| `node benchmarks/run.mjs pilot --yes` | 4 runs, not counted in the result | **Yes** |
| `node benchmarks/run.mjs full --yes` | 36 runs | **Yes** |
| `node benchmarks/summarize.mjs benchmarks/local/full` | Prints the result | No |
| `node --test benchmarks/benchmark.test.mjs` | Tests the scoring and the ROTEX check | No |

An interrupted set carries on where it stopped. It refuses to continue if the
code or settings changed, because those runs could not be compared.

A run that ends in a connection, sign-in or usage-limit error stops the set and
is not counted. Reaching the spending or time limit counts as a fail.

## Files

| File | Purpose |
|---|---|
| `place/`, `build-place.mjs` | The made-up game: 40 scripts, two planted bugs |
| `tasks.mjs` | What the agent is asked, and the checks |
| `solutions.mjs` | A known answer per task, used only to test the checks |
| `studio.mjs` | Opens a place through one server and runs Luau in it |
| `run.mjs` | Runs the sets, with fixed model, effort and limits |
| `summarize.mjs` | Reads the logs and applies the rules |
| `stand-in-agent.mjs` | Replaces Claude to test the runner for free |
| `local/` | Places, logs and results. Not in git. |
