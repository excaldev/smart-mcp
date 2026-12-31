// Takes Claude's place to test the runner without using any allowance:
//   node benchmarks/run.mjs pilot --agent benchmarks/stand-in-agent.mjs
// It applies the known answer through the same MCP server and prints made-up usage.
import { readFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { SOLUTIONS } from './solutions.mjs';
import { TASKS } from './tasks.mjs';

const print = (event) => console.log(JSON.stringify(event));
const prompt = await text(process.stdin);
const task = Object.keys(TASKS).find((name) => TASKS[name].prompt === prompt);
const { studio } = JSON.parse(readFileSync(process.argv[process.argv.indexOf('--mcp-config') + 1], 'utf8')).mcpServers;
const client = new Client({ name: 'stand-in', version: '1' });
await client.connect(new StdioClientTransport({ ...studio, stderr: 'ignore' }));
print({ type: 'system', subtype: 'init', tools: (await client.listTools()).tools.map((tool) => tool.name), mcp_servers: [{ name: 'studio', status: 'connected' }] });
print({ type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'mcp__studio__execute_luau' }] } });
const result = await client.callTool({ name: 'execute_luau', arguments: { code: SOLUTIONS[task] } });
print({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', is_error: result.isError, content: result.content }] } });
await client.close();
print({ type: 'result', subtype: 'success', is_error: false, num_turns: 2, duration_ms: 1000, total_cost_usd: 0.01, modelUsage: { fake: { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4 } } });
