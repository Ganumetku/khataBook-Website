import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, "dist");
const BASE_URL = "https://byajdiary.in";

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

test("Production build script generates clean dist/ excluding dev, test, and local workspace files", () => {
  execFileSync("node", ["scripts/build-dist.mjs"], { cwd: ROOT, stdio: "pipe" });

  const allFiles = walk(DIST).map((f) => path.relative(DIST, f));

  // Verify no excluded files or sensitive patterns leaked into dist/
  for (const rel of allFiles) {
    assert.ok(!rel.startsWith("tests/"), `Leaked test file in dist: ${rel}`);
    assert.ok(!rel.startsWith("scripts/"), `Leaked script file in dist: ${rel}`);
    assert.ok(!rel.includes(".code-workspace"), `Leaked workspace file in dist: ${rel}`);
    assert.ok(!rel.includes(".env"), `Leaked env file in dist: ${rel}`);
    assert.ok(!rel.endsWith(".jks"), `Leaked keystore in dist: ${rel}`);
    assert.ok(rel !== "package.json" && rel !== "wrangler.toml", `Leaked config file in dist: ${rel}`);
    assert.ok(rel !== "css/site.css" && rel !== "js/site.js" && rel !== "js/calculators.js", `Unminified asset in dist: ${rel}`);
  }

  // Verify all 50 canonical URLs + 404 + SEO/CF configs are present
  const xml = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8");
  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, 50);
  for (const loc of locs) {
    const relDir = loc.slice(BASE_URL.length).replace(/^\//, "");
    const target = relDir ? path.join(DIST, relDir, "index.html") : path.join(DIST, "index.html");
    assert.ok(fs.existsSync(target), `Missing canonical page in dist/: ${loc}`);
  }
  for (const reqFile of ["404.html", "robots.txt", "sitemap.xml", "_headers", "_redirects"]) {
    assert.ok(fs.existsSync(path.join(DIST, reqFile)), `Missing ${reqFile} in dist/`);
  }

  // Verify every HTML reference inside dist/ resolves inside dist/
  for (const rel of allFiles) {
    if (!rel.endsWith(".html")) continue;
    const full = path.join(DIST, rel);
    const html = fs.readFileSync(full, "utf8");
    const refs = [...html.matchAll(/(?:href|src|srcset)="([^"]+)"/g)].map((m) => m[1]);
    for (const ref of refs) {
      const clean = ref.split("#")[0].split("?")[0];
      if (!clean || clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("mailto:") || clean.startsWith("tel:")) {
        continue;
      }
      const base = clean.startsWith("/") ? DIST : path.dirname(full);
      const sub = clean.startsWith("/") ? clean.slice(1) : clean;
      let resolved = path.resolve(base, sub);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        resolved = path.join(resolved, "index.html");
      }
      assert.ok(fs.existsSync(resolved), `Broken asset/page link "${ref}" inside dist/${rel}`);
    }
  }
});

test("_headers and _redirects conform to Cloudflare Pages rules", () => {
  const headers = fs.readFileSync(path.join(DIST, "_headers"), "utf8");
  assert.match(headers, /https:\/\/:project\.pages\.dev\/\*/);
  assert.match(headers, /X-Robots-Tag:\s*noindex,\s*nofollow/);
  assert.match(headers, /X-Content-Type-Options:\s*nosniff/);
  assert.match(headers, /X-Frame-Options:\s*DENY/);

  const redirects = fs.readFileSync(path.join(DIST, "_redirects"), "utf8");
  const lines = redirects
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  assert.ok(lines.length >= 16);

  const xml = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8");
  const locs = new Set([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]));

  for (const line of lines) {
    const parts = line.split(/\s+/);
    assert.equal(parts.length, 3, `Invalid redirect rule syntax: ${line}`);
    assert.equal(parts[2], "301", `Expected 301 redirect: ${line}`);
    assert.ok(locs.has(BASE_URL + parts[1]), `Redirect target not a canonical URL in sitemap: ${parts[1]}`);
    // Ensure static legacy .html file is NOT in dist/ so _redirects cleanly owns it
    const sourceRel = parts[0].replace(/^\//, "");
    if (sourceRel.endsWith(".html")) {
      assert.ok(!fs.existsSync(path.join(DIST, sourceRel)), `Legacy stub ${sourceRel} should not exist in dist/`);
    }
  }
});
