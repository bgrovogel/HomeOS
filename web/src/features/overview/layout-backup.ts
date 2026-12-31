import { routes } from "../../shared/shell/dashboard-routes";
import { type Dashboards, normalizeLayouts } from "./dashboards";

const signature = "homeos.dashboard-layouts";
const version = 1;
/** Cap input before reading a file and again after decoding it. */
export const backupLimit = 512_000;
/** Validated presentation only, without profile identity, sync metadata or filters. */
export type LayoutBackup = ReturnType<typeof normalizeLayouts>;

function validText(value: string) {
	return Array.from(value).every((letter) => {
		const point = letter.codePointAt(0) ?? 0;
		return (
			point >= 32 &&
			(point < 127 || point > 159) &&
			(point < 0xd800 || point > 0xdfff)
		);
	});
}

// Browser storage accepts legacy defaults. A portable file must survive validation
// exactly: never let a partial or damaged import silently reset a working screen.
function matches(raw: unknown, expected: unknown): boolean {
	if (raw === expected) return true;
	if (Array.isArray(expected)) {
		return (
			Array.isArray(raw) &&
			raw.length === expected.length &&
			expected.every((entry: unknown, index: number) =>
				matches(raw[index], entry),
			)
		);
	}
	if (
		!raw ||
		!expected ||
		typeof raw !== "object" ||
		typeof expected !== "object" ||
		Array.isArray(raw)
	)
		return false;
	const source = raw as Record<string, unknown>;
	return (
		Object.keys(source).length === Object.keys(expected).length &&
		Object.entries(expected).every(
			([key, value]) =>
				Object.hasOwn(source, key) && matches(source[key], value),
		)
	);
}

function supported(plan: LayoutBackup) {
	return plan.boards.every(
		(board) =>
			board.id <= 2147483647 &&
			validText(board.name) &&
			board.tiles.every(
				({ style }) =>
					validText(style.heading) &&
					(!style.shortcut ||
						routes.some((route) => route.id === style.shortcut)),
			),
	);
}

/** Check one complete file without changing browser data or starting widget requests. */
export function parseBackup(raw: string): LayoutBackup {
	if (
		raw.length > backupLimit ||
		new TextEncoder().encode(raw).byteLength > backupLimit
	)
		throw Error("Dashboard backup exceeds the file limit.");
	const data: unknown = JSON.parse(raw);
	const plan = normalizeLayouts(raw);
	if (
		!matches(data, { format: signature, version, ...plan }) ||
		!supported(plan)
	)
		throw Error("Unsupported dashboard backup.");
	return plan;
}

/** Produce a readable, versioned archive from the same allowlist as display sync. */
export function encodeBackup(library: Dashboards) {
	const text = JSON.stringify({
		format: signature,
		version,
		active: library.active().id,
		boards: library.share(),
	});
	parseBackup(text);
	return text;
}
