-- Runs rounds: a short break, then a timed round, then a coin reward.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PlayerData = require(script.Parent.PlayerData)
local QuestService = require(script.Parent.QuestService)

local settings = ReplicatedStorage:WaitForChild("RoundSettings")

local MIN_WAIT = 0.25
local ROUND_REWARD = 50

local RoundService = {}

local state = Instance.new("Folder")
state.Name = "RoundState"
local phase = Instance.new("StringValue")
phase.Name = "Phase"
phase.Value = "Break"
phase.Parent = state
local number = Instance.new("IntValue")
number.Name = "Number"
number.Parent = state
local timeLeft = Instance.new("NumberValue")
timeLeft.Name = "TimeLeft"
timeLeft.Parent = state

local function countDown(seconds: number)
	local tick = settings.TickSeconds.Value
	timeLeft.Value = seconds
	while timeLeft.Value > 0 do
		task.wait(math.max(tick, MIN_WAIT))
		timeLeft.Value = math.max(timeLeft.Value - tick, 0)
	end
end

local function reward()
	for _, player in Players:GetPlayers() do
		PlayerData.addCoins(player, ROUND_REWARD)
		QuestService.advance(player, "Survivor", 1)
	end
end

function RoundService.start()
	state.Parent = ReplicatedStorage
	task.spawn(function()
		while true do
			phase.Value = "Break"
			task.wait(settings.BreakSeconds.Value)
			number.Value += 1
			phase.Value = "Round"
			countDown(settings.RoundSeconds.Value)
			phase.Value = "Results"
			reward()
			task.wait(2)
		end
	end)
end

return RoundService
