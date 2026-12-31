// Builds the benchmark place as a .rbxlx file. The output is the same every time.
// Hand-written scripts are in place/; the catalogue, zones and people are generated here.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'place');
const SCRIPT_KINDS = [['.server.luau', 'Script'], ['.client.luau', 'LocalScript'], ['.luau', 'ModuleScript']];

const node = (className, name, props = '', children = []) => ({ className, name, props, children });
const script = (className, name, source) =>
  node(className, name, `<ProtectedString name="Source"><![CDATA[${source}]]></ProtectedString>`);
const number = (name, value) => node('NumberValue', name, `<double name="Value">${value}</double>`);

function readFolder(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((entry) => {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) return node('Folder', entry.name, '', readFolder(path));
      const [suffix, className] = SCRIPT_KINDS.find(([end]) => entry.name.endsWith(end));
      return script(className, entry.name.slice(0, -suffix.length), readFileSync(path, 'utf8').replace(/\r\n/g, '\n'));
    });
}

const MATERIALS = ['Oak', 'Brass', 'Copper', 'Canvas', 'Silver', 'Iron', 'Pearl', 'Coral', 'Amber', 'Slate'];
const THINGS = [
  ['Lantern', 'Gear'], ['Anchor', 'Decor'], ['Tonic', 'Consumable'], ['Net', 'Gear'], ['Flag', 'Decor'],
  ['Biscuit', 'Consumable'], ['Hook', 'Gear'], ['Bell', 'Decor'], ['Broth', 'Consumable'], ['Spyglass', 'Gear'],
  ['Barrel', 'Decor'], ['Candle', 'Consumable'],
];

function catalogSource() {
  const items = [
    { id: 'Bandage', name: 'Bandage', category: 'Consumable', price: 40 },
    { id: 'Rope', name: 'Rope', category: 'Gear', price: 120 },
    { id: 'GoldenCompass', name: 'Golden Compass', category: 'Gear', price: 50000 },
  ];
  MATERIALS.forEach((material, m) => THINGS.forEach(([thing, category], t) => items.push({
    id: material + thing, name: `${material} ${thing}`, category, price: 25 + ((m * 37 + t * 53) % 90) * 5,
  })));
  const entries = items.map((item, i) => `	{
		id = "${item.id}",
		name = "${item.name}",
		category = "${item.category}",
		price = ${item.price},
		forSale = ${i < 3 || i % 7 !== 0},
		inCrates = ${i > 2 && i % 4 === 0},
		weight = ${1 + (i * 7) % 12},
		rarity = "${['Common', 'Uncommon', 'Rare'][(i * 5) % 3]}",
		description = "${item.name}, traded at the harbour since season ${1 + (i % 9)}.",
	},`);
  return `-- Every item in the game.
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local NumberFormat = require(ReplicatedStorage.Shared.NumberFormat)

export type Item = {
	id: string,
	name: string,
	category: string,
	price: number,
	forSale: boolean,
	inCrates: boolean,
	weight: number,
	rarity: string,
	description: string,
}

local ITEMS: { Item } = {
${entries.join('\n')}
}

local byId: { [string]: Item } = {}
for _, item in ITEMS do
	assert(not byId[item.id], "Duplicate item " .. item.id)
	byId[item.id] = item
end

local Catalog = {}

function Catalog.get(id: string): Item?
	return byId[id]
end

function Catalog.all(): { [string]: Item }
	return byId
end

function Catalog.priceText(id: string): string
	local item = byId[id]
	return if item then NumberFormat.formatNumber(item.price) .. " coins" else "Not sold"
end

function Catalog.shopList()
	local list = {}
	for _, item in ITEMS do
		if item.forSale then
			table.insert(list, { id = item.id, name = item.name, price = item.price, text = Catalog.priceText(item.id) })
		end
	end
	return list
end

function Catalog.crateItems(): { Item }
	local list = {}
	for _, item in ITEMS do
		if item.inCrates then
			table.insert(list, item)
		end
	end
	return list
end

return Catalog
`;
}

const ZONES = ['Docks', 'Market', 'Lighthouse', 'Shipyard', 'Cannery', 'Cliffs', 'Lagoon', 'OldTown'];
const zoneSource = (name, i) => `-- Rules for ${name}.
local ${name} = {}

${name}.name = "${name}"
${name}.priority = ${(i * 3) % 8}
${name}.music = "${['Calm', 'Busy', 'Storm'][i % 3]}"
${name}.walkSpeed = ${14 + (i % 4)}

local CENTRE = Vector3.new(${(i - 4) * 160}, 0, ${(i % 3) * 140 - 140})
local SIZE = Vector3.new(${120 + i * 5}, 80, ${110 + i * 4})

function ${name}.contains(position: Vector3): boolean
	local offset = position - CENTRE
	return math.abs(offset.X) <= SIZE.X / 2 and math.abs(offset.Z) <= SIZE.Z / 2 and math.abs(offset.Y) <= SIZE.Y
end

function ${name}.fogAt(hour: number): number
	local night = hour < 6 or hour > 20
	return if night then ${300 + i * 25} else ${900 + i * 40}
end

function ${name}.greeting(visits: number): string
	if visits == 0 then
		return "Welcome to ${name}."
	end
	return "Back at ${name} again."
end

return ${name}
`;

