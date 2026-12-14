/** Loopback ports for the isolated preview API and web client. */
export const defaultApiPort = 5187;
export const defaultWebPort = 5188;

/**
 * Reads a port override from the environment. Returns the fallback when the
 * variable is unset or empty, and rejects anything that is not an integer
 * from 1 to 65535.
 */
export function readPort(
	name: string,
	fallback: number,
	environment: Record<string, string | undefined> = process.env,
): number {
	const value = environment[name]?.trim();
	if (value === undefined || value === "") return fallback;
	const port = /^\d+$/.test(value) ? Number(value) : Number.NaN;
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(
			`${name} must be an integer from 1 to 65535, but was "${value}".`,
		);
	}
	return port;
}

export function apiPort(
	environment: Record<string, string | undefined> = process.env,
): number {
	return readPort("HOMEOS_API_PORT", defaultApiPort, environment);
}

export function webPort(
	environment: Record<string, string | undefined> = process.env,
): number {
	return readPort("HOMEOS_WEB_PORT", defaultWebPort, environment);
}
