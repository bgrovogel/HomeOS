import { describe, expect, it } from "vitest";
import {
	adjustTemperature,
	applyScene,
	clampElevation,
	clampFieldOfView,
	clampPitch,
	clampZoom,
	easeTowards,
	guidedStops,
	initialHomeState,
	litCount,
	overviewView,
	placeLabels,
	roomAt,
	rooms,
	roomView,
	setBrightness,
	stopFor,
	toggleFan,
	toggleGarage,
	toggleLight,
	toggleShades,
	topView,
	tourRooms,
	walkEntryStop,
} from "./src/features/house/house-model";

const familyRoom = rooms.findIndex((room) => room.name === "Family");
const kitchen = rooms.findIndex((room) => room.name === "Kitchen");
const dining = rooms.findIndex((room) => room.name === "Dining");

describe("synthetic house layout", () => {
	it("keeps each guided camera position inside its room", () => {
		// Arrange
		const positions = guidedStops;
		// Act
		const occupiedRooms = positions.map(({ east, south }) =>
			roomAt(east, south),
		);
		// Assert
		expect(occupiedRooms, "Guided views enter the room they describe").toEqual(
			positions.map(({ room }) => room),
		);
	});

	it("keeps the nineteen demo controls in their established order", () => {
		// Arrange
		const expected = [
			"Primary",
			"Patio",
			"Dining",
			"Ensuite",
			"Closet",
			"Family",
			"Kitchen",
			"Bedroom 2",
			"Laundry",
			"Storage",
			"Flex",
			"Bedroom 3",
			"Bath 2",
			"Garage",
			"Foyer",
			"Bath 3",
			"Bedroom 4",
			"Porch",
			"Pantry",
		];
		// Act
		const names = rooms.map((room) => room.name);
		// Assert
		expect(names, "Room order drives tour, scenes and room selection").toEqual(
			expected,
		);
	});

	it.each([
		[11, 25, "Family"],
		[7, 8, "Kitchen"],
		[10, 47, "Garage"],
		[42, 22, "Primary"],
	] as const)(
		"finds the room under floor point %s, %s",
		(east, south, name) => {
			// Arrange
			const expected = rooms.findIndex((room) => room.name === name);
			// Act
			const found = roomAt(east, south);
			// Assert
			expect(
				found,
				"Clicking the floor should select the room beneath it",
			).toBe(expected);
		},
	);

	it.each([
		[-1, 10],
		[66, 10],
		[24, 80],
	] as const)(
		"finds no room outside the footprint at %s, %s",
		(east, south) => {
			// Arrange
			const outside = -1;
			// Act
			const found = roomAt(east, south);
			// Assert
			expect(found, "Points off the slab should not select a room").toBe(
				outside,
			);
		},
	);
});

