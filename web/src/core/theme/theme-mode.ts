/** Browser storage keys for appearance mode and the first-paint cache. */
export const APPEARANCE_KEY = "homeos.appearance.v1";
/** Legacy MIG-10b theme key, still read once during migration. */
export const LEGACY_THEME_KEY = "homeos.preview.theme.v1";
/** First-paint cache of the resolved mode and tokens. */
export const RESOLVED_CACHE_KEY = "homeos.theme.resolved.v1";

/** Saved light, dark or system preference for this display. */
export type ThemePreference = "system" | "light" | "dark";
/** Resolved colour mode applied to the document. */
export type ResolvedMode = "light" | "dark";

/** Minimal storage surface used by the theme resolver. */
export type ThemeStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem?(key: string): void;
};

/** In-memory storage used by unit tests. */
export function createMemoryStorage(
	initial: Record<string, string> = {},
): ThemeStorage & { snapshot(): Record<string, string> } {
	const values = { ...initial };
	return {
		getItem(key) {
			const value = values[key];
			return value === undefined ? null : value;
		},
		setItem(key, value) {
			values[key] = value;
		},
		removeItem(key) {
			delete values[key];
		},
		snapshot() {
			return { ...values };
		},
	};
}

/** Formats a local calendar date as YYYY-MM-DD. */
export function localDateStamp(instant: Date): string {
	const month = String(instant.getMonth() + 1).padStart(2, "0");
	const day = String(instant.getDate()).padStart(2, "0");
	return `${instant.getFullYear()}-${month}-${day}`;
}

/** Resolves a saved preference against the current OS colour scheme. */
export function resolveColorMode(
	preference: ThemePreference,
	prefersDark: boolean,
): ResolvedMode {
	if (preference === "light" || preference === "dark") return preference;
	return prefersDark ? "dark" : "light";
}

function isPreference(value: unknown): value is ThemePreference {
	return value === "system" || value === "light" || value === "dark";
}

function readRaw(storage: ThemeStorage, key: string): string | null {
	try {
		return storage.getItem(key);
	} catch {
		return null;
	}
}

function writeRaw(storage: ThemeStorage, key: string, value: string): boolean {
	try {
		storage.setItem(key, value);
		return true;
	} catch {
		return false;
	}
}

function parseAppearance(raw: string | null): ThemePreference | undefined {
	if (!raw) return undefined;
	try {
		const parsed = JSON.parse(raw) as { mode?: unknown };
		return isPreference(parsed.mode) ? parsed.mode : undefined;
	} catch {
		return undefined;
	}
}

/** Reads the appearance preference, migrating the legacy theme key when needed. */
export function readAppearancePreference(
	storage: ThemeStorage,
): ThemePreference {
	const saved = parseAppearance(readRaw(storage, APPEARANCE_KEY));
	if (saved) return saved;
	const legacy = readRaw(storage, LEGACY_THEME_KEY);
	if (legacy === "light" || legacy === "dark") {
		writeAppearancePreference(storage, legacy);
		return legacy;
	}
	return "system";
}

/** Persists the appearance preference. Returns false when storage is unavailable. */
export function writeAppearancePreference(
	storage: ThemeStorage,
	preference: ThemePreference,
): boolean {
	const wroteAppearance = writeRaw(
		storage,
		APPEARANCE_KEY,
		JSON.stringify({ schemaVersion: 1, mode: preference }),
	);
	if (preference === "light" || preference === "dark")
		writeRaw(storage, LEGACY_THEME_KEY, preference);
	return wroteAppearance;
}

/** Writes the dated first-paint cache used by the boot script. */
export function writeResolvedCache(
	storage: ThemeStorage,
	mode: ResolvedMode,
	date: string,
): boolean {
	return writeRaw(
		storage,
		RESOLVED_CACHE_KEY,
		JSON.stringify({
			schemaVersion: 1,
			date,
			mode,
			tokens: {},
		}),
	);
}

type ThemeControllerOptions = {
	storage: ThemeStorage;
	prefersDark: () => boolean;
	applyMode: (mode: ResolvedMode) => void;
	today: () => string;
};

/** Session controller for mode preference, OS resolution and cache writes. */
export function createThemeController(options: ThemeControllerOptions) {
	let preference: ThemePreference = "system";
	let resolved: ResolvedMode = "light";
	let blocked = false;

	function probeStorage() {
		try {
			options.storage.getItem(APPEARANCE_KEY);
			blocked = false;
		} catch {
			blocked = true;
		}
	}

	function apply() {
		resolved = resolveColorMode(preference, options.prefersDark());
		options.applyMode(resolved);
		if (!blocked)
			writeResolvedCache(options.storage, resolved, options.today());
	}

	return {
		start() {
			probeStorage();
			preference = blocked
				? "system"
				: readAppearancePreference(options.storage);
			apply();
		},
		setPreference(next: ThemePreference) {
			if (!isPreference(next)) return;
			preference = next;
			if (!blocked) {
				const wrote = writeAppearancePreference(options.storage, next);
				if (!wrote) blocked = true;
			}
			apply();
		},
		preference() {
			return preference;
		},
		resolvedMode() {
			return resolved;
		},
		storageBlocked() {
			return blocked;
		},
		refreshFromOs() {
			if (preference === "system") apply();
		},
	};
}
