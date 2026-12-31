-- The game's time. Use this instead of os.time so time can be shifted when testing.
local Workspace = game:GetService("Workspace")

local Clock = {}

Clock.SECONDS_PER_DAY = 86400

function Clock.now(): number
	return os.time() + (Workspace:GetAttribute("ClockOffset") or 0)
end

return Clock