describe("simulated home controls", () => {
	it("starts in the legacy daytime state with every light off", () => {
		// Arrange
		const roomCount = rooms.length;
		// Act
		const state = initialHomeState();
		// Assert
		expect(state, "The legacy demo starts by day with the fan running").toEqual(
			{
				lights: new Array(roomCount).fill(0),
				fan: true,
				shadesClosed: false,
				garageOpen: false,
				temperature: 72,
				night: false,
			},
		);
	});

	it("toggles a room light between off and 95 percent", () => {
		// Arrange
		const state = initialHomeState();
		// Act
		const switchedOn = toggleLight(state, kitchen);
		const switchedOff = toggleLight(switchedOn, kitchen);
		// Assert
		expect(
			[
				switchedOn.lights[kitchen],
				switchedOff.lights[kitchen],
				state.lights[kitchen],
			],
			"Light toggles like the legacy button and never mutates earlier state",
		).toEqual([95, 0, 0]);
	});

	it.each([
		[40, 40],
		[-5, 0],
		[140, 100],
		[33.6, 34],
		[Number.NaN, 0],
	] as const)("stores brightness %s as %s", (requested, stored) => {
		// Arrange
		const state = initialHomeState();
		// Act
		const updated = setBrightness(state, familyRoom, requested);
		// Assert
		expect(
			updated.lights[familyRoom],
			"Brightness stays a whole percentage between 0 and 100",
		).toBe(stored);
	});

	it("ignores light changes for an unknown room", () => {
		// Arrange
		const state = initialHomeState();
		// Act
		const toggled = toggleLight(state, 99);
		const dimmed = setBrightness(state, -1, 50);
		// Assert
		expect(
			[toggled, dimmed],
			"An unknown room should leave the simulated state unchanged",
		).toEqual([state, state]);
	});

	it("applies the evening scene to the legacy six rooms at 88 percent", () => {
		// Arrange
		const state = toggleLight(initialHomeState(), 0);
		// Act
		const evening = applyScene(state, "evening");
		// Assert
		expect(
			[
				evening.night,
				litCount(evening),
				evening.lights[0],
				evening.lights[familyRoom],
			],
			"Evening dims daylight and lights patio, dining, family, kitchen, foyer and bedroom 4",
		).toEqual([true, 6, 0, 88]);
	});

	it("returns to daylight with lights off for the day scene", () => {
		// Arrange
		const evening = applyScene(initialHomeState(), "evening");
		// Act
		const day = applyScene(evening, "day");
		// Assert
		expect(
			[day.night, litCount(day)],
			"Day restores daylight and turns every light off",
		).toEqual([false, 0]);
	});

	it("turns every light off without changing the time of day", () => {
		// Arrange
		const evening = applyScene(initialHomeState(), "evening");
		// Act
		const dark = applyScene(evening, "off");
		// Assert
		expect(
			[dark.night, litCount(dark)],
			"All lights off keeps the evening sky",
		).toEqual([true, 0]);
	});

	it("toggles the fan, shades and garage independently", () => {
		// Arrange
		const state = initialHomeState();
		// Act
		const changed = toggleGarage(toggleShades(toggleFan(state)));
		// Assert
		expect(
			[changed.fan, changed.shadesClosed, changed.garageOpen],
			"Each simulated device flips only its own state",
		).toEqual([false, true, true]);
	});

	it.each([
		[72, 1, 73],
		[72, -1, 71],
		[85, 1, 85],
		[58, -1, 58],
	] as const)(
		"moves the thermostat from %s by %s to %s",
		(start, delta, end) => {
			// Arrange
			const state = { ...initialHomeState(), temperature: start };
			// Act
			const updated = adjustTemperature(state, delta);
			// Assert
			expect(
				updated.temperature,
				"The simulated thermostat stays between 58 and 85 °F",
			).toBe(end);
		},
	);
});

