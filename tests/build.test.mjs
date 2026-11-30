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
    "robots.txt",
    "sitemap.xml",
    "manifest.json",
    "llms.txt",
    "CNAME",
  ]) {
    assert.ok(existsSync(join(DIST, file)), `${file} is in dist/`);
  }

  const top = readdirSync(DIST);

  assert.equal(top.includes("tests"), false);
  assert.equal(top.includes("scripts"), false);
  assert.equal(
    readdirSync(join(DIST, "public")).some((file) => file.endsWith(".psd")),
    false,
  );
});