const NPCS = ['Marla', 'Finn', 'Odette', 'Bram', 'Sable', 'Corin', 'Tilda', 'Wes'];
const npcSource = (name, i) => `-- ${name}, who works at the ${ZONES[i]}.
local ${name} = {}

${name}.name = "${name}"
${name}.home = "${ZONES[i]}"

local REPLIES = {
	work = "I have been at the ${ZONES[i]} for ${3 + i} years.",
	weather = "${['Clear skies', 'Rain by noon', 'Wind from the east'][i % 3]}, I reckon.",
	shop = "Ask for the ${MATERIALS[i]} ${THINGS[i][0]}. It is worth the price.",
	round = "When the bell rings, be on the ${ZONES[(i + 3) % 8]} side.",
}

local SHIFT_START, SHIFT_END = ${6 + (i % 4)}, ${15 + (i % 5)}

function ${name}.isWorking(hour: number): boolean
	return hour >= SHIFT_START and hour < SHIFT_END
end

function ${name}.reply(topic: string): string
	return REPLIES[topic] or "I could not say."
end

return ${name}
`;

const part = (className, name, [x, y, z], [sx, sy, sz]) => node(className, name, `<bool name="Anchored">true</bool>
<CoordinateFrame name="CFrame"><X>${x}</X><Y>${y}</Y><Z>${z}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame>
<Vector3 name="size"><X>${sx}</X><Y>${sy}</Y><Z>${sz}</Z></Vector3>`);

export function placeTree() {
  const services = Object.fromEntries(readFolder(ROOT).map((child) => [child.name, child.children]));
  const server = services.ServerScriptService;
  server.find((child) => child.name === 'Services').children.push(script('ModuleScript', 'Catalog', catalogSource()));
  server.push(node('Folder', 'Zones', '', ZONES.map((name, i) => script('ModuleScript', name, zoneSource(name, i)))));
  server.push(node('Folder', 'Npcs', '', NPCS.map((name, i) => script('ModuleScript', name, npcSource(name, i)))));
  return [
    node('Workspace', 'Workspace', '', [
      part('Part', 'Ground', [0, -8, 0], [1024, 16, 1024]),
      part('SpawnLocation', 'SpawnLocation', [0, 0.5, 0], [12, 1, 12]),
    ]),
    node('ReplicatedStorage', 'ReplicatedStorage', '', [
      ...services.ReplicatedStorage,
      // The planted bug for the round task: a tick of 0 never counts down.
      node('Configuration', 'RoundSettings', '', [number('BreakSeconds', 3), number('RoundSeconds', 15), number('TickSeconds', 0)]),
    ]),
    node('ServerScriptService', 'ServerScriptService', '', server),
    node('StarterGui', 'StarterGui'),
    node('StarterPlayer', 'StarterPlayer', '', [
      node('StarterPlayerScripts', 'StarterPlayerScripts', '', services.StarterPlayer.find((child) => child.name === 'StarterPlayerScripts').children),
    ]),
    node('HttpService', 'HttpService', '<bool name="HttpEnabled">true</bool>'),
  ];
}

export function listScripts(nodes = placeTree(), path = []) {
  return nodes.flatMap((item) => {
    const here = [...path, item.name];
    const source = /<!\[CDATA\[([\s\S]*)\]\]>/.exec(item.props)?.[1];
    return [...(source ? [{ path: here.join('.'), source }] : []), ...listScripts(item.children, here)];
  });
}

export function buildPlace(file) {
  let id = 0;
  const xml = (item) => `<Item class="${item.className}" referent="R${id++}"><Properties><string name="Name">${item.name}</string>${item.props}</Properties>${item.children.map(xml).join('')}</Item>`;
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, `<roblox version="4">${placeTree().map(xml).join('\n')}</roblox>\n`);
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const scripts = listScripts();
  console.log(buildPlace(process.argv[2] ?? 'benchmarks/local/place.rbxlx'));
  console.log(`${scripts.length} scripts, ${scripts.reduce((sum, s) => sum + s.source.split('\n').length, 0)} lines`);
  for (const s of scripts.filter((item) => item.source.includes('formatNumber'))) console.log('  uses formatNumber:', s.path);
}
