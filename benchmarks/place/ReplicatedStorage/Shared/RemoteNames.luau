-- Every remote the game uses. The server creates them from this list.
return {
	Functions = { "BuyItem", "GetShopList", "GetInventory", "OpenCrate", "RepairItem" },
	Events = { "Notify", "QuestUpdated" },
}
