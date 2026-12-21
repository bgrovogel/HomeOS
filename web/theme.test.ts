import { describe, expect, it } from "vitest";
import {
	APPEARANCE_KEY,
	createMemoryStorage,
	createThemeController,
	LEGACY_THEME_KEY,
	localDateStamp,
	RESOLVED_CACHE_KEY,
	readAppearancePreference,
	resolveColorMode,
	writeAppearancePreference,
} from "./src/core/theme/theme-mode";

describe("theme mode resolver", () => {
	it("follows the OS when the preference is system", () => {
		// Arrange
		const preference = "system" as const;
		// Act
		const dark = resolveColorMode(preference, true);
		const light = resolveColorMode(preference, false);
		// Assert
		expect(
			dark,
			"System preference should resolve to dark when the OS is dark",
		).toBe("dark");
		expect(
			light,
			"System preference should resolve to light when the OS is light",
		).toBe("light");
	});

	it("honours an explicit light or dark preference over the OS", () => {
		// Arrange
		const prefersDark = true;
		// Act
		const light = resolveColorMode("light", prefersDark);
		const dark = resolveColorMode("dark", false);
		// Assert
		expect(light, "An explicit light preference should ignore a dark OS").toBe(
			"light",
		);
		expect(dark, "An explicit dark preference should ignore a light OS").toBe(
			"dark",
		);
	});

	it("defaults to system when no saved preference exists", () => {
		// Arrange
		const storage = createMemoryStorage();
		// Act
		const preference = readAppearancePreference(storage);
		// Assert
		expect(
			preference,
			"A fresh browser should follow the device light or dark setting",
		).toBe("system");
	});

	it("migrates the legacy preview theme key into the appearance preference", () => {
		// Arrange
		const storage = createMemoryStorage({
			[LEGACY_THEME_KEY]: "light",
		});
		// Act
		const preference = readAppearancePreference(storage);
		// Assert
		expect(
			preference,
			"A saved legacy light theme should become the appearance mode",
		).toBe("light");
		expect(
			storage.getItem(APPEARANCE_KEY),
			"Migration should persist the imported preference under the appearance key",
		).toContain("light");
		expect(
			storage.getItem(LEGACY_THEME_KEY),
			"The legacy key should remain readable for one release",
		).toBe("light");
	});

	it("prefers the appearance key over a leftover legacy theme key", () => {
		// Arrange
		const storage = createMemoryStorage({
			[LEGACY_THEME_KEY]: "light",
			[APPEARANCE_KEY]: JSON.stringify({ schemaVersion: 1, mode: "dark" }),
		});
		// Act
		const preference = readAppearancePreference(storage);
		// Assert
		expect(
			preference,
			"The appearance preference should win after migration",
		).toBe("dark");
	});

	it("ignores an unreadable appearance value and falls back to system", () => {
		// Arrange
		const storage = createMemoryStorage({
			[APPEARANCE_KEY]: "{not-json",
		});
		// Act
		const preference = readAppearancePreference(storage);
		// Assert
		expect(
			preference,
			"Corrupt appearance storage should not throw and should follow the OS",
		).toBe("system");
	});
});

describe("theme storage failures", () => {
	it("does not throw when localStorage is blocked", () => {
		// Arrange
		const blocked = {
			getItem() {
				throw new DOMException("Storage access denied", "SecurityError");
			},
			setItem() {
				throw new DOMException("Storage access denied", "SecurityError");
			},
			removeItem() {
				throw new DOMException("Storage access denied", "SecurityError");
			},
		};
		// Act
		const preference = readAppearancePreference(blocked);
		const wrote = writeAppearancePreference(blocked, "light");
		// Assert
		expect(
			preference,
			"Blocked storage should fall back to the system preference",
		).toBe("system");
		expect(wrote, "Blocked storage should report that the write failed").toBe(
			false,
		);
	});

	it("keeps the session usable when the controller cannot persist", () => {
		// Arrange
		const blocked = {
			getItem() {
				throw new DOMException("Storage access denied", "SecurityError");
			},
			setItem() {
				throw new DOMException("Storage access denied", "SecurityError");
			},
			removeItem() {
				throw new DOMException("Storage access denied", "SecurityError");
			},
		};
		const applied: string[] = [];
		const controller = createThemeController({
			storage: blocked,
			prefersDark: () => false,
			applyMode: (mode) => {
				applied.push(mode);
			},
			today: () => "2026-12-21",
		});
		// Act
		controller.start();
		controller.setPreference("dark");
		// Assert
		expect(
			controller.preference(),
			"The controller should keep the chosen preference in memory",
		).toBe("dark");
		expect(
			controller.resolvedMode(),
			"The controller should apply the chosen mode for this session",
		).toBe("dark");
		expect(
			controller.storageBlocked(),
			"The controller should report that storage is unavailable",
		).toBe(true);
		expect(applied, "The chosen mode should still be applied").toContain(
			"dark",
		);
	});
});

describe("resolved theme cache", () => {
	it("stamps the cache with the local date", () => {
		// Arrange
		const storage = createMemoryStorage();
		const controller = createThemeController({
			storage,
			prefersDark: () => true,
			applyMode: () => undefined,
			today: () => "2026-12-21",
		});
		// Act
		controller.start();
		const cache = JSON.parse(storage.getItem(RESOLVED_CACHE_KEY) ?? "null") as {
			date?: string;
			mode?: string;
			schemaVersion?: number;
		} | null;
		// Assert
		expect(
			cache?.schemaVersion,
			"The cache should record schema version 1",
		).toBe(1);
		expect(cache?.date, "The cache should stamp the local date").toBe(
			"2026-12-21",
		);
		expect(cache?.mode, "The cache should store the resolved mode").toBe(
			"dark",
		);
	});

	it("formats a local date stamp as YYYY-MM-DD", () => {
		// Arrange
		const instant = new Date(2026, 11, 21, 23, 15, 0);
		// Act
		const stamp = localDateStamp(instant);
		// Assert
		expect(stamp, "The local date stamp should use calendar fields").toBe(
			"2026-12-21",
		);
	});
});
