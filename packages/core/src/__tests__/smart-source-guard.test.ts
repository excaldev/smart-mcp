import type { Plugin } from 'esbuild';
import request from 'supertest';
import { BridgeService } from '../bridge-service.js';
import { createHttpServer } from '../http-server.js';
import { StudioInstanceManager } from '../studio-instance-manager.js';
import { RobloxStudioTools } from '../tools/index.js';
import { SmartStudioTools } from '../tools/smart-profile.js';
import { StudioHttpClient } from '../tools/studio-client.js';
import { loadPluginModule } from './luau-vm.js';

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));

describe('script source guard in the server', () => {
  const opened: RobloxStudioTools[] = [];

  afterEach(async () => {
    for (const tools of opened.splice(0)) await tools.dispose();
    jest.restoreAllMocks();
  });

  function setup(Tools: typeof RobloxStudioTools, response: unknown = { success: true }) {
    jest.spyOn(StudioInstanceManager.prototype, 'pendingLaunches').mockResolvedValue([]);
    const bridge = new BridgeService();
    const registered = bridge.registerPeer({
      peerId: 'peer:edit', transportPeerId: 'peer:edit', instanceId: 'instance:edit', role: 'edit',
      placeId: 1, placeName: 'Test', dataModelName: 'Test', isRunning: false,
    });
    if (!registered.ok) throw new Error(registered.error.message);
    const send = jest.spyOn(StudioHttpClient.prototype, 'request').mockResolvedValue(response as never);
    const tools = new Tools(bridge);
    opened.push(tools);
    return { bridge, send, tools };
  }

  const text = (result: { content: { text?: string }[] }) => JSON.parse(result.content[0].text!);

  test.each(['Source', 'source', 'LinkedSource', 'Source\0'])('set_properties refuses %j and writes nothing', async (name) => {
    const { tools, send } = setup(SmartStudioTools);
    await expect(tools.setProperties('game.Workspace.S', { Name: 'x', [name]: 'print(1)' })).rejects.toThrow('edit_script');
    await expect(tools.setProperties('game.Workspace.S', { [name]: '' }, undefined, undefined, { atomic: true })).rejects.toThrow('edit_script');
    expect(send).not.toHaveBeenCalled();
  });

  test('set_properties still writes other properties', async () => {
    const { tools, send } = setup(SmartStudioTools);
    await tools.setProperties('game.Workspace.S', { Enabled: false, SourceLocaleId: 'en' });
    expect(send.mock.calls[0].slice(0, 2)).toEqual([
      '/api/set-properties', { instancePath: 'game.Workspace.S', properties: { Enabled: false, SourceLocaleId: 'en' } },
    ]);
  });

  test.each([
    'script.Source = "x"',
    'script . Source="x"',
    's.Source ..= "x"',
    's["Source"] = "x"',
    "s[ 'Source' ] = 'x'",
    's.LinkedSource = "rbxassetid://1"',
    'game:GetService("ScriptEditorService"):UpdateSourceAsync(s, function() return "x" end)',
    'doc:EditTextAsync("x", 1, 1, 1, 1)',
    'ses["UpdateSourceAsync"](ses, s, f)',
    's.Source --[[ hidden ]] = "x"',
    'print("--") s.Source = "x"',
    'print("\\"") s.Source = "x"',
    'print("a\\z\n  b") s.Source = "x"',
    '--[==[ ]] ]==] s.Source = "x"',
    '-- note\ns.Source = "x"',
    'print(`{ses:UpdateSourceAsync(s, f)}`)',
  ])('execute_luau refuses %s without running it', async (code) => {
    const { tools, send } = setup(SmartStudioTools);
    await expect(tools.executeLuau(code)).rejects.toThrow('was not run');
    expect(send).not.toHaveBeenCalled();
  });

  test.each([
    'return script.Source',
    'if s.Source == "" then return 1 end',
    'return { Source = 1 }',
    'x.SourceAssetId = 1',
    'return 1 -- not UpdateSourceAsync, nor s.Source = "x"',
    '--[[ ses:UpdateSourceAsync(s, f)\ns.Source = "x" ]] return 1',
    'print("UpdateSourceAsync")',
    "print('use doc:EditTextAsync() or s.Source = 1')",
    'print([=[ s.Source = "x" ]] ]=])',
  ])('execute_luau runs %s', async (code) => {
    const { tools, send } = setup(SmartStudioTools, { success: true, sourceCheck: { total: 0, changes: [] } });
    expect(text(await tools.executeLuau(code))).toEqual({ success: true });
    expect(send.mock.calls[0].slice(0, 2)).toEqual(['/api/execute-luau', { code, check_source: true }]);
  });

  test('execute_luau reports a source change the text match missed', async () => {
    const changes = [{ path: 'game.Workspace.S', change: 'edited' }];
    const { tools } = setup(SmartStudioTools, { success: true, sourceCheck: { total: 1, changes } });
    const result = text(await tools.executeLuau('s["Sou" .. "rce"] = "x"'));
    expect(result.sourceWarning).toContain('without validation');
    expect(result.sourceChanges).toEqual(changes);
  });

  test('execute_luau says so when the peer did not check', async () => {
    const { tools } = setup(SmartStudioTools);
    expect(text(await tools.executeLuau('return 1')).sourceWarning).toContain('not checked');
  });

  test('execute_luau stays quiet in a playtest', async () => {
    const { tools } = setup(SmartStudioTools, { success: true, sourceCheck: { skipped: 'playtest' } });
    expect(text(await tools.executeLuau('return 1'))).toEqual({ success: true });
  });

  test('import_rbxm uses the endpoint that refuses scripts', async () => {
    const { tools, send } = setup(SmartStudioTools);
    await tools.importRbxm({ base64: 'QUJD' }, 'game.Workspace');
    expect(send.mock.calls[0][0]).toBe('/api/import-rbxm-without-scripts');
  });

  test('the HTTP tool routes are guarded too', async () => {
    const { bridge, tools, send } = setup(SmartStudioTools);
    const app = createHttpServer(tools, bridge);
    try {
      await request(app).post('/mcp/set_properties').send({ instancePath: 'game.S', properties: { Source: 'x' } }).expect(500);
      await request(app).post('/mcp/execute_luau').send({ code: 's.Source = "x"' }).expect(500);
      expect(send).not.toHaveBeenCalled();
    } finally {
      await app.cleanup();
    }
  });

  test('the upstream tools send the same requests as before', async () => {
    const { tools, send } = setup(RobloxStudioTools);
    await tools.setProperties('game.S', { Source: 'x' });
    expect(text(await tools.executeLuau('s.Source = "x"'))).toEqual({ success: true });
    await tools.importRbxm({ base64: 'QUJD' }, 'game.Workspace');
    expect(send.mock.calls.map(([endpoint, data]) => [endpoint, data])).toEqual([
      ['/api/set-properties', { instancePath: 'game.S', properties: { Source: 'x' } }],
      ['/api/execute-luau', { code: 's.Source = "x"' }],
      ['/api/import-rbxm', { base64: 'QUJD', parent_path: 'game.Workspace', source_label: 'base64(3B)' }],
    ]);
  });
});

