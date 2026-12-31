-- Writes a one-line summary to the log when the server starts.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local DebugFormat = require(ReplicatedStorage.Shared.DebugFormat)
local TableUtil = require(ReplicatedStorage.Shared.TableUtil)
local Catalog = require(script.Parent.Catalog)

local Diagnostics = {}

function Diagnostics.start()
	local items = TableUtil.count(Catalog.all())
	print("[harbour]", DebugFormat.pair("items", items), DebugFormat.formatNumber(os.clock()))
end

return Diagnostics
