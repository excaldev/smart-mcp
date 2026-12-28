import { TOOL_GUIDE_MARKDOWN } from '../mcp-compat.js';
import { getAllTools, type ToolDefinition } from './definitions.js';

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

/** Tools that remain able to change script source. Guidance only: nothing blocks the write. */
const SOURCE_CAPABLE_TOOLS = new Set(['execute_luau', 'set_properties', 'import_rbxm']);
const SOURCE_NOTE = ' Change script source with ROTEX edit_script.';

export function getSmartTools(): ToolDefinition[] {
  return getAllTools()
    .filter((tool) => !EXCLUDED.has(tool.name))
    .map((tool) => (SOURCE_CAPABLE_TOOLS.has(tool.name)
      ? { ...tool, description: tool.description + SOURCE_NOTE }
      : tool));
}

export const SMART_INSTRUCTIONS =
  'ROTEX owns script source: find code with its search_scripts and list_scripts, read with read_script, and write with edit_script, which validates first. ' +
  'Never change script source through execute_luau, set_properties or import_rbxm. If ROTEX is unavailable, tell the user instead of working around it. ' +
  'Discover instances with search_objects or get_project_structure.';

const SCRIPT_CHANGES = `## Script changes

- ROTEX owns script source. Find code with its search_scripts and list_scripts, read with read_script, then write with edit_script.
- edit_script validates the change, refuses a script that changed since it was read, and applies one undoable step. Fix what it reports rather than writing the source another way.
- Do not set Source through execute_luau or set_properties, and do not import scripts with import_rbxm to replace existing ones.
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
