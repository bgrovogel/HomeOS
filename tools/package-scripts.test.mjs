import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Checks the root npm shortcuts for rebuilding and viewing the Angular UI and for the pilot helpers.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = file => JSON.parse(readFileSync(path.join(root, file), "utf8"));

test("root scripts build and preview the Angular UI through npm --prefix, which works in cmd, PowerShell and bash", () => {
	// Arrange
	const scripts = readJson("package.json").scripts;

	// Act and Assert
	assert.equal(scripts["web:build"], "npm --prefix web run build");
	assert.equal(scripts["web:preview"], "npm --prefix web run preview");
	assert.equal(scripts["web:start"], "npm run web:build && npm run web:preview");
	assert.equal(scripts["ui:rebuild"], "npm run web:start");
});

test("the web preview keeps serving dist/browser on loopback with the strict shared port", () => {
	// Arrange
	const preview = readJson("web/package.json").scripts.preview;

	// Act and Assert
	assert.match(preview, /--outDir dist\/browser/);
	assert.match(preview, /--host 127\.0\.0\.1/);
	assert.match(preview, /--strictPort/);
	assert.match(readFileSync(path.join(root, "web/dev-ports.ts"), "utf8"), /defaultWebPort = 5188/);
});

test("root scripts run each pilot helper through the runner and pass extra arguments on", () => {
	// Arrange
	const scripts = readJson("package.json").scripts;

	// Act and Assert
	for (const name of ["install", "start", "stop", "diagnostics"]) {
		assert.equal(scripts[`pilot:${name}`], `node tools/run-pilot.mjs ${name}`);
	}
});

test("the pilot runner maps only known helper names to files in tools/pilot", async () => {
	// Arrange
	const { pilotScriptPath } = await import("./run-pilot.mjs");

	// Act and Assert
	assert.equal(path.basename(pilotScriptPath("install")), "Install-Pilot.ps1");
	assert.equal(path.basename(pilotScriptPath("start")), "Start-Pilot.ps1");
	assert.equal(path.basename(pilotScriptPath("stop")), "Stop-Pilot.ps1");
	assert.equal(path.basename(pilotScriptPath("diagnostics")), "Get-PilotDiagnostics.ps1");
	for (const name of ["../Install-Pilot", "install.ps1", "", undefined, "toString"]) {
		assert.equal(pilotScriptPath(name), undefined, `refuses ${name}`);
	}
});

test("the pilot runner uses PowerShell 7 when it is on PATH and otherwise the copy bundled with .NET", async () => {
	// Arrange
	const { findPowerShell } = await import("./run-pilot.mjs");

	// Act
	const onPath = findPowerShell({ PATH: "tools" }, "linux", candidate => candidate === path.join("tools", "pwsh"));
	const bundledWindows = findPowerShell({ PATH: "", DOTNET_ROOT: "sdk" }, "win32", candidate => candidate === path.join("sdk", "pwsh", "pwsh.exe"));
	const none = findPowerShell({ PATH: "" }, "win32", () => false);

	// Assert
	assert.equal(onPath, path.join("tools", "pwsh"));
	assert.equal(bundledWindows, path.join("sdk", "pwsh", "pwsh.exe"));
	assert.equal(none, undefined);
});

test("the pilot runner refuses an unknown helper with a usage message and exit code 2", () => {
	// Arrange
	const runner = path.join(root, "tools/run-pilot.mjs");
	assert.ok(existsSync(runner));

	// Act
	const result = spawnSync(process.execPath, [runner, "../Install-Pilot"], { encoding: "utf8" });

	// Assert
	assert.equal(result.status, 2);
	assert.match(result.stderr, /install, start, stop, diagnostics/);
});