class FakeInstance {
  children: FakeInstance[] = [];
  Parent?: FakeInstance;
  destroyed = false;
  constructor(readonly Name: string, readonly ClassName: string, public text = '', children: FakeInstance[] = []) {
    for (const child of children) this.add(child);
  }
  add(child: FakeInstance) { this.children.push(child); child.Parent = this; return child; }
  IsA(kind: string) { return kind === this.ClassName || (kind === 'LuaSourceContainer' && this.ClassName.endsWith('Script')); }
  GetChildren() { return this.children; }
  GetDescendants(): FakeInstance[] { return this.children.flatMap((child) => [child, ...child.GetDescendants()]); }
  GetFullName(): string { return this.Parent ? `${this.Parent.GetFullName()}.${this.Name}` : this.Name; }
  Destroy() { this.destroyed = true; }
}

interface SourceWatchModule {
  snapshot(root: FakeInstance, read: (instance: FakeInstance) => string): Map<FakeInstance, string>;
  compare(before: Map<FakeInstance, string>, after: Map<FakeInstance, string>, path: (instance: FakeInstance) => string):
    { total: number; changes: { path: string; change: string }[] };
}

describe('script source guard in the plugin', () => {
  test('finds edited and added scripts only', async () => {
    const watch = await loadPluginModule<SourceWatchModule>('studio-plugin/src/modules/SourceWatch.ts');
    const edited = new FakeInstance('Edited', 'Script', 'a');
    const moved = new FakeInstance('Moved', 'ModuleScript', 'b');
    const core = new FakeInstance('Core', 'ModuleScript', 'c');
    const locked = new FakeInstance('Locked', 'LocalScript', 'd');
    const workspace = new FakeInstance('Workspace', 'Workspace', '', [new FakeInstance('Folder', 'Folder', '', [edited, moved]), locked]);
    const root = new FakeInstance('game', 'DataModel', '', [workspace, new FakeInstance('CoreGui', 'CoreGui', '', [core])]);
    const read = (instance: FakeInstance) => {
      if (instance === locked) throw new Error('no access');
      return instance.text;
    };

    const before = watch.snapshot(root, read);
    expect(watch.compare(before, watch.snapshot(root, read), (i) => i.GetFullName()).total).toBe(0);

    edited.text = 'a2';
    core.text = 'c2';
    workspace.children[0].children = [edited];
    workspace.add(moved);
    workspace.add(new FakeInstance('Empty', 'Script'));
    workspace.add(new FakeInstance('Added', 'Script', 'x'));
    expect(plain(watch.compare(before, watch.snapshot(root, read), (i) => i.GetFullName()))).toEqual({
      total: 2,
      changes: [
        { path: 'game.Workspace.Folder.Edited', change: 'edited' },
        { path: 'game.Workspace.Added', change: 'added' },
      ],
    });
  });

  test('stops listing changes at 20 and still counts them', async () => {
    const watch = await loadPluginModule<SourceWatchModule>('studio-plugin/src/modules/SourceWatch.ts');
    const scripts = Array.from({ length: 25 }, (_, i) => new FakeInstance(`S${i}`, 'Script', 'x'));
    const result = watch.compare(new Map(), new Map(scripts.map((s) => [s, s.text])), (i) => i.Name);
    expect([result.total, result.changes.length]).toEqual([25, 20]);
  });

  const stubs: Plugin = {
    name: 'stubs',
    setup(build) {
      build.onResolve({ filter: /(PeerRole|Utils|Recording|MetadataHandlers)$/ }, ({ path }) => ({ path: path.split('/').pop()!, namespace: 'stub' }));
      build.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path }) => ({ contents: `module.exports = stubs.${path}` }));
    },
  };

  test.each([
    ['edit', true, { success: true, sourceCheck: { total: 1, changes: [{ path: 'game.Workspace.S', change: 'edited' }] } }],
    ['server', true, { success: true, sourceCheck: { skipped: 'playtest' } }],
    ['edit', undefined, { success: true }],
  ])('execute_luau on the %s peer with check_source=%s', async (role, check_source, expected) => {
    const script = new FakeInstance('S', 'Script', 'a');
    const game = new FakeInstance('game', 'DataModel', '', [new FakeInstance('Workspace', 'Workspace', '', [script])]);
    const handlers = await loadPluginModule<{ executeLuau(data: unknown): unknown }>(
      'studio-plugin/src/modules/handlers/SourceGuardHandlers.ts', {
        game,
        stubs: {
          PeerRole: { detect: () => role },
          Utils: { getInstancePath: (i: FakeInstance) => i.GetFullName(), readScriptSource: (i: FakeInstance) => i.text },
          MetadataHandlers: { executeLuau: () => { script.text = 'b'; return { success: true }; } },
        },
      }, [stubs]);
    expect(plain(handlers.executeLuau({ code: 'x', check_source }))).toEqual(expected);
  });

  async function loadImport(roots: FakeInstance[]) {
    const parent = new FakeInstance('Workspace', 'Workspace');
    const handlers = await loadPluginModule<Record<'importRbxm' | 'importRbxmWithoutScripts', (data: unknown) => Record<string, unknown>>>(
      'studio-plugin/src/modules/handlers/SerializationHandlers.ts', {
        buffer: { fromstring: (value: string) => value },
        game: { GetService: () => ({ Base64Decode: (value: string) => value, DeserializeInstancesAsync: () => roots }) },
        stubs: {
          PeerRole: { detect: () => 'edit' },
          Utils: { getInstanceByPath: () => parent, getInstancePath: (i: FakeInstance) => i.GetFullName() },
          Recording: { beginRecording: () => 'recording', finishRecording: () => undefined },
        },
      }, [stubs]);
    return { handlers, parent };
  }
  const data = { base64: 'QUJD', parent_path: 'game.Workspace' };
  const model = (...children: FakeInstance[]) => new FakeInstance('Model', 'Model', '', children);

  test('refuses an import whose scripts are nested, and destroys what was loaded', async () => {
    const roots = [model(), model(new FakeInstance('Folder', 'Folder', '', [new FakeInstance('Hidden', 'ModuleScript', 'x')]))];
    Object.defineProperty(roots, 'size', { value: () => roots.length });
    const { handlers } = await loadImport(roots);
    const result = plain(handlers.importRbxmWithoutScripts(data));
    expect(result.error).toContain('1 script(s); nothing was imported');
    expect(result.scripts).toEqual(['Model.Folder.Hidden']);
    expect(roots.map((root) => [root.destroyed, root.Parent])).toEqual([[true, undefined], [true, undefined]]);
  });

  test('imports a file without scripts, and the upstream endpoint still accepts scripts', async () => {
    const clean = await loadImport([model()]);
    expect(clean.handlers.importRbxmWithoutScripts(data).instance_count).toBe(1);
    const scripted = model(new FakeInstance('S', 'Script', 'x'));
    const upstream = await loadImport([scripted]);
    expect(upstream.handlers.importRbxm(data).instance_count).toBe(1);
    expect(scripted.Parent).toBe(upstream.parent);
  });
});
