// node benchmarks/run.mjs plan            Show the runs. Starts nothing.
// node benchmarks/run.mjs verify [task]   Prove each check fails untouched and passes when solved. No AI.
// node benchmarks/run.mjs pilot --yes     4 runs. Uses your Claude allowance.
// node benchmarks/run.mjs full --yes      36 runs. Uses your Claude allowance.
// Finished runs are skipped, so an interrupted set can be started again.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { buildPlace, listScripts } from './build-place.mjs';
import { SOLUTIONS } from './solutions.mjs';
import { REPO, SERVERS, Studio, onlyThisPlace } from './studio.mjs';
import { readLog } from './summarize.mjs';
import { TASKS } from './tasks.mjs';

// Fixed for every run. Changing any of these means starting the set again.
const SETTINGS = { model: 'claude-sonnet-5-6', effort: 'medium', maxBudgetUsd: 3, timeLimitMinutes: 20 };
// Listed for the agent like every other tool, but calls are refused.
const REFUSED = new Set(['manage_instance', 'manage_monetization', 'manage_experience', 'upload_asset', 'generate_model', 'insert_asset']);
const LOCAL = join(REPO, 'benchmarks/local');

const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
const log = (text) => console.log(`  ${text}`);

export function planRuns(set) {
  const repeats = set === 'full' ? [1, 2, 3] : [1];
  const tasks = set === 'full' ? Object.keys(TASKS) : ['double-charge', 'obby'];
  return repeats.flatMap((repeat) => tasks.flatMap((task, index) => {
    const servers = Object.keys(SERVERS);
    if ((repeat + index) % 2) servers.reverse(); // Neither server always goes first.
    return servers.map((server) => ({ task, server, repeat, name: `${task}-${server}-${repeat}` }));
  }));
}

const COULD_NOT_RUN = 'the check could run';

async function check(studio, task) {
  await studio.stopPlaying(); // The agent may have left a playtest running.
  try {
    return await TASKS[task].check(studio);
  } catch (error) {
    return [{ name: COULD_NOT_RUN, ok: false, detail: error.message }];
  }
}

async function connectRotex(studio) {
  let asked = false;
  let last;
  let scripts = 0;
  for (const deadline = Date.now() + 4 * 3_600_000; Date.now() < deadline; await delay(3000)) {
    const found = await studio.call('studio_sessions').catch((error) => ({ error: error.message }));
    last = found.error ?? found.next;
    const sessions = found.sessions ?? [];
    if (onlyThisPlace(sessions, studio.openedAt)) {
      // ROTEX reads the scripts in one by one. Start only when all are there and the count has settled.
      const { total = 0 } = await studio.call('list_scripts').catch(() => ({}));
      if (total >= listScripts().length && total === scripts) return;
      scripts = total;
      last = `${total} scripts read`;
    } else if (!asked && !sessions.some((session) => onlyThisPlace([session], studio.openedAt))) {
      console.log('  >> Press Connect in the ROTEX plugin for this place.');
      asked = true;
    }
  }
  throw new Error(`ROTEX was not ready within 4 hours. It last said: ${last}`);
}

