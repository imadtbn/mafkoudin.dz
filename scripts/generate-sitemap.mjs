import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC_SITEMAP_PATHS, SITE_URL } from "./sitemap-config.mjs";

const outputPath = "sitemap.xml";
const urls = PUBLIC_SITEMAP_PATHS.map((file) => file === "index.html" ? SITE_URL : new URL(file, SITE_URL).href);

for (const file of PUBLIC_SITEMAP_PATHS) {
  if (/^(?:pages\/(?:report|detail|admin)\.html|reports\/)/i.test(file)) throw new Error(`Excluded/private page cannot enter sitemap allowlist: ${file}`);
  await access(path.resolve(file));
}

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls.map((url) => `  <url><loc>${url}</loc></url>`),
  '</urlset>',
  ''
].join("\n");

if (process.argv.includes("--check")) {
  const current = await readFile(outputPath, "utf8");
  if (current !== xml) { console.error("sitemap.xml is out of date. Run: node scripts/generate-sitemap.mjs"); process.exitCode = 1; }
  else console.log(`Sitemap is current: ${urls.length} allowlisted public URLs.`);
} else {
  await writeFile(outputPath, xml, "utf8");
  console.log(`Generated sitemap.xml with ${urls.length} allowlisted public URLs.`);
}
