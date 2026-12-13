import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

// Exercises the pilot scripts with synthetic loopback services only. No HomeOS build, household data or live device is used.
const pilot = path.dirname(fileURLToPath(import.meta.url));
const repository = path.resolve(pilot, "../..");
const powershell = ["pwsh", "powershell"].find(name => spawnSync(name, ["-NoProfile", "-Command", "exit 0"]).status === 0);
const temporary = mkdtempSync(path.join(tmpdir(), "homeos-pilot-test-"));
after(() => rmSync(temporary, { recursive: true, force: true }));

// Remove variables that would change the script under test.
function cleanEnvironment(extra = {}) {
 const env = { ...process.env, ...extra };
 for (const name of Object.keys(env)) if (/^(HOMEOS_|HomeOS__)/i.test(name) && !(name in extra)) delete env[name];
 return env;
}

function run(script, args = [], extra = {}) {
 return new Promise((resolve, reject) => {
  const child = spawn(powershell, ["-NoProfile", "-File", path.join(pilot, script), ...args], { env: cleanEnvironment(extra), stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", chunk => (stdout += chunk));
  child.stderr.on("data", chunk => (stderr += chunk));
  child.on("error", reject);
  child.on("close", code => resolve({ code, stdout, stderr, output: stdout + stderr }));
 });
}

function expression(command, extra = {}) {
 const result = spawnSync(powershell, ["-NoProfile", "-Command", ". '" + path.join(pilot, "Pilot.Common.ps1") + "'; " + command], { env: cleanEnvironment(extra), encoding: "utf8" });
 return result.stdout + result.stderr;
}

function serve(handler) {
 return new Promise(resolve => {
  const server = createHttpServer(handler);
  server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, close: () => new Promise(done => server.close(done)) }));
 });
}

async function freePort() {
 const server = createTcpServer();
 await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
 const { port } = server.address();
 await new Promise(resolve => server.close(resolve));
 return port;
}

function json(response, status, body) {
 response.writeHead(status, { "Content-Type": "application/json" });
 response.end(JSON.stringify(body));
}

const owners = ["Synthetic Owner Alpha", "Synthetic Owner Beta"];
const apiStub = (request, response) => {
 if (request.url === "/api/v1/capabilities") return json(response, 200, { profile: "Development", calendar: true, owners });
 if (request.url === "/api/v1/calendar/feeds") return json(response, 200, [{ owner: owners[0], stale: false }, { owner: owners[1], stale: true }]);
 json(response, 404, {});
};
const webStub = (request, response) => {
 if (request.url === "/api/v1/capabilities") return apiStub(request, response);
 if (request.url === "/") {
  response.writeHead(200, { "Content-Type": "text/html" });
  return response.end("<title>HomeOS</title>");
 }
 json(response, 404, {});
};

function checkFor(report, area, name) {
 const found = report.checks.find(check => check.area === area && check.name === name);
 assert.ok(found, "Missing check " + area + "/" + name + " in " + report.checks.map(check => check.area + "/" + check.name).join(", "));
 return found;
}

const skip = powershell ? false : "PowerShell (pwsh or powershell) is not installed";

