import { Component, effect, input, signal } from "@angular/core";
import { readCameraProof } from "./camera-pilot-proof";
import { requestCamera } from "./camera-pilot-request";

const refreshInterval = 15_000;

/** Displays a protected still for an idle camera tile. */
@Component({
	selector: "homeos-local-camera-thumbnail",
	templateUrl: "./local-camera-thumbnail.html",
	styleUrl: "./camera-wall.css",
})
export class LocalCameraThumbnail {
	/** The opaque key of the approved camera. */
	readonly cameraKey = input.required<string>();
	/** The name announced for the camera thumbnail. */
	readonly cameraName = input.required<string>();
	protected readonly thumbnail = signal("");
	protected readonly failure = signal("");
	private readonly proof = readCameraProof();

	constructor() {
		effect((onCleanup) => {
			const key = this.cameraKey();
			let request: AbortController | undefined;
			let url = "";
			const clearFrame = () => {
				if (url) URL.revokeObjectURL(url);
				url = "";
				this.thumbnail.set("");
			};
			const refresh = async () => {
				if (document.hidden || request) return;
				const current = new AbortController();
				request = current;
				try {
					const response = await requestCamera(
						key,
						"/snapshot",
						"GET",
						AbortSignal.any([current.signal, AbortSignal.timeout(8000)]),
						this.proof,
					);
					if (response.status === 401 && !current.signal.aborted) {
						clearFrame();
						this.failure.set("Pair this browser again to refresh.");
						return;
					}
					if (!response.ok) throw new Error();
					const image = await response.blob();
					if (current.signal.aborted) return;
					const frame = URL.createObjectURL(image);
					clearFrame();
					url = frame;
					this.thumbnail.set(url);
					this.failure.set("");
				} catch {
					if (!current.signal.aborted)
						this.failure.set(
							url ? "Last available preview" : "Preview unavailable",
						);
				} finally {
					if (request === current) request = undefined;
				}
			};
			const update = () => {
				void refresh();
			};
			const interval = setInterval(update, refreshInterval);
			document.addEventListener("visibilitychange", update);
			update();
			onCleanup(() => {
				clearInterval(interval);
				document.removeEventListener("visibilitychange", update);
				request?.abort();
				clearFrame();
			});
		});
	}
}
