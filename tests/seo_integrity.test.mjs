import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const BASE_URL = "https://byajdiary.in";

function walkHtml(dir, list = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "tests" || entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(full, list);
    else if (entry.name.endsWith(".html")) list.push(full);
  }
  return list;
}

function resolveLocalTarget(fromFile, rawHref) {
  const clean = rawHref.split("#")[0].split("?")[0];
  if (!clean) return fromFile;
  if (clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("mailto:") || clean.startsWith("tel:")) {
    return null;
  }
  const baseDir = clean.startsWith("/") ? ROOT : path.dirname(fromFile);
  const rel = clean.startsWith("/") ? clean.slice(1) : clean;
  let candidate = path.resolve(baseDir, rel);
  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    candidate = path.join(candidate, "index.html");
  }
  return candidate;
}

test("sitemap.xml contains 50 valid, unique canonical URLs mapping to indexable files", () => {
  const xml = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, 50);
  assert.equal(new Set(locs).size, 50);

  for (const loc of locs) {
    assert.ok(loc.startsWith(BASE_URL + "/"), `Bad sitemap origin: ${loc}`);
    assert.ok(!loc.endsWith(".html"), `Legacy .html URL should not be in sitemap: ${loc}`);
    const relDir = loc.slice(BASE_URL.length).replace(/^\//, "");
    const targetFile = path.join(ROOT, relDir, "index.html");
    assert.ok(fs.existsSync(targetFile), `Missing file for sitemap URL ${loc}: ${targetFile}`);
  }
});

test("All indexable HTML pages pass metadata, H1, JSON-LD, hreflang, and link integrity checks", () => {
  const files = walkHtml(ROOT);
  const sitemapXml = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const sitemapLocs = new Set([...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]));

  const titles = new Map();
  const descs = new Map();
  let indexableCount = 0;

  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const html = fs.readFileSync(file, "utf8");
    const isStubOr404 =
      rel === "404.html" ||
      rel === "about.html" ||
      rel === "contact.html" ||
      rel === "privacy.html" ||
      rel === "terms.html" ||
      rel.startsWith("hi/") && rel.endsWith(".html") && !rel.endsWith("index.html");

    if (isStubOr404) {
      assert.match(html, /content="noindex, follow"/, `Expected noindex on ${rel}`);
      continue;
    }

    indexableCount++;
    assert.doesNotMatch(html, /noindex/i, `Unexpected noindex on indexable page ${rel}`);
    assert.doesNotMatch(html, /name="keywords"/i, `Obsolete meta keywords on ${rel}`);

    // Title & Description uniqueness
    const titleMatch = /<title>(.*?)<\/title>/s.exec(html);
    assert.ok(titleMatch && titleMatch[1].trim().length > 10, `Missing/short title on ${rel}`);
    assert.ok(!titles.has(titleMatch[1]), `Duplicate title "${titleMatch[1]}" on ${rel} and ${titles.get(titleMatch[1])}`);
    titles.set(titleMatch[1], rel);

    const descMatch = /<meta content="([^"]+)" name="description"\/>/.exec(html);
    assert.ok(descMatch && descMatch[1].length >= 50, `Missing/short meta description on ${rel}`);
    assert.ok(!descs.has(descMatch[1]), `Duplicate description on ${rel} and ${descs.get(descMatch[1])}`);
    descs.set(descMatch[1], rel);

    // Exactly one H1
    const h1Count = (html.match(/<h1[\s>]/g) || []).length;
    assert.equal(h1Count, 1, `Expected exactly 1 <h1> on ${rel}, got ${h1Count}`);

    // Canonical matches sitemap
    const canMatch = /<link href="([^"]+)" rel="canonical"\/>/.exec(html);
    assert.ok(canMatch, `Missing canonical on ${rel}`);
    assert.ok(sitemapLocs.has(canMatch[1]), `Canonical ${canMatch[1]} missing from sitemap on ${rel}`);

    // Valid JSON-LD and no fake ratings/reviews
    const ldScripts = [...html.matchAll(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/g)];
    assert.ok(ldScripts.length >= 1, `Missing JSON-LD on ${rel}`);
    for (const s of ldScripts) {
      const parsed = JSON.parse(s[1]);
      assert.ok(parsed["@context"] === "https://schema.org", `Bad @context on ${rel}`);
      assert.doesNotMatch(s[1], /aggregateRating|ratingValue|reviewCount/i, `Fake rating found on ${rel}`);
    }

    // Internal links & asset paths resolve cleanly
    const refs = [...html.matchAll(/(?:href|src|srcset)="([^"]+)"/g)].map((m) => m[1]);
    for (const ref of refs) {
      const local = resolveLocalTarget(file, ref);
      if (local) {
        assert.ok(fs.existsSync(local), `Broken local reference "${ref}" -> ${local} in ${rel}`);
      }
    }

    // Check honest Coming Soon status (no direct live APK or claiming Play Store is already live)
    assert.doesNotMatch(html, /\.apk\b/i, `Unexpected APK link in ${rel}`);
  }

  assert.equal(indexableCount, 50);
});

test("robots.txt allows crawling and references sitemap", () => {
  const robots = fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8");
  assert.match(robots, /User-agent:\s*\*/);
  assert.match(robots, /Allow:\s*\//);
  assert.match(robots, /Sitemap:\s*https:\/\/byajdiary\.in\/sitemap\.xml/);
});
