/* ==========================================================================
   THE SYNCHRONY WING — AUTOMATIC GOOGLE IMAGE SITEMAP GENERATOR
   Reads js/data.js directly and outputs:
     1) sitemap.xml  (Google Search Central Image Sitemap v1.1)
     2) robots.txt   (Declares sitemap.xml for Googlebot & Google Images)

   USAGE:
     1. Set your live GitHub Pages URL in SITE_URL below (no trailing slash).
     2. Run once in terminal whenever you add new entries to js/data.js:
          node generate-sitemap.js
   ========================================================================== */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

// >>> UPDATE THIS TO YOUR LIVE GITHUB PAGES URL (no trailing slash) <<<
const SITE_URL = "https://gskg02-values.github.io/esd-unesco-green-skills-insitu-nature-archive";

const DATA_FILE = path.join(__dirname, "js", "data.js");
const SITEMAP_OUT = path.join(__dirname, "sitemap.xml");
const ROBOTS_OUT = path.join(__dirname, "robots.txt");

function escapeXml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function loadArchiveFromDataJs(filePath) {
    const code = fs.readFileSync(filePath, "utf8");
    const sandbox = {};
    // Expose const declarations onto sandbox via wrapper
    const wrapped = `${code}
;globalThis.__EXPORT = { SITE_CONFIG, ARCHIVE_DATA };`;
    vm.runInNewContext(wrapped, sandbox);
    return sandbox.__EXPORT;
}

function buildSitemap(baseUrl, archiveData, siteConfig) {
    const cleanBase = baseUrl.replace(/\/+$/, "");
    const today = new Date().toISOString().split("T")[0];
    const folder = (siteConfig && siteConfig.imageFolder) || "images";
    const ext = (siteConfig && siteConfig.imageExtension) || ".jpg";

    const imagePaths = new Set();

    // Include hero banner first
    imagePaths.add("assets/hero-banner.jpg");

    // Sort numerically and collect all archive image paths (supports up to 1,000 per URL)
    const sorted = [...archiveData].sort((a, b) => Number(a.id) - Number(b.id));
    for (const item of sorted) {
        const relPath = (item.image || `${folder}/${item.id}${ext}`).replace(/^\/+/, "");
        imagePaths.add(relPath);
    }

    const lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
        '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
        "  <url>",
        `    <loc>${escapeXml(cleanBase)}/</loc>`,
        `    <lastmod>${today}</lastmod>`
    ];

    for (const rel of imagePaths) {
        lines.push("    <image:image>");
        lines.push(`      <image:loc>${escapeXml(`${cleanBase}/${rel}`)}</image:loc>`);
        lines.push("    </image:image>");
    }

    lines.push("  </url>");
    lines.push("</urlset>");
    lines.push("");

    return { xml: lines.join("\n"), count: imagePaths.size };
}

function buildRobots(baseUrl) {
    const cleanBase = baseUrl.replace(/\/+$/, "");
    return `User-agent: *\nAllow: /\n\nSitemap: ${cleanBase}/sitemap.xml\n`;
}

function main() {
    if (!fs.existsSync(DATA_FILE)) {
        console.error(`Error: Could not find ${DATA_FILE}`);
        process.exit(1);
    }

    const { SITE_CONFIG, ARCHIVE_DATA } = loadArchiveFromDataJs(DATA_FILE);
    if (!Array.isArray(ARCHIVE_DATA) || ARCHIVE_DATA.length === 0) {
        console.error("Error: ARCHIVE_DATA in js/data.js is empty.");
        process.exit(1);
    }

    const { xml, count } = buildSitemap(SITE_URL, ARCHIVE_DATA, SITE_CONFIG);
    const robots = buildRobots(SITE_URL);

    fs.writeFileSync(SITEMAP_OUT, xml, "utf8");
    fs.writeFileSync(ROBOTS_OUT, robots, "utf8");

    console.log(`SUCCESS: Generated sitemap.xml with ${count} image URLs (1 hero + ${ARCHIVE_DATA.length} exhibits).`);
    console.log("SUCCESS: Generated robots.txt pointing to sitemap.xml.");
    if (SITE_URL.includes("gskg02-values")) {
        console.warn("REMINDER: Update SITE_URL at the top of generate-sitemap.js with your real GitHub Pages URL before pushing!");
    }
}

main();
