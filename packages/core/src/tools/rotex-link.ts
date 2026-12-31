import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Client } from '@modelcontextprotocol/client';
import type { ToolDefinition } from './definitions.js';

/**
 * smart-mcp's script tools. Each one passes through to the ROTEX installed on
 * this computer, and RotexLink shortens the results; no ROTEX code lives here. Names and arguments must match the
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
  tool('list_scripts', 'Use to list scripts, grouped by parent and class; each is [name, lines, bytes].', {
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

type Json = Record<string, unknown>;
interface ListedScript { path: string[]; class: string; lines: number; bytes: number }

const FULL_HASH = /^[0-9a-f]{64}$/u;
const SHORT_HASH = /^[0-9a-f]{12}$/u;

/** Lists each parent and class once. A long list otherwise repeats them for every script. */
function groupScripts(result: Json): Json {
  const { scripts } = result;
  const listed = (script: Partial<ListedScript> | null) =>
    Array.isArray(script?.path) && script.path.length > 0 && typeof script.class === 'string';
  if (!Array.isArray(scripts) || !scripts.every(listed)) return result;
  const groups = new Map<string, { in: string[]; class: string; scripts: unknown[][] }>();
  for (const { path, class: className, lines, bytes } of scripts as ListedScript[]) {
    const parent = path.slice(0, -1);
    const key = JSON.stringify([parent, className]);
    const group = groups.get(key) ?? { in: parent, class: className, scripts: [] };
    groups.set(key, group);
    group.scripts.push([path[path.length - 1], lines, bytes]);
  }
  return { ...result, scripts: [...groups.values()] };
}

/** One ROTEX session, started by the first script tool call and restarted if it ends. */
export class RotexLink {
  private client?: Promise<Client>;
  /** Short hash to the full one ROTEX gave. The agent writes a hash out for every edit, so it gets a short one. */
  private readonly hashes = new Map<string, string>();

  constructor(private readonly start: RotexCommand = rotexCommand()) {}

  async call(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    const sent = typeof args.base_hash === 'string' ? { ...args, base_hash: this.fullHash(args.base_hash) } : args;
    const client = await (this.client ??= this.connect());
    const result = await client.callTool({ name, arguments: sent }, { signal });
    const shorten = (body: unknown) => this.shortenHashes(name === 'list_scripts' ? groupScripts(body as Json) : body);
    return {
      ...result,
      ...(result.structuredContent ? { structuredContent: shorten(result.structuredContent) } : {}),
      content: result.content.map((part) => {
        if (part.type !== 'text') return part;
        try {
          const body: unknown = JSON.parse(part.text);
          return body && typeof body === 'object' ? { ...part, text: JSON.stringify(shorten(body)) } : part;
        } catch {
          return part;
        }
      }),
    };
  }

  /** ROTEX always compares the full hash, so a short one never weakens its check for a changed script. */
  private fullHash(hash: string): string {
    if (!SHORT_HASH.test(hash)) return hash;
    const full = this.hashes.get(hash);
    if (!full) throw new Error('Unknown base_hash; nothing was changed. Read the script again with read_script and use its hash.');
    return full;
  }

  private shortenHashes(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => this.shortenHashes(item));
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => {
      if (!key.endsWith('hash') || typeof item !== 'string' || !FULL_HASH.test(item)) return [key, this.shortenHashes(item)];
      const short = item.slice(0, 12);
      const known = this.hashes.get(short);
      if (known && known !== item) return [key, item];
      this.hashes.set(short, item);
      return [key, short];
    }));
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
