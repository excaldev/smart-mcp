-- Loads the people in the harbour and answers what they say.
local NpcService = {}
local people = {}

function NpcService.talk(name: string, topic: string): string
	local person = people[name]
	return if person then person.reply(topic) else "Nobody is here."
end

function NpcService.start()
	for _, module in script.Parent.Parent.Npcs:GetChildren() do
		local person = require(module)
		people[person.name] = person
	end
end

return NpcService
