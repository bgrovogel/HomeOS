#!/usr/bin/env node
// Starts the preview API and the built Angular UI together on loopback, so npm run app:start
// (or npm run web:start after a build) works the same in Windows PowerShell, cmd.exe and bash.
// Both use HOMEOS_API_PORT and HOMEOS_WEB_PORT (defaults 5187 and 5188). A busy port stops the start
// before anything launches, and nothing that already holds a port is touched. Ctrl+C stops both.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readPort(name, fallback, environment) {
	const value = environment[name]?.trim();
	if (value === undefined || value === "") return fallback;
	const port = /^\d+$/.test(value) ? Number(value) : Number.NaN;
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(name + ' must be an integer from 1 to 65535, but was "' + value + '".');
	}
	return port;
}

/** API and web ports from the environment, matching web/dev-ports.ts. */
export function previewPorts(environment = process.env) {
	const api = readPort("HOMEOS_API_PORT", 5187, environment);
	const web = readPort("HOMEOS_WEB_PORT", 5188, environment);
	if (api === web) throw new Error("HOMEOS_API_PORT and HOMEOS_WEB_PORT must not use the same port (" + api + ").");
	return { api, web };
}

/** The repository's own .dotnet SDK when present (.dotnet/dotnet.exe on Windows), otherwise dotnet on PATH. */
export function findDotnet(root = repositoryRoot, platform = process.platform, exists = existsSync) {
	const names = platform === "win32" ? ["dotnet.exe", "dotnet"] : ["dotnet"];
	return names.map(name => path.join(root, ".dotnet", name)).find(candidate => exists(candidate)) ?? "dotnet";
}

// Kestrel endpoint and port settings win over --urls, so inherited ones could open the API to the network.
// .NET reads ":" and "__" as the same separator.
const listenerSetting = /^(ASPNETCORE_|DOTNET_)?(Kestrel:Endpoints:|HTTPS?_PORTS$)/i;

/**
 * Environment for both children. The ports are written back so the Vite proxy targets this API,
 * and the web origin is allowed for writes when the web port is not the default 5188.
 * Indexes 2 and 3 add to the default list (0 and 1); an origin the user set at index 2 is kept.
 */
export function previewEnvironment(environment, ports) {
	const result = { ...environment, HOMEOS_API_PORT: String(ports.api), HOMEOS_WEB_PORT: String(ports.web) };
	for (const name of Object.keys(result).filter(name => listenerSetting.test(name.replaceAll("__", ":")))) delete result[name];
	if (ports.web !== 5188 && !environment.HomeOS__AllowedOrigins__2) {
		result.HomeOS__AllowedOrigins__2 = "http://127.0.0.1:" + ports.web;
		result.HomeOS__AllowedOrigins__3 = "http://localhost:" + ports.web;
	}
	return result;
}

function isBusy(port) {
	return new Promise(resolve => {
		const server = createServer();
		server.once("error", error => resolve(error.code === "EADDRINUSE" || error.code === "EACCES"));
		server.listen(port, "127.0.0.1", () => server.close(() => resolve(false)));
	});
}

/** The ports from the list that already have a listener on 127.0.0.1. */
export async function busyPorts(ports) {
	const busy = [];
	for (const port of ports) if (await isBusy(port)) busy.push(port);
	return busy;
}

async function waitFor(url, child, seconds) {
	const deadline = Date.now() + seconds * 1000;
	while (Date.now() < deadline) {
		if (child.exitCode !== null || child.signalCode !== null) return false;
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
			if (response.ok) return true;
		} catch {}
		await new Promise(resolve => setTimeout(resolve, 500));
	}
	return false;
}

function stopTree(child) {
	if (!child || child.exitCode !== null || child.signalCode !== null) return;
	if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
	else {
		try { process.kill(-child.pid, "SIGTERM"); } catch {}
	}
}

async function main() {
	const root = process.env.HOMEOS_PREVIEW_ROOT ? path.resolve(process.env.HOMEOS_PREVIEW_ROOT) : repositoryRoot;
	let ports;
	try {
		ports = previewPorts();
	} catch (error) {
		console.error("error: " + error.message);
		return 1;
	}
	if (!existsSync(path.join(root, "web", "dist", "browser", "index.html"))) {
		console.error("error: the Angular UI is not built. Run npm run web:build first, or npm run web:start to build and start.");
		return 1;
	}
	const busy = await busyPorts([ports.api, ports.web]);
	if (busy.length > 0) {
		for (const port of busy) {
			const name = port === ports.api ? "HOMEOS_API_PORT" : "HOMEOS_WEB_PORT";
			console.error("error: port " + port + " on 127.0.0.1 is already in use. Stop that program or choose another " + name + ", then try again.");
		}
		return 1;
	}
	const environment = previewEnvironment(process.env, ports);
	const dotnet = findDotnet(root);
	const detached = process.platform !== "win32";
	const children = [];
	let stopping = false;
	const stopAll = code => {
		if (stopping) return;
		stopping = true;
		for (const child of children) stopTree(child);
		process.exitCode = code;
	};
	process.on("SIGINT", () => { console.log("\nStopping the HomeOS preview."); stopAll(0); });
	process.on("SIGTERM", () => stopAll(0));

	const apiUrl = "http://127.0.0.1:" + ports.api;
	const webUrl = "http://127.0.0.1:" + ports.web;
	console.log("Starting the preview API on " + apiUrl + " with " + dotnet);
	const api = spawn(dotnet, ["run", "--project", path.join(root, "src", "HomeOS.Api"), "--urls", apiUrl], { cwd: root, env: environment, stdio: "inherit", detached });
	children.push(api);
	api.on("error", error => { console.error("error: could not start " + dotnet + ": " + error.message); stopAll(1); });
	api.on("exit", code => { if (!stopping) { console.error("error: the preview API stopped (exit code " + code + ")."); stopAll(1); } });
	if (!(await waitFor(apiUrl + "/api/v1/capabilities", api, 180))) {
		if (!stopping) { console.error("error: the preview API did not answer on " + apiUrl + " within 180 seconds."); stopAll(1); }
		return;
	}

	console.log("Starting the web preview on " + webUrl);
	const npm = process.platform === "win32" ? "npm.cmd" : "npm";
	const web = spawn(npm, ["--prefix", "web", "run", "preview"], { cwd: root, env: environment, stdio: "inherit", detached, shell: process.platform === "win32" });
	children.push(web);
	web.on("error", error => { console.error("error: could not start npm: " + error.message); stopAll(1); });
	web.on("exit", code => { if (!stopping) { console.error("error: the web preview stopped (exit code " + code + ")."); stopAll(1); } });
	if (!(await waitFor(webUrl + "/", web, 60))) {
		if (!stopping) { console.error("error: the web preview did not answer on " + webUrl + " within 60 seconds."); stopAll(1); }
		return;
	}
	if (!stopping) console.log("\nHomeOS is ready at " + webUrl + " (API on " + apiUrl + "). Press Ctrl+C to stop both.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
	process.exitCode = await main();
}
