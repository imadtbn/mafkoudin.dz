import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SITE = "https://imadtbn.github.io/mafkoudin.dz/";
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const read = (file) => readFile(file, "utf8");

const sitemap = await read("sitemap.xml");
const locations = [...sitemap.matchAll(/<loc>\\s*([^<]+)\\s*<\\/loc>/g)].map((match) => match[1].trim());
check(locations.length > 0, "Sitemap must contain at least one URL.");
check(new Set(locations).size === locations.length, "Sitemap contains duplicate URLs.");

const sitemapPaths = [];
for (const url of locations) {
  check(url.startsWith(SITE), `Sitemap URL is outside the canonical site: ${url}`);
  const parsed = new URL(url);
  check(!parsed.search && !parsed.hash, `Sitemap URL must not contain query parameters or fragments: ${url}`);
  const relative = parsed.pathname.replace(new URL(SITE).pathname, "");
  const file = path.join(".", relative || "index.html");
  const html = await read(file).catch(() => null);
  check(Boolean(html), `Sitemap URL has no matching HTML file: ${url}`);
  if (!html) continue;
  sitemapPaths.push(file);
  const canonical = html.match(/<link\\s+rel=["']canonical["']\\s+href=["']([^"']+)["'][^>]*>/i)?.[1];
  const title = html.match(/<title[^>]*>([\\s\\S]*?)<\\/title>/i)?.[1]?.trim();
  const description = html.match(/<meta\\s+name=["']description["']\\s+content=["']([^"']+)["'][^>]*>/i)?.[1];
  check(canonical === url, `Canonical mismatch for ${file}: expected ${url}, got ${canonical ?? "missing"}`);
  check(Boolean(title), `Missing title in ${file}`);
  check(Boolean(description && description.length >= 50), `Missing or short meta description in ${file}`);
  check(!/<meta\\s+name=["']robots["']\\s+content=["'][^"']*noindex/i.test(html), `Noindex page must not be in sitemap: ${file}`);
}
check(!sitemapPaths.includes("pages/report.html"), "Report submission form must not be in the sitemap.");
check(!sitemapPaths.includes("pages/detail.html"), "Generic dynamic detail route must not be in the sitemap.");
check(!sitemapPaths.includes("pages/admin.html"), "Admin page must not be in the sitemap.");

for (const file of ["pages/report.html", "pages/detail.html", "pages/admin.html"]) {
  const html = await read(file);
  check(/<meta\\s+name=["']robots["']\\s+content=["'][^"']*noindex/i.test(html), `${file} must explicitly use noindex.`);
}

const homepage = await read("index.html");
const schema = homepage.match(/<script\\s+type=["']application\\/ld\\+json["']>([\\s\\S]*?)<\\/script>/i)?.[1];
try {
  const data = JSON.parse(schema ?? "");
  check(data.url === SITE, "Homepage WebSite schema URL must match the canonical site URL.");
} catch {
  failures.push("Homepage WebSite JSON-LD is missing or invalid JSON.");
}
check(!existsSync("robots.txt"), "Do not ship a nested robots.txt under the GitHub Pages project path; manage host-root robots.txt in the account repository.");

if (failures.length) {
  console.error("SEO validation failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`SEO validation passed: ${locations.length} canonical sitemap URLs checked.`);
}
