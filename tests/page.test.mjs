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
    "viewport-fit=cover",
  ]);
});

test("the controls keep within the safe area of a screen with a notch and a home indicator", async () => {
  // Headless Chrome has no notch: the insets are set by hand, as env() would on such a phone.
  const frame = await site.visit(
    "/",
    async ({ wait }) => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const read = () => ({
        toolbar: { top: box(".toolbar").top, left: box(".toolbar").left },
        navbar: { height: box(".navbar").height, bottom: box(".navbar").bottom },
        cell: {
          left: box(".navbar__button").left,
          height: box(".navbar__button").height,
          bottom: box(".navbar__button").bottom,
        },
        map: box("#map").bottom,
        innerHeight,
      });

      const before = read();
      const root = document.documentElement.style;

      root.setProperty("--safe-top", "47px");
      root.setProperty("--safe-right", "0px");
      root.setProperty("--safe-bottom", "34px");
      root.setProperty("--safe-left", "44px");
      await wait(100);

      return { before, after: read() };
    },
    { width: 375 },
  );

  // With nothing in the way the layout is the one it always was.
  assert.deepEqual(frame.before.toolbar, { top: 16, left: 16 });
  assert.equal(frame.before.cell.bottom, frame.before.innerHeight);

  // The toolbar moves in from the notch.
  assert.deepEqual(frame.after.toolbar, { top: 16 + 47, left: 16 + 44 });

  // The navbar still ends at the bottom of the screen, 34px taller: its cells keep their height
  // and stop above the home indicator, and the map gives up the room.
  assert.equal(frame.after.navbar.bottom, frame.after.innerHeight);
  assert.equal(frame.after.navbar.height, frame.before.navbar.height + 34);
  assert.equal(frame.after.cell.height, frame.before.cell.height);
  assert.equal(frame.after.cell.bottom, frame.after.innerHeight - 34);
  assert.equal(frame.after.cell.left, 44);
  assert.equal(frame.after.map, frame.before.map - 34);
});

test("installed on an iPhone the page is drawn under the status bar, with a strip of the background colour under it on the pages", async () => {
  const page = await site.visit(
    "/trophies",
    async ({ wait }) => {
      const panel = document.querySelector("#trophies");
      const read = () => {
        const strip = getComputedStyle(panel, "::before");

        return {
          height: strip.height,
          position: strip.position,
          colour: strip.backgroundColor,
          title: Math.round(panel.querySelector(".page__title").getBoundingClientRect().top),
        };
      };

      const before = read();

      document.documentElement.style.setProperty("--safe-top", "47px");
      await wait(100);

      return {
        style: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content,
        background: getComputedStyle(document.body).backgroundColor,
        ocean: getComputedStyle(document.querySelector(".leaflet-container")).backgroundColor,
        before,
        after: read(),
      };
    },
    { width: 375 },
  );

  assert.equal(page.style, "black-translucent");

  // With no status bar over the page there is no strip, and the page starts at the top.
  assert.deepEqual(page.before, {
    height: "0px",
    position: "sticky",
    colour: page.background,
    title: 0,
  });

  // Under one, the strip is as tall as the bar and the page starts below it. It is the colour of
  // the background, not of the map's ocean.
  assert.deepEqual(page.after, {
    height: "47px",
    position: "sticky",
    colour: page.background,
    title: 47,
  });
  assert.notEqual(page.background, page.ocean);
});

test("the installed app is as tall as the whole screen, which 100% falls short of on an iPhone", async () => {
  // Headless Chrome is not an installed app: the rules kept for one are read from the style sheet
  // and then applied as they stand, to see that they leave the layout whole where 100% and 100vh
  // agree.
  const app = await site.visit(
    "/",
    async ({ wait }) => {
      const sheet = [...document.styleSheets].find((one) =>
        one.href?.endsWith("/public/style.css"),
      );
      const installed = [...sheet.cssRules].find(
        (rule) => rule.media?.mediaText === "(display-mode: standalone)",
      );
      const rules = [...installed.cssRules];
      const style = document.createElement("style");

      style.textContent = rules.map((rule) => rule.cssText).join("\n");
      document.head.append(style);
      await wait(100);

      return {
        rules: rules.map((rule) => [rule.selectorText, rule.style.cssText]),
        position: getComputedStyle(document.body).position,
        body: document.body.getBoundingClientRect().height,
        navbar: document.querySelector(".navbar").getBoundingClientRect().bottom,
        innerHeight,
      };
    },
    { width: 375 },
  );

  assert.deepEqual(app.rules, [
    ["html, body", "height: max(100%, 100vh);"],
    ["body", "bottom: auto;"],
  ]);

  assert.equal(app.position, "fixed");
  assert.equal(app.body, app.innerHeight);
  assert.equal(app.navbar, app.innerHeight);
});

test("a finger can pan the page and nothing more, so it cannot pinch or double tap to zoom", async () => {
  const touch = await site.visit("/", () => ({
    html: getComputedStyle(document.documentElement).touchAction,
    body: getComputedStyle(document.body).touchAction,
  }));

  assert.deepEqual(touch, { html: "pan-x pan-y", body: "pan-x pan-y" });
});

test("the page does not scroll as a whole, and has no elastic pull past its edges", async () => {
  const page = await site.visit("/trophies", () => {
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
