import { describe, expect, test } from "vitest";
import {
	categoryOptions,
	type DeviceEntity,
	equipmentSummary,
	favoriteEntities,
	favoriteKey,
	filterEntities,
	healthText,
	parseSnapshot,
	readFavorites,
	statusText,
	toggleFavorite,
	weatherSummary,
} from "./src/features/devices/device-model";

const entities: DeviceEntity[] = [
	{
		name: "Front porch",
		value: "idle",
		group: "Cameras",
		camera: "camera.front_porch",
		native: true,
	},
	{
		name: "Kitchen lights",
		value: "on",
		group: "Lights",
		camera: null,
		native: false,
	},
	{
		name: "Hallway",
		value: " unavailable ",
		group: "Lights",
		camera: null,
		native: false,
	},
	{
		name: "Garage power",
		value: "unavailable W",
		group: "Sensors",
		camera: null,
		native: false,
	},
	{
		name: "Home forecast",
		value: "partly-cloudy · 41°F",
		group: "Weather",
		camera: null,
		native: false,
	},
];
const everything = {
	query: "",
	group: "",
	favoritesOnly: false,
	unavailableOnly: false,
};
const clock = (value: string) => `at ${value.slice(11, 16)}`;

describe("device snapshot", () => {
	test("accepts the API contract and fills a missing camera", () => {
		// Arrange
		const data = {
			status: "updated",
			updatedAt: "2026-12-13T18:00:00Z",
			accountLinking: true,
			entities: [
				{ name: "Lamp", value: "off", group: "Lights", native: false },
			],
		};
		// Act
		const snapshot = parseSnapshot(data);
		// Assert
		expect(
			snapshot.entities[0]?.camera,
			"A missing camera means not a camera",
		).toBeNull();
	});

	test("rejects unknown statuses", () => {
		// Arrange
		const data = {
			status: "linked",
			updatedAt: null,
			accountLinking: false,
			entities: [],
		};
		// Act
		const parse = () => parseSnapshot(data);
		// Assert
		expect(parse, "Only the four legacy statuses are valid").toThrow();
	});

	test.each([
		["disconnected", null, "Disconnected", "Disconnected"],
		["connecting", null, "Connecting", "Connecting"],
		["updated", "2026-12-13T18:05:00Z", "Updated at 18:05", "Synced at 18:05"],
		[
			"stale",
			"2026-12-13T18:05:00Z",
			"Sync failed · data may be stale",
			"Sync failed · data may be stale",
		],
	] as const)(
		"%s reads as the legacy status text",
		(status, updatedAt, expectedStatus, expectedHealth) => {
			// Arrange
			const snapshot = parseSnapshot({
				status,
				updatedAt,
				accountLinking: false,
				entities: [],
			});
			// Act
			const text = statusText(snapshot, clock);
			const health = healthText(snapshot, clock);
			// Assert
			expect(text, "Settings shows the legacy status line").toBe(
				expectedStatus,
			);
			expect(health, "The health badge shortens a successful sync").toBe(
				expectedHealth,
			);
		},
	);
});

