-- What each player owns.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remotes = require(ReplicatedStorage.Shared.Remotes)
local Catalog = require(script.Parent.Catalog)
local Economy = require(script.Parent.Economy)
local PlayerData = require(script.Parent.PlayerData)

local InventoryService = {}

local function addStack(player: Player, itemId: string, amount: number)
	local items = PlayerData.get(player).items
	items[itemId] = (items[itemId] or 0) + amount
end

function InventoryService.has(player: Player, itemId: string): boolean
	return (PlayerData.get(player).items[itemId] or 0) > 0
end

function InventoryService.grant(player: Player, itemId: string)
	local item = Catalog.get(itemId)
	assert(item, "Unknown item " .. itemId)

	if item.category == "Consumable" then
		-- Consumables stack, so each one is settled when it is added.
		Economy.settle(player, item.price)
		addStack(player, itemId, 1)
	else
		addStack(player, itemId, 1)
	end
end

function InventoryService.start()
	Remotes.getFunction("GetInventory").OnServerInvoke = function(player)
		return PlayerData.get(player).items
	end
end

return InventoryService
