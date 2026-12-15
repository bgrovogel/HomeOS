import * as v from "valibot";
import { cameraKeyShape } from "./paired-camera-catalog";

const storageKey = "homeos.cameraPilot.layout";
const layoutShape = v.pipe(
	v.array(
		v.strictObject({
			key: cameraKeyShape,
			wide: v.boolean(),
		}),
	),
	v.maxLength(16),
);

export type CameraTileLayout = v.InferOutput<typeof layoutShape>;

export function readCameraLayout(): CameraTileLayout {
	try {
		return v.parse(
			layoutShape,
			JSON.parse(localStorage.getItem(storageKey) ?? "[]"),
		);
	} catch {
		return [];
	}
}

export function writeCameraLayout(layout: CameraTileLayout) {
	try {
		localStorage.setItem(storageKey, JSON.stringify(layout));
	} catch {
		// A browser that blocks storage can still arrange its current view.
	}
}

export function applyCameraLayout<T extends { key: string }>(
	cameras: readonly T[],
	layout: CameraTileLayout,
) {
	const saved = new Map(
		layout.map(({ key, wide }, index) => [key, { index, wide }]),
	);
	return [...cameras]
		.sort(
			(first, second) =>
				(saved.get(first.key)?.index ?? layout.length) -
				(saved.get(second.key)?.index ?? layout.length),
		)
		.map((camera) => ({ camera, wide: saved.get(camera.key)?.wide ?? false }));
}
