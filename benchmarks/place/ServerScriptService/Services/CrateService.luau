-- Crates cost a fixed price and give one random item.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remotes = require(ReplicatedStorage.Shared.Remotes)
local Catalog = require(script.Parent.Catalog)
local InventoryService = require(script.Parent.InventoryService)
local PlayerData = require(script.Parent.PlayerData)

local CRATE_PRICE = 75

local CrateService = {}
local random = Random.new()

function CrateService.open(player: Player): string?
	if not PlayerData.spendCoins(player, CRATE_PRICE) then
		return nil
	end
	local pool = Catalog.crateItems()
	local item = pool[random:NextInteger(1, #pool)]
	InventoryService.grant(player, item.id)
	return item.id
end

function CrateService.start()
	Remotes.getFunction("OpenCrate").OnServerInvoke = CrateService.open
end

return CrateService
