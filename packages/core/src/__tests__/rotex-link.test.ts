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
  const body = params.arguments.reply ? { ...params.arguments.reply, got: params.arguments.base_hash } : params.arguments.code === 'bad'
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

  const body = (result: unknown) => {
    const { content, structuredContent } = result as { content: { text: string }[]; structuredContent: unknown };
    expect(JSON.parse(content[0].text)).toEqual(structuredContent);
    return structuredContent as Record<string, unknown>;
  };

  test('gives the agent a short hash and ROTEX the full one', async () => {
    const link = open();
    const full = 'ab12cd34ef56'.padEnd(64, '7');
    const source = `return { hash = "${full}" }`;
    const read = body(await link.call('read_script', { reply: { hash: full, source, error: { current_hash: full } } }));
    expect(read).toMatchObject({ hash: 'ab12cd34ef56', source, error: { current_hash: 'ab12cd34ef56' } });

    const edited = await link.call('edit_script', { base_hash: 'ab12cd34ef56', reply: {} });
    expect(body(edited).got).toBe(full);
    // A full hash still works, and ROTEX gets anything else as it is.
    expect(body(await link.call('edit_script', { base_hash: full, reply: {} })).got).toBe(full);
    expect(body(await link.call('edit_script', { base_hash: 'nonsense', reply: {} })).got).toBe('nonsense');
  });

  test('refuses a short hash it never gave, and does not shorten two hashes to the same text', async () => {
    const link = open();
    await expect(link.call('edit_script', { base_hash: '000000000000' })).rejects.toThrow('Read the script again');
    const [first, second] = ['1', '2'].map((end) => 'ab12cd34ef56'.padEnd(63, '7') + end);
    expect(body(await link.call('read_script', { reply: { hash: first } })).hash).toBe('ab12cd34ef56');
    expect(body(await link.call('read_script', { reply: { hash: second } })).hash).toBe(second);
    expect(body(await link.call('edit_script', { base_hash: 'ab12cd34ef56', reply: {} })).got).toBe(first);
  });

  test('lists scripts by parent and class, and leaves an unexpected list alone', async () => {
    const link = open();
    const script = (path: string[], className = 'ModuleScript') => ({ path, class: className, lines: 3, bytes: 40 });
    const scripts = [script(['A', 'S.x', 'One']), script(['A', 'S.x', 'Two']), script(['A', 'S.x', 'Run'], 'Script'), script(['A', 'S', 'x', 'One'])];
    expect(body(await link.call('list_scripts', { reply: { total: 4, scripts, next_offset: null } }))).toEqual({
      total: 4, next_offset: null, scripts: [
        { in: ['A', 'S.x'], class: 'ModuleScript', scripts: [['One', 3, 40], ['Two', 3, 40]] },
        { in: ['A', 'S.x'], class: 'Script', scripts: [['Run', 3, 40]] },
        { in: ['A', 'S', 'x'], class: 'ModuleScript', scripts: [['One', 3, 40]] },
      ],
    });
    const odd = { total: 1, scripts: ['A.B'] };
    expect(body(await link.call('list_scripts', { reply: odd }))).toEqual(odd);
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
