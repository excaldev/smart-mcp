local TableUtil = {}

function TableUtil.count(source: { [any]: any }): number
	local total = 0
	for _ in source do
		total += 1
	end
	return total
end

function TableUtil.map(source: { any }, transform: (any) -> any): { any }
	local result = table.create(#source)
	for index, value in source do
		result[index] = transform(value)
	end
	return result
end

return TableUtil
