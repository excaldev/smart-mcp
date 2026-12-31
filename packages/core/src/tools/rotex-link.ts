import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Client } from '@modelcontextprotocol/client';
import type { ToolDefinition } from './definitions.js';

/**
 * smart-mcp's script tools. Each one passes through to the ROTEX installed on
 * this computer; no ROTEX code lives here. Names and arguments must match the
 * tools `rotex mcp --studio` serves.
 */

const PATH = {
  type: 'array', items: { type: 'string' }, minItems: 2,
  description: 'Names from the service down: ["ServerScriptService","Main"].',
};
const PREFIXES = { type: 'array', items: { type: 'string' } };
const OFFSET = { type: 'integer', minimum: 0, description: 'next_offset of the previous page.' };

function tool(
  name: string,
  description: string,
  properties: Record<string, object>,
  required: string[] = [],
  category: ToolDefinition['category'] = 'read',
): ToolDefinition {
  return { name, category, description, inputSchema: { type: 'object', properties, required, additionalProperties: false } };
}

export const ROTEX_TOOLS: ToolDefinition[] = [
  tool('list_scripts', 'Use to list scripts with class, line count and size.', {
    paths: { ...PREFIXES, description: 'Only under these dotted prefixes.' },
    exclude: { ...PREFIXES, description: 'Skip these dotted prefixes.' },
    offset: OFFSET,
  }),
  tool('search_scripts', 'Use to search all script source; returns matching lines by script.', {
    pattern: { type: 'string', minLength: 1, description: 'Regular expression (Rust syntax).' },
    literal: { type: 'boolean', description: 'Match pattern as plain text.' },
    case_sensitive: { type: 'boolean', description: 'Default true.' },
    paths: { ...PREFIXES, description: 'Only under these dotted prefixes.' },
    exclude: { ...PREFIXES, description: 'Skip these dotted prefixes.' },
    max_results: { type: 'integer', minimum: 1, maximum: 500, description: 'Lines per page; default 100.' },
    offset: OFFSET,
  }, ['pattern']),
  tool('read_script', 'Use to read a script and get the hash edit_script needs.', {
    path: PATH,
    start_line: { type: 'integer', minimum: 1, description: 'First line; default 1.' },
    end_line: { type: 'integer', minimum: 1, description: 'Last line, inclusive.' },
    hash_only: { type: 'boolean', description: 'Return hash and size without source.' },
  }, ['path']),
  tool('edit_script', 'Use to change or create one script; validates first and applies one undoable step.', {
    place_id: { type: 'integer', description: 'freshness.place_id from read_script; 0 if unpublished.' },
    path: PATH,
    base_hash: { type: 'string', description: 'Hash from read_script; omit when creating.' },
    source: { type: 'string', description: 'Whole new source, instead of edits.' },
    edits: {
      type: 'array', description: 'Replacements; each old must match exactly once.',
      items: {
        type: 'object', required: ['old', 'new'], additionalProperties: false,
        properties: { old: { type: 'string' }, new: { type: 'string' } },
      },
    },
    diagnostics: { type: 'string', enum: ['changed', 'all', 'none'], description: 'Findings to list; default changed.' },
    create: {
      type: 'object', required: ['class'], additionalProperties: false,
      description: 'Create at path; the parent must exist. Needs source.',
      properties: { class: { type: 'string', enum: ['ModuleScript', 'Script', 'LocalScript'] } },
    },
  }, ['place_id', 'path'], 'write'),
  tool('validate_code', 'Use to check Luau for unknown APIs, wrong arguments, bad requires and lint.', {
    code: { type: 'string', description: 'Luau source.' },
    instance: { type: 'string', description: 'Dotted path where the code would live.' },
    correction: { type: 'boolean', description: 'Include fix context on errors; default true.' },
  }, ['code']),
  tool('call_sites', 'Use to find where a module method is called, with evidence.', {
    symbol: { type: 'string', description: 'For example Util.map or Signal:Fire.' },
  }, ['symbol']),
  tool('dependency_map', 'Use to see what a module requires and what requires it.', {
    module: { type: 'string', description: 'Module name.' },
    direction: { type: 'string', enum: ['dependencies', 'dependents', 'both'], description: 'Default both.' },
    depth: { type: 'integer', minimum: 1, maximum: 4, description: 'Default 1.' },
  }, ['module']),
  tool('studio_sessions', 'Use to list the places the script tools can reach.', {}),
  tool('studio_connect', 'Use to pick the place for the script tools when several are connected.', {
    session: { type: 'string', description: 'Session ID from studio_sessions.' },
  }, ['session']),
];

export interface RotexCommand {
  command: string;
  args: string[];
}

/** ROTEX_BIN, then the Windows installer's location, then PATH. */
export function rotexCommand(env: NodeJS.ProcessEnv = process.env): RotexCommand {
  const installed = env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'ROTEX', 'rotex.exe') : '';
  return {
    command: env.ROTEX_BIN || (installed && existsSync(installed) ? installed : 'rotex'),
    args: ['mcp', '--studio'],
  };
}

/** One ROTEX session, started by the first script tool call and restarted if it ends. */
export class RotexLink {
  private client?: Promise<Client>;

  constructor(private readonly start: RotexCommand = rotexCommand()) {}

  async call(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    const client = await (this.client ??= this.connect());
    return client.callTool({ name, arguments: args }, { signal });
  }

  async close(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    await client?.then((open) => open.close(), () => {});
  }

  private async connect(): Promise<Client> {
    try {
      // Loaded on first use, so the upstream editions never need the client package.
      const { Client } = await import('@modelcontextprotocol/client');
      const { StdioClientTransport } = await import('@modelcontextprotocol/client/stdio');
      const client = new Client({ name: 'smart-mcp', version: '1' });
      client.onclose = () => { this.client = undefined; };
      // The transport passes on only basic variables, so ROTEX never sees Roblox credentials.
      await client.connect(new StdioClientTransport({ ...this.start, stderr: 'ignore' }));
      return client;
    } catch (error) {
      this.client = undefined;
      console.error('[rotex]', error);
      throw new Error('Script tools need ROTEX, and it did not start. Install ROTEX or set ROTEX_BIN to its rotex program, then try again.');
    }
  }
}
