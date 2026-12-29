// Finds scripts whose source changed while other code ran. Writes made after
// that code returns (task.delay, event handlers) are not seen, and an edit by
// the user or another plugin in the same moment is reported too.

const MAX_REPORTED = 20;

// Studio's own scripts: thousands of them, and not part of the place.
const STUDIO_SERVICES = new Set(["CoreGui", "CorePackages", "PluginGuiService", "RobloxPluginGuiService"]);

type Sources = Map<LuaSourceContainer, string>;

function snapshot(root: Instance, read: (instance: LuaSourceContainer) => string): Sources {
	const sources: Sources = new Map();
	const record = (instance: Instance) => {
		if (!instance.IsA("LuaSourceContainer")) return;
		const [ok, source] = pcall(() => read(instance));
		if (ok) sources.set(instance, source as string);
	};
	for (const service of root.GetChildren()) {
		if (STUDIO_SERVICES.has(service.ClassName)) continue;
		record(service);
		for (const descendant of service.GetDescendants()) record(descendant);
	}
	return sources;
}

/** An added script counts only when it has source: an empty one holds nothing to validate. */
function compare(before: Sources, after: Sources, getPath: (instance: Instance) => string) {
	const changes: { path: string; change: "edited" | "added" }[] = [];
	let total = 0;
	after.forEach((source, instance) => {
		const previous = before.get(instance);
		if (previous === source || (previous === undefined && source === "")) return;
		total++;
		if (changes.size() < MAX_REPORTED) {
			changes.push({ path: getPath(instance), change: previous === undefined ? "added" : "edited" });
		}
	});
	return { total, changes };
}

export = { snapshot, compare };
