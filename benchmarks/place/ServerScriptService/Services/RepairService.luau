-- Repairs gear for part of its price.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remotes = require(ReplicatedStorage.Shared.Remotes)
local Catalog = require(script.Parent.Catalog)
local Economy = require(script.Parent.Economy)
local InventoryService = require(script.Parent.InventoryService)

local RepairService = {}

function RepairService.repair(player: Player, itemId: any): boolean
	local item = if typeof(itemId) == "string" then Catalog.get(itemId) else nil
	if not item or item.category ~= "Gear" or not InventoryService.has(player, item.id) then
		return false
	end
	Economy.settle(player, Economy.repairCost(item.price))
	return true
end

function RepairService.start()
	Remotes.getFunction("RepairItem").OnServerInvoke = RepairService.repair
end

return RepairService
