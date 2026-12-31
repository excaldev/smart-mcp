import {
  RobloxStudioMCPServer,
  SMART_INSTRUCTIONS,
  SMART_TOOL_HANDLERS,
  SmartStudioTools,
  createPluginInstaller,
  getSmartTools,
  smartToolGuide,
  startStdioRelayIfNeeded,
} from '@chrrxs/robloxstudio-mcp-core';
import { createRequire } from 'module';

// Only the plugin built from this checkout: upstream's released plugin may not match a modified server.
const installer = createPluginInstaller(import.meta.url, 'main');

if (process.argv.includes('--install-plugin')) {
  await installer.installBundledPlugin().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
} else if (!startStdioRelayIfNeeded()) {
  const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

  const server = new RobloxStudioMCPServer({
    name: 'smart-mcp',
    version,
    tools: getSmartTools(),
    toolHandlers: SMART_TOOL_HANDLERS,
    instructions: SMART_INSTRUCTIONS,
    toolGuide: smartToolGuide(),
    createTools: (bridge) => new SmartStudioTools(bridge),
    compact: process.argv.includes('--compact'),
    deferTools: process.argv.includes('--defer-tools'),
    installStudioPlugin: process.argv.includes('--auto-install-plugin')
      ? () => installer.installBundledPlugin({
        log: (message) => console.error(`[install-plugin] ${message}`),
        warn: (message) => console.error(message),
      })
      : undefined,
  });

  server.run().catch((error) => {
    console.error('Server failed to start:', error);
    process.exit(1);
  });
}
