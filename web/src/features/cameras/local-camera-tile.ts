import {
	afterNextRender,
	Component,
	DestroyRef,
	type ElementRef,
	inject,
	input,
	signal,
	viewChild,
} from "@angular/core";
import type Hls from "hls.js";
import * as v from "valibot";
import { Button } from "../../shared/ui/button";
import { readCameraImages } from "./camera-image-frames";
import { readCameraProof } from "./camera-pilot-proof";
import { cameraPilotEndpoint, requestCamera } from "./camera-pilot-request";
import type { CameraOpenMode } from "./camera-shortcut";
import { CameraWallPlayback } from "./camera-wall-playback";
import { LocalCameraThumbnail } from "./local-camera-thumbnail";
import type { PairedCamera } from "./paired-camera-catalog";

let loadingPlayer: Promise<typeof Hls> | undefined;
// The shared relay must finish closing even if route navigation recreated the component.
const closingStreams = new Map<string, Promise<unknown>>();

function loadPlayer() {
	if (loadingPlayer) return loadingPlayer;
	loadingPlayer = new Promise<typeof Hls>((resolve, reject) => {
		const script = document.createElement("script");
		script.src = "/camera-player/hls.light.min.js";
		script.onload = () => {
			const player = (window as Window & { Hls?: typeof Hls }).Hls;
			if (player) resolve(player);
			else reject(new Error("The camera player did not load."));
		};
		script.onerror = () => reject(new Error("The camera player did not load."));
		document.head.append(script);
	}).catch((error: unknown) => {
		loadingPlayer = undefined;
		throw error;
	});
	return loadingPlayer;
}

const streamShape = v.strictObject({ playlist: v.string() });

/** Displays one approved household camera tile using same-origin, paired media requests. */
@Component({
	selector: "homeos-local-camera-tile",
	imports: [Button, LocalCameraThumbnail],
	templateUrl: "./local-camera-tile.html",
	styleUrl: "./camera-wall.css",
})
export class LocalCameraTile {
	/** The approved camera to display in this tile. */
	readonly camera = input.required<PairedCamera>();
	/** How the selected camera should open when arriving from Overview. */
	readonly arrivalMode = input<CameraOpenMode>();
	private readonly heading =
		viewChild.required<ElementRef<HTMLHeadingElement>>("heading");
	private readonly player =
		viewChild.required<ElementRef<HTMLVideoElement>>("player");
	protected readonly status = signal("Ready");
	protected readonly watching = signal(false);
	protected readonly snapshot = signal("");
	protected readonly showingImages = signal(false);
	protected readonly canRetry = signal(false);
	protected readonly canGoLive = signal(false);
	private frozen: ReturnType<typeof setTimeout> | undefined;
	private readonly proof = readCameraProof();
	private readonly playback = inject(CameraWallPlayback);
	private stream: Hls | undefined;
	private request: AbortController | undefined;

