export const cameraPilotEndpoint = "/api/v1/camera-pilot";

export function requestCamera(
	key: string,
	path: string,
	method: string,
	signal: AbortSignal,
	proof: string | null,
) {
	return fetch(`${cameraPilotEndpoint}/cameras/${key}${path}`, {
		method,
		signal,
		cache: "no-store",
		redirect: "error",
		headers: { "X-HomeOS-Camera-Proof": proof ?? "" },
	});
}
