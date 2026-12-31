-- Applies each zone's rules to the players inside it.
local Players = game:GetService("Players")

local ZoneService = {}
local zones = {}

function ZoneService.at(position: Vector3)
	for _, zone in zones do
		if zone.contains(position) then
			return zone
		end
	end
	return nil
end

function ZoneService.start()
	for _, module in script.Parent.Parent.Zones:GetChildren() do
		table.insert(zones, require(module))
	end
	table.sort(zones, function(a, b)
		return a.priority > b.priority
	end)
	task.spawn(function()
		while true do
			for _, player in Players:GetPlayers() do
				local root = player.Character and player.Character:FindFirstChild("HumanoidRootPart")
				local zone = root and ZoneService.at(root.Position)
				player:SetAttribute("Zone", if zone then zone.name else "Wilds")
			end
			task.wait(1)
		end
	end)
end

return ZoneService