test("redaction removes tokens, links, queries and outside addresses but keeps loopback and commit IDs", { skip }, () => {
 const jwt = ["eyJhbGciOiJIUzI1NiJ9", Buffer.from('{"sub":"synthetic"}').toString("base64url"), randomBytes(24).toString("base64url")].join(".");
 const github = "gh" + "p_" + randomBytes(27).toString("hex").slice(0, 36);
 const bearer = randomBytes(18).toString("hex");
 const household = "3f2a91bc-1d4e-4f6a-9b7c-0123456789ab";
 const commit = "0123456789abcdef0123456789abcdef01234567";
 const lines = [
  "Authorization: Bearer " + bearer,
  "GET https://example.test/feed?token=synthetic-query-value&x=1",
  "webcal://calendar.example.test/private/basic.ics",
  "https://synthetic-user:synthetic-password@host.example.test/path",
  jwt,
  "password=hunter2hunter2",
  '{"token": "synthetic-json-value"}',
  "linked with " + github,
  "connect to 192.0.2.44 and http://127.0.0.1:5187/api/v1/capabilities",
  "household " + household,
  "commit " + commit,
 ];
 const output = expression("Get-RedactedText -Text $env:SAMPLE", { SAMPLE: lines.join("\n") });
 const leaked = [bearer, "synthetic-query-value", "basic.ics", "synthetic-password", jwt, "hunter2hunter2", "synthetic-json-value", github, "192.0.2.44", household];
 for (const secret of leaked) assert.ok(!output.includes(secret), "Redaction leaked a sensitive value that starts with " + secret.slice(0, 6) + "\n" + output);
 assert.ok(output.includes("http://127.0.0.1:5187/api/v1/capabilities"), "Loopback URLs stay readable\n" + output);
 assert.ok(output.includes(commit), "Commit IDs stay readable\n" + output);
 assert.match(output, /\[redacted/, "Redaction marks what it removed");
});

test("redaction removes exact secret values that no pattern recognizes", { skip }, () => {
 const output = expression("Get-RedactedText -Text $env:SAMPLE -Secrets @($env:SECRET)", { SAMPLE: "opaque plain words zebra-quartz-77", SECRET: "zebra-quartz-77" });
 assert.ok(!output.includes("zebra-quartz-77"), "A supplied secret must never print\n" + output);
 assert.ok(output.includes("opaque plain words"), "Other text stays\n" + output);
});

test("port values must be integers from 1 to 65535", { skip }, () => {
 const output = expression("foreach ($v in '5187','1','65535','0','70000','abc','51.5') { try { 'ok ' + (ConvertTo-PilotPort -Name HOMEOS_API_PORT -Value $v) } catch { 'bad ' + $_.Exception.Message } }");
 assert.match(output, /ok 5187/);
 assert.match(output, /ok 1\b/);
 assert.match(output, /ok 65535/);
 assert.equal((output.match(/bad HOMEOS_API_PORT must be an integer from 1 to 65535, but was "(0|70000|abc|51\.5)"\./g) ?? []).length, 4, output);
});

test("diagnostics report a healthy API and web preview without printing household names", { skip }, async () => {
 const api = await serve(apiStub);
 const web = await serve(webStub);
 try {
  const result = await run("Get-PilotDiagnostics.ps1", ["-ApiPort", String(api.port), "-WebPort", String(web.port), "-Json"]);
  assert.equal(result.code, 0, result.output);
  const report = JSON.parse(result.stdout);
  assert.equal(report.summary.fail, 0, result.stdout);
  assert.equal(checkFor(report, "api", "capabilities").status, "pass");
  assert.match(checkFor(report, "api", "capabilities").detail, /profile Development/);
  assert.match(checkFor(report, "api", "capabilities").detail, /owners 2/);
  assert.equal(checkFor(report, "api", "calendar feeds").status, "warn", "A stale feed is a warning, not a failure");
  assert.equal(checkFor(report, "web", "preview").status, "pass");
  assert.equal(checkFor(report, "web", "api proxy").status, "pass");
  assert.equal(checkFor(report, "versions", "node").status, "pass");
  for (const name of owners) assert.ok(!result.output.includes(name), "Household owner names must not be printed");
 } finally {
  await api.close();
  await web.close();
 }
});

test("diagnostics fail and exit 1 when nothing listens on the configured ports", { skip }, async () => {
 const api = await freePort();
 const web = await freePort();
 const result = await run("Get-PilotDiagnostics.ps1", ["-ApiPort", String(api), "-WebPort", String(web), "-Json"]);
 assert.equal(result.code, 1, result.output);
 const report = JSON.parse(result.stdout);
 assert.equal(checkFor(report, "api", "capabilities").status, "fail");
 assert.equal(checkFor(report, "ports", "api " + api).status, "pass", "A free port is the expected state before start");
 assert.ok(report.summary.fail >= 1, result.stdout);
});

test("diagnostics check Home Assistant with a token file and never print the token or location", { skip }, async () => {
 const token = randomBytes(40).toString("base64url");
 const wrong = randomBytes(40).toString("base64url");
 const home = await serve((request, response) => {
  const authorized = request.headers.authorization === "Bearer " + token;
  if (request.url === "/api/" && authorized) return json(response, 200, { message: "API running." });
  if (request.url === "/api/config" && authorized) return json(response, 200, { version: "2099.1.0", state: "RUNNING", location_name: "Synthetic Home Name" });
  json(response, 401, { message: "401: Unauthorized" });
 });
 const tokenFile = path.join(temporary, "ha-token");
 const wrongFile = path.join(temporary, "ha-wrong");
 writeFileSync(tokenFile, token + "\n");
 writeFileSync(wrongFile, wrong + "\n");
 const unused = await freePort();
 const base = ["-ApiPort", String(unused), "-WebPort", String(unused + 1), "-Json", "-HomeAssistantUrl", "http://127.0.0.1:" + home.port];
 try {
  const good = await run("Get-PilotDiagnostics.ps1", [...base, "-HomeAssistantTokenFile", tokenFile]);
  const goodReport = JSON.parse(good.stdout);
  assert.equal(checkFor(goodReport, "home assistant", "api").status, "pass", good.stdout);
  assert.match(checkFor(goodReport, "home assistant", "api").detail, /version 2099\.1\.0/);
  for (const secret of [token, "Synthetic Home Name"]) assert.ok(!good.output.includes(secret), "Home Assistant secrets and location must not print");

  const rejected = await run("Get-PilotDiagnostics.ps1", [...base, "-HomeAssistantTokenFile", wrongFile]);
  const rejectedReport = JSON.parse(rejected.stdout);
  assert.equal(checkFor(rejectedReport, "home assistant", "api").status, "fail");
  assert.match(checkFor(rejectedReport, "home assistant", "api").detail, /rejected/);
  assert.ok(!rejected.output.includes(wrong), "A rejected token must not print");

  const anonymous = await run("Get-PilotDiagnostics.ps1", base);
  assert.equal(checkFor(JSON.parse(anonymous.stdout), "home assistant", "api").status, "warn", "Reachable without a token is a warning");
 } finally {
  await home.close();
 }
});

test("diagnostics refuse to probe a non-loopback Home Assistant address unless explicitly allowed", { skip }, async () => {
 const unused = await freePort();
 const started = Date.now();
 const result = await run("Get-PilotDiagnostics.ps1", ["-ApiPort", String(unused), "-WebPort", String(unused + 1), "-Json", "-HomeAssistantUrl", "http://203.0.113.9:8123"]);
 const report = JSON.parse(result.stdout);
 assert.equal(checkFor(report, "home assistant", "api").status, "fail");
 assert.match(checkFor(report, "home assistant", "api").detail, /not probed/);
 assert.ok(!result.output.includes("203.0.113.9"), "Outside addresses are redacted");
 assert.ok(Date.now() - started < 20000, "A refused probe must not wait for a network timeout");
});

test("diagnostics compare the API with the profile that Start recorded for the install", { skip }, async () => {
 const api = await serve((request, response) => request.url === "/api/v1/capabilities" ? json(response, 200, { profile: "Local", calendar: true, owners: [] }) : json(response, 404, {}));
 const web = await serve(webStub);
 const root = fakeInstall("recorded-profile-install");
 writeFileSync(path.join(root, "run", "pids.json"), JSON.stringify({ profile: "Local", api: { pid: 1, startUtc: "2001-01-01T00:00:00.0000000Z", port: api.port } }));
 try {
  const result = await run("Get-PilotDiagnostics.ps1", ["-InstallPath", root, "-ApiPort", String(api.port), "-WebPort", String(web.port), "-Json"]);
  const report = JSON.parse(result.stdout);
  assert.equal(checkFor(report, "api", "capabilities").status, "pass", result.stdout);
  assert.equal(checkFor(report, "config", "profile settings").status, "pass", result.stdout);
  assert.match(checkFor(report, "config", "profile settings").detail, /set by Start-Pilot/);
 } finally {
  await api.close();
  await web.close();
 }
});

test("diagnostics validate the Local profile settings and hide the household ID", { skip }, async () => {
 const unused = await freePort();
 const household = "3f2a91bc-1d4e-4f6a-9b7c-0123456789ab";
 const args = ["-ApiPort", String(unused), "-WebPort", String(unused + 1), "-Json"];
 const database = path.join(temporary, "synthetic-pilot.db");
 const missing = JSON.parse((await run("Get-PilotDiagnostics.ps1", args, { HomeOS__Profile: "Local" })).stdout);
 assert.equal(checkFor(missing, "config", "profile settings").status, "fail");
 const relative = JSON.parse((await run("Get-PilotDiagnostics.ps1", args, { HomeOS__Profile: "Local", HomeOS__Household: household, HomeOS__Database: "pilot.db" })).stdout);
 assert.equal(checkFor(relative, "config", "profile settings").status, "fail");
 const valid = await run("Get-PilotDiagnostics.ps1", args, { HomeOS__Profile: "Local", HomeOS__Household: household, HomeOS__Database: database });
 const validReport = JSON.parse(valid.stdout);
 assert.equal(checkFor(validReport, "config", "profile settings").status, "pass", valid.stdout);
 assert.ok(!valid.output.includes(household), "The household ID must be redacted");
 assert.ok(!existsSync(database), "Diagnostics never create or open the database");
 const unknown = JSON.parse((await run("Get-PilotDiagnostics.ps1", args, { HomeOS__Profile: "Production" })).stdout);
 assert.equal(checkFor(unknown, "config", "profile settings").status, "fail");
});

function fakeInstall(name) {
 const root = path.join(temporary, name);
 mkdirSync(path.join(root, "api"), { recursive: true });
 for (const folder of ["data", "logs", "run", "app/web"]) mkdirSync(path.join(root, folder), { recursive: true });
 writeFileSync(path.join(root, "api", "HomeOS.Api.dll"), "");
 writeFileSync(path.join(root, "install.json"), JSON.stringify({ schema: 1, sourceCommit: "0".repeat(40), skipBuild: false }));
 return root;
}

test("start refuses a busy port and names the variable that moves it", { skip }, async () => {
 const busy = await serve(apiStub);
 const root = fakeInstall("busy-install");
 try {
  const result = await run("Start-Pilot.ps1", ["-InstallPath", root, "-WebPort", String(await freePort())], { HOMEOS_API_PORT: String(busy.port) });
  assert.notEqual(result.code, 0, result.output);
  assert.match(result.output, new RegExp("port " + busy.port + " is already in use"), result.output);
  assert.match(result.output, /HOMEOS_API_PORT/, "The message tells the operator how to pick another port");
  assert.ok(!existsSync(path.join(root, "run", "pids.json")), "Nothing may be started or recorded");
 } finally {
  await busy.close();
 }
});

test("start rejects an invalid port value before doing anything", { skip }, async () => {
 const root = fakeInstall("bad-port-install");
 const result = await run("Start-Pilot.ps1", ["-InstallPath", root], { HOMEOS_WEB_PORT: "abc" });
 assert.notEqual(result.code, 0, result.output);
 assert.match(result.output, /HOMEOS_WEB_PORT must be an integer from 1 to 65535, but was "abc"\./);
});

test("start refuses an existing database that the pilot did not create", { skip }, async () => {
 const root = fakeInstall("existing-database-install");
 const existing = path.join(temporary, "someone-elses.db");
 writeFileSync(existing, "");
 const result = await run("Start-Pilot.ps1", ["-InstallPath", root, "-HostingProfile", "Local", "-Database", existing, "-ApiPort", String(await freePort()), "-WebPort", String(await freePort())]);
 assert.notEqual(result.code, 0, result.output);
 assert.match(result.output, /AllowExistingDatabase/, result.output);
});

test("stop does nothing when no pilot was started", { skip }, async () => {
 const result = await run("Stop-Pilot.ps1", ["-InstallPath", fakeInstall("stopped-install")]);
 assert.equal(result.code, 0, result.output);
 assert.match(result.output, /nothing to stop/i);
});

test("stop refuses a recorded process that is not the one the pilot started", { skip }, async () => {
 const root = fakeInstall("stale-install");
 const victim = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
 try {
  writeFileSync(path.join(root, "run", "pids.json"), JSON.stringify({ api: { pid: victim.pid, startUtc: "2001-01-01T00:00:00.0000000Z", port: 1 } }));
  const result = await run("Stop-Pilot.ps1", ["-InstallPath", root]);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /not the process the pilot started/i, result.output);
  assert.equal(victim.exitCode, null, "An unrelated process must stay alive");
 } finally {
  victim.kill();
 }
});

