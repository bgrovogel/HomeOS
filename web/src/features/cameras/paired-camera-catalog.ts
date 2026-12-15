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
			return {
				status: "ready",
				cameras: v.parse(camerasShape, await response.json()),
			};
		}
	} catch {
		// Invalid or unreachable catalogs cannot authorize thumbnails.
	}
	return { status: "unavailable" };
}
