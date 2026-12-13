/** A rectangular room on the fictional demonstration plan, in plan units. */
export interface Room {
	readonly name: string;
	readonly east: number;
	readonly south: number;
	readonly width: number;
	readonly depth: number;
	/** Tiled rooms use stone flooring instead of oak boards. */
	readonly tiled: boolean;
	/** Small rooms never show a floating label, as in the legacy scene. */
	readonly labelled: boolean;
}

/** Simulated device state. Nothing here talks to Home Assistant or a device. */
export interface HomeState {
	readonly lights: readonly number[];
	readonly fan: boolean;
	readonly shadesClosed: boolean;
	readonly garageOpen: boolean;
	readonly temperature: number;
	readonly night: boolean;
}

/** An orbit camera target: the floor point it looks at, its yaw, tilt and visible size. */
export interface OrbitView {
	readonly east: number;
	readonly south: number;
	readonly yaw: number;
	readonly elevation: number;
	readonly size: number;
}

/** One guided interior viewpoint from the legacy walkthrough. */
export interface GuidedStop {
	readonly name: string;
	readonly room: number;
	readonly east: number;
	readonly south: number;
	readonly heading: number;
}

/** A whole-home lighting scene. */
export type HomeScene = "day" | "evening" | "off";

const tiledRooms = new Set([1, 3, 8, 12, 13, 15, 17]);
const unlabelledRooms = new Set([3, 4, 8, 9, 12, 15, 17, 18]);
const eveningRooms = new Set([1, 2, 5, 6, 14, 17]);

/** Dimensions of the fictional demonstration plan, in plan units. */
export const planSize = { width: 64, depth: 52 } as const;

const layout: readonly (readonly [string, number, number, number, number])[] = [
	["Primary", 35, 16, 16, 12],
	["Patio", 35, 0, 15, 16],
	["Dining", 18, 0, 17, 16],
	["Ensuite", 51, 16, 7, 12],
	["Closet", 58, 16, 6, 12],
	["Family", 0, 16, 23, 20],
	["Kitchen", 0, 0, 18, 16],
	["Bedroom 2", 35, 28, 14, 12],
	["Laundry", 18, 36, 8, 8],
	["Storage", 18, 44, 8, 8],
	["Flex", 50, 0, 14, 16],
	["Bedroom 3", 49, 28, 15, 12],
	["Bath 2", 34, 40, 7, 12],
	["Garage", 0, 36, 18, 16],
	["Foyer", 23, 16, 12, 20],
	["Bath 3", 41, 40, 9, 12],
	["Bedroom 4", 50, 40, 14, 12],
	["Porch", 26, 44, 8, 8],
	["Pantry", 26, 36, 9, 8],
];

/** Rooms in legacy order. The order drives tours, scenes and room selection. */
export const rooms: readonly Room[] = layout.map(
	([name, east, south, width, depth], index) => ({
		name,
		east,
		south,
		width,
		depth,
		tiled: tiledRooms.has(index),
		labelled: !unlabelledRooms.has(index),
	}),
);

/** The legacy guided interior viewpoints along the family room aisle. */
export const guidedStops: readonly GuidedStop[] = [
	{ name: "Family room", room: 5, east: 12, south: 30, heading: 0 },
	{ name: "Kitchen", room: 6, east: 13, south: 12, heading: 0.75 },
	{ name: "Island", room: 6, east: 4, south: 11, heading: -0.9 },
	{ name: "Dining", room: 2, east: 28, south: 13, heading: 0 },
	{ name: "Media wall", room: 5, east: 16, south: 22, heading: 1.55 },
];

/** Rooms visited, in order, by the legacy automatic tour. */
export const tourRooms: readonly number[] = [5, 6, 2, 1, 0, 10, 13, 14];

/** Milliseconds the tour rests on each room. */
export const tourDwell = 4600;

/** The legacy overview: an angled view of the whole house. */
export const overviewView: OrbitView = {
	east: planSize.width / 2,
	south: planSize.depth / 2,
	yaw: 0.47,
	elevation: 1.04,
	size: 96,
};

/** A north-up plan view of the whole floor. */
export const topView: OrbitView = {
	...overviewView,
	yaw: 0,
	elevation: 1.5707,
	size: 86,
};

/** Returns the legacy starting state: daylight, every light off, fan running. */
export function initialHomeState(): HomeState {
	return {
		lights: rooms.map(() => 0),
		fan: true,
		shadesClosed: false,
		garageOpen: false,
		temperature: 72,
		night: false,
	};
}

function withLight(state: HomeState, room: number, level: number): HomeState {
	if (!rooms[room]) return state;
	const lights = [...state.lights];
	lights[room] = level;
	return { ...state, lights };
}

/** Switches a room light between off and the legacy 95 percent. */
export function toggleLight(state: HomeState, room: number): HomeState {
	return withLight(state, room, state.lights[room] ? 0 : 95);
}

