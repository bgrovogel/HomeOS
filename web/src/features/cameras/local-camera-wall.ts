import { Component, signal } from "@angular/core";
import * as v from "valibot";
import { readCameraProof } from "./camera-pilot-proof";
import { LocalCameraTile } from "./local-camera-tile";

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
	templateUrl: "./local-camera-wall.html",
	styleUrl: "./camera-wall.css",
})
export class LocalCameraWall {
	protected readonly cameras = signal<v.InferOutput<typeof camerasShape>>([]);
	protected readonly status = signal("Checking camera access…");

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
					? "Up to two cameras can play live."
					: "The configured cameras are unavailable.",
			);
		} catch {
			this.status.set("The configured cameras are unavailable.");
		}
	}
}
