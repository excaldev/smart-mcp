// node benchmarks/summarize.mjs <folder>   Prints the results of a set as Markdown.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Reads what Claude Code printed with --output-format stream-json. */
export function readLog(text) {
  const events = text.split('\n').filter((line) => line.trim().startsWith('{')).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
  const start = events.find((event) => event.type === 'system' && event.subtype === 'init');
  const end = events.findLast((event) => event.type === 'result');
  const blocks = (type) => events.filter((event) => event.type === type).flatMap((event) => Array.isArray(event.message?.content) ? event.message.content : []);
  const calls = new Map(blocks('assistant').filter((block) => block.type === 'tool_use').map((block) => [block.id, block.name]));
  const results = blocks('user').filter((block) => block.type === 'tool_result');
  const models = Object.values(end?.modelUsage ?? {});
  const sum = (key) => models.reduce((total, model) => total + (model[key] ?? 0), 0);
  const byTool = {};
  for (const name of calls.values()) byTool[name] = (byTool[name] ?? 0) + 1;
  return {
    // Hitting the spending limit is a real outcome. Other errors, such as a lost connection, are not.
    finished: Boolean(end) && (end.subtype === 'error_max_budget_usd' || (end.subtype === 'success' && !end.is_error)),
    ending: end?.subtype === 'success' && end.is_error ? `error: ${String(end.result).slice(0, 200)}` : end?.subtype,
    serverStatus: start?.mcp_servers?.find((server) => server.name === 'studio')?.status,
    toolsAtStart: start?.tools?.length,
    costUsd: end?.total_cost_usd ?? null,
    tokens: end ? {
      input: sum('inputTokens'), cacheWrite: sum('cacheCreationInputTokens'),
      cacheRead: sum('cacheReadInputTokens'), output: sum('outputTokens'),
    } : null,
    turns: end?.num_turns ?? null,
    seconds: end ? Math.round(end.duration_ms / 1000) : null,
    toolCalls: calls.size,
    failedCalls: results.filter((block) => block.is_error).length,
    resultChars: results.reduce((total, block) => total + JSON.stringify(block.content ?? '').length, 0),
    byTool,
  };
}

export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The rules fixed in docs/smart-mcp-benchmark-plan.md. */
export function verdict(original, smart) {
  if (smart.passed < original.passed) return 'smart-mcp loses: it passes fewer runs.';
  // Rounded, so exactly 10% is not lost to floating-point error.
  const saving = Math.round((1 - smart.cost / original.cost) * 1e6) / 1e6;
  if (saving >= 0.1) return `smart-mcp wins: it passes at least as many runs and costs ${Math.round(saving * 100)}% less.`;
  if (saving > -0.1) return 'Too close to call: the cost difference is under 10%.';
  return `smart-mcp costs ${Math.round(-saving * 100)}% more.`;
}

export function summarize(results) {
  const missing = results.filter((run) => run.costUsd === null);
  const tasks = [...new Set(results.map((run) => run.task))];
  const of = (server, task) => results.filter((run) => run.server === server && run.task === task);
  // The total is the sum of each task's middle run, so every task counts once.
  const totals = (server, chosen) => ({
    passed: chosen.reduce((sum, task) => sum + of(server, task).filter((run) => run.passed).length, 0),
    runs: chosen.reduce((sum, task) => sum + of(server, task).length, 0),
    cost: chosen.reduce((sum, task) => sum + median(of(server, task).map((run) => run.costUsd ?? 0)), 0),
  });
  const allTokens = (run) => run.tokens ? Object.values(run.tokens).reduce((a, b) => a + b, 0) : 0;
  const lines = ['## Middle run for each task', '', '| Task | Server | Passed | Cost | Tokens | Tool calls | Failed calls | Seconds |', '|---|---|---|---|---|---|---|---|'];
  for (const task of tasks) for (const server of ['original', 'smart']) {
    const runs = of(server, task);
    if (!runs.length) continue;
    const mid = (pick) => median(runs.map((run) => pick(run) ?? 0));
    lines.push(`| ${task} | ${server} | ${runs.filter((run) => run.passed).length}/${runs.length} | $${mid((r) => r.costUsd).toFixed(3)} | ${Math.round(mid(allTokens)).toLocaleString('en-US')} | ${mid((r) => r.toolCalls)} | ${mid((r) => r.failedCalls)} | ${mid((r) => r.seconds)} |`);
  }
  lines.push('', '## Result', '');
  const groups = { All: tasks, Script: tasks.filter((task) => results.find((run) => run.task === task).kind === 'script'), 'Studio only': tasks.filter((task) => results.find((run) => run.task === task).kind === 'studio') };
  for (const [name, chosen] of Object.entries(groups)) {
    // Only compare tasks that both servers have run the same number of times.
    if (!chosen.length || chosen.some((task) => of('original', task).length !== of('smart', task).length)) { lines.push(`- **${name}:** not enough matching runs to compare.`); continue; }
    const [a, b] = [totals('original', chosen), totals('smart', chosen)];
    lines.push(`- **${name}:** original ${a.passed}/${a.runs} at $${a.cost.toFixed(3)}, smart-mcp ${b.passed}/${b.runs} at $${b.cost.toFixed(3)}. ${missing.length ? 'No verdict: some runs have no cost.' : verdict(a, b)}`);
  }
  if (missing.length) lines.push('', `**No cost recorded** (stopped at the time limit): ${missing.map((run) => run.name).join(', ')}`);
  lines.push('', '## Every run', '', '| Run | Passed | Cost | New input | Cache write | Cache read | Output | Tool calls | Result size (chars) | Tools at start | Ended |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const run of results) {
    const t = run.tokens ?? {};
    lines.push(`| ${run.name} | ${run.passed ? 'yes' : 'no'} | ${run.costUsd === null ? '?' : `$${run.costUsd.toFixed(3)}`} | ${t.input ?? '?'} | ${t.cacheWrite ?? '?'} | ${t.cacheRead ?? '?'} | ${t.output ?? '?'} | ${run.toolCalls} | ${run.resultChars} | ${run.toolsAtStart} | ${run.ending} |`);
  }
  const failed = results.filter((run) => !run.passed);
  if (failed.length) lines.push('', '## Why runs failed', '', ...failed.map((run) => `- ${run.name}: ${run.checks.filter((item) => !item.ok).map((item) => item.name).join('; ') || run.ending}`));
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2];
  if (!folder) throw new Error('Give the folder of a set, such as benchmarks/local/full.');
  const results = readdirSync(folder).map((name) => join(folder, name, 'result.json')).filter(existsSync).map((file) => JSON.parse(readFileSync(file, 'utf8')));
  if (!results.length) throw new Error(`No finished runs in ${folder}.`);
  console.log(summarize(results));
}
