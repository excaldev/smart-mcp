-- Builds the price list the shop window shows.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Numbers = require(Shared.NumberFormat)
local Remotes = require(Shared.Remotes)

local prices = {}
for _, item in Remotes.getFunction("GetShopList"):InvokeServer() do
	prices[item.id] = item.name .. " - " .. Numbers.formatNumber(item.price)
end

Remotes.getEvent("Notify").OnClientEvent:Connect(function(text)
	print("[shop]", text)
end)
