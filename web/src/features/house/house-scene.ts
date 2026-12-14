import { OrthographicCamera } from "three/src/cameras/OrthographicCamera.js";
import { PerspectiveCamera } from "three/src/cameras/PerspectiveCamera.js";
import {
	AdditiveBlending,
	PCFSoftShadowMap,
	RepeatWrapping,
	SRGBColorSpace,
} from "three/src/constants.js";
import type { BufferGeometry } from "three/src/core/BufferGeometry.js";
import { Object3D } from "three/src/core/Object3D.js";
import { Raycaster } from "three/src/core/Raycaster.js";
import { BoxGeometry } from "three/src/geometries/BoxGeometry.js";
import { CylinderGeometry } from "three/src/geometries/CylinderGeometry.js";
import { PlaneGeometry } from "three/src/geometries/PlaneGeometry.js";
import { DirectionalLight } from "three/src/lights/DirectionalLight.js";
import { HemisphereLight } from "three/src/lights/HemisphereLight.js";
import { PointLight } from "three/src/lights/PointLight.js";
import { MeshBasicMaterial } from "three/src/materials/MeshBasicMaterial.js";
import { MeshStandardMaterial } from "three/src/materials/MeshStandardMaterial.js";
import type { Matrix4 } from "three/src/math/Matrix4.js";
import { Plane } from "three/src/math/Plane.js";
import { Vector2 } from "three/src/math/Vector2.js";
import { Vector3 } from "three/src/math/Vector3.js";
import { Group } from "three/src/objects/Group.js";
import { InstancedMesh } from "three/src/objects/InstancedMesh.js";
import { Mesh } from "three/src/objects/Mesh.js";
import type { WebGLRenderer } from "three/src/renderers/WebGLRenderer.js";
import { Scene } from "three/src/scenes/Scene.js";
import { CanvasTexture } from "three/src/textures/CanvasTexture.js";
import {
	clampElevation,
	clampFieldOfView,
	clampPitch,
	clampZoom,
	easeTowards,
	guidedStops,
	type HomeState,
	initialHomeState,
	type OrbitView,
	overviewView,
	placeLabels,
	planSize,
	type Room,
	roomAt,
	rooms,
	roomView,
	stopFor,
	tourDwell,
	tourRooms,
} from "./house-model";

/** Events the scene reports back to the Angular view. */
export interface SceneEvents {
	/** A click on the floor picked a room. */
	readonly picked: (room: number) => void;
	/** The automatic tour moved to a room. */
	readonly toured: (room: number) => void;
	/** Dragging, zooming or rotating interrupted the tour. */
	readonly interrupted: () => void;
}

/** Imperative control over the rendered house. */
export interface HouseScene {
	readonly update: (state: HomeState) => void;
	readonly frame: (view: OrbitView) => void;
	readonly rotate: (direction: number) => void;
	readonly zoom: (factor: number) => void;
	readonly walk: (stop: number) => void;
	readonly leave: () => void;
	readonly faceShades: () => void;
	readonly tour: (active: boolean) => void;
	readonly labels: (visible: boolean) => void;
	readonly reduceMotion: (reduced: boolean) => void;
	readonly dispose: () => void;
}

/** Creates a WebGL renderer. Passed in so the renderer loads in its own lazy chunk. */
export type RendererFactory = () => WebGLRenderer;

const cream = 0xf7eedc;
const oak = 0xb77d50;
const walnut = 0x694733;
const stone = 0xd5c8b8;
const coal = 0x27373e;
const green = 0x44736b;
const boards = 0xc49a73;

interface Batch {
	readonly geometry: BufferGeometry;
	readonly material: MeshStandardMaterial;
	readonly matrices: Matrix4[];
}

class HouseBuilder {
	readonly cube = new BoxGeometry();
	readonly cylinder = new CylinderGeometry(0.5, 0.5, 1, 24);
	readonly materials = new Map<number, MeshStandardMaterial>();
	private readonly batches = new Map<string, Batch>();
	private readonly placement = new Object3D();

