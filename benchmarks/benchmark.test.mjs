// node --test benchmarks/benchmark.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { onlyThisPlace } from './studio.mjs';
import { median, readLog, summarize, verdict } from './summarize.mjs';

const lines = (...events) => events.map((event) => JSON.stringify(event)).join('\n');
const init = { type: 'system', subtype: 'init', tools: ['a', 'b'], mcp_servers: [{ name: 'studio', status: 'connected' }] };

test('reads usage across every model and counts each tool call once', () => {
  const call = { type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'x' }] } };
  const log = readLog(lines(init, call, call,
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', is_error: true, content: 'no' }] } },
    { type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0.5, num_turns: 2, duration_ms: 2400, modelUsage: {
      main: { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4 }, side: { inputTokens: 10 },
    } }));
  assert.deepEqual(log.tokens, { input: 11, cacheWrite: 4, cacheRead: 3, output: 2 });
  assert.deepEqual([log.finished, log.toolCalls, log.failedCalls, log.costUsd, log.seconds], [true, 1, 1, 0.5, 2]);
});

test('the spending limit counts as a finished run, an error or a cut-off log does not', () => {
  assert.equal(readLog(lines(init, { type: 'result', subtype: 'error_max_budget_usd', is_error: true })).finished, true);
  assert.equal(readLog(lines(init, { type: 'result', subtype: 'success', is_error: true, result: 'usage limit' })).finished, false);
  assert.equal(readLog(lines(init)).finished, false);
});

test('the verdict follows the plan', () => {
  const at = (passed, cost) => ({ passed, cost });
  assert.match(verdict(at(18, 10), at(17, 1)), /loses/);
  assert.match(verdict(at(18, 10), at(18, 9)), /wins/);
  assert.match(verdict(at(18, 10), at(18, 9.5)), /Too close/);
  assert.match(verdict(at(18, 10), at(18, 10.5)), /Too close/);
  assert.match(verdict(at(18, 10), at(18, 12)), /20% more/);
});

test('totals use the middle run, and uneven sets are not compared', () => {
  assert.equal(median([9, 1, 2]), 2);
  const run = (server, repeat, costUsd) => ({ name: `t-${server}-${repeat}`, task: 't', kind: 'script', server, repeat, passed: true, costUsd, checks: [], toolCalls: 1 });
  const even = [1, 2, 3].flatMap((n) => [run('original', n, n === 3 ? 90 : 10), run('smart', n, 5)]);
  assert.match(summarize(even), /\*\*All:\*\* original 3\/3 at \$10\.000, smart-mcp 3\/3 at \$5\.000\. smart-mcp wins/);
  assert.match(summarize(even.slice(1)), /not enough matching runs/);
  assert.match(summarize(even.map((r, i) => (i ? r : { ...r, costUsd: null }))), /No verdict/);
});

test('a place ROTEX still lists after its window closed does not count as connected', () => {
  const now = 1_000_000;
  const openedAt = now - 60_000;
  const leftOver = { seen_secs_ago: 159 };
  const live = { seen_secs_ago: 5 };
  assert.equal(onlyThisPlace([], openedAt, now), false);
  assert.equal(onlyThisPlace([leftOver], openedAt, now), false);
  assert.equal(onlyThisPlace([live], openedAt, now), true);
  // With both listed, the agent would have to choose, so wait for the old one to go.
  assert.equal(onlyThisPlace([leftOver, live], openedAt, now), false);
});