function runAgent({ server, prompt, tools, logFile, agent }) {
  const folder = mkdtempSync(join(tmpdir(), 'bench-agent-')); // Empty, so no project files or notes are picked up.
  const config = join(folder, 'mcp.json');
  writeFileSync(config, JSON.stringify({ mcpServers: { studio: { command: process.execPath, args: [SERVERS[server]] } } }));
  const args = [
    '-p', '--output-format', 'stream-json', '--verbose',
    '--model', SETTINGS.model, '--effort', SETTINGS.effort, '--max-budget-usd', String(SETTINGS.maxBudgetUsd),
    '--restricted', '--strict-mcp-config', '--mcp-config', config,
    '--tools', 'ToolSearch', '--allowedTools', tools.filter((name) => !REFUSED.has(name)).map((name) => `mcp__studio__${name}`).join(','),
    '--permission-prompts', 'none', '--disable-slash-commands', '--no-chrome', '--no-session-persistence',
  ];
  // Settings from a surrounding Claude session, and Roblox credentials, must not reach the run.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(CLAUDE|ANTHROPIC|AI_AGENT|ROBLO)/i.test(key)));
  const [command, before] = agent ? [process.execPath, [resolve(agent)]] : ['claude', []];
  return new Promise((done, fail) => {
    const child = spawn(command, [...before, ...args], { cwd: folder, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const output = [];
    let errors = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, SETTINGS.timeLimitMinutes * 60_000);
    child.stdout.on('data', (chunk) => output.push(chunk));
    child.stderr.on('data', (chunk) => { errors += chunk; });
    child.on('error', (error) => { clearTimeout(timer); fail(error); });
    child.on('close', () => {
      clearTimeout(timer);
      const text = Buffer.concat(output).toString('utf8');
      writeFileSync(logFile, text);
      try { rmSync(folder, { recursive: true, force: true }); } catch { /* Windows may hold it a moment longer. */ }
      done({ text, errors, timedOut });
    });
    child.stdin.end(prompt);
  });
}

async function runOne(run, folder, agent) {
  mkdirSync(folder, { recursive: true });
  const studio = await Studio.open(run.server, buildPlace(join(folder, 'place.rbxlx')), log);
  try {
    if (run.server === 'smart' && !agent) await connectRotex(studio);
    const tools = (await studio.client.listTools()).tools.map((tool) => tool.name);
    log('agent working');
    const { text, errors, timedOut } = await runAgent({ ...run, prompt: TASKS[run.task].prompt, tools, logFile: join(folder, 'log.jsonl'), agent });
    const usage = readLog(text);
    // A run that never got going says nothing about the server, so it stops the set and is not counted.
    if (!timedOut && !usage.finished) throw new Error(`The agent did not finish (${usage.ending ?? 'no result'}): ${errors.slice(-500)}`);
    if (usage.serverStatus !== 'connected') throw new Error(`The agent could not reach the MCP server (${usage.serverStatus}).`);
    // Losing ROTEX part-way is a fault in the set-up, so the run is not counted.
    if (text.includes('the ROTEX plugin is not connected')) throw new Error('ROTEX lost its connection during the run.');
    log('checking');
    const checks = await check(studio, run.task);
    const passed = !timedOut && usage.ending === 'success' && checks.every((item) => item.ok);
    const result = { ...run, kind: TASKS[run.task].kind, passed, ending: timedOut ? 'time limit' : usage.ending, ...usage, checks, settings: SETTINGS, commit: git('rev-parse', 'HEAD') };
    writeFileSync(join(folder, 'result.json'), JSON.stringify(result, null, 2));
    log(`${passed ? 'PASS' : 'FAIL'}  $${usage.costUsd ?? '?'}  ${usage.toolCalls} tool calls`);
  } finally {
    await studio.close();
  }
}

async function runSet(set, { agent }) {
  if (git('status', '--porcelain')) throw new Error('Commit your changes first, so every run is tied to one version of the code.');
  const folder = join(LOCAL, agent ? `test-${set}` : set);
  const stamp = { commit: git('rev-parse', 'HEAD'), ...SETTINGS };
  const stampFile = join(folder, 'set.json');
  mkdirSync(folder, { recursive: true });
  if (!existsSync(stampFile)) writeFileSync(stampFile, JSON.stringify(stamp, null, 2));
  else if (JSON.stringify(JSON.parse(readFileSync(stampFile, 'utf8'))) !== JSON.stringify(stamp)) {
    throw new Error(`${folder} was started with other code or settings. Move it away to start again.`);
  }
  const runs = planRuns(set);
  for (const [index, run] of runs.entries()) {
    const runFolder = join(folder, run.name);
    if (existsSync(join(runFolder, 'result.json'))) continue;
    console.log(`[${index + 1}/${runs.length}] ${run.name}`);
    await runOne(run, runFolder, agent);
  }
  console.log(`Done. Summary: node benchmarks/summarize.mjs ${folder}`);
}

async function verify(only) {
  const tasks = Object.keys(TASKS).filter((task) => !only || task === only);
  const studio = await Studio.open('original', buildPlace(join(LOCAL, 'verify/place.rbxlx')), log);
  let bad = 0;
  const report = (task, stage, checks, want) => {
    const passed = checks.every((item) => item.ok);
    // A check that crashed proves nothing, even where a fail is wanted.
    const right = passed === want && !checks.some((item) => item.name === COULD_NOT_RUN);
    if (!right) bad++;
    console.log(`${right ? 'ok ' : 'BAD'} ${task}, ${stage}: ${passed ? 'passes' : `fails on ${checks.filter((item) => !item.ok).map((item) => `"${item.name}"`).join(', ')}`}`);
    if (!right) console.log(JSON.stringify(checks.filter((item) => !item.ok), null, 1));
  };
  try {
    for (const task of tasks) {
      report(task, 'untouched', await check(studio, task), false);
      await studio.edit(SOLUTIONS[task]);
      report(task, 'solved', await check(studio, task), true);
    }
  } finally {
    await studio.close();
  }
  if (bad) process.exitCode = 1;
}

const [command = 'plan', ...rest] = process.argv.slice(2);
const option = (name) => { const i = rest.indexOf(name); return i < 0 ? undefined : rest[i + 1]; };
if (command === 'plan') {
  for (const set of ['pilot', 'full']) console.log(`${set}: ${planRuns(set).length} runs\n${planRuns(set).map((run) => `  ${run.name}`).join('\n')}`);
} else if (command === 'verify') {
  await verify(rest[0]);
} else if (command === 'pilot' || command === 'full') {
  const agent = option('--agent');
  if (!agent && !rest.includes('--yes')) throw new Error('This uses your Claude allowance and takes over Studio. Add --yes to start.');
  await runSet(command, { agent });
} else {
  throw new Error(`Unknown command ${command}. Use plan, verify, pilot or full.`);
}
