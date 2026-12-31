-- Simple counters that players fill by playing.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage.Shared
local Remotes = require(Shared.Remotes)
local formatNumber = require(Shared.NumberFormat).formatNumber
local PlayerData = require(script.Parent.PlayerData)

local QUESTS = {
	{ id = "Survivor", goal = 5, text = "Finish rounds" },
	{ id = "Collector", goal = 2500, text = "Hold coins" },
}

local QuestService = {}

function QuestService.describe(player: Player): { string }
	local progress = PlayerData.get(player).quests
	local lines = {}
	for _, quest in QUESTS do
		local done = math.min(progress[quest.id] or 0, quest.goal)
		table.insert(lines, `{quest.text}: {formatNumber(done)} / {formatNumber(quest.goal)}`)
	end
	return lines
end

function QuestService.advance(player: Player, id: string, amount: number)
	local progress = PlayerData.get(player).quests
	progress[id] = (progress[id] or 0) + amount
	Remotes.getEvent("QuestUpdated"):FireClient(player, QuestService.describe(player))
end

function QuestService.start()
	local function greet(player: Player)
		QuestService.advance(player, "Survivor", 0)
	end
	Players.PlayerAdded:Connect(greet)
	for _, player in Players:GetPlayers() do
		greet(player)
	end
end

return QuestService
