import { TOOL_GUIDE_MARKDOWN } from '../mcp-compat.js';
import { getAllTools, type ToolDefinition } from './definitions.js';
import { RobloxStudioTools } from './index.js';

/**
 * smart-mcp runs beside ROTEX. ROTEX owns script source and library context;
 * this server owns every other Studio operation. All smart-mcp differences from
 * the upstream tool set live in this file, so upstream merges stay small.
 */

/** Upstream tools whose job belongs to ROTEX. */
export const ROTEX_OWNED_TOOLS = [
  'get_script_source',
  'set_script_source',
  'edit_script_lines',
  'insert_script_lines',
  'delete_script_lines',
  'grep_scripts',
  'find_and_replace_in_scripts',
] as const;

/** Upstream tools that change live products or settings; use the upstream edition for these. */
export const ACCOUNT_TOOLS = ['manage_monetization', 'manage_experience'] as const;

const EXCLUDED = new Set<string>([...ROTEX_OWNED_TOOLS, ...ACCOUNT_TOOLS]);

/** What SmartStudioTools does with script source, told to the agent up front. */
const SOURCE_NOTES: Record<string, string> = {
  execute_luau: ' Refuses plain script source writes and reports other source changes; use ROTEX edit_script.',
  set_properties: ' Refuses Source; use ROTEX edit_script.',
  import_rbxm: ' Refuses files that contain scripts; create scripts with ROTEX edit_script.',
};

export function getSmartTools(): ToolDefinition[] {
  return getAllTools()
    .filter((tool) => !EXCLUDED.has(tool.name))
    .map((tool) => (SOURCE_NOTES[tool.name]
      ? { ...tool, description: tool.description + SOURCE_NOTES[tool.name] }
      : tool));
}

const USE_ROTEX = 'ROTEX owns script source: write it with edit_script, which validates first.';

// LinkedSource makes a script run another asset's source.
const SOURCE_PROPERTY = /^(?:Linked)?Source\b/iu;

// The ordinary spellings of a source write. Luau can hide one from any text
// match, so the plugin also compares sources before and after the code runs.
const SOURCE_WRITE = new RegExp([
  String.raw`(?:\.\s*(?:Linked)?Source|\[\s*(["'])(?:Linked)?Source\1\s*\])\s*(?:\.\.)?=(?!=)`,
  String.raw`[.:]\s*(?:UpdateSourceAsync|EditTextAsync)\b`,
  String.raw`\[\s*(["'])(?:UpdateSourceAsync|EditTextAsync)\2\s*\]`,
].join('|'), 'u');

// Luau comments, then strings. A backtick string can hold code, so it is matched whole and kept.
const COMMENT_OR_STRING = new RegExp([
  String.raw`(--(?:\[(=*)\[[\s\S]*?(?:\]\2\]|$)|[^\n]*))`,
  String.raw`\[(=*)\[[\s\S]*?(?:\]\3\]|$)`,
  String.raw`(["'])(?:\\(?:z\s*|\r\n|[\s\S])|(?!\4)[^\\\n])*\4`,
  '`(?:\\\\[\\s\\S]|[^`\\\\])*`',
].join('|'), 'gu');

const NAME_STRING = /^["'](?:(?:Linked)?Source|UpdateSourceAsync|EditTextAsync)["']$/u;

/** Whether the code itself writes source, not a comment or a string that mentions it. */
function writesSource(code: string): boolean {
  return SOURCE_WRITE.test(code.replace(COMMENT_OR_STRING, (text, comment?: string) => {
    if (comment !== undefined) return ' ';
    return text.startsWith('`') || NAME_STRING.test(text) ? text : '""';
  }));
}

interface SourceCheck {
  /** Set when the code ran in a playtest, whose changes are discarded. */
  skipped?: string;
  total?: number;
  changes?: { path: string; change: 'edited' | 'added' }[];
}

/**
 * Keeps script source writes with ROTEX. Every request to Studio from these
 * tools passes through _callSingle, over stdio and HTTP alike.
 */
export class SmartStudioTools extends RobloxStudioTools {
  protected override async _callSingle(
    ...[endpoint, data, ...rest]: Parameters<RobloxStudioTools['_callSingle']>
  ): ReturnType<RobloxStudioTools['_callSingle']> {
    if (endpoint === '/api/set-properties') {
      const { properties } = data as { properties: object };
      const refused = Object.keys(properties).find((name) => SOURCE_PROPERTY.test(name));
      if (refused) throw new Error(`set_properties does not write ${refused}; nothing was changed. ${USE_ROTEX}`);
    }
    if (endpoint === '/api/import-rbxm') {
      // A separate endpoint, so a plugin without the check refuses the import instead of skipping it.
      return super._callSingle('/api/import-rbxm-without-scripts', data, ...rest);
    }
    if (endpoint !== '/api/execute-luau') return super._callSingle(endpoint, data, ...rest);

    const { code } = data as { code: string };
    if (writesSource(code)) {
      throw new Error(`execute_luau does not write script source; the code was not run. ${USE_ROTEX}`);
    }
    const response = await super._callSingle(endpoint, { code, check_source: true }, ...rest) as Record<string, unknown>;
    const { sourceCheck, ...result } = response as { sourceCheck?: SourceCheck };
    if (!sourceCheck) {
      return { ...result, sourceWarning: 'Script source changes were not checked for this peer.' };
    }
    if (!sourceCheck.total) return result;
    return {
      ...result,
      sourceWarning: `${sourceCheck.total} script(s) changed source while this ran, without ROTEX validation. ` +
        'Check each with ROTEX read_script and validate_code, and tell the user.',
      sourceChanges: sourceCheck.changes,
    };
  }
}

export const SMART_INSTRUCTIONS =
  'ROTEX owns script source: find code with its search_scripts and list_scripts, read with read_script, and write with edit_script, which validates first. ' +
  'execute_luau, set_properties and import_rbxm refuse script source; do not look for a way around that. If ROTEX is unavailable, tell the user. ' +
  'Discover instances with search_objects or get_project_structure.';

const SCRIPT_CHANGES = `## Script changes

- ROTEX owns script source. Find code with its search_scripts and list_scripts, read with read_script, then write with edit_script.
- edit_script validates the change, refuses a script that changed since it was read, and applies one undoable step. Fix what it reports rather than writing the source another way.
- set_properties refuses Source and LinkedSource. import_rbxm refuses a file that contains any script and imports nothing.
- execute_luau refuses code that plainly writes source. If source still changed while the code ran, the result carries sourceWarning and sourceChanges: check those scripts with ROTEX and tell the user.
- Create a new script with edit_script and its create option.
`;

/** Replaces or removes one level-two section. Throws when upstream renames it, so a merge cannot leave stale advice. */
function replaceSection(guide: string, heading: string, replacement: string): string {
  const start = guide.indexOf(`## ${heading}\n`);
  if (start === -1) throw new Error(`Tool guide has no "${heading}" section`);
  const next = guide.indexOf('\n## ', start);
  const rest = next === -1 ? '' : guide.slice(next + 1);
  return guide.slice(0, start) + (replacement && rest ? `${replacement}\n` : replacement) + rest;
}

export function smartToolGuide(guide: string = TOOL_GUIDE_MARKDOWN): string {
  let result = replaceSection(guide, 'Script changes', SCRIPT_CHANGES);
  result = replaceSection(result, 'Monetization', '');
  result = replaceSection(result, 'Experience settings', '');
  return result.replace(
    'and grep_scripts for source text',
    'and ROTEX search_scripts for source text',
  );
}
