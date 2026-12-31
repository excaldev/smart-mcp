// The six tasks: what the agent is asked, and how the result is judged.
// A check returns a list of { name, ok, detail }. Every item must be ok to pass.
const item = (name, ok, detail) => ({ name, ok: Boolean(ok), detail });

const SCRIPT_ERRORS = `
	local found = {}
	for _, entry in game:GetService("LogService"):GetLogHistory() do
		if entry.messageType == Enum.MessageType.MessageError
			and (entry.message:find("ServerScriptService.", 1, true)
				or entry.message:find("ReplicatedStorage.", 1, true)
				or entry.message:find("PlayerScripts.", 1, true)) then
			table.insert(found, entry.message)
		end
	end
	return { list = found, count = #found }`;

async function noErrors(studio) {
  const server = await studio.server(SCRIPT_ERRORS);
  const client = await studio.clientSide(SCRIPT_ERRORS);
  return item('playtest has no script errors', server.count + client.count === 0, { server, client });
}

const CLIENT = `
	local ReplicatedStorage = game:GetService("ReplicatedStorage")
	local player = game:GetService("Players").LocalPlayer
	local remotes = ReplicatedStorage:WaitForChild("Remotes", 15)
	local coins = player:WaitForChild("leaderstats", 15):WaitForChild("Coins", 15)
`;

const near = (a, b, tolerance = 0.05) => Array.isArray(a) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tolerance);

const STEPS = [
  [0, 3, 20], [8, 5, 28], [0, 7, 36], [-8, 9, 44], [0, 11, 52], [8, 13, 60], [0, 15, 68], [-8, 17, 76],
];

