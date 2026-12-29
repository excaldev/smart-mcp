import MetadataHandlers from "./MetadataHandlers";
import PeerRole from "../PeerRole";
import SourceWatch from "../SourceWatch";
import Utils from "../Utils";

const { getInstancePath, readScriptSource } = Utils;

/** execute_luau; with check_source it also reports scripts whose source changed while the code ran. */
function executeLuau(requestData: Record<string, unknown>): unknown {
	if (requestData.check_source !== true) return MetadataHandlers.executeLuau(requestData);

	// A playtest's changes are discarded when it stops.
	if (PeerRole.detect() !== "edit") {
		return { ...MetadataHandlers.executeLuau(requestData), sourceCheck: { skipped: "playtest" } };
	}
	const before = SourceWatch.snapshot(game, readScriptSource);
	const result = MetadataHandlers.executeLuau(requestData);
	const after = SourceWatch.snapshot(game, readScriptSource);
	return { ...result, sourceCheck: SourceWatch.compare(before, after, getInstancePath) };
}

export = { executeLuau };