describe("camera views", () => {
	it("frames a selected room the way the legacy close-up does", () => {
		// Arrange
		const room = rooms[kitchen];
		// Act
		const view = roomView(kitchen);
		// Assert
		expect(
			view,
			"Close-up centres the room, sizes it from its longest side and tilts down",
		).toEqual({
			east: (room?.east ?? 0) + (room?.width ?? 0) / 2,
			south: (room?.south ?? 0) + (room?.depth ?? 0) / 2,
			size: 18 * 1.7 + 6,
			elevation: 0.78,
			yaw: 0.48,
		});
	});

	it("turns the family room close-up toward the media wall", () => {
		// Arrange
		const expectedYaw = -0.95;
		// Act
		const view = roomView(familyRoom);
		// Assert
		expect(view.yaw, "The family close-up faces the media wall").toBe(
			expectedYaw,
		);
	});

	it("falls back to the overview for an unknown room", () => {
		// Arrange
		const unknown = 42;
		// Act
		const view = roomView(unknown);
		// Assert
		expect(view, "An unknown room should keep the overview").toEqual(
			overviewView,
		);
	});

	it("looks straight down for the top view", () => {
		// Arrange
		const straightDown = Math.PI / 2;
		// Act
		const view = topView;
		// Assert
		expect(
			[view.yaw, view.size, view.elevation],
			"Top view is a north-up plan of the whole floor",
		).toEqual([0, 86, Math.floor(straightDown * 10000) / 10000]);
	});

	it.each([
		[10, 15],
		[60, 60],
		[200, 155],
	] as const)("clamps orbit zoom %s to %s", (requested, clamped) => {
		// Arrange
		const size = requested;
		// Act
		const result = clampZoom(size);
		// Assert
		expect(result, "Orbit zoom stays inside the legacy range").toBe(clamped);
	});

	it.each([
		[0.1, 0.29],
		[1, 1],
		[2, 1.5707],
	] as const)("clamps orbit elevation %s to %s", (requested, clamped) => {
		// Arrange
		const elevation = requested;
		// Act
		const result = clampElevation(elevation);
		// Assert
		expect(result, "Orbit tilt stays between low angle and top-down").toBe(
			clamped,
		);
	});

	it.each([
		[20, 36],
		[72, 72],
		[140, 100],
	] as const)("clamps walk field of view %s to %s", (requested, clamped) => {
		// Arrange
		const fieldOfView = requested;
		// Act
		const result = clampFieldOfView(fieldOfView);
		// Assert
		expect(result, "Walkthrough zoom stays inside the legacy range").toBe(
			clamped,
		);
	});

	it.each([
		[-2, -1.3],
		[0.2, 0.2],
		[1.4, 0.9],
	] as const)("clamps walk pitch %s to %s", (requested, clamped) => {
		// Arrange
		const pitch = requested;
		// Act
		const result = clampPitch(pitch);
		// Assert
		expect(result, "Looking up and down stays inside the legacy range").toBe(
			clamped,
		);
	});

	it("eases every camera value toward its goal", () => {
		// Arrange
		const goal = { ...overviewView, size: 50 };
		const current = { ...overviewView, size: 100 };
		// Act
		const halfway = easeTowards(current, goal, 0.5);
		const arrived = easeTowards(current, goal, 1);
		// Assert
		expect(
			[halfway.size, arrived],
			"Easing moves part way and reaches the goal at full weight",
		).toEqual([75, goal]);
	});
});

describe("guided interior views", () => {
	it("keeps the five legacy viewpoints in order", () => {
		// Arrange
		const expected = [
			"Family room",
			"Kitchen",
			"Island",
			"Dining",
			"Media wall",
		];
		// Act
		const names = guidedStops.map((stop) => stop.name);
		// Assert
		expect(names, "Guided views follow the legacy walkthrough").toEqual(
			expected,
		);
	});

	it.each([
		[5, 0],
		[-1, 4],
		[7, 2],
	] as const)("wraps viewpoint %s to %s", (requested, wrapped) => {
		// Arrange
		const index = requested;
		// Act
		const stop = stopFor(index);
		// Assert
		expect(stop.index, "Previous and next wrap around the walkthrough").toBe(
			wrapped,
		);
	});

	it.each([
		[kitchen, 1],
		[dining, 3],
		[0, 0],
	] as const)(
		"enters the walkthrough from room %s at viewpoint %s",
		(room, stop) => {
			// Arrange
			const selected = room;
			// Act
			const entry = walkEntryStop(selected);
			// Assert
			expect(
				entry,
				"Walk starts at the viewpoint nearest the selected room",
			).toBe(stop);
		},
	);

	it("tours the eight legacy rooms", () => {
		// Arrange
		const expected = [
			"Family",
			"Kitchen",
			"Dining",
			"Patio",
			"Primary",
			"Flex",
			"Garage",
			"Foyer",
		];
		// Act
		const names = tourRooms.map((index) => rooms[index]?.name);
		// Assert
		expect(names, "The tour visits the legacy sequence").toEqual(expected);
	});
});

describe("room labels", () => {
	it("hides labels for small rooms, overlaps and points near the edges", () => {
		// Arrange
		const points = rooms.map((_, index) => ({
			index,
			left: 200 + index * 100,
			top: 300,
		}));
		const crowded = { index: familyRoom, left: 210, top: 305 };
		const overlapping = points.map((point) =>
			point.index === familyRoom ? crowded : point,
		);
		// Act
		const visible = placeLabels(overlapping, { width: 1200, height: 800 });
		// Assert
		expect(
			visible,
			"Only unobstructed large-room labels inside the margins are shown",
		).toEqual([0, 1, 2, 6, 7]);
	});
});
