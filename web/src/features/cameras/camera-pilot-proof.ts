/** The tab-private key is independent of the port-shared browser cookie. */
export const cameraProofKey = "homeos.cameraPilot.proof";

export function createCameraProof() {
	return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

export function readCameraProof() {
	try {
		return sessionStorage.getItem(cameraProofKey);
	} catch {
		return null;
	}
}
