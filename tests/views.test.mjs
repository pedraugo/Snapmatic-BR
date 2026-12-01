// Views: the navbar swaps what is on screen, and every view but the map is named in the address
// at an address of its own, /share, /trophies or /profile. Older links name it as ?page=share.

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

test("opens on the view the address names, and an older ?page= link moves to it", async () => {
  for (const [older, path] of [
    ["/?page=share", "share"],
    ["/?page=trophies", "trophies"],
    ["/?page=profile", "profile"],
  ]) {
    // Compartilhar then names the place on screen in the address, as it always does.
    const moved = await site.visit(older, () => ({
      path: location.pathname.split("/").pop(),
      stray: new URLSearchParams(location.search).has("page"),
    }));

    assert.deepEqual(moved, { path, stray: false }, `${older} moves to /${path}`);
  }

  assert.deepEqual(await site.visit("/share", readView), {
    current: "share",
    mapShown: true,
    toolbarShown: false,
    trophiesShown: false,
    profileShown: false,
  });

  assert.deepEqual(await site.visit("/trophies", readView), {
    current: "trophies",
    mapShown: false,
    toolbarShown: false,
    trophiesShown: true,
    profileShown: false,
  });

  assert.deepEqual(await site.visit("/profile", readView), {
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
        page: location.pathname.split("/").pop() || null,
        stray: address.has("page"),
        ref: address.get("ref"),
        current: document.querySelector('.navbar__button[aria-current="page"]').dataset.view,
      });
    }

    return visited;
  });

  assert.deepEqual(steps, [
    { view: "trophies", page: "trophies", stray: false, ref: "x", current: "trophies" },
    { view: "profile", page: "profile", stray: false, ref: "x", current: "profile" },
    { view: "share", page: "share", stray: false, ref: "x", current: "share" },
    { view: "map", page: null, stray: false, ref: "x", current: "map" }, // the map is at the root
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
    const page = () => location.pathname.split("/").pop() || null;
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

test("the view still changes when the browser refuses to write the address", async () => {
  const view = await site.visit("/", () => {
    // As a page opened straight from the disk, at file://, refuses a new path.
    history.pushState = () => {
      throw new DOMException("refused", "SecurityError");
    };
    history.replaceState = history.pushState;

    document.querySelector('.navbar__button[data-view="share"]').click();

    return {
      current: document.querySelector('.navbar__button[aria-current="page"]').dataset.view,
      barShown: !document.querySelector(".share").hidden,
    };
  });

  assert.deepEqual(view, { current: "share", barShown: true });
});

test("an address with a slash at the end, /share/, is sent on to the view, as GitHub Pages would", async () => {
  const view = await site.visit("/share/?lat=-300&lon=200&zoom=4", async ({ wait }) => ({
    path: location.pathname.split("/").pop(),
    search: location.search,
    current: document.querySelector('.navbar__button[aria-current="page"]').dataset.view,
  }));

  assert.deepEqual(view, { path: "share", search: "?lat=-300&lon=200&zoom=4", current: "share" });
});

test("every view opens for a visitor with a name and a console saved", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  await session.visit("/", () => {
    localStorage.setItem("snapmatic:name", "Lucia");
    localStorage.setItem("snapmatic:console", "ps");
  });

  const opened = await session.visit("/", () => {
    const errors = [];

    addEventListener("error", (event) => errors.push(event.message));

    return {
      views: ["share", "news", "trophies", "profile", "map"].map((view) => {
        document.querySelector(`.navbar__button[data-view="${view}"]`).click();

        return document.querySelector('.navbar__button[aria-current="page"]').dataset.view;
      }),
      errors,
    };
  });

  assert.deepEqual(opened, {
    views: ["share", "news", "trophies", "profile", "map"],
    errors: [],
  });
});