	material(color: number): MeshStandardMaterial {
		let found = this.materials.get(color);
		if (!found) {
			found = new MeshStandardMaterial({ color, roughness: 0.82 });
			this.materials.set(color, found);
		}
		return found;
	}

	box(
		east: number,
		south: number,
		width: number,
		depth: number,
		height: number,
		color: number,
		base = 0,
		options: {
			geometry?: BufferGeometry;
			parent?: Object3D;
			turn?: number;
		} = {},
	): void {
		const geometry = options.geometry ?? this.cube;
		const material = this.material(color);
		this.placement.position.set(east, base + height / 2, south);
		this.placement.scale.set(width, height, depth);
		this.placement.rotation.set(0, options.turn ?? 0, 0);
		this.placement.updateMatrix();
		if (options.parent) {
			const mesh = new Mesh(geometry, material);
			mesh.applyMatrix4(this.placement.matrix);
			options.parent.add(mesh);
			return;
		}
		const key = `${color}:${geometry.id}`;
		let batch = this.batches.get(key);
		if (!batch) {
			batch = { geometry, material, matrices: [] };
			this.batches.set(key, batch);
		}
		batch.matrices.push(this.placement.matrix.clone());
	}

	column(
		east: number,
		south: number,
		width: number,
		depth: number,
		height: number,
		color: number,
		base = 0,
		parent?: Object3D,
	): void {
		this.box(east, south, width, depth, height, color, base, {
			geometry: this.cylinder,
			...(parent ? { parent } : {}),
		});
	}

	commit(scene: Scene): void {
		for (const batch of this.batches.values()) {
			const mesh = new InstancedMesh(
				batch.geometry,
				batch.material,
				batch.matrices.length,
			);
			batch.matrices.forEach((matrix, index) => {
				mesh.setMatrixAt(index, matrix);
			});
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			scene.add(mesh);
		}
	}
}

function glowTexture(): CanvasTexture {
	const canvas = document.createElement("canvas");
	canvas.width = 128;
	canvas.height = 128;
	const pen = canvas.getContext("2d");
	if (pen) {
		const gradient = pen.createRadialGradient(64, 64, 0, 64, 64, 64);
		gradient.addColorStop(0, "#fff");
		gradient.addColorStop(1, "#fff0");
		pen.fillStyle = gradient;
		pen.fillRect(0, 0, 128, 128);
	}
	return new CanvasTexture(canvas);
}

// Generate a seamless grain pattern locally with the legacy fixed seed.
function grainTexture(): CanvasTexture {
	const canvas = document.createElement("canvas");
	canvas.width = 512;
	canvas.height = 512;
	const pen = canvas.getContext("2d");
	let seed = 237;
	const random = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	if (pen) {
		pen.fillStyle = "#fff";
		pen.fillRect(0, 0, 512, 512);
		for (let stroke = 0; stroke < 830; stroke++) {
			const start = random() * 512;
			pen.strokeStyle = `rgba(102,67,34,${random() * 0.32})`;
			pen.beginPath();
			for (let row = 0; row <= 512; row += 4)
				pen.lineTo(
					start +
						Math.sin((row * Math.PI) / 128 + start * 0.03) * 3 +
						random() * 1.2,
					row,
				);
			pen.stroke();
		}
	}
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.wrapS = RepeatWrapping;
	texture.wrapT = RepeatWrapping;
	texture.repeat.set(2, 1);
	return texture;
}

function roomNamed(name: string): Room {
	const room = rooms.find((candidate) => candidate.name === name);
	if (!room) throw new Error(`Unknown demonstration room: ${name}`);
	return room;
}

function centre(room: Room): [number, number] {
	return [room.east + room.width / 2, room.south + room.depth / 2];
}

