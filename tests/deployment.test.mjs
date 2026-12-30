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

test("Production build script generates clean cPanel dist/ excluding dev, test, and local workspace files", () => {
  execFileSync("node", ["scripts/build-dist.mjs"], { cwd: ROOT, stdio: "pipe" });

  const allFiles = walk(DIST).map((f) => path.relative(DIST, f));

  // Verify no excluded files or sensitive patterns leaked into dist/
  for (const rel of allFiles) {
    assert.ok(!rel.startsWith("tests/"), `Leaked test file in dist: ${rel}`);
    assert.ok(!rel.startsWith("scripts/"), `Leaked script file in dist: ${rel}`);
    assert.ok(!rel.includes(".code-workspace"), `Leaked workspace file in dist: ${rel}`);
    assert.ok(!rel.includes(".env"), `Leaked env file in dist: ${rel}`);
    assert.ok(!rel.endsWith(".jks") && !rel.endsWith(".zip"), `Leaked non-web file in dist: ${rel}`);
    assert.ok(rel !== "package.json" && rel !== "wrangler.toml" && rel !== "_headers" && rel !== "_redirects", `Leaked config file in dist: ${rel}`);
    assert.ok(rel !== "css/site.css" && rel !== "js/site.js" && rel !== "js/calculators.js", `Unminified asset in dist: ${rel}`);
  }

  // Verify all 50 canonical URLs + 404 + SEO/cPanel configs are present
  const xml = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8");
  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, 50);
  for (const loc of locs) {
    const relDir = loc.slice(BASE_URL.length).replace(/^\//, "");
    const target = relDir ? path.join(DIST, relDir, "index.html") : path.join(DIST, "index.html");
    assert.ok(fs.existsSync(target), `Missing canonical page in dist/: ${loc}`);
  }
  for (const reqFile of ["404.html", "robots.txt", "sitemap.xml", ".htaccess"]) {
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

test(".htaccess includes AutoSSL exclusion, HTTPS/www redirects, legacy .html 301s, 404, and security headers", () => {
  const ht = fs.readFileSync(path.join(DIST, ".htaccess"), "utf8");
  assert.match(ht, /ErrorDocument 404 \/404\.html/);
  assert.match(ht, /Options -Indexes/);
  assert.match(ht, /\\\.well-known\//);
  assert.match(ht, /RewriteCond %\{HTTPS\} !=on/);
  assert.match(ht, /RewriteCond %\{HTTP_HOST\} \^www\\\.byajdiary\\\.in\$/);
  assert.match(ht, /X-Frame-Options "DENY"/);
  assert.match(ht, /X-Content-Type-Options "nosniff"/);

  const xml = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8");
  const locs = new Set([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]));

  const redirectLines = [...ht.matchAll(/^  RewriteRule \S+ (https:\/\/byajdiary\.in\/\S*) \[R=301,L\]$/gm)];
  assert.ok(redirectLines.length >= 15);
  for (const m of redirectLines) {
    assert.ok(locs.has(m[1]), `Legacy redirect target not in sitemap.xml: ${m[1]}`);
  }

  for (const legacy of ["about.html", "contact.html", "privacy.html", "terms.html", "hi/about.html", "hi/contact.html", "hi/privacy.html", "hi/terms.html"]) {
    assert.ok(!fs.existsSync(path.join(DIST, legacy)), `Legacy stub ${legacy} should not exist in dist/`);
  }
});
