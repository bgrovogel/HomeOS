import * as v from "valibot";
import { readCameraProof } from "./camera-pilot-proof";
import { cameraPilotEndpoint } from "./camera-pilot-request";

export const cameraKeyShape = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const camerasShape = v.array(
	v.strictObject({ key: cameraKeyShape, name: v.string(), live: v.boolean() }),
);

export type PairedCamera = v.InferOutput<typeof camerasShape>[number];

type CameraCatalog =
	| { status: "ready"; cameras: PairedCamera[] }
	| { status: "unpaired" | "expired" | "unavailable" };

export async function readPairedCameras(
	signal: AbortSignal,
	onChange?: () => void,
): Promise<CameraCatalog> {
	const proof = readCameraProof();
	if (!proof) return { status: "unpaired" };
	try {
		const response = await fetch(`${cameraPilotEndpoint}/cameras`, {
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
			headers: { "X-HomeOS-Camera-Proof": proof },
		});
		if (response.status === 401) return { status: "expired" };
		if (response.ok) {
			const cameras = v.parse(camerasShape, await response.json());
			const version = response.headers.get("X-HomeOS-Display-Version");
			if (version && onChange) watchGrant(signal, version, proof, onChange);
			return {
				status: "ready",
				cameras,
			};
		}
	} catch {
		// Invalid or unreachable catalogs cannot authorize thumbnails.
	}
	return { status: "unavailable" };
}

// A version change invalidates buffered players even when the camera stays assigned.
function watchGrant(
	signal: AbortSignal,
	version: string,
	proof: string,
	reload: () => void,
) {
	const schedule = () => {
		if (signal.aborted) return;
		const timer = window.setTimeout(() => {
			signal.removeEventListener("abort", cancel);
			void check();
		}, 5000);
		const cancel = () => window.clearTimeout(timer);
		signal.addEventListener("abort", cancel, { once: true });
	};
	const check = async () => {
		try {
			const response = await fetch(`${cameraPilotEndpoint}/session`, {
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
				headers: { "X-HomeOS-Camera-Proof": proof },
			});
			if (
				response.status === 401 ||
				(response.ok &&
					response.headers.get("X-HomeOS-Display-Version") !== version)
			) {
				if (!signal.aborted) reload();
				return;
			}
		} catch {
			// Transient network errors do not establish a change in permissions.
		}
		schedule();
	};
	schedule();
}
