import { Component, DestroyRef, inject, signal } from "@angular/core";
import type Hls from "hls.js";
import * as v from "valibot";
import { readCameraProof } from "./camera-pilot-proof";

const endpoint = "/api/v1/camera-pilot";
let loadingPlayer: Promise<typeof Hls> | undefined;
// The shared relay must finish closing even if route navigation recreated the component.
let closingStream: Promise<unknown> = Promise.resolve();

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

const cameraShape = v.strictObject({ name: v.string(), live: v.boolean() });
const streamShape = v.strictObject({ playlist: v.string() });
type Camera = v.InferOutput<typeof cameraShape>;

/** Displays one approved household camera using same-origin, paired media requests. */
@Component({
	selector: "homeos-local-camera-wall",
	templateUrl: "./local-camera-wall.html",
	styleUrl: "./camera-wall.css",
})
export class LocalCameraWall {
	protected readonly camera = signal<Camera | null>(null);
	protected readonly status = signal("Checking camera access…");
	protected readonly watching = signal(false);
	protected readonly snapshot = signal("");
	private readonly proof = readCameraProof();
	private stream: Hls | undefined;
	private request: AbortController | undefined;

	private deadline: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		inject(DestroyRef).onDestroy(() => this.close());
		void this.load();
	}

	private async load() {
		if (!this.proof) {
			this.status.set(
				"Pair this browser in Home Assistant Settings to view the camera.",
			);
			return;
		}
		try {
			const response = await this.fetch(
				"/camera",
				"GET",
				AbortSignal.timeout(5000),
			);
			if (response.status === 401) {
				this.status.set(
					"Camera access expired. Pair this browser again in Settings.",
				);
				return;
			}
			if (!response.ok) throw new Error();
			this.camera.set(v.parse(cameraShape, await response.json()));
			this.status.set("Ready");
		} catch {
			this.status.set("The configured camera is unavailable.");
		}
	}

	protected async open(player: HTMLVideoElement) {
		if (this.watching() || !this.camera()) return;
		const attempt = new AbortController();
		this.request = attempt;
		this.watching.set(true);
		this.status.set("Connecting to live camera…");
		this.deadline = setTimeout(() => void this.fallback(attempt), 30_000);
		try {
			await closingStream;
			if (attempt.signal.aborted) return;
			if (!this.camera()?.live) {
				await this.fallback(attempt);
				return;
			}
			const response = await this.fetch("/stream", "POST", attempt.signal);
			if (!response.ok) throw new Error();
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
						!url.pathname.startsWith(endpoint + "/media/")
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
		const image = this.snapshot();
		if (image) URL.revokeObjectURL(image);
		this.snapshot.set("");
		this.status.set("Ready");
		void this.stopRelay();
	}

	private stopRelay() {
		closingStream = closingStream
			.then(() => this.fetch("/stream", "DELETE", AbortSignal.timeout(5000)))
			.catch(() => undefined);
		return closingStream;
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
		this.status.set("Loading snapshot…");
		try {
			await this.stopRelay();
			const response = await this.fetch(
				"/snapshot",
				"GET",
				AbortSignal.any([still.signal, AbortSignal.timeout(8000)]),
			);
			if (!response.ok) throw new Error();
			const body = await response.blob();
			if (still.signal.aborted) return;
			this.snapshot.set(URL.createObjectURL(body));
			this.status.set("Showing a snapshot");
		} catch {
			if (!still.signal.aborted)
				this.status.set("Camera feed and snapshot are unavailable.");
		}
	}

	private fetch(path: string, method: string, signal: AbortSignal) {
		return fetch(endpoint + path, {
			method,
			signal,
			cache: "no-store",
			redirect: "error",
			headers: { "X-HomeOS-Camera-Proof": this.proof ?? "" },
		});
	}
}
