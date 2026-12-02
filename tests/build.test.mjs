// The build: what scripts/build.sh puts in dist/, the folder GitHub Pages publishes.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const DIST = join(ROOT, "dist");

let page;

before(() => {
  execFileSync("sh", [join(ROOT, "scripts/build.sh")], { stdio: "pipe" });
  page = readFileSync(join(DIST, "index.html"), "utf8");
});

test("every stylesheet and script of the site is linked with a version made from its content", () => {
  const links = [
    ...page.matchAll(/(?:src|href)="((?:public|assets)\/[^"?]+\.(?:css|js))(\?v=[^"]*)?"/g),
  ];

  assert.ok(links.length >= 10, `${links.length} files linked`);

  for (const [, file, query] of links) {
    const hash = createHash("sha256")
      .update(readFileSync(join(DIST, file)))
      .digest("hex");

    assert.equal(query, `?v=${hash.slice(0, 10)}`, `${file} is linked by the hash of its content`);
  }
});

test("the root files are published, and the tests and scripts are not", () => {
  for (const file of [
    "index.html",
    "404.html",
    "robots.txt",
    "sitemap.xml",
    "manifest.json",
    "llms.txt",
    "CNAME",
  ]) {
    assert.ok(existsSync(join(DIST, file)), `${file} is in dist/`);
  }

  // The cards' pictures go along, all of them.
  assert.deepEqual(readdirSync(join(DIST, "cards")), readdirSync(join(ROOT, "src/cards")));

  const top = readdirSync(DIST);

  assert.equal(top.includes("tests"), false);
  assert.equal(top.includes("scripts"), false);
  assert.equal(
    readdirSync(join(DIST, "public")).some((file) => file.endsWith(".psd")),
    false,
  );
});

test("each view has a page of its own, with its own title, heading, description and preview image", () => {
  const pages = JSON.parse(readFileSync(join(ROOT, "scripts/pages.json"), "utf8"));
  const tag = (html, name) =>
    html.match(new RegExp(`<meta\\s+(?:property|name)="${name}"\\s+content="([^"]*)"`))?.[1];

  for (const page of Object.values(pages)) {
    const html = readFileSync(join(DIST, page.file), "utf8");
    const url = `https://snapmatic.com.br/${page.path}`;
    const image = `https://snapmatic.com.br/public/${page.image}`;

    assert.match(html, new RegExp(`<title>${page.title}</title>`), `${page.file}: title`);
    assert.deepEqual(
      [...html.matchAll(/<h1[^>]*>([^<]*)<\/h1>/g)].map((match) => match[1]),
      [page.heading],
      `${page.file}: one h1, the page's own`,
    );
    assert.match(
      html,
      new RegExp(`<link rel="canonical" href="${url}"`),
      `${page.file}: canonical`,
    );
    assert.equal(tag(html, "og:url"), url);
    assert.equal(tag(html, "og:title"), page.title);
    assert.equal(tag(html, "twitter:title"), page.title);
    assert.equal(tag(html, "description"), page.description);
    assert.equal(tag(html, "og:description"), page.description);
    assert.equal(tag(html, "og:image"), image);
    assert.equal(tag(html, "twitter:image"), image);
    assert.ok(existsSync(join(DIST, "public", page.image)), `${page.image} is published`);
  }
});

test("the sitemap lists every page, each with the date it last changed", () => {
  const pages = JSON.parse(readFileSync(join(ROOT, "scripts/pages.json"), "utf8"));
  const sitemap = readFileSync(join(DIST, "sitemap.xml"), "utf8");

  for (const page of Object.values(pages)) {
    assert.match(
      sitemap,
      new RegExp(
        `<loc>https://snapmatic.com.br/${page.path}</loc>\\s*<lastmod>\\d{4}-\\d{2}-\\d{2}</lastmod>`,
      ),
    );
  }
});

test("the navbar is a list of links, one to each view's page", () => {
  const pages = JSON.parse(readFileSync(join(ROOT, "scripts/pages.json"), "utf8"));
  const links = [
    ...page.matchAll(
      /<li class="navbar__item">\s*<a class="navbar__button" href="([^"]*)" data-view="([^"]*)"/g,
    ),
  ].map(([, href, view]) => ({ href, view }));

  assert.deepEqual(
    links,
    Object.entries(pages).map(([view, { path }]) => ({ href: path || "./", view })),
  );
});
