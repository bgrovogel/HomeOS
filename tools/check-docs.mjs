import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { posix as path } from "node:path";

const guides = new Set([
	"web/e2e",
	"web/src/core",
	"web/src/features",
	"web/src/shared",
	"web/src/shared/ui",
	"web/src/shared/shell",
]);

export function repositoryFiles() {
 return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8" })
  .split("\0").filter(Boolean);
}

function firstParagraph(markdown) {
 return markdown.split(/\r?\n\s*\r?\n/).map(part => part.trim())
  .find(part => part && !part.startsWith("#") && !part.startsWith("<!--"));
}

export function repositoryMap(files, read) {
 const folders = new Set(guides);
 for (const file of files) {
  if (file.includes("/")) folders.add(file.split("/")[0]);
  if (file.endsWith(".csproj")) folders.add(path.dirname(file));
 }
 const issues = [];
 const entries = [];
 for (const folder of [...folders].sort()) {
  const guide = folder + "/README.md";
  const description = firstParagraph(read(guide) ?? "")?.split(/(?<=[.!?])\s+/)[0];
  if (!description) issues.push(guide + ":1 add a README with a purpose statement");
  else entries.push("- [" + folder + "](" + guide + ") — " + description);
 }
 const markdown = "# Repository map\n\nUpdate this file with `node tools/check-docs.mjs --write-map`.\n\n" + entries.join("\n") + "\n";
 return { issues, markdown };
}

function headings(markdown) {
 const anchors = new Set();
 for (const line of markdown.split(/\r?\n/)) {
  for (const element of line.matchAll(/\bid=["']([^"']+)["']/g)) anchors.add(element[1]);
  const heading = /^#{1,6}\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
  if (!heading) continue;
  const slug = heading[1].toLowerCase().replace(/[^\p{L}\p{N}_\s-]/gu, "").replace(/\s+/g, "-");
  let unique = slug;
  for (let duplicate = 1; anchors.has(unique); duplicate += 1) unique = slug + "-" + duplicate;
  anchors.add(unique);
 }
 return anchors;
}

export function linkIssues(file, markdown, read) {
 const issues = [];
 let fence = "";
 for (const [index, line] of markdown.split(/\r?\n/).entries()) {
  const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
  if (marker && !fence) {
   fence = marker;
   continue;
  }
  if (fence) {
   if (marker?.startsWith(fence)) fence = "";
   continue;
  }
  const citations = [];
  for (const match of line.matchAll(/\]\((?:<([^>]+)>|([^\s)]+))(?:\s+["'][^"']*["'])?\)/g)) {
   const reference = match[1] ?? match[2];
   if (/^(?:[\w+.-]+:|\/\/)/.test(reference)) continue;
   try {
    const [target, fragment] = reference.split("#", 2).map(decodeURIComponent);
    const destination = target ? path.normalize(target.startsWith("/") ? target.slice(1) : path.join(path.dirname(file), target)) : file;
    const content = destination.startsWith("../") ? undefined : read(destination);
    const sourceLine = !destination.endsWith(".md") && /^L([1-9]\d*)$/.exec(fragment ?? "");
    if (sourceLine) citations.push({ content, lineNumber: Number(sourceLine[1]) });
    if (content === undefined || (fragment && destination.endsWith(".md") && !headings(content).has(fragment))) {
     issues.push(file + ":" + (index + 1) + " broken link " + reference);
    }
   } catch (error) {
    if (!(error instanceof URIError)) throw error;
    issues.push(file + ":" + (index + 1) + " malformed link " + reference);
   }
  }
  const pins = [...line.matchAll(/<!--\s*pin:\s*(.+?)\s*-->/g)];
  if (!citations.length && !pins.length) continue;
  const location = file + ":" + (index + 1);
  if (citations.length !== 1 || pins.length !== 1) {
   issues.push(location + " source citation must have exactly one link and one pin");
   continue;
  }
  const citation = citations[0];
  const actual = citation.content?.split(/\r?\n/)[citation.lineNumber - 1];
  if (!actual?.includes(pins[0][1])) issues.push(location + " source citation no longer shows its pinned code");
 }
 return issues;
}

export function readRepositoryFile(file) {
 if (!existsSync(file)) return undefined;
 if (/\.(?:md|cs|ts|mjs|js|json|ps1|html|css|yml|yaml)$/.test(file)) return readFileSync(file, "utf8");
 return "";
}

if (process.argv.includes("--write-map")) {
 const result = repositoryMap(repositoryFiles(), readRepositoryFile);
 if (result.issues.length) throw new Error(result.issues.join("\n"));
 writeFileSync("MAP.md", result.markdown);
}
