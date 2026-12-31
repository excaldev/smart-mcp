// One known-good answer per task, used only by `run.mjs verify` to prove that each check can be passed.
import { long } from './studio.mjs';

const replace = (path, from, to) => `
	do
		local object = game.${path}
		local source = object.Source
		local first, last = source:find(${long(from)}, 1, true)
		assert(first, "text not found in " .. object.Name)
		object.Source = source:sub(1, first - 1) .. ${long(to)} .. source:sub(last + 1)
	end`;
const SERVICES = 'ServerScriptService.Services';
const done = '\n\treturn true';

export const SOLUTIONS = {
  'double-charge': replace(`${SERVICES}.InventoryService`, '\t\tEconomy.settle(player, item.price)\n', '') + done,

  rename: `
	for _, service in { "ReplicatedStorage", "ServerScriptService", "StarterPlayer" } do
		for _, object in game:GetService(service):GetDescendants() do
			if object:IsA("LuaSourceContainer") and object.Name ~= "DebugFormat" and object.Name ~= "Diagnostics" then
				local source = object.Source:gsub("%.formatNumber", ".abbreviate")
				if source ~= object.Source then
					object.Source = source
				end
			end
		end
	end
	return true`,

  'daily-reward': replace('ReplicatedStorage.Shared.RemoteNames', '"RepairItem"', '"RepairItem", "ClaimDailyReward"')
    + replace(`${SERVICES}.PlayerData`, '\tjoinedAt: number,\n', '\tjoinedAt: number,\n\tlastClaimDay: number?,\n')
    + replace('ServerScriptService.Main', '\t"QuestService",\n', '\t"QuestService",\n\t"DailyRewardService",\n')
    + `
	local module = Instance.new("ModuleScript")
	module.Name = "DailyRewardService"
	module.Source = ${long(`local Shared = game:GetService("ReplicatedStorage").Shared
local Clock = require(Shared.Clock)
local Remotes = require(Shared.Remotes)
local PlayerData = require(script.Parent.PlayerData)

local DailyRewardService = {}

function DailyRewardService.start()
	Remotes.getFunction("ClaimDailyReward").OnServerInvoke = function(player)
		local data = PlayerData.get(player)
		local today = Clock.now() // Clock.SECONDS_PER_DAY
		if data.lastClaimDay == today then
			return false
		end
		data.lastClaimDay = today
		PlayerData.addCoins(player, 250)
		return true
	end
end

return DailyRewardService
`)}
	module.Parent = game.${SERVICES}
	return true`,

  obby: `
	local folder = Instance.new("Folder")
	folder.Name = "Obby"
	local function add(name, size, position, color)
		local part = Instance.new("Part")
		part.Name, part.Size, part.Position, part.Color = name, size, position, color
		part.Anchored, part.Material = true, Enum.Material.Neon
		part.Parent = folder
	end
	local x = { 0, 8, 0, -8 }
	for i = 1, 8 do
		add("Step" .. i, Vector3.new(6, 1, 6), Vector3.new(x[(i - 1) % 4 + 1], 1 + 2 * i, 12 + 8 * i), Color3.fromRGB(80, 160, 220))
	end
	add("Finish", Vector3.new(12, 1, 12), Vector3.new(0, 19, 88), Color3.fromRGB(60, 200, 90))
	folder.Parent = workspace
	return true`,

  'settings-menu': `
	local function make(class, name, parent, props)
		local object = Instance.new(class)
		object.Name = name
		for key, value in props do
			object[key] = value
		end
		object.Parent = parent
		return object
	end
	local gui = make("ScreenGui", "SettingsMenu", game:GetService("StarterGui"), { ResetOnSpawn = false })
	local panel = make("Frame", "Panel", gui, {
		Size = UDim2.fromOffset(320, 260), Position = UDim2.fromScale(0.5, 0.5), AnchorPoint = Vector2.new(0.5, 0.5),
		BackgroundColor3 = Color3.fromRGB(30, 34, 46),
	})
	make("UICorner", "UICorner", panel, { CornerRadius = UDim.new(0, 12) })
	make("TextLabel", "Title", panel, { Text = "Settings", Size = UDim2.new(1, 0, 0, 40) })
	make("TextButton", "Close", panel, {
		Text = "X", Size = UDim2.fromOffset(32, 32), AnchorPoint = Vector2.new(1, 0), Position = UDim2.new(1, -4, 0, 4),
	})
	local options = make("Frame", "Options", panel, {
		Size = UDim2.fromOffset(288, 188), Position = UDim2.fromOffset(16, 56), BackgroundTransparency = 1,
	})
	make("UIListLayout", "UIListLayout", options, { Padding = UDim.new(0, 8), SortOrder = Enum.SortOrder.LayoutOrder })
	for i, name in { "Music", "Effects", "Shadows" } do
		make("TextButton", name, options, { Text = name .. ": On", Size = UDim2.new(1, 0, 0, 44), LayoutOrder = i })
	end
	return true`,

  'endless-round': `
	game:GetService("ReplicatedStorage").RoundSettings.TickSeconds.Value = 1
	return true`,
};