	private deadline: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		inject(DestroyRef).onDestroy(() => this.close());
		afterNextRender({
			write: () => {
				const mode = this.arrivalMode();
				if (!mode) return;
				this.heading().nativeElement.focus();
				if (mode === "live") void this.open(this.player().nativeElement);
			},
		});
	}

	protected async open(player: HTMLVideoElement) {
		if (this.watching()) return;
		const attempt = new AbortController();
		this.request = attempt;
		this.watching.set(true);
		this.status.set("Connecting to live camera…");
		this.waitForFrame(attempt);
		try {
			await this.playback.open(attempt.signal, () =>
				this.request === attempt
					? this.closeStream("Replaced by another camera.")
					: Promise.resolve(),
			);
			await Promise.all(closingStreams.values());
			if (attempt.signal.aborted) return;
			const response = await this.openRelay(attempt.signal);
			if (this.request !== attempt || attempt.signal.aborted) {
				await response.body?.cancel().catch(() => undefined);
				return;
			}
			if (response.status === 409) {
				this.disposePlayback();
				this.playback.release(attempt.signal);
				this.request = undefined;
				this.watching.set(false);
				this.status.set("Two cameras are already playing.");
				return;
			}
			if (!response.ok) throw new Error();
			if (!this.camera().live) {
				await readCameraImages(response, (frame) =>
					this.showImage(frame, attempt),
				);
				await this.fallback(attempt);
				return;
			}
			const { playlist } = v.parse(streamShape, await response.json());
			const Player = await loadPlayer();
			if (this.request !== attempt || attempt.signal.aborted) return;
			if (!Player.isSupported()) throw new Error();
			const stream = new Player({
				lowLatencyMode: true,
				// Start on the newest full segment. Correct drift instead of building a DVR backlog.
				liveSyncDurationCount: 1,
				liveMaxLatencyDurationCount: 3,
				maxLiveSyncPlaybackRate: 1.1,
				backBufferLength: 4,
				maxBufferLength: 8,
				xhrSetup: (xhr, address) => {
					const url = new URL(address, location.origin);
					if (
						url.origin !== location.origin ||
						!url.pathname.startsWith(`${cameraPilotEndpoint}/media/`)
					)
						throw new Error("Unapproved camera media path.");
					xhr.open("GET", url.href);
					xhr.setRequestHeader("X-HomeOS-Camera-Proof", this.proof ?? "");
				},
			});
			this.stream = stream;
			stream.on(Player.Events.ERROR, (_, event) => {
				if (event.fatal) void this.fallback(attempt);
			});
			// hls.js gives the segment count precedence over a shorter LL-HLS hold-back.
			stream.on(Player.Events.LEVEL_LOADED, (_, { details }) => {
				const hold = details.partHoldBack;
				if (!details.live || !(hold > 0 && hold < details.targetduration)) {
					delete stream.config.liveSyncDuration;
				} else if (stream.config.liveSyncDuration !== hold) {
					// Resetting targetLatency on every reload would discard stall recovery.
					stream.targetLatency = hold;
				}
			});
			this.monitorVideo(player, attempt, stream);
			stream.loadSource(playlist);
			stream.attachMedia(player);
			void player.play().catch(() => undefined);
		} catch {
			await this.fallback(attempt);
		}
	}

	private monitorVideo(
		player: HTMLVideoElement,
		attempt: AbortController,
		stream: Hls,
	) {
		const options = { signal: attempt.signal };
		let lastTime: number | undefined;
		let paused = false;
		const stop = (message: string) => {
			clearTimeout(this.frozen);
			this.status.set(message);
			this.canGoLive.set(lastTime !== undefined);
		};
		const progress = () => {
			if (paused || player.currentTime === lastTime) return;
			lastTime = player.currentTime;
			this.waitForFrame(attempt);
			const behind = (stream.liveSyncPosition ?? 0) - lastTime > 1.5;
			this.canGoLive.set(behind);
			this.status.set(behind ? "Behind live" : "Live video");
			clearTimeout(this.frozen);
			this.frozen = setTimeout(() => stop("Waiting for video…"), 4000);
		};
		player.addEventListener(
			"playing",
			() => {
				paused = false;
				progress();
			},
			options,
		);
		player.addEventListener(
			"timeupdate",
			() => {
				if (lastTime !== undefined) progress();
			},
			options,
		);
		player.addEventListener(
			"pause",
			() => {
				paused = true;
				stop("Paused");
			},
			options,
		);
		player.addEventListener(
			"waiting",
			() => {
				if (!paused) stop("Waiting for video…");
			},
			options,
		);
		player.addEventListener(
			"seeking",
			() => {
				if (!paused) stop("Seeking…");
			},
			options,
		);
	}

	protected goLive(player: HTMLVideoElement) {
		const position = this.stream?.liveSyncPosition;
		if (position == null || !Number.isFinite(position)) {
			this.retry(player);
			return;
		}
		if (position > player.currentTime) player.currentTime = position;
		void player.play().catch(() => undefined);
	}

	protected retry(player: HTMLVideoElement) {
		this.close();
		void this.open(player);
	}

	protected close() {
		void this.closeStream("Ready");
	}

	private async closeStream(status: string) {
		if (!this.watching()) return;
		this.watching.set(false);
		this.canRetry.set(false);
		if (this.request) {
			this.playback.release(this.request.signal);
			this.request.abort();
		}
		this.request = undefined;
		this.disposePlayback();
		this.showingImages.set(false);
		this.setStill();
		this.status.set(status);
		await this.stopRelay();
	}

	private async openRelay(signal: AbortSignal) {
		const path = this.camera().live ? "/stream" : "/images";
		let response = await this.fetch(path, "POST", signal);
		if (signal.aborted) return response;
		if (response.status === 409) this.status.set("Waiting for a camera slot…");
		// A cancelled HLS negotiation can briefly retain its slot after DELETE.
		for (const delay of [250, 500, 1000, 2000, 4000, 6000, 6000]) {
			if (response.status !== 409) break;
			await new Promise<void>((resolve) => setTimeout(resolve, delay));
			signal.throwIfAborted();
			response = await this.fetch(path, "POST", signal);
		}
		return response;
	}

	private stopRelay() {
		const key = this.camera().key;
		const queued = Promise.resolve(closingStreams.get(key))
			.then(() => this.fetch("/stream", "DELETE", AbortSignal.timeout(5000)))
			.catch(() => undefined);
		closingStreams.set(key, queued);
		void queued.then(() => {
			if (closingStreams.get(key) === queued) closingStreams.delete(key);
		});
		return queued;
	}

	private waitForFrame(attempt: AbortController) {
		clearTimeout(this.deadline);
		this.deadline = setTimeout(() => void this.fallback(attempt), 30_000);
	}

	private showImage(frame: Blob, attempt: AbortController) {
		if (attempt.signal.aborted) return;
		this.waitForFrame(attempt);
		this.setStill(frame);
		this.showingImages.set(true);
		this.status.set("Live images");
	}

	private setStill(frame?: Blob) {
		const previous = this.snapshot();
		this.snapshot.set(frame ? URL.createObjectURL(frame) : "");
		if (previous) URL.revokeObjectURL(previous);
	}

	private disposePlayback() {
		clearTimeout(this.frozen);
		this.canGoLive.set(false);
		clearTimeout(this.deadline);
		this.stream?.destroy();
		this.stream = undefined;
	}

	private async fallback(attempt: AbortController) {
		if (this.request !== attempt || attempt.signal.aborted) return;
		this.playback.release(attempt.signal);
		attempt.abort();
		this.disposePlayback();
		const still = new AbortController();
		this.request = still;
		this.showingImages.set(false);
		this.setStill();
		this.status.set("Loading snapshot…");
		try {
			await this.stopRelay();
			const response = await this.fetch(
				"/snapshot",
				"GET",
				AbortSignal.any([still.signal, AbortSignal.timeout(8000)]),
			);
			if (still.signal.aborted) return;
			if (response.status === 401) {
				this.status.set("Pair this browser again to refresh.");
				return;
			}
			if (!response.ok) throw new Error();
			const body = await response.blob();
			if (still.signal.aborted) return;
			this.setStill(body);
			this.status.set("Showing a snapshot");
			this.canRetry.set(true);
		} catch {
			if (still.signal.aborted) return;
			this.status.set("Camera feed and snapshot are unavailable.");
			this.canRetry.set(true);
		}
	}

	private fetch(path: string, method: string, signal: AbortSignal) {
		return requestCamera(this.camera().key, path, method, signal, this.proof);
	}
}