describe("device favorites", () => {
	test("uses the legacy group, name and camera key", () => {
		// Arrange
		const [camera, light] = entities;
		// Act
		const keys = [
			favoriteKey(camera as DeviceEntity),
			favoriteKey(light as DeviceEntity),
		];
		// Assert
		expect(
			keys,
			"Keys match legacy JSON.stringify([group,name,camera||''])",
		).toEqual([
			'["Cameras","Front porch","camera.front_porch"]',
			'["Lights","Kitchen lights",""]',
		]);
	});

	test.each([
		[null, []],
		["not json", []],
		['{"a":1}', []],
		['["x",2,"y"]', ["x", "y"]],
	] as const)("reads saved favorites %s safely", (raw, expected) => {
		// Arrange
		const saved = raw;
		// Act
		const favorites = readFavorites(saved);
		// Assert
		expect(favorites, "Corrupt storage must not break the page").toEqual(
			expected,
		);
	});

	test("toggles a favorite without changing the original list", () => {
		// Arrange
		const before = ["a"];
		// Act
		const added = toggleFavorite(before, "b");
		const removed = toggleFavorite(added, "a");
		// Assert
		expect([before, added, removed], "Toggling returns new lists").toEqual([
			["a"],
			["a", "b"],
			["b"],
		]);
	});

	test("lists favorites that still exist in summary order", () => {
		// Arrange
		const favorites = [
			favoriteKey(entities[1] as DeviceEntity),
			'["Lights","Gone",""]',
			favoriteKey(entities[0] as DeviceEntity),
		];
		// Act
		const names = favoriteEntities(entities, favorites).map(
			(entity) => entity.name,
		);
		// Assert
		expect(names, "Missing entities are skipped").toEqual([
			"Front porch",
			"Kitchen lights",
		]);
	});
});

describe("device filters", () => {
	test("search matches name, value and group without case", () => {
		// Arrange
		const queries = ["KITCHEN", "idle", "weather", "  "];
		// Act
		const counts = queries.map(
			(query) => filterEntities(entities, { ...everything, query }, []).length,
		);
		// Assert
		expect(counts, "Each query should match like the legacy page").toEqual([
			1, 1, 1, 5,
		]);
	});

	test("category, favorites and unavailable filters combine", () => {
		// Arrange
		const favorites = [favoriteKey(entities[2] as DeviceEntity)];
		// Act
		const lights = filterEntities(
			entities,
			{ ...everything, group: "Lights" },
			favorites,
		);
		const starred = filterEntities(
			entities,
			{ ...everything, favoritesOnly: true },
			favorites,
		);
		const missing = filterEntities(
			entities,
			{ ...everything, unavailableOnly: true },
			favorites,
		);
		// Assert
		expect(
			lights.map((entity) => entity.name),
			"Category keeps one group",
		).toEqual(["Kitchen lights", "Hallway"]);
		expect(
			starred.map((entity) => entity.name),
			"Favorites keep starred entities",
		).toEqual(["Hallway"]);
		expect(
			missing.map((entity) => entity.name),
			"Unavailable matches only the trimmed state",
		).toEqual(["Hallway"]);
	});

	test("category options count each group in order", () => {
		// Arrange
		const list = entities;
		// Act
		const options = categoryOptions(list);
		// Assert
		expect(options, "Options follow the summary order").toEqual([
			{ group: "Cameras", count: 1 },
			{ group: "Lights", count: 2 },
			{ group: "Sensors", count: 1 },
			{ group: "Weather", count: 1 },
		]);
	});
});

describe("overview device cards", () => {
	test("device states count unavailable entities like the legacy card", () => {
		// Arrange
		const one = entities.slice(1, 2);
		// Act
		const summaries = [
			equipmentSummary(entities),
			equipmentSummary(one),
			equipmentSummary([]),
		];
		// Assert
		expect(
			summaries,
			"Counts use trimmed lower-case unavailable values",
		).toEqual([
			{ total: "5 states", detail: "1 unavailable" },
			{ total: "1 state", detail: "None marked unavailable" },
			{ total: "0 states", detail: "None marked unavailable" },
		]);
	});

	test("weather uses the first weather entity", () => {
		// Arrange
		const plain = [{ ...(entities[4] as DeviceEntity), value: "sunny" }];
		// Act
		const summaries = [
			weatherSummary(entities),
			weatherSummary(plain),
			weatherSummary([]),
		];
		// Assert
		expect(
			summaries,
			"Legacy fallbacks are a dash and No weather data",
		).toEqual([
			{ total: "41°F", detail: "partly cloudy" },
			{ total: "—", detail: "sunny" },
			{ total: "—", detail: "No weather data" },
		]);
	});
});
