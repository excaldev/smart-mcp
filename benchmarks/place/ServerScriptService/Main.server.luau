-- Starts every service in order.
local Services = script.Parent.Services

local ORDER = {
	"PlayerData",
	"LeaderboardService",
	"InventoryService",
	"ShopService",
	"CrateService",
	"RepairService",
	"QuestService",
	"ZoneService",
	"NpcService",
	"RoundService",
	"Diagnostics",
}

for _, name in ORDER do
	require(Services[name]).start()
end
