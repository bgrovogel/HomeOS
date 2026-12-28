import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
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
	assert.equal(scripts["web:start"], "npm run web:build && node tools/run-preview.mjs");
	assert.equal(scripts["ui:rebuild"], "npm run web:start");
	assert.equal(scripts["app:start"], "node tools/run-preview.mjs");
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
		assert.equal(scripts["pilot:" + name], "node tools/run-pilot.mjs " + name);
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
		assert.equal(pilotScriptPath(name), undefined, "refuses " + name);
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
	assert.match(result.stderr, /install\|start\|stop\|diagnostics/);
});

test("the preview runner reads HOMEOS_API_PORT and HOMEOS_WEB_PORT like the web client, with 5187 and 5188 by default", async () => {
	// Arrange
	const { previewPorts } = await import("./run-preview.mjs");

	// Act and Assert
	assert.deepEqual(previewPorts({}), { api: 5187, web: 5188 });
	assert.deepEqual(previewPorts({ HOMEOS_API_PORT: " 5587 ", HOMEOS_WEB_PORT: "5588" }), { api: 5587, web: 5588 });
	for (const bad of ["0", "65536", "54a8", "-1", "54.88"]) {
		assert.throws(() => previewPorts({ HOMEOS_WEB_PORT: bad }), /HOMEOS_WEB_PORT must be an integer from 1 to 65535/);
	}
	assert.throws(() => previewPorts({ HOMEOS_API_PORT: "5588", HOMEOS_WEB_PORT: "5588" }), /same port/);
});

test("the preview runner uses the repository .dotnet SDK when present and dotnet on PATH otherwise", async () => {
	// Arrange
	const { findDotnet } = await import("./run-preview.mjs");
	const repo = path.join("repo");

	// Act
	const windowsLocal = findDotnet(repo, "win32", candidate => candidate === path.join(repo, ".dotnet", "dotnet.exe"));
	const linuxLocal = findDotnet(repo, "linux", candidate => candidate === path.join(repo, ".dotnet", "dotnet"));
	const windowsLocalWithoutExe = findDotnet(repo, "win32", candidate => candidate === path.join(repo, ".dotnet", "dotnet"));
	const fallback = findDotnet(repo, "win32", () => false);

	// Assert
	assert.equal(windowsLocal, path.join(repo, ".dotnet", "dotnet.exe"));
	assert.equal(linuxLocal, path.join(repo, ".dotnet", "dotnet"));
	assert.equal(windowsLocalWithoutExe, path.join(repo, ".dotnet", "dotnet"));
	assert.equal(fallback, "dotnet");
});

test("the preview runner gives the API and the web preview matching ports and allows the web origin for writes", async () => {
	// Arrange
	const { previewEnvironment } = await import("./run-preview.mjs");

	// Act
	const custom = previewEnvironment({ PATH: "x", HOMEOS_API_PORT: "5587", HOMEOS_WEB_PORT: "5588" }, { api: 5587, web: 5588 });
	const preset = previewEnvironment({ HomeOS__AllowedOrigins__2: "http://localhost:4200" }, { api: 5187, web: 5188 });

	// Assert
	assert.equal(custom.HOMEOS_API_PORT, "5587");
	assert.equal(custom.HOMEOS_WEB_PORT, "5588");
	assert.equal(custom.PATH, "x");
	assert.equal(custom.HomeOS__AllowedOrigins__2, "http://127.0.0.1:5588");
	assert.equal(custom.HomeOS__AllowedOrigins__3, "http://localhost:5588");
	assert.equal(preset.HomeOS__AllowedOrigins__2, "http://localhost:4200", "keeps an origin the user configured");
	assert.equal(preset.HomeOS__AllowedOrigins__3, undefined);
});

test("the preview runner reports a port that is already in use", async () => {
	// Arrange
	const { busyPorts } = await import("./run-preview.mjs");
	const server = createServer();
	await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
	const busy = server.address().port;
	const freeServer = createServer();
	await new Promise(resolve => freeServer.listen(0, "127.0.0.1", resolve));
	const free = freeServer.address().port;
	await new Promise(resolve => freeServer.close(resolve));

	// Act
	const result = await busyPorts([busy, free]);
	await new Promise(resolve => server.close(resolve));

	// Assert
	assert.deepEqual(result, [busy]);
});

test("the preview runner stops before starting anything when a port is busy or the UI is not built", async () => {
	// Arrange
	const runner = path.join(root, "tools/run-preview.mjs");
	assert.ok(existsSync(runner));
	const server = createServer();
	await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
	const busy = server.address().port;
	const freeServer = createServer();
	await new Promise(resolve => freeServer.listen(0, "127.0.0.1", resolve));
	const free = freeServer.address().port;
	const freeServer2 = createServer();
	await new Promise(resolve => freeServer2.listen(0, "127.0.0.1", resolve));
	const free2 = freeServer2.address().port;
	await new Promise(resolve => freeServer.close(resolve));
	await new Promise(resolve => freeServer2.close(resolve));
	const empty = mkdtempSync(path.join(tmpdir(), "homeos-preview-test-"));
	// Verify.ps1 runs this test before the web build, so give the busy-port run its own built UI.
	const built = mkdtempSync(path.join(tmpdir(), "homeos-preview-built-"));
	mkdirSync(path.join(built, "web", "dist", "browser"), { recursive: true });
	writeFileSync(path.join(built, "web", "dist", "browser", "index.html"), "<!doctype html>");

	try {
		// Act
		const busyRun = spawnSync(process.execPath, [runner], { encoding: "utf8", env: { ...process.env, HOMEOS_API_PORT: String(busy), HOMEOS_WEB_PORT: String(free), HOMEOS_PREVIEW_ROOT: built } });
		const unbuiltRun = spawnSync(process.execPath, [runner], { encoding: "utf8", cwd: root, env: { ...process.env, HOMEOS_API_PORT: String(free), HOMEOS_WEB_PORT: String(free2), HOMEOS_PREVIEW_ROOT: empty } });

		// Assert
		assert.equal(busyRun.status, 1);
		assert.match(busyRun.stderr, new RegExp("port " + busy + " .*already in use"));
		assert.equal(unbuiltRun.status, 1);
		assert.match(unbuiltRun.stderr, /npm run web:build/);
	} finally {
		await new Promise(resolve => server.close(resolve));
		rmSync(empty, { recursive: true, force: true });
		rmSync(built, { recursive: true, force: true });
	}
});

test("the preview runner drops settings that would move the API off its loopback address", async () => {
	// Arrange
	const { previewEnvironment } = await import("./run-preview.mjs");

	// Act
	const result = previewEnvironment({
		PATH: "x",
		Kestrel__Endpoints__Http__Url: "http://0.0.0.0:5387",
		ASPNETCORE_KESTREL__ENDPOINTS__Other__Url: "http://0.0.0.0:5389",
		DOTNET_Kestrel__Endpoints__Extra__Url: "http://[::]:5390",
		HTTP_PORTS: "5391",
		"Kestrel:Endpoints:Colon:Url": "http://0.0.0.0:5393",
		"DOTNET_Kestrel:Endpoints__Mixed:Url": "http://0.0.0.0:5394",
		ASPNETCORE_HTTPS_PORTS: "5392",
	}, { api: 5187, web: 5188 });

	// Assert
	assert.deepEqual(Object.keys(result).sort(), ["HOMEOS_API_PORT", "HOMEOS_WEB_PORT", "PATH"]);
});
