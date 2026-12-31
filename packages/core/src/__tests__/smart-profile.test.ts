import { readFileSync } from 'node:fs';
import { describe, expect, jest, test } from '@jest/globals';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createToolServer, publicToolDefinition } from '../mcp-runtime.js';
import { TOOL_GUIDE_URI } from '../mcp-compat.js';
import { getAllTools } from '../tools/definitions.js';
import type { RobloxStudioTools } from '../tools/index.js';
import { ROTEX_TOOLS } from '../tools/rotex-link.js';
import {
  ACCOUNT_TOOLS, ROTEX_OWNED_TOOLS, SMART_INSTRUCTIONS, SMART_TOOL_HANDLERS, getSmartTools, smartToolGuide,
} from '../tools/smart-profile.js';

const excluded = [...ROTEX_OWNED_TOOLS, ...ACCOUNT_TOOLS];

describe('smart-mcp profile', () => {
  test('drops exactly the excluded tools, all of which exist upstream', () => {
    const upstream = getAllTools().map((tool) => tool.name);
    expect(upstream).toEqual(expect.arrayContaining(excluded));
    expect(getSmartTools().map((tool) => tool.name))
      .toEqual([
        ...upstream.filter((name) => !(excluded as string[]).includes(name)),
        ...ROTEX_TOOLS.map((tool) => tool.name),
      ]);
  });

  test('every script tool has a handler, a new name and text that survives the catalog limits', () => {
    const upstream = getAllTools().map((tool) => tool.name);
    for (const tool of ROTEX_TOOLS) {
      expect(SMART_TOOL_HANDLERS[tool.name]).toBeDefined();
      expect(upstream).not.toContain(tool.name);
      expect(JSON.stringify(publicToolDefinition(tool))).not.toContain('…');
    }
  });

  test('leaves the upstream definitions untouched', () => {
    getSmartTools();
    expect(JSON.stringify(getAllTools())).not.toContain('ROTEX');
  });

  test('no tool definition or guidance sends the agent to an excluded tool', () => {
    const text = JSON.stringify(getSmartTools()) + SMART_INSTRUCTIONS + smartToolGuide();
    for (const name of excluded) expect(text).not.toContain(name);
  });

  test('fails loudly when upstream renames a guide section', () => {
    expect(() => smartToolGuide('# Guide\n')).toThrow('Script changes');
  });

  test('packages keep the version the Studio plugin is matched against', () => {
    const version = (name: string) => JSON.parse(readFileSync(`../${name}/package.json`, 'utf8')).version;
    expect(version('smart-mcp')).toBe(version('core'));
  });

  test.each([false, true])('a session hides and refuses excluded tools (deferTools=%s)', async (deferTools) => {
    const invoke = jest.fn(async () => ({ content: [] }));
    const server = createToolServer({
      config: {
        name: 'smart-mcp', version: '1', tools: getSmartTools(),
        instructions: SMART_INSTRUCTIONS, toolGuide: smartToolGuide(),
      },
      era: 'legacy', deferTools, getTools: () => ({} as RobloxStudioTools), invoke,
    });
    const client = new Client({ name: 'agent', version: '1' });
    const [front, back] = InMemoryTransport.createLinkedPair();
    await server.connect(back);
    await client.connect(front);
    try {
      const listed = JSON.stringify((await client.listTools()).tools);
      const guide = JSON.stringify(await client.readResource({ uri: TOOL_GUIDE_URI }));
      expect(client.getInstructions()).toContain(SMART_INSTRUCTIONS);
      for (const name of excluded) {
        expect(listed + guide + client.getInstructions()).not.toContain(name);
        const outcome = await client.callTool({ name, arguments: {} })
          .then((result) => (result.isError ? 'refused' : 'ran'), () => 'refused');
        expect(outcome).toBe('refused');
      }
      expect(invoke).not.toHaveBeenCalled();
    } finally {
      await client.close();
      await server.close();
    }
  });
});
