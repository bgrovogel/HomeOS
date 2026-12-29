/** Origin-specific proof is independent of the port-shared HttpOnly cookie. */
export const cameraProofKey = "homeos.cameraPilot.proof";

export function createCameraProof() {
	return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

/** Other tabs must discard frames and open players as soon as display trust changes. */
export function watchCameraTrust(signal: AbortSignal, invalidate: () => void) {
	window.addEventListener(
		"storage",
		(event) => {
			if (event.key === cameraProofKey || event.key === null) invalidate();
		},
		{ signal },
	);
}

/** Detect blocked or full storage before spending the one-use enrollment code. */
export function checkCameraStorage(trusted: boolean) {
	const target = trusted ? localStorage : sessionStorage;
	const probe = cameraProofKey + ".check";
	target.setItem(probe, "0".repeat(48));
	target.removeItem(probe);
}

/** Publish the new proof only after the server sets its matching cookie. */
export function saveCameraProof(proof: string, trusted: boolean) {
	const target = trusted ? localStorage : sessionStorage;
	const previous = trusted ? sessionStorage : localStorage;
	target.setItem(cameraProofKey, proof);
	previous.removeItem(cameraProofKey);
}

/** A late removal response must not clear a newer approval in another tab. */
export function clearCameraProof(proof: string) {
	for (const storage of [localStorage, sessionStorage]) {
		if (storage.getItem(cameraProofKey) === proof)
			storage.removeItem(cameraProofKey);
	}
}

export function readCameraProof() {
	try {
		return (
			localStorage.getItem(cameraProofKey) ??
			sessionStorage.getItem(cameraProofKey)
		);
	} catch {
		return null;
	}
}
