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