function buildFloors(build: HouseBuilder): void {
	const { width, depth } = planSize;
	build.box(width / 2, depth / 2, width + 1, depth + 1, 1.1, coal, -1.25);
	build.box(width / 2, depth / 2, width, depth, 0.2, oak, -0.2);
	for (const room of rooms) {
		const centreEast = room.east + room.width / 2;
		const centreSouth = room.south + room.depth / 2;
		build.box(
			centreEast,
			centreSouth,
			room.width,
			room.depth,
			0.04,
			room.tiled ? 0xaaa9a1 : boards,
		);
		for (let offset = 1; offset < room.width; offset += room.tiled ? 3 : 1)
			build.box(
				room.east + offset,
				centreSouth,
				0.022,
				room.depth,
				0.01,
				room.tiled ? stone : oak,
				0.04,
			);
		if (room.tiled)
			for (let offset = 1; offset < room.depth; offset += 3)
				build.box(
					centreEast,
					room.south + offset,
					room.width,
					0.025,
					0.01,
					stone,
					0.04,
				);
	}
	// Low walls keep the cutaway readable. Leave breaks at the foyer and garage.
	build.box(0, depth / 2, 0.34, depth, 2.5, cream);
	build.box(width, depth / 2, 0.34, depth, 2.5, cream);
	build.box(width / 2, 0, width, 0.34, 2.5, cream);
	for (const room of rooms) {
		if (room.name === "Patio" || room.name === "Porch") continue;
		const [east, south] = centre(room);
		build.box(east, room.south, room.width, 0.28, 0.75, cream);
		build.box(room.east, south, 0.28, room.depth, 0.75, cream);
	}
}

function buildFurniture(build: HouseBuilder): void {
	for (const name of ["Primary", "Bedroom 2", "Bedroom 3", "Bedroom 4"]) {
		const [east, south] = centre(roomNamed(name));
		build.box(east, south, 6, 7, 1, walnut);
		build.box(east, south, 6, 7, 0.8, cream, 1);
		build.box(east, south + 1, 6.1, 4.8, 0.22, green, 1.8);
		build.box(east, south - 3.6, 6.5, 0.35, 3, walnut);
		for (const side of [-1, 1]) {
			build.box(east + side * 1.45, south - 2.3, 2.4, 1.4, 0.35, stone, 1.8);
			build.box(east + side * 4.1, south - 1.8, 1.5, 1.5, 1.65, oak);
		}
	}

	for (const name of ["Dining", "Patio"]) {
		const [east, south] = centre(roomNamed(name));
		build.box(east, south, 7, 3.6, 0.24, oak, 2.5);
		for (const across of [-1, 1])
			for (const along of [-1, 1])
				build.box(east + 2.7 * across, south + along, 0.25, 0.25, 2.5, coal);
		for (const across of [-1, 0, 1])
			for (const along of [-1, 1]) {
				build.box(
					east + 2.4 * across,
					south + 2.7 * along,
					1.55,
					1.5,
					1.55,
					green,
				);
				build.box(
					east + 2.4 * across,
					south + 3.3 * along,
					1.55,
					0.23,
					2.9,
					green,
				);
			}
	}

	const [livingEast, livingSouth] = centre(roomNamed("Family"));
	build.box(livingEast, livingSouth, 12, 10, 0.06, stone, 0.04);
	build.box(livingEast + 5, livingSouth, 3, 9, 1.55, green);
	build.box(livingEast + 6.2, livingSouth, 0.65, 9, 2.8, green);
	build.column(livingEast, livingSouth, 4.5, 3.5, 1.5, oak);
	build.box(livingEast - 8, livingSouth, 1.5, 8, 1.5, walnut);
	build.box(livingEast - 8, livingSouth, 0.23, 6, 3.6, coal, 1.5);

	const kitchen = roomNamed("Kitchen");
	const [kitchenEast, kitchenSouth] = centre(kitchen);
	build.box(kitchenEast, kitchenSouth, 6, 3, 2.85, walnut);
	build.box(kitchenEast, kitchenSouth, 6.4, 3.4, 0.22, cream, 2.85);
	build.box(kitchenEast, kitchen.south + 1.6, kitchen.width - 3, 2.8, 3, oak);
	build.box(
		kitchenEast,
		kitchen.south + 1.6,
		kitchen.width - 3,
		3,
		0.22,
		cream,
		3,
	);
	for (const offset of [-2, 0, 2]) {
		build.column(
			kitchenEast + offset,
			kitchenSouth + 2.8,
			0.35,
			0.35,
			1.85,
			coal,
		);
		build.column(
			kitchenEast + offset,
			kitchenSouth + 2.8,
			1.45,
			1.45,
			0.25,
			green,
			1.85,
		);
	}

	for (const name of ["Ensuite", "Bath 2", "Bath 3", "Laundry"]) {
		const [east, south] = centre(roomNamed(name));
		build.box(east, south - 2.4, 3, 2.4, 2.6, cream);
		build.box(east, south - 2.4, 3, 2.4, 0.18, stone, 2.6);
	}
}