test("install check lists prerequisites and changes nothing", { skip }, async () => {
 const destination = path.join(temporary, "check-only-destination");
 const result = await run("Install-Pilot.ps1", ["-Destination", destination, "-CheckOnly", "-Json"]);
 const report = JSON.parse(result.stdout);
 for (const name of ["git", "node", "npm", "dotnet sdk"]) checkFor(report, "prerequisites", name);
 assert.equal(report.summary.fail, 0, "Prerequisites missing on this machine\n" + result.stdout);
 assert.equal(result.code, 0, result.output);
 assert.ok(!existsSync(destination), "A check must not create the destination");
});

test("install refuses a destination that already has files or sits inside the source checkout", { skip }, async () => {
 const occupied = path.join(temporary, "occupied");
 mkdirSync(occupied);
 writeFileSync(path.join(occupied, "keep.txt"), "existing");
 const first = await run("Install-Pilot.ps1", ["-Destination", occupied, "-SkipBuild"]);
 assert.notEqual(first.code, 0, first.output);
 assert.match(first.output, /not empty/i, first.output);
 assert.equal(readFileSync(path.join(occupied, "keep.txt"), "utf8"), "existing");
 const inside = await run("Install-Pilot.ps1", ["-Destination", path.join(repository, "pilot-install-test-should-not-exist"), "-SkipBuild"]);
 assert.notEqual(inside.code, 0, inside.output);
 assert.match(inside.output, /inside the source checkout/i, inside.output);
 assert.ok(!existsSync(path.join(repository, "pilot-install-test-should-not-exist")));
});