/** Sets a room light to a whole percentage between 0 and 100. */
export function setBrightness(
	state: HomeState,
	room: number,
	level: number,
): HomeState {
	const percent = Number.isFinite(level)
		? Math.min(100, Math.max(0, Math.round(level)))
		: 0;
	return withLight(state, room, percent);
}

/** Applies a whole-home scene the way the legacy Day, Evening and All off buttons do. */
export function applyScene(state: HomeState, scene: HomeScene): HomeState {
	if (scene === "off") return { ...state, lights: state.lights.map(() => 0) };
	const night = scene === "evening";
	return {
		...state,
		night,
		lights: rooms.map((_, index) =>
			night && eveningRooms.has(index) ? 88 : 0,
		),
	};
}

/** Counts rooms with a light on. */
export function litCount(state: HomeState): number {
	return state.lights.filter(Boolean).length;
}

/** Starts or stops the simulated ceiling fan. */
export function toggleFan(state: HomeState): HomeState {
	return { ...state, fan: !state.fan };
}

/** Lowers or raises the simulated family room shades. */
export function toggleShades(state: HomeState): HomeState {
	return { ...state, shadesClosed: !state.shadesClosed };
}

/** Opens or closes the simulated garage door. */
export function toggleGarage(state: HomeState): HomeState {
	return { ...state, garageOpen: !state.garageOpen };
}

/** Moves the simulated thermostat within 58 to 85 °F. */
export function adjustTemperature(state: HomeState, delta: number): HomeState {
	return {
		...state,
		temperature: Math.min(85, Math.max(58, state.temperature + delta)),
	};
}

/** Returns the room containing a floor point, or -1 off the slab. */
export function roomAt(east: number, south: number): number {
	return rooms.findIndex(
		(room) =>
			east >= room.east &&
			east < room.east + room.width &&
			south >= room.south &&
			south < room.south + room.depth,
	);
}

/** Frames one room like the legacy close-up, or the overview for an unknown room. */
export function roomView(index: number): OrbitView {
	const room = rooms[index];
	if (!room) return overviewView;
	return {
		east: room.east + room.width / 2,
		south: room.south + room.depth / 2,
		size: Math.max(room.width, room.depth) * 1.7 + 6,
		elevation: 0.78,
		yaw: index === 5 ? -0.95 : 0.48,
	};
}

function clamp(value: number, lowest: number, highest: number): number {
	return Math.min(highest, Math.max(lowest, value));
}

/** Keeps orbit zoom inside the legacy range. */
export function clampZoom(size: number): number {
	return clamp(size, 15, 155);
}

/** Keeps orbit tilt between a low angle and straight down. */
export function clampElevation(elevation: number): number {
	return clamp(elevation, 0.29, 1.5707);
}

/** Keeps walkthrough field of view inside the legacy range. */
export function clampFieldOfView(fieldOfView: number): number {
	return clamp(fieldOfView, 36, 100);
}

/** Keeps walkthrough pitch inside the legacy range. */
export function clampPitch(pitch: number): number {
	return clamp(pitch, -1.3, 0.9);
}

/** Moves each camera value part of the way toward its goal. */
export function easeTowards(
	current: OrbitView,
	goal: OrbitView,
	weight: number,
): OrbitView {
	const step = (from: number, target: number) =>
		weight >= 1 ? target : from + (target - from) * weight;
	return {
		east: step(current.east, goal.east),
		south: step(current.south, goal.south),
		yaw: step(current.yaw, goal.yaw),
		elevation: step(current.elevation, goal.elevation),
		size: step(current.size, goal.size),
	};
}

/** Returns a guided viewpoint with its wrapped index. */
export function stopFor(
	index: number,
): GuidedStop & { readonly index: number } {
	const count = guidedStops.length;
	const wrapped = ((index % count) + count) % count;
	return { ...(guidedStops[wrapped] as GuidedStop), index: wrapped };
}

/** Picks the walkthrough entry point nearest the selected room, as the legacy Walk button does. */
export function walkEntryStop(selected: number): number {
	if (selected === 6) return 1;
	if (selected === 2) return 3;
	return 0;
}

/** A projected label anchor in canvas pixels. */
export interface LabelPoint {
	readonly index: number;
	readonly left: number;
	readonly top: number;
}

/** Picks which room labels to show, skipping small rooms, edges and overlaps. */
export function placeLabels(
	points: readonly LabelPoint[],
	viewport: { readonly width: number; readonly height: number },
): number[] {
	const placed: LabelPoint[] = [];
	for (const point of points) {
		const inside =
			point.left > 42 &&
			point.left < viewport.width - 42 &&
			point.top > 75 &&
			point.top < viewport.height - 65;
		const clear = !placed.some(
			(other) =>
				Math.abs(other.left - point.left) < 82 &&
				Math.abs(other.top - point.top) < 31,
		);
		if (rooms[point.index]?.labelled && inside && clear) placed.push(point);
	}
	return placed.map((point) => point.index);
}