// Eye-level surfaces appear only while the viewer is in a guided room.
function buildCutaway(build: HouseBuilder, cutaway: Group): void {
	for (const name of ["Family", "Kitchen", "Dining"]) {
		const room = roomNamed(name);
		const [east, south] = centre(room);
		build.box(east, south, room.width, room.depth, 0.18, cream, 10, {
			parent: cutaway,
		});
		build.box(room.east, south, 0.28, room.depth, 9, cream, 0, {
			parent: cutaway,
		});
		build.box(east, room.south, room.width, 0.24, 1.6, cream, 0, {
			parent: cutaway,
		});
		build.box(east, room.south, room.width, 0.24, 2.1, cream, 7.9, {
			parent: cutaway,
		});
		build.box(
			east,
			room.south + 0.03,
			room.width * 0.7,
			0.12,
			6.3,
			0xa2cad8,
			1.6,
			{ parent: cutaway },
		);
	}
}

/** Builds the synthetic demonstration scene and starts rendering. */
export function createHouseScene(
	host: HTMLElement,
	labelLayer: HTMLElement,
	createRenderer: RendererFactory,
	events: SceneEvents,
): HouseScene {
	const renderer = createRenderer();
	renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = PCFSoftShadowMap;
	const canvas = renderer.domElement;
	canvas.setAttribute("role", "img");
	canvas.setAttribute(
		"aria-label",
		"3D model of the house. Drag to orbit or look around, scroll to zoom.",
	);
	Object.assign(canvas.style, {
		display: "block",
		cursor: "grab",
		touchAction: "none",
	});
	host.prepend(canvas);

	const scene = new Scene();
	const orbit = new OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
	const eye = new PerspectiveCamera(72, 1, 0.06, 145);
	const sun = new DirectionalLight(0xffecd3, 2);
	const sky = new HemisphereLight(0xfffafa, 0x99b8cc, 1.8);
	sun.position.set(-5, 70, 60);
	sun.target.position.set(overviewView.east, 0, overviewView.south);
	sun.castShadow = true;
	Object.assign(sun.shadow.camera, {
		left: -48,
		right: 48,
		top: 48,
		bottom: -48,
		near: 1,
		far: 155,
	});
	sun.shadow.mapSize.set(2048, 2048);
	sun.shadow.normalBias = 0.035;
	scene.add(sun, sky, sun.target);

	const build = new HouseBuilder();
	buildFloors(build);
	buildFurniture(build);
	const glow = glowTexture();
	const pools = rooms.map((room) => {
		const pool = new Mesh(
			new PlaneGeometry(room.width * 1.35, room.depth * 1.32),
			new MeshBasicMaterial({
				map: glow,
				color: 0xffad44,
				transparent: true,
				depthWrite: false,
				opacity: 0,
				blending: AdditiveBlending,
			}),
		);
		pool.rotation.x = -Math.PI / 2;
		pool.position.set(
			room.east + room.width / 2,
			0.09,
			room.south + room.depth / 2,
		);
		scene.add(pool);
		return pool;
	});

	const fan = new Group();
	const garage = new Group();
	scene.add(fan, garage);
	const [fanEast, fanSouth] = centre(roomNamed("Family"));
	const garageRoom = roomNamed("Garage");
	fan.position.set(fanEast, 7, fanSouth);
	garage.position.set(
		garageRoom.east + garageRoom.width / 2,
		6,
		garageRoom.south + garageRoom.depth - 0.15,
	);
	for (let blade = 0; blade < 6; blade++)
		build.box(
			3 * Math.cos((blade * Math.PI) / 3),
			-3 * Math.sin((blade * Math.PI) / 3),
			6,
			0.76,
			0.15,
			walnut,
			0,
			{ parent: fan, turn: (blade * Math.PI) / 3 },
		);
	build.column(0, 0, 1.5, 1.5, 0.75, coal, -0.25, fan);
	for (let slat = 0; slat < 6; slat++)
		build.box(0, 0, garageRoom.width - 2, 0.18, 0.94, 0x859399, -6 + slat, {
			parent: garage,
		});

	const cutaway = new Group();
	scene.add(cutaway);
	buildCutaway(build, cutaway);
	const shade = new Group();
	cutaway.add(shade);
	const family = roomNamed("Family");
	shade.position.set(fanEast, 8, family.south + 0.28);
	for (let section = 0; section < 4; section++)
		build.box(-6.6 + 4.4 * section, 0, 4.32, 0.08, 6.8, stone, -6.8, {
			parent: shade,
		});
	shade.scale.y = 0.045;
	build.commit(scene);
	const grain = grainTexture();
	for (const color of [oak, walnut, boards]) build.material(color).map = grain;

	const lamps = rooms.flatMap((room, index) => {
		if (!["Family", "Kitchen", "Dining"].includes(room.name)) return [];
		const [east, south] = centre(room);
		const light = new PointLight(0xffbd70, 0, 22, 1.65);
		light.position.set(east, 6, south);
		scene.add(light);
		return [{ room: index, light }];
	});

	let state = initialHomeState();
	let goal: OrbitView = { ...overviewView };
	let current: OrbitView = { ...overviewView, yaw: -0.1, size: 115 };
	let walking = false;
	let stopIndex = 0;
	let heading = 0;
	let aim = 0;
	let pitch = 0;
	let eyeEast = overviewView.east;
	let eyeSouth = overviewView.south;
	let touring = false;
	let tourStep = 0;
	let nextTourAt = 0;
	let showLabels = true;
	let reduced = false;
	let width = 1;
	let height = 1;
	let last = 0;
	let request = 0;
	// Draw only while something moves, so an idle kiosk or Pi does no GPU work.
	let activeUntil = 0;
	const wake = () => {
		activeUntil = Math.max(
			activeUntil,
			performance.now() + (reduced ? 400 : 3000),
		);
	};
	cutaway.visible = false;

	const resize = () => {
		width = Math.max(1, host.clientWidth);
		height = Math.max(1, host.clientHeight);
		renderer.setSize(width, height);
		wake();
	};
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	resize();

	const interrupt = () => {
		wake();
		if (touring) {
			touring = false;
			events.interrupted();
		}
	};
	const zoom = (factor: number) => {
		interrupt();
		if (walking) eye.fov = clampFieldOfView(eye.fov * factor);
		else goal = { ...goal, size: clampZoom(goal.size * factor) };
	};

	let drag: { left: number; top: number; travel: number } | null = null;
	const onWheel = (event: WheelEvent) => {
		event.preventDefault();
		zoom(Math.exp(0.001 * event.deltaY));
	};
	const onDown = (event: PointerEvent) => {
		interrupt();
		canvas.setPointerCapture(event.pointerId);
		drag = { left: event.clientX, top: event.clientY, travel: 0 };
	};
	const onMove = (event: PointerEvent) => {
		if (!drag) return;
		wake();
		const across = event.clientX - drag.left;
		const down = event.clientY - drag.top;
		drag = {
			left: event.clientX,
			top: event.clientY,
			travel: drag.travel + Math.abs(across) + Math.abs(down),
		};
		if (walking) {
			aim += across * 0.006;
			pitch = clampPitch(pitch + down * 0.006);
			return;
		}
		goal = {
			...goal,
			yaw: goal.yaw - across * 0.008,
			elevation: clampElevation(goal.elevation + down * 0.007),
		};
	};
	const onUp = (event: PointerEvent) => {
		if (!walking && drag && drag.travel < 6) {
			const bounds = canvas.getBoundingClientRect();
			const ray = new Raycaster();
			ray.setFromCamera(
				new Vector2(
					((event.clientX - bounds.left) * 2) / bounds.width - 1,
					1 - ((event.clientY - bounds.top) * 2) / bounds.height,
				),
				orbit,
			);
			const point = ray.ray.intersectPlane(
				new Plane(new Vector3(0, 1, 0), 0),
				new Vector3(),
			);
			const room = point ? roomAt(point.x, point.z) : -1;
			if (room >= 0) events.picked(room);
		}
		drag = null;
	};
	const onCancel = () => {
		drag = null;
	};
	canvas.addEventListener("wheel", onWheel, { passive: false });
	canvas.addEventListener("pointerdown", onDown);
	canvas.addEventListener("pointermove", onMove);
	canvas.addEventListener("pointerup", onUp);
	canvas.addEventListener("pointercancel", onCancel);

	const projected = new Vector3();
	const placeRoomLabels = () => {
		const buttons = [
			...labelLayer.querySelectorAll<HTMLElement>("button[data-room]"),
		];
		const active = !walking && showLabels && current.size > 65;
		const points = active
			? rooms.map((room, index) => {
					projected
						.set(room.east + room.width / 2, 2, room.south + room.depth / 2)
						.project(orbit);
					return {
						index,
						left: ((1 + projected.x) * width) / 2,
						top: ((1 - projected.y) * height) / 2,
					};
				})
			: [];
		const visible = new Set(placeLabels(points, { width, height }));
		for (const button of buttons) {
			const index = Number(button.dataset.room);
			const point = points[index];
			button.hidden = !visible.has(index) || !point;
			if (point) {
				button.style.left = `${point.left}px`;
				button.style.top = `${point.top}px`;
			}
		}
	};

	const render = (time: number) => {
		const seconds = Math.min(0.09, (time - last) / 1000);
		last = time;
		request = requestAnimationFrame(render);
		if (!touring && !(state.fan && !reduced) && time > activeUntil) return;
		if (touring) {
			if (time >= nextTourAt) {
				const room = tourRooms[tourStep++ % tourRooms.length] ?? 5;
				goal = roomView(room);
				events.toured(room);
				nextTourAt = time + tourDwell;
			}
			if (!reduced) goal = { ...goal, yaw: goal.yaw + seconds * 0.14 };
		}
		const weight = reduced ? 1 : 1 - Math.exp(-seconds * (touring ? 2 : 5));
		current = easeTowards(current, goal, weight);
		const half = (current.size / 2) * Math.max(1, (0.9 * height) / width);
		orbit.top = half;
		orbit.bottom = -half;
		orbit.right = (half * width) / height;
		orbit.left = -orbit.right;
		orbit.updateProjectionMatrix();
		orbit.position.set(
			current.east + 160 * Math.cos(current.elevation) * Math.sin(current.yaw),
			160 * Math.sin(current.elevation),
			current.south + 160 * Math.cos(current.elevation) * Math.cos(current.yaw),
		);
		orbit.lookAt(current.east, 1, current.south);
		orbit.updateMatrixWorld();
		shade.scale.y +=
			((state.shadesClosed ? 1 : 0.045) - shade.scale.y) *
			Math.min(1, weight * (reduced ? 1 : 0.45));
		if (state.fan && !reduced) fan.rotation.y += seconds * 2;
		garage.rotation.x +=
			((state.garageOpen ? 1.57 : 0) - garage.rotation.x) *
			Math.min(1, weight * (reduced ? 1 : 0.65));
		sky.intensity += ((state.night ? 0.56 : 1.8) - sky.intensity) * weight;
		sun.intensity += ((state.night ? 0.34 : 2) - sun.intensity) * weight;
		pools.forEach((pool, index) => {
			const material = pool.material;
			material.opacity +=
				((state.lights[index] ?? 0) / 85 - material.opacity) * weight;
		});
		for (const lamp of lamps)
			lamp.light.intensity +=
				((state.lights[lamp.room] ?? 0) * 0.55 - lamp.light.intensity) * weight;
		placeRoomLabels();
		let camera: OrthographicCamera | PerspectiveCamera = orbit;
		if (walking) {
			const stop = guidedStops[stopIndex];
			heading += (aim - heading) * Math.min(1, weight * (reduced ? 1 : 0.6));
			const travel = Math.min(1, weight * (reduced ? 1 : 0.6));
			eyeEast += ((stop?.east ?? eyeEast) - eyeEast) * travel;
			eyeSouth += ((stop?.south ?? eyeSouth) - eyeSouth) * travel;
			eye.position.set(eyeEast, 5.15, eyeSouth);
			eye.rotation.set(pitch, heading, 0, "YXZ");
			eye.aspect = width / height;
			eye.updateProjectionMatrix();
			camera = eye;
		}
		renderer.render(scene, camera);
		host.dataset.frames = String(Number(host.dataset.frames ?? 0) + 1);
	};
	wake();
	request = requestAnimationFrame(render);

	const walk = (index: number) => {
		wake();
		touring = false;
		const stop = stopFor(index);
		if (!walking) {
			heading = stop.heading;
			eyeEast = stop.east;
			eyeSouth = stop.south;
			eye.fov = 72;
		}
		stopIndex = stop.index;
		aim =
			heading +
			Math.atan2(
				Math.sin(stop.heading - heading),
				Math.cos(stop.heading - heading),
			);
		pitch = -0.19;
		walking = true;
		cutaway.visible = true;
	};

	return {
		update: (next) => {
			state = next;
			wake();
		},
		frame: (view) => {
			goal = { ...view };
			wake();
		},
		rotate: (direction) => {
			interrupt();
			if (walking) aim -= direction * 0.6;
			else goal = { ...goal, yaw: goal.yaw + direction * 0.6 };
		},
		zoom,
		walk,
		leave: () => {
			wake();
			walking = false;
			cutaway.visible = false;
		},
		faceShades: () => {
			wake();
			if (!walking) walk(0);
			aim = 0.43;
			pitch = -0.08;
		},
		tour: (active) => {
			wake();
			touring = active;
			tourStep = 0;
			nextTourAt = 0;
		},
		labels: (visible) => {
			wake();
			showLabels = visible;
		},
		reduceMotion: (value) => {
			reduced = value;
			wake();
		},
		dispose: () => {
			cancelAnimationFrame(request);
			observer.disconnect();
			canvas.removeEventListener("wheel", onWheel);
			canvas.removeEventListener("pointerdown", onDown);
			canvas.removeEventListener("pointermove", onMove);
			canvas.removeEventListener("pointerup", onUp);
			canvas.removeEventListener("pointercancel", onCancel);
			scene.traverse((node) => {
				if (node instanceof Mesh) {
					if (node.geometry !== build.cube && node.geometry !== build.cylinder)
						node.geometry.dispose();
					if (node.material instanceof MeshBasicMaterial)
						node.material.dispose();
				}
			});
			build.cube.dispose();
			build.cylinder.dispose();
			for (const material of build.materials.values()) material.dispose();
			glow.dispose();
			grain.dispose();
			renderer.dispose();
			canvas.remove();
		},
	};
}
