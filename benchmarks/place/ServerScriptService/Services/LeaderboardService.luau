-- Shows each player's coins on the leaderboard.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local NumberFormat = require(ReplicatedStorage.Shared.NumberFormat)
local PlayerData = require(script.Parent.PlayerData)

local LeaderboardService = {}

local function setup(player: Player)
	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"

	local coins = Instance.new("IntValue")
	coins.Name = "Coins"
	coins.Value = PlayerData.get(player).coins
	coins.Parent = stats

	stats.Parent = player
	player:SetAttribute("CoinsText", NumberFormat.formatNumber(coins.Value))
end

function LeaderboardService.start()
	PlayerData.CoinsChanged:Connect(function(player, total)
		local stats = player:FindFirstChild("leaderstats")
		if stats then
			stats.Coins.Value = total
			player:SetAttribute("CoinsText", NumberFormat.formatNumber(total))
		end
	end)
	Players.PlayerAdded:Connect(setup)
	for _, player in Players:GetPlayers() do
		setup(player)
	end
end

return LeaderboardService
