import { afterEach, describe, expect, jest, test } from '@jest/globals';
import request from 'supertest';
import { BridgeService } from '../bridge-service.js';
import { createHttpServer } from '../http-server.js';
import { RotexLink, rotexCommand } from '../tools/rotex-link.js';
import { SMART_TOOL_HANDLERS, SmartStudioTools, getSmartTools } from '../tools/smart-profile.js';

// A stand-in for `rotex mcp --studio`: echoes each call, and exits on request.
const FAKE_ROTEX = `
let calls = 0;
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  const reply = (result) => console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
  if (method === 'initialize') {
    return reply({ protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } });
  }
  if (method !== 'tools/call') return console.log(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: 'no' } }));
  if (params.arguments.code === 'exit') process.exit(0);
  const body = params.arguments.code === 'bad'
    ? { error: { code: 'conflict', message: 'the script changed' } }
    : { name: params.name, args: params.arguments, calls: ++calls, secret: process.env.ROBLOSECURITY ?? null };
  reply({ content: [{ type: 'text', text: JSON.stringify(body) }], structuredContent: body, isError: 'error' in body });
});`;
const FAKE = { command: process.execPath, args: ['-e', FAKE_ROTEX] };

describe('ROTEX link', () => {
  const links: RotexLink[] = [];
  const open = (command = FAKE) => {
    const link = new RotexLink(command);
    links.push(link);
    return link;
  };
  afterEach(async () => {
    delete process.env.ROBLOSECURITY;
    await Promise.all(links.splice(0).map((link) => link.close()));
  });

  test('passes calls through one session, without Roblox credentials', async () => {
    process.env.ROBLOSECURITY = 'dummy';
    const link = open();
    const results = await Promise.all([link.call('list_scripts', {}), link.call('read_script', { path: ['A', 'B'] })]);
    expect(results.map((result) => (result as { structuredContent: unknown }).structuredContent)).toEqual([
      { name: 'list_scripts', args: {}, calls: 1, secret: null },
      { name: 'read_script', args: { path: ['A', 'B'] }, calls: 2, secret: null },
    ]);
  });

  test('starts again after ROTEX ends', async () => {
    const link = open();
    await expect(link.call('validate_code', { code: 'exit' })).rejects.toThrow();
    await expect(link.call('validate_code', { code: 'x' })).resolves.toMatchObject({ structuredContent: { calls: 1 } });
  });

  test('says what to do when ROTEX is missing', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(open({ command: 'no-such-rotex-program', args: [] }).call('list_scripts', {})).rejects.toThrow('ROTEX_BIN');
    log.mockRestore();
  });

  test('ROTEX_BIN names the program, and PATH is the fallback', () => {
    expect(rotexCommand({ ROTEX_BIN: '/opt/rotex' })).toEqual({ command: '/opt/rotex', args: ['mcp', '--studio'] });
    expect(rotexCommand({ LOCALAPPDATA: '/nowhere' }).command).toBe('rotex');
  });

  test('the HTTP routes reach ROTEX, and only for the edition that has the tools', async () => {
    const bridge = new BridgeService();
    const tools = new SmartStudioTools(bridge);
    Object.assign(tools, { rotex: open() });
    const definitions = getSmartTools();
    const app = createHttpServer(tools, bridge, new Set(definitions.map((tool) => tool.name)), {
      name: 'smart-mcp', version: '1', tools: definitions, toolHandlers: SMART_TOOL_HANDLERS,
    });
    const upstream = createHttpServer(tools, bridge);
    try {
      const ok = await request(app).post('/mcp/call_sites').send({ symbol: 'Util.map' }).expect(200);
      expect(ok.body).toMatchObject({ name: 'call_sites', args: { symbol: 'Util.map' } });
      const failed = await request(app).post('/mcp/validate_code').send({ code: 'bad' }).expect(200);
      expect(JSON.stringify(failed.body)).toContain('the script changed');
      await request(upstream).post('/mcp/call_sites').send({ symbol: 'x' }).expect(404);
    } finally {
      await app.cleanup();
      await upstream.cleanup();
      await tools.dispose();
    }
  });
});
