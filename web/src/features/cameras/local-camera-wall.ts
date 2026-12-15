import {
	afterNextRender,
	Component,
	computed,
	ElementRef,
	Injector,
	inject,
	signal,
} from "@angular/core";
import * as v from "valibot";
import { readCameraProof } from "./camera-pilot-proof";
import {
	applyCameraLayout,
	type CameraTileLayout,
	readCameraLayout,
	writeCameraLayout,
} from "./camera-tile-layout";
import { CameraWallPlayback } from "./camera-wall-playback";
import { LocalCameraTile } from "./local-camera-tile";

const cameraDragType = "application/x-homeos-camera";
const camerasShape = v.array(
	v.strictObject({
		key: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
		name: v.string(),
		live: v.boolean(),
	}),
);

/** Lists only the approved cameras and gives each its own player. */
@Component({
	selector: "homeos-local-camera-wall",
	imports: [LocalCameraTile],
	providers: [CameraWallPlayback],
	templateUrl: "./local-camera-wall.html",
	styleUrls: ["./camera-wall.css", "./local-camera-layout.css"],
})
export class LocalCameraWall {
	protected readonly cameras = signal<v.InferOutput<typeof camerasShape>>([]);
	protected readonly status = signal("Checking camera access…");

	protected readonly arranging = signal(false);
	protected readonly layoutAnnouncement = signal("");
	private readonly injector = inject(Injector);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly layout = signal(readCameraLayout());
	protected readonly tiles = computed(() =>
		applyCameraLayout(this.cameras(), this.layout()),
	);

	protected toggleArrangement() {
		this.layoutAnnouncement.set("");
		this.arranging.update((enabled) => !enabled);
	}

	protected resetLayout() {
		this.saveLayout([]);
		this.layoutAnnouncement.set("Camera layout reset.");
	}

	private saveLayout(layout: CameraTileLayout) {
		const previous = this.tiles().map(({ camera }) => camera.key);
		const current = applyCameraLayout(this.cameras(), layout);
		if (current.some(({ camera }, index) => camera.key !== previous[index])) {
			this.keepPlaybackDuringReorder();
		}
		this.layout.set(layout);
		writeCameraLayout(layout);
	}

	private keepPlaybackDuringReorder() {
		// Chromium pauses a playing video when Angular moves the video's tile.
		const expires = AbortSignal.timeout(250);
		for (const video of this.host.nativeElement.querySelectorAll("video")) {
			if (video.paused) continue;
			const source = video.currentSrc;
			video.addEventListener(
				"pause",
				() => {
					if (
						video.isConnected &&
						video.currentSrc === source &&
						!video.ended
					) {
						void video.play().catch(() => undefined);
					}
				},
				{ once: true, signal: expires },
			);
		}
	}

	protected moveFromButton(
		key: string,
		destination: number,
		event: MouseEvent,
	) {
		const button = event.currentTarget as HTMLButtonElement;
		const group = button.parentElement;
		const keepFocus = document.activeElement === button;
		this.moveCamera(key, destination);
		if (!keepFocus) return;
		afterNextRender(
			{
				write: () => {
					const current = document.activeElement;
					if (current !== button && current !== document.body) return;
					const next = button.disabled
						? group?.querySelector<HTMLButtonElement>("button:not(:disabled)")
						: button;
					next?.focus();
				},
			},
			{ injector: this.injector },
		);
	}

	private moveCamera(key: string, destination: number) {
		const order = this.visibleLayout();
		const index = order.findIndex((entry) => entry.key === key);
		if (
			index < 0 ||
			destination === index ||
			destination < 0 ||
			destination >= order.length
		)
			return;
		const [entry] = order.splice(index, 1);
		if (!entry) return;
		order.splice(destination, 0, entry);
		const name = this.tiles()[index]?.camera.name;
		this.saveVisibleLayout(order);
		this.layoutAnnouncement.set(
			`${name} moved to position ${destination + 1} of ${order.length}.`,
		);
	}

	protected resizeCamera(key: string, event: Event) {
		const wide = (event.target as HTMLSelectElement).value === "wide";
		this.saveVisibleLayout(
			this.visibleLayout().map((entry) =>
				entry.key === key ? { ...entry, wide } : entry,
			),
		);
	}

	protected dragCamera(event: DragEvent, key: string) {
		event.dataTransfer?.setData(cameraDragType, key);
	}

	protected allowDrop(event: DragEvent) {
		if (event.dataTransfer?.types.includes(cameraDragType))
			event.preventDefault();
	}

	protected dropCamera(event: DragEvent, destination: number) {
		this.allowDrop(event);
		const key = event.dataTransfer?.getData(cameraDragType);
		if (key) this.moveCamera(key, destination);
	}

	private saveVisibleLayout(visible: CameraTileLayout) {
		const current = new Set(visible.map((entry) => entry.key));
		const absent = this.layout().filter((entry) => !current.has(entry.key));
		this.saveLayout([...visible, ...absent].slice(0, 16));
	}

	private visibleLayout(): CameraTileLayout {
		return this.tiles().map(({ camera, wide }) => ({ key: camera.key, wide }));
	}

	constructor() {
		void this.load();
	}

	private async load() {
		const proof = readCameraProof();
		if (!proof) {
			this.status.set(
				"Pair this browser in Home Assistant Settings to view cameras.",
			);
			return;
		}
		try {
			const response = await fetch("/api/v1/camera-pilot/cameras", {
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(5000),
				headers: { "X-HomeOS-Camera-Proof": proof },
			});
			if (response.status === 401) {
				this.status.set(
					"Camera access expired. Pair this browser again in Settings.",
				);
				return;
			}
			if (!response.ok) throw new Error();
			const cameras = v.parse(camerasShape, await response.json());
			this.cameras.set(cameras);
			this.status.set(
				cameras.length
					? "Opening a third stream replaces the oldest."
					: "The configured cameras are unavailable.",
			);
		} catch {
			this.status.set("The configured cameras are unavailable.");
		}
	}
}
