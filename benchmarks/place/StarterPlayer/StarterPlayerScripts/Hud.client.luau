-- Coins and round time at the top of the screen.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local NumberFormat = require(ReplicatedStorage.Shared.NumberFormat)

local player = Players.LocalPlayer
local coins = player:WaitForChild("leaderstats"):WaitForChild("Coins")
local state = ReplicatedStorage:WaitForChild("RoundState")

local gui = Instance.new("ScreenGui")
gui.Name = "Hud"
gui.ResetOnSpawn = false

local label = Instance.new("TextLabel")
label.Name = "Status"
label.AnchorPoint = Vector2.new(0.5, 0)
label.Position = UDim2.new(0.5, 0, 0, 8)
label.Size = UDim2.fromOffset(260, 32)
label.Parent = gui

local function update()
	local time = math.ceil(state.TimeLeft.Value)
	label.Text = `{NumberFormat.formatNumber(coins.Value)} coins | {state.Phase.Value} {time}`
end

coins.Changed:Connect(update)
state.Phase.Changed:Connect(update)
state.TimeLeft.Changed:Connect(update)
update()
gui.Parent = player.PlayerGui
