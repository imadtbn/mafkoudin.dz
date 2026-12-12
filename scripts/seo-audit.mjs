import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { PUBLIC_SITEMAP_PATHS, SITE_URL } from "./sitemap-config.mjs";

const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const read = (file) => readFile(file, "utf8");
const sitemap = await read("sitemap.xml");
const locations = [...sitemap.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map((match) => match[1].trim());
const expectedUrls = PUBLIC_SITEMAP_PATHS.map((file) => file === "index.html" ? SITE_URL : new URL(file, SITE_URL).href);

check(locations.length > 0, "Sitemap must contain at least one URL.");
check(new Set(locations).size === locations.length, "Sitemap contains duplicate URLs.");
check(JSON.stringify(locations) === JSON.stringify(expectedUrls), "Sitemap URLs/order must match the explicit public-page allowlist.");

for (const url of locations) {
  check(url.startsWith(SITE_URL), `Sitemap URL is outside the canonical site: ${url}`);
  const parsed = new URL(url);
  check(!parsed.search && !parsed.hash, `Sitemap URL must not contain query parameters or fragments: ${url}`);
  check(!/\/(?:reports\/|pages\/(?:report|detail|admin)\.html)/i.test(parsed.pathname), `Private, dynamic, or submission URL must not be in sitemap: ${url}`);
  const relative = parsed.pathname.replace(new URL(SITE_URL).pathname, "");
  const file = path.join(".", relative || "index.html");
  const html = await read(file).catch(() => null);
  check(Boolean(html), `Sitemap URL has no matching HTML file: ${url}`);
  if (!html) continue;
  const canonical = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["'][^>]*>/i)?.[1];
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
  const description = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']+)["'][^>]*>/i)?.[1];
  check(canonical === url, `Canonical mismatch for ${file}: expected ${url}, got ${canonical ?? "missing"}`);
  check(Boolean(title), `Missing title in ${file}`);
  check(Boolean(description && description.length >= 50), `Missing or short meta description in ${file}`);
  check(!/<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i.test(html), `Noindex page must not be in sitemap: ${file}`);
}

for (const file of ["pages/report.html", "pages/detail.html", "pages/admin.html"]) {
  const html = await read(file);
  check(/<meta\s+name=["']robots["']\s+content=["'][^"']*noindex/i.test(html), `${file} must explicitly use noindex.`);
}

const htmlSitemap = await read("pages/sitemap.html");
for (const file of PUBLIC_SITEMAP_PATHS) {
  const href = file === "index.html" ? "../index.html" : file.replace(/^pages\//, "");
  check(htmlSitemap.includes(`href="${href}"`), `HTML sitemap is missing public link: ${file}`);
}

for (const file of PUBLIC_SITEMAP_PATHS) {
  const html = await read(file);
  const sitemapHref = file === "index.html" ? 'href="pages/sitemap.html"' : file === "pages/sitemap.html" ? 'href="sitemap.html"' : 'href="../pages/sitemap.html"';
  check(html.includes(sitemapHref), `${file} must link to the HTML sitemap.`);
  for (const match of html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)) {
    const rawHref = match[1].replace(/&amp;/g, "&").trim();
    if (!rawHref || rawHref.includes("${") || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(rawHref)) continue;
    const target = new URL(rawHref, new URL(file, SITE_URL));
    if (target.origin !== new URL(SITE_URL).origin) continue;
    const rootPath = new URL(SITE_URL).pathname;
    if (!target.pathname.startsWith(rootPath)) continue;
    const relative = decodeURIComponent(target.pathname.slice(rootPath.length));
    check(existsSync(path.resolve(relative || "index.html")), `Broken local link in ${file}: ${rawHref}`);
  }
}

const homepage = await read("index.html");
const schema = homepage.match(/<script\s+type=["']application\/ld\+json["']>([\s\S]*?)<\/script>/i)?.[1];
try { const data = JSON.parse(schema ?? ""); check(data.url === SITE_URL, "Homepage WebSite schema URL must match the canonical site URL."); }
catch { failures.push("Homepage WebSite JSON-LD is missing or invalid JSON."); }
check(!existsSync("robots.txt"), "Do not ship a nested robots.txt under the GitHub Pages project path; manage host-root robots.txt in the account repository.");

if (failures.length) { console.error("SEO validation failed:"); for (const failure of failures) console.error(`- ${failure}`); process.exitCode = 1; }
else console.log(`SEO validation passed: ${locations.length} XML sitemap URLs and local links checked.`);
