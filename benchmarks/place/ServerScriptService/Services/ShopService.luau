-- Buying items with coins.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Format = require(ReplicatedStorage.Shared.NumberFormat)
local Remotes = require(ReplicatedStorage.Shared.Remotes)
local Catalog = require(script.Parent.Catalog)
local InventoryService = require(script.Parent.InventoryService)
local PlayerData = require(script.Parent.PlayerData)

local ShopService = {}

function ShopService.purchase(player: Player, itemId: any): (boolean, string)
	local item = if typeof(itemId) == "string" then Catalog.get(itemId) else nil
	if not item or not item.forSale then
		return false, "That item is not for sale."
	end
	if not PlayerData.spendCoins(player, item.price) then
		return false, "You need " .. Format.formatNumber(item.price) .. " coins."
	end
	InventoryService.grant(player, item.id)
	Remotes.getEvent("Notify"):FireClient(player, "Bought " .. item.name)
	return true, "Bought " .. item.name
end

function ShopService.start()
	Remotes.getFunction("BuyItem").OnServerInvoke = ShopService.purchase
	Remotes.getFunction("GetShopList").OnServerInvoke = function()
		return Catalog.shopList()
	end
end

return ShopService
