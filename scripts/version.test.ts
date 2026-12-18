import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Prüft das Versionsskript in einem Wegwerf-Git-Repo, damit „bump“ und „check“ nie das echte Repo anfassen.
const SCRIPT = resolve(__dirname, "version.mjs");
let dir: string;
const run = (...args: string[]) => spawnSync("node", ["scripts/version.mjs", ...args], { cwd: dir, encoding: "utf8" });
const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
const setVersion = (v: string, files = ["public/version.json", "package.json", "package-lock.json"]) => {
  for (const f of files) {
    const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
    j.version = v; if (j.packages?.[""]) j.packages[""].version = v;
    writeFileSync(join(dir, f), JSON.stringify(j, null, 2) + "\n");
  }
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "version-test-"));
  mkdirSync(join(dir, "scripts")); mkdirSync(join(dir, "public"));
  cpSync(SCRIPT, join(dir, "scripts/version.mjs"));
  writeFileSync(join(dir, "public/version.json"), JSON.stringify({ version: "1.4.0" }));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", version: "1.4.0" }));
  writeFileSync(join(dir, "package-lock.json"), JSON.stringify({ name: "x", version: "1.4.0", packages: { "": { name: "x", version: "1.4.0" } } }));
  git("init", "-q", "-b", "main"); git("add", "."); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("version.mjs bump", () => {
  it("erhöht nur die letzte Stelle (Patch) und hält alle Dateien synchron", () => {
    setVersion("1.4.7");
    expect(run("bump").stdout).toContain("1.4.7 → 1.4.8");
    for (const f of ["public/version.json", "package.json", "package-lock.json"]) expect(JSON.parse(readFileSync(join(dir, f), "utf8")).version).toBe("1.4.8");
    expect(JSON.parse(readFileSync(join(dir, "package-lock.json"), "utf8")).packages[""].version).toBe("1.4.8");
  });
});

describe("version.mjs check", () => {
  it("ohne Basis: ok, wenn die Dateien übereinstimmen", () => {
    expect(run("check").status).toBe(0);
  });
  it("scheitert, wenn Dateien auseinanderlaufen", () => {
    setVersion("1.9.0", ["package.json"]);
    const r = run("check");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("package.json hat Version 1.9.0");
  });
  it("scheitert bei ungültiger Version", () => {
    writeFileSync(join(dir, "public/version.json"), JSON.stringify({ version: "x" }));
    expect(run("check").status).not.toBe(0);
  });
  it("scheitert, wenn die Version gegenüber der Basis nicht steigt", () => {
    const r = run("check", "main");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("nicht höher");
  });
  it("ist ok nach einem Bump gegenüber der Basis", () => {
    run("bump");
    expect(run("check", "main").status).toBe(0);
  });
  it("ein Patch-Sprung genügt", () => {
    setVersion("1.4.1");
    expect(run("check", "main").status).toBe(0);
  });
  it("eine kleinere Minor-Version scheitert", () => {
    setVersion("1.3.9");
    expect(run("check", "main").status).toBe(1);
  });
  it("eine kleinere Major-Version scheitert, eine größere ist ok", () => {
    setVersion("0.9.0");
    expect(run("check", "main").status).toBe(1);
    setVersion("2.0.0");
    expect(run("check", "main").status).toBe(0);
  });
  it("Basis ohne Versionsdatei wird nicht beanstandet", () => {
    expect(run("check", "gibtsnicht").status).toBe(0);
  });
});

describe("version.mjs ohne Befehl", () => {
  it("zeigt die Verwendung und endet mit Fehler", () => {
    const r = run();
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("Aufruf");
  });
});
