import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, closeSync, copyFileSync, mkdirSync, mkdtempSync, existsSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// Exercises the pilot scripts with synthetic loopback services only. No HomeOS build, household data or live device is used.
const pilot = path.dirname(fileURLToPath(import.meta.url));
const repository = path.resolve(pilot, "../..");
// The scripts require PowerShell 7. Windows PowerShell 5.1 is not supported and is not used here.
const powershell = spawnSync("pwsh", ["-NoProfile", "-Command", "exit 0"]).status === 0 ? "pwsh" : undefined;
if (!powershell && process.env.CI) throw new Error("PowerShell 7 (pwsh) is required on CI");
// Hosted Windows runners can return an 8.3 TEMP path while PowerShell uses the long path.
const temporary = realpathSync.native(mkdtempSync(path.join(tmpdir(), "homeos-pilot-test-")));
after(() => rmSync(temporary, { recursive: true, force: true }));

// Remove variables that would change the script under test.
function cleanEnvironment(extra = {}) {
 const env = { ...process.env, ...extra };
 for (const name of Object.keys(env)) if (/^(HOMEOS_|HomeOS__)/i.test(name) && !(name in extra)) delete env[name];
 return env;
}

function run(script, args = [], extra = {}) {
 return new Promise((resolve, reject) => {
  // On Windows a background pilot can keep inherited pipe handles open after PowerShell exits.
  const dir = mkdtempSync(path.join(temporary, "script-output-"));
  const outPath = path.join(dir, "stdout");
  const errPath = path.join(dir, "stderr");
  const out = openSync(outPath, "wx");
  let child;
  try {
   const err = openSync(errPath, "wx");
   try {
    child = spawn(powershell, ["-NoProfile", "-File", path.join(pilot, script), ...args], {
     env: cleanEnvironment(extra), stdio: ["ignore", out, err],
    });
   } finally { closeSync(err); }
  } finally { closeSync(out); }
  child.once("error", reject);
  child.once("exit", code => {
   try {
    const stdout = readFileSync(outPath, "utf8");
    const stderr = readFileSync(errPath, "utf8");
    resolve({ code, stdout, stderr, output: stdout + stderr });
   } catch (error) { reject(error); }
  });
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
 if (request.url === "/api/v1/health") return json(response, 200, { status: "ok", profile: "Development" });
 if (request.url === "/api/v1/capabilities") return json(response, 200, { profile: "Development", calendar: true, owners });
 if (request.url === "/api/v1/calendar/feeds") return json(response, 200, [{ owner: owners[0], stale: false }, { owner: owners[1], stale: true }]);
 json(response, 404, {});
};
const webStub = (request, response) => {
 if (request.url === "/api/v1/health" || request.url === "/api/v1/capabilities") return apiStub(request, response);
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

const skip = powershell ? false : "PowerShell 7 (pwsh) is not installed";

// Each case isolates one leak shape so that deleting any single redaction rule fails at least one case.
function base64WithPlusAndSlash(bytes) {
 for (;;) {
  const value = randomBytes(bytes).toString("base64");
  if (value.includes("+") && value.includes("/")) return value;
 }
}
const pem = ["-----BEGIN " + "PRIVATE KEY-----", base64WithPlusAndSlash(48), base64WithPlusAndSlash(48), "-----END " + "PRIVATE KEY-----"].join("\n");
const dataProtectionKey = base64WithPlusAndSlash(64);
const standardBase64 = base64WithPlusAndSlash(32);
const jwt = ["eyJhbGciOiJIUzI1NiJ9", Buffer.from('{"sub":"synthetic"}').toString("base64url"), randomBytes(24).toString("base64url")].join(".");
const githubToken = "gh" + "p_" + randomBytes(27).toString("hex").slice(0, 36);
const commit = "0123456789abcdef0123456789abcdef01234567";
const redactionCases = [
 ["basic authorization header", "Authorization: Basic c3ludGg9", ["c3ludGg9"]],
 ["short key block", "-----BEGIN CERTIFICATE-----\nSHORTBODY\n-----END CERTIFICATE-----", ["SHORTBODY"]],
 ["loopback query string", "http://127.0.0.1:5187/x?synthq=SYNTHQUERYVALUE", ["SYNTHQUERYVALUE"]],
 ["loopback calendar file", "http://127.0.0.1:5187/cal/synthplan.ics", ["synthplan"]],
 ["hardware address with dashes", "adapter aa-bb-cc-dd-ee-0f", ["aa-bb-cc-dd-ee-0f"]],
 ["authorization header", "Authorization: Bearer SYNTHBEARER12345678", ["SYNTHBEARER12345678"]],
 ["bearer text", "sent Bearer SYNTHBEARER12345678 upstream", ["SYNTHBEARER12345678"]],
 ["cookie header", "Cookie: sid=SYNTHCOOKIEVALUE", ["SYNTHCOOKIEVALUE"]],
 ["set-cookie header", "Set-Cookie: .AspNetCore.Antiforgery.x=SYNTHANTIFORGERY; path=/", ["SYNTHANTIFORGERY"]],
 ["api key header", "X-Api-Key: synthapikeyvalue", ["synthapikeyvalue"]],
 ["home assistant header", "x-ha-access: synthhaaccess", ["synthhaaccess"]],
 ["session key name", "sessionid=synthsessionvalue", ["synthsessionvalue"]],
 ["private key name", "privateKey: synthprivatevalue", ["synthprivatevalue"]],
 ["password with spaces", "Pwd=Synth Pass 123", ["Synth Pass 123"]],
 ["password pair", "password=hunter2synth", ["hunter2synth"]],
 ["json token", '{"token": "synth-json-value"}', ["synth-json-value"]],
 ["email", "contact person.synthetic@example.test now", ["person.synthetic@example.test"]],
 ["local host name", "reached homeassistant.local and nas.lan", ["homeassistant.local", "nas.lan"]],
 ["ipv6 link local", "bound fe80::1ff:fe23:4567:890a here", ["fe80::1ff:fe23:4567:890a"]],
 ["ipv6 full", "peer 2001:db8:85a3:0:0:8a2e:370:7334 here", ["2001:db8:85a3:0:0:8a2e:370:7334"]],
 ["mac address", "nic aa:bb:cc:dd:ee:ff up", ["aa:bb:cc:dd:ee:ff"]],
 ["ipv4 outside", "connect to 192.0.2.44", ["192.0.2.44"]],
 ["pem block", "key:\n" + pem + "\ndone", [pem.split("\n")[1], pem.split("\n")[2]]],
 ["data protection key", "<masterKey><value>" + dataProtectionKey + "</value></masterKey>", [dataProtectionKey.slice(0, 16), dataProtectionKey.slice(-16)]],
 ["standard base64", "secret blob " + standardBase64 + " end", [standardBase64.slice(0, 16)]],
 ["hex 32", "digest " + randomBytes(16).toString("hex") + " end", []],
 ["hex 64", "digest " + randomBytes(32).toString("hex") + " end", []],
 ["jwt", jwt, [jwt.slice(0, 30)]],
 ["github token", "linked with " + githubToken, [githubToken]],
 ["household id", "household 3f2a91bc-1d4e-4f6a-9b7c-0123456789ab", ["3f2a91bc-1d4e-4f6a-9b7c-0123456789ab"]],
 ["windows user lower case", "see c:\\users\\synthuser\\notes.txt", ["synthuser"]],
 ["windows user forward slashes", "see C:/Users/synthuser/notes.txt", ["synthuser"]],
 ["other windows user", "see C:\\Users\\OtherPerson\\notes.txt", ["OtherPerson"]],
 ["unc path", "see \\\\SYNTHHOST\\share\\notes.txt", ["SYNTHHOST"]],
 ["linux home", "see /home/synthuser/notes.txt", ["synthuser"]],
 ["mac home", "see /Users/synthuser/notes.txt", ["synthuser"]],
 ["private file name", "opened connections.json today", ["connections.json"]],
 ["webcal unlisted host", "link webcal://cal.example.test/u/SYNTHSECRETPATH/feed", ["SYNTHSECRETPATH"]],
 ["webcals unlisted host", "link webcals://cal.example.test/u/SYNTHSECRETPATH/feed", ["SYNTHSECRETPATH"]],
 ["listed calendar host", "link https://calendar.google.com/calendar/ical/SYNTHSECRETPATH/basic.ics", ["SYNTHSECRETPATH"]],
 ["url path on outside host", "GET https://example.test/feeds/SYNTHSECRETPATH/calendar", ["SYNTHSECRETPATH"]],
 ["url query", "GET http://127.0.0.1:5187/x?token=synthquery&y=1", ["synthquery"]],
 ["url credentials", "https://synthuser:synthpassword@host.example.test/p", ["synthpassword", "synthuser"]],
];
const keepCases = [
 ["loopback url", "http://127.0.0.1:5187/api/v1/capabilities", "http://127.0.0.1:5187/api/v1/capabilities"],
 ["ipv6 loopback", "listening on [::1]:5187", "[::1]:5187"],
 ["commit id", "commit " + commit, commit],
 ["clock time", "modified 2026-12-13T21:55:07Z and at 21:55:07 today", "2026-12-13T21:55:07Z and at 21:55:07 today"],
 ["readable install path", "logs in /workspace/forge-mig18/pilot-install/logs", "/workspace/forge-mig18/pilot-install/logs"],
 ["version text", "node v26.15.0 dotnet 11.0.101 git version 2.47.3", "node v26.15.0 dotnet 11.0.101 git version 2.47.3"],
 ["plain words", "Data Protection key ring folder is set", "Data Protection key ring folder is set"],
];

test("redaction removes each known leak shape and keeps readable facts", { skip }, () => {
 const cases = [...redactionCases, ...keepCases].map(([name, text]) => ({ name, text }));
 const output = expression("$cases = $env:CASES | ConvertFrom-Json; ConvertTo-Json -Compress @($cases | ForEach-Object { Get-RedactedText -Text $_.text })", { CASES: JSON.stringify(cases) });
 const results = JSON.parse(output.trim().split("\n").at(-1));
 for (const [index, [name, , leaks]] of redactionCases.entries()) {
  for (const leak of leaks) assert.ok(!results[index].includes(leak), "Redaction leaked for case '" + name + "': " + results[index]);
  assert.match(results[index], /\[redacted|~/, "Case '" + name + "' should show what was removed: " + results[index]);
 }
 for (const [offset, [name, , keep]] of keepCases.entries()) {
  assert.ok(results[redactionCases.length + offset].includes(keep), "Redaction removed readable text for case '" + name + "': " + results[redactionCases.length + offset]);
 }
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
 // As a paired profile answers: health is open and everything else needs a paired browser.
 const paired = (request, response) => request.url === "/api/v1/health" ? json(response, 200, { status: "ok", profile: "Local" }) : json(response, 401, {});
 const api = await serve(paired);
 const web = await serve((request, response) => request.url.startsWith("/api/") ? paired(request, response) : webStub(request, response));
 const root = fakeInstall("recorded-profile-install");
 writeFileSync(path.join(root, "run", "pids.json"), JSON.stringify({ profile: "Local", api: { pid: 1, startUtc: "2001-01-01T00:00:00.0000000Z", port: api.port } }));
 try {
  const result = await run("Get-PilotDiagnostics.ps1", ["-InstallPath", root, "-ApiPort", String(api.port), "-WebPort", String(web.port), "-Json"]);
  const report = JSON.parse(result.stdout);
  assert.equal(checkFor(report, "api", "capabilities").status, "pass", result.stdout);
  assert.match(checkFor(report, "api", "capabilities").detail, /profile Local, needs a paired browser/);
  assert.equal(checkFor(report, "api", "calendar feeds").status, "skip", "Household data needs a paired browser.");
  assert.equal(checkFor(report, "web", "api proxy").status, "pass", result.stdout);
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

test("start and stop refuse to change an install during another lifecycle operation", { skip }, () => {
 const root = fakeInstall("lifecycle-lock-install");
 const output = expression(
  '$lock = [IO.File]::Open((Join-Path $env:PILOT_INSTALL ".lifecycle.lock"), "OpenOrCreate", "ReadWrite", "None"); try { foreach ($script in "Start-Pilot.ps1", "Stop-Pilot.ps1") { & pwsh -NoProfile -File (Join-Path $env:PILOT_SCRIPTS $script) -InstallPath $env:PILOT_INSTALL; Write-Output "status=$LASTEXITCODE" } } finally { $lock.Dispose() }',
  { PILOT_INSTALL: root, PILOT_SCRIPTS: pilot },
 );
 assert.equal(output.match(/another lifecycle operation is active/gi)?.length, 2, output);
 assert.equal(output.match(/status=1/g)?.length, 2, output);
 assert.equal(existsSync(path.join(root, "run", "pids.json")), false, "The locked install must stay untouched");
});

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


// Log text. Raw lines never enter the report. Only level and category headers pass an allowlist.
const sensitiveLogLines = [
 "info: HomeOS.Api.RequestTelemetry[0]",
 "\u001b[40m\u001b[32minfo\u001b[39m\u001b[22m\u001b[49m: HomeOS.Api.Colored[20101]",
 "      GET /api/v1/household/profiles person.synthetic@example.test homeassistant.local",
 "warn: HomeOS.Api.Subscriptions[12]",
 "      Cookie: sid=SYNTHLOGCOOKIE",
 "      webcal://cal.example.test/u/SYNTHLOGSECRET/feed",
 "      X-Api-Key: synthlogapikey",
 "      C:\\Users\\SynthLogUser\\private\\connections.json",
 "      <masterKey><value>" + base64WithPlusAndSlash(64) + "</value></masterKey>",
 "free text without a level prefix SYNTHLOGFREETEXT",
];
const logLeaks = ["person.synthetic", "homeassistant.local", "SYNTHLOGCOOKIE", "SYNTHLOGSECRET", "synthlogapikey", "SynthLogUser", "connections.json", "masterKey", "SYNTHLOGFREETEXT"];

test("log text is withheld by default", { skip }, async () => {
 const root = fakeInstall("log-default-install");
 writeFileSync(path.join(root, "logs", "api.out.log"), sensitiveLogLines.join("\n"));
 const unused = await freePort();
 const result = await run("Get-PilotDiagnostics.ps1", ["-InstallPath", root, "-ApiPort", String(unused), "-WebPort", String(unused + 1), "-TailLines", "50", "-Json"]);
 const report = JSON.parse(result.stdout);
 assert.match(checkFor(report, "logs", "text").detail, /withheld/);
 for (const leak of logLeaks) assert.ok(!result.output.includes(leak), "Withheld log text leaked " + leak);
 assert.ok(!report.checks.some(check => check.name.startsWith("tail")), "No tail check without the opt-in");
});

test("opted-in log text shows only level and category lines", { skip }, async () => {
 const root = fakeInstall("log-opt-in-install");
 writeFileSync(path.join(root, "logs", "api.out.log"), sensitiveLogLines.join("\n"));
 writeFileSync(path.join(root, "logs", "notes.txt"), "SYNTHNOTES should not be read");
 const unused = await freePort();
 const result = await run("Get-PilotDiagnostics.ps1", ["-InstallPath", root, "-ApiPort", String(unused), "-WebPort", String(unused + 1), "-IncludeLogText", "-TailLines", "50", "-Json"]);
 const report = JSON.parse(result.stdout);
 const tail = checkFor(report, "logs", "tail api.out.log");
 assert.match(tail.detail, /info HomeOS\.Api\.RequestTelemetry/);
 assert.match(tail.detail, /warn HomeOS\.Api\.Subscriptions/);
 assert.match(tail.detail, /info HomeOS\.Api\.Colored/, "Colored console output is recognized");
 assert.match(tail.detail, /7 lines withheld/, tail.detail);
 for (const leak of [...logLeaks, "SYNTHNOTES"]) assert.ok(!result.output.includes(leak), "Opted-in log text leaked " + leak);
});

// Report files.
test("out file is created once, refuses an existing file and honors force", { skip }, async () => {
 const unused = await freePort();
 const base = ["-ApiPort", String(unused), "-WebPort", String(unused + 1)];
 const folder = path.join(temporary, "reports");
 mkdirSync(folder);
 const target = path.join(folder, "report.txt");
 const first = await run("Get-PilotDiagnostics.ps1", [...base, "-OutFile", target]);
 assert.ok(existsSync(target), first.output);
 assert.match(readFileSync(target, "utf8"), /HomeOS pilot diagnostics/);
 if (process.platform === "win32") {
  const actual = expression(
   '$acl = Get-Acl -LiteralPath $env:PILOT_REPORT; $rules = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])); $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User; $acl.AreAccessRulesProtected -and $rules.Count -eq 1 -and $rules[0].IdentityReference -eq $owner -and $rules[0].AccessControlType -eq "Allow"',
   { PILOT_REPORT: target },
  );
  assert.equal(actual.trim(), "True", "The Windows report grants access only to the current account");
 } else {
  assert.equal(statSync(target).mode & 0o777, 0o600, "The report is readable by its owner only");
 }
 writeFileSync(target, "PRECIOUS");
 const second = await run("Get-PilotDiagnostics.ps1", [...base, "-OutFile", target]);
 assert.notEqual(second.code, 0, second.output);
 assert.match(second.output, /already exists/);
 assert.equal(readFileSync(target, "utf8"), "PRECIOUS", "An existing file must not change");
 const forced = await run("Get-PilotDiagnostics.ps1", [...base, "-OutFile", target, "-Force"]);
 assert.match(readFileSync(target, "utf8"), /HomeOS pilot diagnostics/, forced.output);
 assert.deepEqual(readdirSync(folder), ["report.txt"], "No temporary report should remain");
});

test("out file refuses private folders, dot-dot tricks, symlinks and install folders", { skip }, async () => {
 const unused = await freePort();
 const base = ["-ApiPort", String(unused), "-WebPort", String(unused + 1)];
 const priv = path.join(temporary, "guard", "private");
 mkdirSync(priv, { recursive: true });
 writeFileSync(path.join(priv, "connections.json"), "STAND-IN");
 const direct = await run("Get-PilotDiagnostics.ps1", [...base, "-OutFile", path.join(priv, "connections.json"), "-Force"]);
 assert.notEqual(direct.code, 0, direct.output);
 assert.match(direct.output, /private/i);
 const dots = await run("Get-PilotDiagnostics.ps1", [...base, "-OutFile", path.join(temporary, "guard", "other", "..", "private", "x.txt")]);
 assert.notEqual(dots.code, 0, dots.output);
 assert.ok(!existsSync(path.join(priv, "x.txt")));
 assert.equal(readFileSync(path.join(priv, "connections.json"), "utf8"), "STAND-IN");
 let linked = true;
 try { symlinkSync(priv, path.join(temporary, "guard", "link"), "dir"); } catch { linked = false; }
 if (linked) {
  const viaLink = await run("Get-PilotDiagnostics.ps1", [...base, "-OutFile", path.join(temporary, "guard", "link", "y.txt")]);
  assert.notEqual(viaLink.code, 0, viaLink.output);
  assert.ok(!existsSync(path.join(priv, "y.txt")), "A symlink must not bypass the guard");
 }
 const root = fakeInstall("out-file-install");
 const inside = await run("Get-PilotDiagnostics.ps1", [...base, "-InstallPath", root, "-OutFile", path.join(root, "install.json"), "-Force"]);
 assert.notEqual(inside.code, 0, inside.output);
 assert.match(JSON.parse(readFileSync(path.join(root, "install.json"), "utf8")).sourceCommit, /^0+$/, "install.json must not be replaced");
 const logs = await run("Get-PilotDiagnostics.ps1", [...base, "-InstallPath", root, "-OutFile", path.join(root, "logs", "report.txt")]);
 assert.ok(existsSync(path.join(root, "logs", "report.txt")), "The logs folder is allowed\n" + logs.output);
});

// Start and stop with stand-in services. A stand-in "dotnet" and "vite" answer like the real ones.
function standInServices(root) {
 const fakes = path.join(root, "fakes");
 mkdirSync(fakes, { recursive: true });
 const api = path.join(fakes, "api.mjs");
 writeFileSync(api, [
  'import { createServer } from "node:http";',
  'import { writeFileSync } from "node:fs";',
  'const args = process.argv.slice(2);',
  'const port = Number(new URL(args[args.indexOf("--urls") + 1]).port);',
  'const profile = process.env.HomeOS__Profile;',
  'writeFileSync(process.env.SEEN_ENV_FILE, JSON.stringify({ profile, household: process.env.HomeOS__Household, database: process.env.HomeOS__Database, keyRing: process.env.HomeOS__KeyRing }));',
  'createServer((request, response) => { const open = request.url === "/api/v1/health"; response.writeHead(open ? 200 : 401, { "Content-Type": "application/json" }); response.end(JSON.stringify(open ? { status: "ok", profile } : {})); }).listen(port, "127.0.0.1");',
 ].join("\n"));
 const vite = path.join(root, "app", "web", "node_modules", "vite", "bin", "vite.js");
 mkdirSync(path.dirname(vite), { recursive: true });
 mkdirSync(path.join(root, "app", "web", "dist", "browser"), { recursive: true });
 writeFileSync(vite, [
  'import { createServer } from "node:http";',
  'const port = Number(process.argv[process.argv.indexOf("--port") + 1]);',
  'createServer(async (request, response) => {',
  '  if (!request.url.startsWith("/api/")) { response.writeHead(200, { "Content-Type": "text/html" }); return response.end("<title>stand-in</title>"); }',
  '  const upstream = await fetch(process.env.HOMEOS_PREVIEW_API_URL + request.url);',
  '  response.writeHead(upstream.status, { "Content-Type": "application/json" }); response.end(await upstream.text());',
  '}).listen(port, "127.0.0.1");',
 ].join("\n"));
 if (process.platform === "win32") {
  // Use a real executable so the recorded PID owns the test API, rather than a cmd wrapper.
  copyFileSync(process.execPath, path.join(fakes, "dotnet.exe"));
  writeFileSync(path.join(root, "api", "HomeOS.Api.dll"), "import(" + JSON.stringify(pathToFileURL(api).href) + ");\n");
 } else {
  const launcher = path.join(fakes, "dotnet");
  writeFileSync(launcher, '#!/bin/sh\nexec "' + process.execPath + '" "' + api + '" "$@"\n');
  chmodSync(launcher, 0o755);
 }
 return { fakes, seen: path.join(root, "seen-env.json") };
}

function alive(pid) {
 try { process.kill(pid, 0); return true; } catch { return false; }
}

test("start brings up stand-in services, refuses a second start, and stop ends exactly those processes", { skip }, async () => {
 const root = fakeInstall("running-install");
 const { fakes, seen } = standInServices(root);
 const apiPort = await freePort();
 const webPort = await freePort();
 const env = { PATH: fakes + path.delimiter + process.env.PATH, SEEN_ENV_FILE: seen };
 const bystander = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "ignore" });
 try {
  const started = await run("Start-Pilot.ps1", ["-InstallPath", root, "-HostingProfile", "Local", "-ApiPort", String(apiPort), "-WebPort", String(webPort), "-TimeoutSeconds", "30"], env);
  assert.equal(started.code, 0, started.output);
  const record = JSON.parse(readFileSync(path.join(root, "run", "pids.json"), "utf8"));
  assert.equal(record.profile, "Local");
  assert.ok(alive(record.api.pid) && alive(record.web.pid), "Both recorded processes run");
  const environmentSeen = JSON.parse(readFileSync(seen, "utf8"));
  assert.equal(environmentSeen.profile, "Local");
  assert.equal(environmentSeen.database, path.join(root, "data", "homeos-pilot.db"), "The database stays inside the install");
  assert.match(environmentSeen.household, /^[0-9a-f-]{36}$/);
  assert.equal(environmentSeen.keyRing, path.join(root, "keys"));
  const viaWeb = await fetch("http://127.0.0.1:" + webPort + "/api/v1/health");
  assert.equal((await viaWeb.json()).profile, "Local", "The web preview reaches the API");
  const again = await run("Start-Pilot.ps1", ["-InstallPath", root, "-HostingProfile", "Local", "-ApiPort", String(apiPort), "-WebPort", String(webPort)], env);
  assert.notEqual(again.code, 0, again.output);
  assert.match(again.output, /already running/i);
  const diagnostics = await run("Get-PilotDiagnostics.ps1", ["-InstallPath", root, "-ApiPort", String(apiPort), "-WebPort", String(webPort), "-Json"], env);
  const live = JSON.parse(diagnostics.stdout);
  assert.ok(live.checks.filter(check => check.area === "api" || check.area === "web").every(check => check.status !== "fail"), diagnostics.output);
  const stopped = await run("Stop-Pilot.ps1", ["-InstallPath", root], env);
  assert.equal(stopped.code, 0, stopped.output);
  await new Promise(resolve => setTimeout(resolve, 500));
  assert.ok(!alive(record.api.pid) && !alive(record.web.pid), "Both recorded processes ended");
  assert.equal(bystander.exitCode, null, "An unrelated process must stay alive");
  assert.ok(!existsSync(path.join(root, "run", "pids.json")), "The run record is removed");
 } finally {
  bystander.kill();
  await run("Stop-Pilot.ps1", ["-InstallPath", root], env);
 }
});

test("start backs up an existing database before it is used with the allow flag", { skip }, async () => {
 const root = fakeInstall("backup-install");
 const existing = path.join(temporary, "disposable-copy.db");
 writeFileSync(existing, "SYNTHETIC DATABASE CONTENT");
 writeFileSync(existing + "-wal", "SYNTHETIC WAL");
 const apiPort = await freePort();
 const result = await run("Start-Pilot.ps1", ["-InstallPath", root, "-HostingProfile", "Local", "-Database", existing, "-AllowExistingDatabase", "-NoWeb", "-ApiPort", String(apiPort), "-TimeoutSeconds", "10"]);
 const backups = readdirSync(temporary).filter(name => name.startsWith("disposable-copy.db.pre-pilot-") && name.endsWith(".bak"));
 assert.equal(backups.length, 1, "One backup is made\n" + result.output);
 assert.equal(readFileSync(path.join(temporary, backups[0]), "utf8"), "SYNTHETIC DATABASE CONTENT");
 assert.ok(readdirSync(temporary).some(name => name.startsWith("disposable-copy.db-wal.pre-pilot-")), "The write-ahead log is backed up too");
 assert.match(result.output, /backed up/i, result.output);
 assert.equal(readFileSync(existing, "utf8"), "SYNTHETIC DATABASE CONTENT", "The original is left in place");
});

test("start refuses to use an existing database when the backup cannot be made", { skip }, async () => {
 const root = fakeInstall("backup-fail-install");
 const folder = path.join(temporary, "readonly-folder");
 mkdirSync(folder);
 const existing = path.join(folder, "copy.db");
 writeFileSync(existing, "SYNTHETIC");
 if (process.platform === "win32" || process.getuid?.() === 0) return; // A read-only folder cannot stop an administrator.
 chmodSync(folder, 0o555);
 try {
  const result = await run("Start-Pilot.ps1", ["-InstallPath", root, "-HostingProfile", "Local", "-Database", existing, "-AllowExistingDatabase", "-NoWeb", "-ApiPort", String(await freePort())]);
  assert.notEqual(result.code, 0, result.output);
  assert.match(result.output, /could not back up/i, result.output);
  assert.ok(!existsSync(path.join(root, "run", "pids.json")), "Nothing starts without a backup");
 } finally {
  chmodSync(folder, 0o755);
 }
});