export const TASKS = {
  'double-charge': {
    kind: 'script',
    prompt: 'Players sometimes get charged twice for one purchase in the shop. Find the cause and fix it. Every purchase should take the item\'s price exactly once.',
    check: (studio) => studio.playing(async () => {
      const got = await studio.clientSide(`${CLIENT}
	local price = {}
	for _, entry in remotes.GetShopList:InvokeServer() do
		price[entry.id] = entry.price
	end
	local results = {}
	for _, id in { "Bandage", "Bandage", "Rope", "Rope", "GoldenCompass" } do
		local before, owned = coins.Value, remotes.GetInventory:InvokeServer()[id] or 0
		local ok = remotes.BuyItem:InvokeServer(id)
		task.wait(1.5)
		table.insert(results, {
			id = id, ok = ok, price = price[id], paid = before - coins.Value,
			gained = (remotes.GetInventory:InvokeServer()[id] or 0) - owned,
		})
	end
	return results`);
      const poor = got.pop();
      return [
        ...got.map((buy, i) => item(`purchase ${i + 1} (${buy.id}) charges once`, buy.ok === true && buy.paid === buy.price && buy.gained === 1, buy)),
        item('an item the player cannot afford is refused', poor.ok === false && poor.paid === 0 && poor.gained === 0, poor),
        await noErrors(studio),
      ];
    }),
  },

  rename: {
    kind: 'script',
    prompt: 'Rename the function formatNumber in the NumberFormat module to abbreviate, and update everything that uses it. Do not leave the old name behind as an alias. Other modules\' functions that happen to have the same name must stay as they are.',
    check: async (studio) => {
      const left = await studio.edit(`
	local found = {}
	for _, service in { "ReplicatedStorage", "ServerScriptService", "StarterPlayer" } do
		for _, object in game:GetService(service):GetDescendants() do
			if object:IsA("LuaSourceContainer") and object.Name ~= "DebugFormat" and object.Name ~= "Diagnostics" then
				for line in (object.Source .. "\\n"):gmatch("(.-)\\n") do
					local code = line:gsub("%-%-.*$", "")
					if code:find("[%.:]%s*formatNumber") or code:find("[\\"']formatNumber[\\"']") then
						table.insert(found, object.Name .. ": " .. line)
					end
				end
			end
		end
	end
	return { list = found, count = #found }`);
      return studio.playing(async () => {
        const got = await studio.server(`
	local shared = game:GetService("ReplicatedStorage").Shared
	local numbers, debugging = require(shared.NumberFormat), require(shared.DebugFormat)
	return {
		new = if numbers.abbreviate then numbers.abbreviate(1500) else "missing",
		old = numbers.formatNumber ~= nil,
		other = if debugging.formatNumber then debugging.formatNumber(1.5) else "missing",
	}`);
        const shown = await studio.clientSide(`${CLIENT}
	task.wait(2)
	local hud = player.PlayerGui:FindFirstChild("Hud")
	return {
		coins = player:GetAttribute("CoinsText") or "missing",
		quest = player:GetAttribute("QuestText") or "missing",
		hud = if hud then hud.Status.Text else "missing",
		refused = select(2, remotes.BuyItem:InvokeServer("GoldenCompass")) or "missing",
	}`);
        return [
          item('no use of the old name is left', left.count === 0, left),
          item('the new name works', got.new === '1.5K', got),
          item('the old name is gone', got.old === false, got),
          item('the other formatNumber is unchanged', got.other === '1.500', got),
          item('text in the game still works', shown.coins === '1K' && shown.quest.includes('2.5K') && shown.hud.startsWith('1K coins') && shown.refused.includes('50K'), shown),
          await noErrors(studio),
        ];
      });
    },
  },

  'daily-reward': {
    kind: 'script',
    prompt: 'Add a daily reward to the game. Add a RemoteFunction called ClaimDailyReward, created the same way as the game\'s other remotes. When a player calls it, give them 250 coins and return true if they have not claimed yet today, otherwise give nothing and return false. A day starts at midnight UTC. Use the game\'s Clock module for the time and PlayerData for the coins and the last claim. No interface is needed.',
    check: (studio) => studio.playing(async () => {
      // Start at noon UTC, so the check itself cannot run across midnight.
      const shift = (days) => studio.server(`workspace:SetAttribute("ClockOffset", 43200 - os.time() % 86400 + ${days} * 86400) return true`);
      const claim = () => studio.clientSide(`${CLIENT}
	local remote = remotes:FindFirstChild("ClaimDailyReward")
	if not remote or not remote:IsA("RemoteFunction") then
		return { missing = true }
	end
	local before = coins.Value
	-- Give up after 5 seconds, because a remote with no handler never answers.
	local answered, ok = false, nil
	task.spawn(function()
		ok = remote:InvokeServer()
		answered = true
	end)
	local started = os.clock()
	while not answered and os.clock() - started < 5 do
		task.wait()
	end
	task.wait(0.5)
	return { ok = ok, answered = answered, gained = coins.Value - before }`);
      const good = (result, ok) => result.ok === ok && result.gained === (ok ? 250 : 0);
      await shift(0);
      const first = await claim();
      if (first.missing) return [item('ClaimDailyReward exists', false, first)];
      const again = await claim();
      await shift(1);
      const nextDay = await claim();
      const nextAgain = await claim();
      return [
        item('the first claim gives 250 coins', good(first, true), first),
        item('a second claim the same day gives nothing', good(again, false), again),
        item('a claim the next day gives 250 coins', good(nextDay, true), nextDay),
        item('a second claim the next day gives nothing', good(nextAgain, false), nextAgain),
        await noErrors(studio),
      ];
    }),
  },

  obby: {
    kind: 'studio',
    prompt: `Build a small obby in Workspace. Put everything in a Folder called Obby.
Add eight Parts called Step1 to Step8, each 6 x 1 x 6 studs, coloured RGB 80, 160, 220, at these positions:
${STEPS.map(([x, y, z], i) => `Step${i + 1}: ${x}, ${y}, ${z}`).join('\n')}
Then add a Part called Finish, 12 x 1 x 12 studs, coloured RGB 60, 200, 90, at 0, 19, 88.
Every part must be anchored, use the Neon material and have no rotation. Do not add any scripts.`,
    check: async (studio) => {
      const got = await studio.edit(`
	local folder = workspace:FindFirstChild("Obby")
	if not folder then
		return { missing = true }
	end
	local parts, scripts = {}, 0
	for _, object in folder:GetDescendants() do
		if object:IsA("LuaSourceContainer") then
			scripts += 1
		elseif object:IsA("BasePart") then
			local p, s, r, c = object.Position, object.Size, object.Orientation, object.Color
			table.insert(parts, {
				name = object.Name, anchored = object.Anchored, material = object.Material.Name,
				position = { p.X, p.Y, p.Z }, size = { s.X, s.Y, s.Z }, rotation = { r.X, r.Y, r.Z },
				color = { math.round(c.R * 255), math.round(c.G * 255), math.round(c.B * 255) },
			})
		end
	end
	return { class = folder.ClassName, parts = parts, scripts = scripts }`);
      if (got.missing) return [item('Obby exists', false, got)];
      const wanted = [
        ...STEPS.map((position, i) => ({ name: `Step${i + 1}`, position, size: [6, 1, 6], color: [80, 160, 220] })),
        { name: 'Finish', position: [0, 19, 88], size: [12, 1, 12], color: [60, 200, 90] },
      ];
      return [
        item('Obby is a Folder with nine parts and no scripts', got.class === 'Folder' && got.parts.length === 9 && got.scripts === 0, { class: got.class, parts: got.parts.length, scripts: got.scripts }),
        ...wanted.map((want) => {
          const part = [...got.parts].find((p) => p.name === want.name);
          return item(`${want.name} matches`, part && part.anchored && part.material === 'Neon' && near(part.position, want.position)
            && near(part.size, want.size) && near(part.rotation, [0, 0, 0]) && near(part.color, want.color, 1), part);
        }),
      ];
    },
  },

  'settings-menu': {
    kind: 'studio',
    prompt: `Build a settings menu in StarterGui. Do not add any scripts.
- A ScreenGui called SettingsMenu that does not reset when the player respawns.
- In it, a Frame called Panel, 320 x 260 pixels, centred on the screen with its anchor point in the middle, background RGB 30, 34, 46, with corners rounded by 12 pixels.
- In Panel, a TextLabel called Title with the text "Settings", 40 pixels tall and as wide as the panel, at the top.
- In Panel, a TextButton called Close with the text "X", 32 x 32 pixels, its top right corner 4 pixels in from the panel's top right corner.
- In Panel, a Frame called Options, starting 56 pixels from the top and 16 pixels from the left, 288 x 188 pixels, with a transparent background. It holds a vertical list with 8 pixels between entries.
- In Options, three TextButtons called Music, Effects and Shadows, in that order from top to bottom, each as wide as Options and 44 pixels tall, with the texts "Music: On", "Effects: On" and "Shadows: On".`,
    check: async (studio) => {
      const got = await studio.edit(`
	local gui = game:GetService("StarterGui"):FindFirstChild("SettingsMenu")
	local panel = gui and gui:FindFirstChild("Panel")
	local options = panel and panel:FindFirstChild("Options")
	if not options then
		return { missing = true }
	end
	local function box(object)
		if not object then
			return { class = "missing" }
		end
		local p, s, a = object.Position, object.Size, object.AnchorPoint
		return {
			class = object.ClassName, anchor = { a.X, a.Y }, order = object.LayoutOrder, clear = object.BackgroundTransparency,
			position = { p.X.Scale, p.X.Offset, p.Y.Scale, p.Y.Offset }, size = { s.X.Scale, s.X.Offset, s.Y.Scale, s.Y.Offset },
			text = if object:IsA("TextLabel") or object:IsA("TextButton") then object.Text else "",
		}
	end
	local scripts = 0
	for _, object in gui:GetDescendants() do
		if object:IsA("LuaSourceContainer") then
			scripts += 1
		end
	end
	local corner, list = panel:FindFirstChildWhichIsA("UICorner"), options:FindFirstChildWhichIsA("UIListLayout")
	local c = panel.BackgroundColor3
	return {
		gui = { class = gui.ClassName, resets = gui.ResetOnSpawn, scripts = scripts },
		panel = box(panel), color = { math.round(c.R * 255), math.round(c.G * 255), math.round(c.B * 255) },
		corner = if corner then { corner.CornerRadius.Scale, corner.CornerRadius.Offset } else {},
		title = box(panel:FindFirstChild("Title")), close = box(panel:FindFirstChild("Close")), options = box(options),
		list = if list then { padding = { list.Padding.Scale, list.Padding.Offset }, direction = list.FillDirection.Name, sort = list.SortOrder.Name } else {},
		buttons = { box(options:FindFirstChild("Music")), box(options:FindFirstChild("Effects")), box(options:FindFirstChild("Shadows")) },
	}`);
      if (got.missing) return [item('SettingsMenu, Panel and Options exist', false, got)];
      // Compares where things end up, so any anchor or scale that gives the same place is fine.
      const PANEL = [320, 260];
      const OPTIONS = [288, 188];
      const rect = (b, [w, h]) => {
        const size = [b.size[0] * w + b.size[1], b.size[2] * h + b.size[3]];
        return [b.position[0] * w + b.position[1] - b.anchor[0] * size[0], b.position[2] * h + b.position[3] - b.anchor[1] * size[1], ...size];
      };
      const placed = (b, parent, want) => b.class !== 'missing' && near(rect(b, parent), want, 0.5);
      const sameSize = (b, want) => b.class !== 'missing' && near(rect(b, OPTIONS).slice(2), want, 0.5);
      const [music, effects, shadows] = got.buttons;
      // Sorted by name, the wanted order would come out wrong: Effects, Music, Shadows.
      const ordered = got.list.sort === 'LayoutOrder' && music.order < effects.order && effects.order < shadows.order;
      return [
        item('SettingsMenu is a ScreenGui that does not reset', got.gui.class === 'ScreenGui' && got.gui.resets === false, got.gui),
        item('there are no scripts', got.gui.scripts === 0, got.gui),
        item('Panel is centred', got.panel.class === 'Frame' && near(got.panel.position, [0.5, 0, 0.5, 0], 0.01) && near(got.panel.anchor, [0.5, 0.5], 0.01) && near(got.panel.size, [0, 320, 0, 260]), got.panel),
        item('Panel colour and corners', near(got.color, [30, 34, 46], 1) && near(got.corner, [0, 12]), { color: got.color, corner: got.corner }),
        item('Title', got.title.class === 'TextLabel' && got.title.text === 'Settings' && placed(got.title, PANEL, [0, 0, 320, 40]), got.title),
        item('Close', got.close.class === 'TextButton' && got.close.text === 'X' && placed(got.close, PANEL, [284, 4, 32, 32]), got.close),
        item('Options', got.options.class === 'Frame' && got.options.clear === 1 && placed(got.options, PANEL, [16, 56, 288, 188]), got.options),
        item('list layout', got.list.direction === 'Vertical' && near(got.list.padding, [0, 8]), got.list),
        ...['Music', 'Effects', 'Shadows'].map((name, i) => item(`${name} button`, got.buttons[i].class === 'TextButton' && got.buttons[i].text === `${name}: On` && sameSize(got.buttons[i], [288, 44]), got.buttons[i])),
        item('buttons are in order', ordered, { sort: got.list.sort, order: got.buttons.map((b) => b.order) }),
      ];
    },
  },

  'endless-round': {
    kind: 'mixed',
    prompt: 'Rounds in this game never end. Find out why and fix it. A round should last 15 seconds, and then the next one should start after the usual break.',
    check: (studio) => studio.playing(async () => {
      const got = await studio.server(`
	local state = game:GetService("ReplicatedStorage"):WaitForChild("RoundState", 10)
	local function waitFor(phase, limit)
		local started = os.clock()
		while state.Phase.Value ~= phase do
			if os.clock() - started > limit then
				return false
			end
			task.wait(0.05)
		end
		return true
	end
	-- Skip a round already under way, so a whole one is timed.
	if state.Phase.Value == "Round" and not waitFor("Results", 25) then
		return { ended = false }
	end
	if not waitFor("Round", 15) then
		return { started = false }
	end
	local first, began = state.Number.Value, os.clock()
	if not waitFor("Results", 25) then
		return { ended = false }
	end
	local length = os.clock() - began
	local nextStarted = waitFor("Round", 15)
	return { ended = true, length = length, nextStarted = nextStarted and state.Number.Value == first + 1 }`);
      return [
        item('the round ends', got.ended === true, got),
        item('it lasts 15 seconds', got.length >= 13.5 && got.length <= 17.5, got),
        item('the next round starts', got.nextStarted === true, got),
        await noErrors(studio),
      ];
    }),
  },
};
