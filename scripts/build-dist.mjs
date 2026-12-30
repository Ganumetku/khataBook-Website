import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST = path.join(ROOT, "dist");
const BASE_URL = "https://byajdiary.in";

function copyFileClean(relPath) {
  const src = path.join(ROOT, relPath);
  const dst = path.join(DIST, relPath);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required production file: ${relPath}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function copyDirFiltered(relDir, allowedExts) {
  const srcDir = path.join(ROOT, relDir);
  if (!fs.existsSync(srcDir)) return;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const rel = path.join(relDir, entry.name);
    if (entry.isDirectory()) {
      copyDirFiltered(rel, allowedExts);
    } else if (allowedExts.has(path.extname(entry.name).toLowerCase())) {
      copyFileClean(rel);
    }
  }
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// 1. Copy root control, SEO, and Cloudflare Pages config files
for (const f of ["index.html", "404.html", "robots.txt", "sitemap.xml", "_headers", "_redirects"]) {
  copyFileClean(f);
}

// 2. Copy all canonical pages declared in sitemap.xml (excluding legacy .html stubs)
const sitemapXml = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
const locs = [...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
let pageCount = 0;
for (const loc of locs) {
  const relDir = loc.slice(BASE_URL.length).replace(/^\//, "");
  const relIndex = relDir ? path.join(relDir, "index.html") : "index.html";
  if (relIndex !== "index.html") {
    copyFileClean(relIndex);
  }
  pageCount++;
}

// 3. Copy only referenced production CSS, JS, fonts, and optimized images
copyFileClean("css/site.min.css");
copyFileClean("js/site.min.js");
copyFileClean("js/calculators.min.js");
copyDirFiltered("fonts", new Set([".ttf", ".woff2"]));
copyFileClean("images/logo.png");
copyFileClean("images/og-cover.png");
copyDirFiltered("images/screens", new Set([".png", ".webp"]));

console.log(`Prepared clean dist/ output: ${pageCount} canonical pages + Cloudflare Pages configs.`);
