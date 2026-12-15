import { Component, DestroyRef, inject, input, signal } from "@angular/core";
import type Hls from "hls.js";
import * as v from "valibot";
import { readCameraImages } from "./camera-image-frames";
import { readCameraProof } from "./camera-pilot-proof";

import { cameraPilotEndpoint, requestCamera } from "./camera-pilot-request";
import { LocalCameraThumbnail } from "./local-camera-thumbnail";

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
type Camera = Readonly<{ key: string; name: string; live: boolean }>;

/** Displays one approved household camera tile using same-origin, paired media requests. */
@Component({
	selector: "homeos-local-camera-tile",
	imports: [LocalCameraThumbnail],
	templateUrl: "./local-camera-tile.html",
	styleUrl: "./camera-wall.css",
})
export class LocalCameraTile {
	/** The approved camera to display in this tile. */
	readonly camera = input.required<Camera>();
	protected readonly status = signal("Ready");
	protected readonly watching = signal(false);
	protected readonly snapshot = signal("");
	protected readonly showingImages = signal(false);
	private readonly proof = readCameraProof();
	private stream: Hls | undefined;
	private request: AbortController | undefined;

	private deadline: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		inject(DestroyRef).onDestroy(() => this.close());
	}

	protected async open(player: HTMLVideoElement) {
		if (this.watching()) return;
		const attempt = new AbortController();
		this.request = attempt;
		this.watching.set(true);
		this.status.set("Connecting to live camera…");
		this.deadline = setTimeout(() => void this.fallback(attempt), 30_000);
		try {
			await closingStreams.get(this.camera().key);
			if (attempt.signal.aborted) return;
			const response = await this.fetch(
				this.camera().live ? "/stream" : "/images",
				"POST",
				attempt.signal,
			);
			if (response.status === 409) {
				this.disposePlayback();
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
				lowLatencyMode: false,
				xhrSetup: (xhr, address) => {
					const url = new URL(address, location.origin);
					if (
						url.origin !== location.origin ||
						!url.pathname.startsWith(cameraPilotEndpoint + "/media/")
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
			stream.loadSource(playlist);
			stream.attachMedia(player);
		} catch {
			await this.fallback(attempt);
		}
	}

	protected playing() {
		if (!this.stream) return;
		clearTimeout(this.deadline);
		this.status.set("Live video");
	}

	protected retry(player: HTMLVideoElement) {
		this.close();
		void this.open(player);
	}

	protected close() {
		if (!this.watching()) return;
		this.watching.set(false);
		this.disposePlayback();
		this.request?.abort();
		this.request = undefined;
		this.showingImages.set(false);
		this.setStill();
		this.status.set("Ready");
		void this.stopRelay();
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

	private showImage(frame: Blob, attempt: AbortController) {
		if (attempt.signal.aborted) return;
		clearTimeout(this.deadline);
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
		clearTimeout(this.deadline);
		this.stream?.destroy();
		this.stream = undefined;
	}

	private async fallback(attempt: AbortController) {
		if (this.request !== attempt || attempt.signal.aborted) return;
		this.disposePlayback();
		attempt.abort();
		const still = new AbortController();
		this.request = still;
		this.showingImages.set(false);
		this.status.set("Loading snapshot…");
		try {
			await this.stopRelay();
			const response = await this.fetch(
				"/snapshot",
				"GET",
				AbortSignal.any([still.signal, AbortSignal.timeout(8000)]),
			);
			if (response.status === 401 && !still.signal.aborted) this.setStill();
			if (!response.ok) throw new Error();
			const body = await response.blob();
			if (still.signal.aborted) return;
			this.setStill(body);
			this.status.set("Showing a snapshot");
		} catch {
			if (!still.signal.aborted)
				this.status.set("Camera feed and snapshot are unavailable.");
		}
	}

	private fetch(path: string, method: string, signal: AbortSignal) {
		return requestCamera(this.camera().key, path, method, signal, this.proof);
	}
}