test("install copies only committed files and records the commit", { skip }, async () => {
 const source = path.join(temporary, "synthetic-source");
 mkdirSync(source);
 const git = (...args) => execFileSync("git", args, { cwd: source, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.invalid" } }).trim();
 git("init", "--quiet");
 const sdk = execFileSync("dotnet", ["--version"], { cwd: temporary, encoding: "utf8" }).trim();
 writeFileSync(path.join(source, "global.json"), JSON.stringify({ sdk: { version: sdk, rollForward: "disable" } }));
 writeFileSync(path.join(source, "committed.txt"), "committed");
 git("add", ".");
 git("commit", "--quiet", "-m", "Synthetic commit");
 const commit = git("rev-parse", "HEAD");
 writeFileSync(path.join(source, "untracked.txt"), "private draft");
 const destination = path.join(temporary, "synthetic-install");
 const result = await run("Install-Pilot.ps1", ["-Destination", destination, "-Source", source, "-SkipBuild"]);
 assert.equal(result.code, 0, result.output);
 assert.ok(existsSync(path.join(destination, "app", "committed.txt")), "Committed files are installed");
 assert.ok(!existsSync(path.join(destination, "app", "untracked.txt")), "Uncommitted files must not be installed");
 assert.match(result.output, /uncommitted/i, "The operator is told that uncommitted work was left out");
 const manifest = JSON.parse(readFileSync(path.join(destination, "install.json"), "utf8"));
 assert.equal(manifest.sourceCommit, commit);
 assert.equal(manifest.skipBuild, true);
 for (const folder of ["data", "logs", "run"]) assert.ok(existsSync(path.join(destination, folder)), folder + " folder exists");
 assert.ok(!JSON.stringify(manifest).includes(source), "The manifest keeps paths relative");
});

