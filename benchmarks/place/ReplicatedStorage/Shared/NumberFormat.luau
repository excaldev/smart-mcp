-- Turns numbers into short text for the interface.
local NumberFormat = {}

local SUFFIXES = { { 1e9, "B" }, { 1e6, "M" }, { 1e3, "K" } }

function NumberFormat.formatNumber(value: number): string
	for _, entry in SUFFIXES do
		local size, suffix = entry[1] :: number, entry[2] :: string
		if math.abs(value) >= size then
			local text = string.format("%.1f", value / size)
			return (string.gsub(text, "%.0$", "")) .. suffix
		end
	end
	return tostring(math.floor(value))
end

function NumberFormat.percent(value: number): string
	return string.format("%d%%", math.round(value * 100))
end

return NumberFormat
