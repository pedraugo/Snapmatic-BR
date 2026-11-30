// The page as a whole: it stays put on the screen, and it is not to be zoomed.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

test("the viewport asks the browser not to zoom the page", async () => {
  const viewport = await site.visit("/", () =>
    document
      .querySelector('meta[name="viewport"]')
      .content.split(",")
      .map((part) => part.trim()),
  );

  assert.deepEqual(viewport, [
    "width=device-width",
    "initial-scale=1",
    "maximum-scale=1",
    "user-scalable=no",
  ]);
});

test("a finger can pan the page and nothing more, so it cannot pinch or double tap to zoom", async () => {
  const touch = await site.visit("/", () => ({
    html: getComputedStyle(document.documentElement).touchAction,
    body: getComputedStyle(document.body).touchAction,
  }));

  assert.deepEqual(touch, { html: "pan-x pan-y", body: "pan-x pan-y" });
});

test("the page does not scroll as a whole, and has no elastic pull past its edges", async () => {
  const page = await site.visit("/?page=trophies", () => {
    const read = (element) => {
      const style = getComputedStyle(element);

      return { overflow: style.overflowY, pull: style.overscrollBehaviorY };
    };

    return {
      html: read(document.documentElement),
      body: read(document.body),
      bodyPosition: getComputedStyle(document.body).position,
      // What scrolls instead: the page shown in place of the map, and the list of layers.
      trophies: read(document.querySelector("#trophies")),
      layers: read(document.querySelector(".toolbar__layers")),
      taller: document.documentElement.scrollHeight > innerHeight,
      wider: document.documentElement.scrollWidth > innerWidth,
    };
  });

  assert.deepEqual(page.html, { overflow: "hidden", pull: "none" });
  assert.deepEqual(page.body, { overflow: "hidden", pull: "none" });
  assert.equal(page.bodyPosition, "fixed");
  assert.deepEqual(page.trophies, { overflow: "auto", pull: "none" });
  assert.deepEqual(page.layers, { overflow: "auto", pull: "none" });
  assert.equal(page.taller, false);
  assert.equal(page.wider, false);
});
