// Versionsverwaltung. Quelle der Wahrheit ist public/version.json.
//   node scripts/version.mjs bump            Minor +1, Patch 0 (schreibt version.json, package.json, package-lock.json)
//   node scripts/version.mjs check [baseRef] prüft Konsistenz; mit baseRef (z. B. origin/main) muss die Minor-Version höher sein
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const FILES = { version: "public/version.json", pkg: "package.json", lock: "package-lock.json" };
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const readJson = f => JSON.parse(readFileSync(f, "utf8"));
const parse = v => { const m = SEMVER.exec(v); if (!m) throw new Error(`Ungültige Version: ${v}`); return m.slice(1).map(Number); };

const cmd = process.argv[2];
const current = readJson(FILES.version).version;

if (cmd === "bump") {
  const [major, minor] = parse(current);
  const next = `${major}.${minor + 1}.0`;
  writeFileSync(FILES.version, JSON.stringify({ version: next }, null, 2) + "\n");
  for (const f of [FILES.pkg, FILES.lock]) {
    const j = readJson(f);
    j.version = next;
    if (j.packages?.[""]) j.packages[""].version = next;
    writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
  }
  console.log(`${current} → ${next}`);
} else if (cmd === "check") {
  const errors = [];
  parse(current);
  const lock = readJson(FILES.lock);
  for (const [name, v] of [["package.json", readJson(FILES.pkg).version], ["package-lock.json", lock.version], ["package-lock.json (packages)", lock.packages?.[""]?.version]]) {
    if (v !== current) errors.push(`${name} hat Version ${v}, public/version.json hat ${current}.`);
  }
  const base = process.argv[3];
  if (base) {
    let baseVersion = null;
    try { baseVersion = JSON.parse(execFileSync("git", ["show", `${base}:${FILES.version}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).version; } catch { /* Basis hat noch keine Versionsdatei */ }
    if (baseVersion) {
      const [bMa, bMi] = parse(baseVersion), [ma, mi] = parse(current);
      if (ma < bMa || (ma === bMa && mi <= bMi)) errors.push(`Version ${current} ist nicht höher als ${baseVersion} auf ${base}. Bitte "npm run bump" ausführen (Minor +1).`);
    }
  }
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  console.log(`Version ${current} ok`);
} else { console.error("Aufruf: node scripts/version.mjs bump | check [baseRef]"); process.exit(2); }
