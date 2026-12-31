-- Each player's data for this session. Nothing is saved between sessions.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Signal = require(ReplicatedStorage.Shared.Signal)

local STARTING_COINS = 1000

local PlayerData = {}
PlayerData.CoinsChanged = Signal.new()

export type Data = {
	coins: number,
	items: { [string]: number },
	quests: { [string]: number },
	joinedAt: number,
}

local store: { [Player]: Data } = {}

function PlayerData.get(player: Player): Data
	local data = store[player]
	if not data then
		data = { coins = STARTING_COINS, items = {}, quests = {}, joinedAt = os.clock() }
		store[player] = data
	end
	return data
end

function PlayerData.addCoins(player: Player, amount: number)
	local data = PlayerData.get(player)
	data.coins += amount
	PlayerData.CoinsChanged:Fire(player, data.coins)
end

-- Takes the coins and returns true, or takes nothing and returns false.
function PlayerData.spendCoins(player: Player, amount: number): boolean
	local data = PlayerData.get(player)
	if data.coins < amount then
		return false
	end
	data.coins -= amount
	PlayerData.CoinsChanged:Fire(player, data.coins)
	return true
end

function PlayerData.start()
	Players.PlayerRemoving:Connect(function(player)
		store[player] = nil
	end)
end

return PlayerData
