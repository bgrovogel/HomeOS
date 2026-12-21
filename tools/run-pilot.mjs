#!/usr/bin/env node
// Runs a pilot helper from tools/pilot with PowerShell 7, so `npm run pilot:<name> -- <arguments>`
// works the same in Windows PowerShell, cmd.exe and bash. Arguments and the exit code pass through unchanged.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const helpers = {
	install: "Install-Pilot.ps1",
	start: "Start-Pilot.ps1",
	stop: "Stop-Pilot.ps1",
	diagnostics: "Get-PilotDiagnostics.ps1",
};
const pilotDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), "pilot");

/** Returns the helper's script path, or undefined for any name that is not a known helper. */
export function pilotScriptPath(name) {
	return typeof name === "string" && Object.hasOwn(helpers, name) ? path.join(pilotDirectory, helpers[name]) : undefined;
}

/**
 * Finds PowerShell 7 (pwsh) on PATH, then in .dotnet/pwsh in the repository, then in DOTNET_ROOT/pwsh.
 * The pilot helpers refuse Windows PowerShell 5.1, so powershell.exe is never used.
 */
export function findPowerShell(environment = process.env, platform = process.platform, exists = existsSync) {
	const executable = platform === "win32" ? "pwsh.exe" : "pwsh";
	const separator = platform === "win32" ? ";" : ":";
	const paths = environment.PATH ?? environment.Path ?? "";
	const directories = paths.split(separator).filter(Boolean);
	directories.push(path.join(pilotDirectory, "..", "..", ".dotnet", "pwsh"));
	if (environment.DOTNET_ROOT) directories.push(path.join(environment.DOTNET_ROOT, "pwsh"));
	return directories.map(directory => path.join(directory.replace(/^"|"$/g, ""), executable)).find(candidate => exists(candidate));
}

function main([name, ...forwarded]) {
	const script = pilotScriptPath(name);
	if (!script) {
		console.error(`usage: node tools/run-pilot.mjs <${Object.keys(helpers).join("|")}> [helper arguments]`);
		return 2;
	}
	const powershell = findPowerShell();
	if (!powershell) {
		console.error("error: PowerShell 7 (pwsh) was not found on PATH. Install it or add it to PATH, then try again.");
		return 1;
	}
	const result = spawnSync(powershell, ["-NoProfile", "-File", script, ...forwarded], { stdio: "inherit" });
	if (result.error) {
		console.error(`error: could not start ${powershell}: ${result.error.message}`);
		return 1;
	}
	return result.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
	process.exitCode = main(process.argv.slice(2));
}
