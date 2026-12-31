-- Keeps the latest quest text for the quest window.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Remotes = require(ReplicatedStorage:WaitForChild("Shared").Remotes)

Remotes.getEvent("QuestUpdated").OnClientEvent:Connect(function(lines)
	Players.LocalPlayer:SetAttribute("QuestText", table.concat(lines, "\n"))
end)
