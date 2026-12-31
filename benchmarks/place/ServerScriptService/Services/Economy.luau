-- Coin costs that are not shop purchases.
local PlayerData = require(script.Parent.PlayerData)

local Economy = {}

Economy.REPAIR_RATE = 0.25

-- Charges the player for an item. The balance never goes below zero.
function Economy.settle(player: Player, price: number)
	local owed = math.min(price, PlayerData.get(player).coins)
	PlayerData.spendCoins(player, owed)
end

function Economy.repairCost(price: number): number
	return math.ceil(price * Economy.REPAIR_RATE)
end

return Economy
