// Views: the navbar swaps what is on screen, and every view but the map is named in the address
// as ?page=share, ?page=trophies or ?page=profile.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

// Runs in the page: the view the navbar marks as current, and what is on screen with it.
function readView() {
  return {
    current: document.querySelector('.navbar__button[aria-current="page"]').dataset.view,
    mapShown: !document.querySelector("#map").hidden,
    toolbarShown: !document.querySelector(".toolbar").hidden,
    trophiesShown: !document.querySelector("#trophies").hidden,
    profileShown: !document.querySelector("#profile").hidden,
  };
}

test("opens on the map when the address names no view", async () => {
  assert.deepEqual(await site.visit("/", readView), {
    current: "map",
    mapShown: true,
    toolbarShown: true,
    trophiesShown: false,
    profileShown: false,
  });
});

test("opens on the map when the address names a view that does not exist", async () => {
  const view = await site.visit("/?page=nowhere", readView);

  assert.equal(view.current, "map");
  assert.equal(view.toolbarShown, true);
});

test("opens on the view the address names", async () => {
  assert.deepEqual(await site.visit("/?page=share", readView), {
    current: "share",
    mapShown: true,
    toolbarShown: false,
    trophiesShown: false,
    profileShown: false,
  });

  assert.deepEqual(await site.visit("/?page=trophies", readView), {
    current: "trophies",
    mapShown: false,
    toolbarShown: false,
    trophiesShown: true,
    profileShown: false,
  });

  assert.deepEqual(await site.visit("/?page=profile", readView), {
    current: "profile",
    mapShown: false,
    toolbarShown: false,
    trophiesShown: false,
    profileShown: true,
  });
});

test("the navbar writes the view in the address and leaves the rest of it alone", async () => {
  const steps = await site.visit("/?ref=x", () => {
    const visited = [];

    for (const view of ["trophies", "profile", "share", "map"]) {
      document.querySelector(`.navbar__button[data-view="${view}"]`).click();

      const address = new URLSearchParams(location.search);

      visited.push({
        view,
        page: address.get("page"),
        ref: address.get("ref"),
        current: document.querySelector('.navbar__button[aria-current="page"]').dataset.view,
      });
    }

    return visited;
  });

  assert.deepEqual(steps, [
    { view: "trophies", page: "trophies", ref: "x", current: "trophies" },
    { view: "profile", page: "profile", ref: "x", current: "profile" },
    { view: "share", page: "share", ref: "x", current: "share" },
    { view: "map", page: null, ref: "x", current: "map" }, // the map has no ?page=
  ]);
});

test("clicking the view on screen adds nothing to the history", async () => {
  const lengths = await site.visit("/", () => {
    const tab = document.querySelector('.navbar__button[data-view="trophies"]');

    tab.click();

    const once = history.length;

    tab.click();

    return { once, twice: history.length };
  });

  assert.equal(lengths.twice, lengths.once);
});

test("back and forward move between the views visited", async () => {
  const steps = await site.visit("/", async ({ wait }) => {
    const current = () =>
      document.querySelector('.navbar__button[aria-current="page"]').dataset.view;
    const page = () => new URLSearchParams(location.search).get("page");
    const visited = [];

    for (const view of ["trophies", "profile"]) {
      document.querySelector(`.navbar__button[data-view="${view}"]`).click();
    }

    // The browser moves through its history a moment after it is asked to.
    for (const move of ["back", "back", "forward"]) {
      history[move]();
      await wait(500);
      visited.push({ move, page: page(), current: current() });
    }

    return visited;
  });

  assert.deepEqual(steps, [
    { move: "back", page: "trophies", current: "trophies" },
    { move: "back", page: null, current: "map" },
    { move: "forward", page: "trophies", current: "trophies" },
  ]);
});
