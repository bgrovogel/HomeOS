// Decides which CI jobs a change needs. A path no rule recognises runs everything.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const areas = ["legacy", "tools", "dotnet", "mutation", "web"];

// The first matching rule wins.
const rules = [
 [/^(\.github\/workflows\/checks\.yml|Verify\.ps1|tools\/ci-changes\.mjs)$/, areas],
 [/(\.md|^docs\/.*|^\.github\/.*|^\.git(ignore|attributes|leaks\.toml|leaksignore))$/, []],
 // Tool tests read these web files.
 [/^web\/(package(-lock)?\.json|dev-ports\.ts)$/, ["tools", "web"]],
 [/^web\//, ["web"]],
 [/^src\/HomeOS\.Core\//, ["dotnet", "mutation", "web"]],
 [/^src\//, ["dotnet", "web"]],
 [/^tests\//, ["dotnet"]],
 // Root ESLint, in the legacy job, also lints tool scripts.
 [/^tools\/.*\.(js|mjs|cjs)$/, ["legacy", "tools"]],
 [/^tools\//, ["tools"]],
 [/^(global\.json|dotnet-tools\.json|Directory\.Build\.props|HomeOS\.slnx)$/, ["dotnet", "mutation", "web"]],
 [/^\.editorconfig$/, ["dotnet", "web"]],
 [/^package(-lock)?\.json$/, ["legacy", "tools"]],
 [/^Household\.html$/, ["legacy", "web"]],
 [/^[^/]+\.(mjs|js|html|css|ps1|cmd)$/, ["legacy"]],
];

export function areasFor(files) {
 const needed = new Set(files.flatMap(file => rules.find(([pattern]) => pattern.test(file))?.[1] ?? areas));
 return Object.fromEntries(areas.map(area => [area, needed.has(area)]));
}

// Usage: node tools/ci-changes.mjs <base-ref> | --all
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 const base = process.argv[2];
 const result = !base || base === "--all"
  ? Object.fromEntries(areas.map(area => [area, true]))
  : areasFor(execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", base, "HEAD"], { encoding: "utf8" }).split("\0").filter(Boolean));
 const lines = Object.entries(result).map(([area, needed]) => `${area}=${needed}`).join("\n") + "\n";
 process.stdout.write(lines);
 if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines);
}
