// Starts one MCP server, opens a place in Studio through it, and runs Luau there.
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { collectedToolResult, isPendingToolCall } from '../tests/lib/pending-tool-call.mjs';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const PORT = 58741; // The Studio plugin's default. Each run needs it to itself.
export const SERVERS = {
  original: join(REPO, 'packages/robloxstudio-mcp/dist/index.js'),
  smart: join(REPO, 'packages/smart-mcp/dist/index.js'),
};

export const long = (text) => `[==[\n${text}]==]`;

/** True when the only place ROTEX lists is one it has heard from since `openedAt`. */
export function onlyThisPlace(sessions, openedAt, now = Date.now()) {
  // ROTEX lists a closed place for a while, so being listed does not mean being connected.
  return sessions.length === 1 && now - sessions[0].seen_secs_ago * 1000 > openedAt;
}

export function portInUse(port = PORT) {
  return new Promise((done) => {
    const socket = createConnection({ port, host: '127.0.0.1' });
    socket.once('connect', () => { socket.destroy(); done(true); });
    socket.once('error', () => done(false));
  });
}

export class Studio {
  static async open(server, placeFile, log = () => {}) {
    if (await portInUse()) throw new Error(`Port ${PORT} is in use. Stop the other Studio MCP server first.`);
    const studio = new Studio();
    studio.client = new Client({ name: 'benchmark', version: '1' });
    // The transport passes on only basic variables, so no Roblox credential reaches the server.
    await studio.client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVERS[server]], stderr: 'ignore' }));
    try {
      await delay(4000); // Long enough for a Studio that is already open to reconnect.
      const open = await studio.instances();
      if (open.length) throw new Error(`Close the place already open in Studio first (${open.join(', ')}).`);
      log('opening Studio');
      studio.openedAt = Date.now(); // Every earlier test window is closed by now.
      for (let attempt = 1; !studio.launchId; attempt++) {
        try {
          studio.launchId = (await studio.call('manage_instance', {
            action: 'launch', source: 'local_file', local_place_file: resolve(placeFile), wait_for_connection: false,
            timeout_ms: 300_000, // Studio can take well over a minute to start.
          })).launch_id;
        } catch (error) {
          // On a busy computer Studio can start too slowly for the server, which then stops it again.
          if (attempt === 3 || !/Studio (process identity|identity launcher)/.test(error.message)) throw error;
          log('Studio was slow to start, trying again');
          await delay(5000);
        }
      }
      const deadline = Date.now() + 300_000;
      while (!studio.id) {
        if (Date.now() > deadline) throw new Error('Studio did not connect within 5 minutes.');
        await delay(1000);
        [studio.id] = await studio.instances();
      }
      return studio;
    } catch (error) {
      await studio.close();
      throw error;
    }
  }

  async call(name, args = {}) {
    const ask = async (tool, input) => {
      const result = await this.client.callTool({ name: tool, arguments: input }, { timeout: 330_000 });
      let body = result.structuredContent ?? result.content?.find((block) => block.type === 'text')?.text;
      if (typeof body === 'string') try { body = JSON.parse(body); } catch { /* Plain text. */ }
      return { body, isError: Boolean(result.isError) };
    };
    let answer = await ask(name, args);
    // A long call answers "pending" and carries on; collect its result.
    for (let i = 0; i < 20 && isPendingToolCall(name, answer.body); i++) {
      answer = collectedToolResult(name, await ask('get_request_status', { request_id: answer.body.requestId, wait_ms: 30_000 }));
    }
    if (answer.isError || isPendingToolCall(name, answer.body)) throw new Error(`${name}: ${JSON.stringify(answer.body)}`);
    return answer.body;
  }

  async instances() {
    const found = await this.call('get_connected_instances');
    return found.instances.map((instance) => {
      if (!instance.id) throw new Error(`Unexpected instance: ${JSON.stringify(instance)}`);
      return instance.id;
    });
  }

  /** Runs Luau that returns a table or value, and gives it back as JavaScript. */
  async luau(tool, code, options = {}) {
    const wrapped = `return game:GetService("HttpService"):JSONEncode({ value = (function()\n${code}\nend)() })`;
    const body = await this.call(tool, { code: wrapped, instance_id: this.id, ...options });
    const raw = body.returnValue ?? body.result ?? body.value;
    if (typeof raw !== 'string') throw new Error(`${tool} returned ${JSON.stringify(body).slice(0, 800)}`);
    return JSON.parse(raw).value;
  }

  edit(code) { return this.luau('execute_luau', code); }
  server(code) { return this.luau('eval_server_runtime', code, { timeout_s: 120 }); }
  clientSide(code) { return this.luau('eval_client_runtime', code, { timeout_s: 120 }); }

  async playing(work) {
    // Studio needs a moment after the previous playtest before it can start another.
    for (const deadline = Date.now() + 60_000; ; await delay(1000)) {
      try { await this.call('solo_playtest', { action: 'start', instance_id: this.id }); break; } catch (error) {
        if (!error.message.includes('not ready to start') || Date.now() > deadline) throw error;
      }
    }
    try { return await work(); } finally { await this.stopPlaying(); }
  }

  async stopPlaying() {
    await this.call('solo_playtest', { action: 'stop', instance_id: this.id }).catch(() => {});
  }

  async close() {
    const target = this.id ? { instance_id: this.id } : this.launchId ? { launch_id: this.launchId } : null;
    // Windows can briefly lock the server's record of open Studios, so try a few times.
    for (let attempt = 1; target; attempt++) {
      try { await this.call('manage_instance', { action: 'close', ...target }); break; } catch (error) {
        if (attempt === 5) { console.error(`Close Studio by hand: ${error.message}`); break; }
        await delay(2000);
      }
    }
    await this.client.close().catch(() => {});
    for (let i = 0; i < 20 && await portInUse(); i++) await delay(500);
  }
}
