-- Exact text for logs. Not used by the interface.
local DebugFormat = {}

function DebugFormat.formatNumber(value: number): string
	return string.format("%.3f", value)
end

function DebugFormat.pair(key: string, value: any): string
	return key .. "=" .. tostring(value)
end

return DebugFormat
