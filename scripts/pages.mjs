// Writes a page of its own for each view but the map, beside dist/index.html, for scripts/build.sh.
//
// Link previews (WhatsApp, Facebook, X and the like) read the title, description and image from the
// page's HTML without running its scripts, so a view that only lived at ?page= would preview as the
// map. Here each view gets a copy of the built index.html with its own tags from pages.json, and
// its own h1, the heading search engines read:
//
//   dist/share.html     served by GitHub Pages at /share
//   dist/news.html      served at /news
//   dist/trophies.html  served at /trophies
//   dist/profile.html   served at /profile
//
// The copies run the same app, which reads the view from the address.
//
//   node scripts/pages.mjs dist

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SITE = "https://snapmatic.com.br/";
const dist = process.argv[2];
const pages = JSON.parse(readFileSync(new URL("pages.json", import.meta.url), "utf8"));
const index = readFileSync(join(dist, "index.html"), "utf8");

// The text as it may stand inside an attribute.
const attribute = (text) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

// Sets the content of the one tag named, failing loudly if index.html no longer has it.
function setTag(html, pattern, value) {
  const matches = html.match(new RegExp(pattern, "g")) || [];

  if (matches.length !== 1) {
    throw new Error(`pages: expected one ${pattern} in index.html, found ${matches.length}`);
  }

  return html.replace(new RegExp(pattern), (tag) =>
    tag.replace(/(content|href)="[^"]*"|>[^<]*</, (part) =>
      part.startsWith(">")
        ? `>${value.replaceAll("<", "&lt;")}<`
        : part.replace(/"[^"]*"/, `"${attribute(value)}"`),
    ),
  );
}

for (const page of Object.values(pages)) {
  if (page.file === "index.html") {
    continue;
  }

  const url = SITE + page.path;
  const image = `${SITE}public/${page.image}`;
  let html = index;

  html = setTag(html, "<title>[^<]*</title>", page.title);
  html = setTag(html, "<h1[^>]*>[^<]*</h1>", page.heading);
  html = setTag(html, '<link rel="canonical"[^>]*>', url);
  html = setTag(html, '<meta\\s+property="og:url"[^>]*>', url);

  for (const tag of ["og:title", "twitter:title"]) {
    html = setTag(html, `<meta\\s+(?:property|name)="${tag}"[^>]*>`, page.title);
  }

  for (const tag of [
    "description",
    "og:description",
    "og:image:alt",
    "twitter:description",
    "twitter:image:alt",
  ]) {
    html = setTag(
      html,
      `<meta\\s+(?:property|name)="${tag}"\\s+content="[^"]*"\\s*/>`,
      page.description,
    );
  }

  for (const tag of ["og:image", "twitter:image"]) {
    html = setTag(html, `<meta\\s+(?:property|name)="${tag}"\\s+content="[^"]*"\\s*/>`, image);
  }

  writeFileSync(join(dist, page.file), html);
}
