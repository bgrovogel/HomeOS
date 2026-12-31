import * as v from "valibot";

const entityShape = v.strictObject({
	id: v.string(),
	name: v.string(),
	value: v.string(),
	group: v.string(),
	camera: v.boolean(),
	native: v.boolean(),
});
const snapshotShape = v.strictObject({
	status: v.picklist([
		"disconnected",
		"connecting",
		"updated",
		"stale",
		"relink",
	]),
	updatedAt: v.nullable(v.string()),
	accountLinking: v.boolean(),
	manualToken: v.optional(v.boolean(), false),
	connectionMethod: v.optional(
		v.picklist(["none", "account", "token", "unknown"]),
		"unknown",
	),
	entities: v.array(entityShape),
});

export type DeviceEntity = Readonly<v.InferOutput<typeof entityShape>>;
export type DeviceSnapshot = Readonly<v.InferOutput<typeof snapshotShape>>;
export type DeviceFilter = Readonly<{
	query: string;
	group: string;
	favoritesOnly: boolean;
	unavailableOnly: boolean;
}>;
export type CategoryOption = Readonly<{ group: string; count: number }>;
export type CardSummary = Readonly<{ total: string; detail: string }>;
type TimeFormat = (value: string) => string;

const staleText = "Sync failed · data may be stale";

export function parseSnapshot(data: unknown): DeviceSnapshot {
	return v.parse(snapshotShape, data);
}

export function localTime(value: string): string {
	return new Date(value).toLocaleTimeString();
}

export function statusText(
	snapshot: DeviceSnapshot,
	format: TimeFormat = localTime,
): string {
	if (snapshot.status === "updated" && snapshot.updatedAt)
		return `Updated ${format(snapshot.updatedAt)}`;
	if (snapshot.status === "stale") return staleText;
	if (snapshot.status === "relink") return "Connect Home Assistant again";
	return snapshot.status === "connecting" ? "Connecting" : "Disconnected";
}

/** Describes the saved connection separately from its last sync result. */
export function connectionText(snapshot: DeviceSnapshot): string {
	if (snapshot.status === "disconnected") return "";
	if (snapshot.status === "relink")
		return "A saved Home Assistant connection cannot be read";
	if (snapshot.connectionMethod === "account")
		return "Home Assistant account linked";
	if (snapshot.connectionMethod === "token")
		return "Home Assistant connected using a manual token";
	return "Home Assistant connection configured";
}

export function healthText(
	snapshot: DeviceSnapshot,
	format: TimeFormat = localTime,
): string {
	const text = statusText(snapshot, format);
	return text.startsWith("Updated ") ? `Synced ${text.slice(8)}` : text;
}

export function favoriteKey(entity: DeviceEntity): string {
	return entity.id;
}

/**
 * Stars used to be saved as [group, name, camera]. Replaces each one that still matches a device
 * with that device's identifier, and returns the same list when there is nothing to move.
 */
export function migrateFavorites(
	favorites: string[],
	entities: readonly DeviceEntity[],
): string[] {
	let moved = false;
	const next = favorites.flatMap((entry) => {
		const ids = entities
			.filter(
				(entity) =>
					entry.startsWith(
						JSON.stringify([entity.group, entity.name]).slice(0, -1),
					) && entry.startsWith("["),
			)
			.map((entity) => entity.id);
		moved ||= ids.length > 0;
		return ids.length ? ids : [entry];
	});
	return moved ? [...new Set(next)] : favorites;
}

export function readFavorites(raw: string | null): string[] {
	try {
		const saved: unknown = JSON.parse(raw ?? "[]");
		return Array.isArray(saved)
			? saved.filter((entry): entry is string => typeof entry === "string")
			: [];
	} catch {
		return [];
	}
}

export function toggleFavorite(
	favorites: readonly string[],
	key: string,
): string[] {
	return favorites.includes(key)
		? favorites.filter((entry) => entry !== key)
		: [...favorites, key];
}

export function favoriteEntities(
	entities: readonly DeviceEntity[],
	favorites: readonly string[],
): DeviceEntity[] {
	const starred = new Set(favorites);
	return entities.filter((entity) => starred.has(favoriteKey(entity)));
}

/** Keep inventory counts, filters and the state badge consistent. */
export function isUnavailable(entity: DeviceEntity): boolean {
	return entity.value.trim().toLowerCase() === "unavailable";
}

export function filterEntities(
	entities: readonly DeviceEntity[],
	filter: DeviceFilter,
	favorites: readonly string[],
): DeviceEntity[] {
	const query = filter.query.trim().toLowerCase();
	const starred = new Set(favorites);
	return entities.filter(
		(entity) =>
			(!query ||
				`${entity.name} ${entity.value} ${entity.group}`
					.toLowerCase()
					.includes(query)) &&
			(!filter.group || entity.group === filter.group) &&
			(!filter.favoritesOnly || starred.has(favoriteKey(entity))) &&
			(!filter.unavailableOnly || isUnavailable(entity)),
	);
}

export function categoryOptions(
	entities: readonly DeviceEntity[],
): CategoryOption[] {
	const counts = new Map<string, number>();
	for (const entity of entities)
		counts.set(entity.group, (counts.get(entity.group) ?? 0) + 1);
	return [...counts].map(([group, count]) => ({ group, count }));
}

export function equipmentSummary(
	entities: readonly DeviceEntity[],
): CardSummary {
	const missing = entities.filter(isUnavailable).length;
	return {
		total: `${entities.length} ${entities.length === 1 ? "state" : "states"}`,
		detail: missing ? `${missing} unavailable` : "None marked unavailable",
	};
}

export function weatherSummary(entities: readonly DeviceEntity[]): CardSummary {
	const weather = entities.find((entity) => entity.group === "Weather");
	if (!weather) return { total: "—", detail: "No weather data" };
	const [sky = "", degrees] = weather.value.split(" · ");
	return { total: degrees || "—", detail: sky.replaceAll("-", " ") };
}
