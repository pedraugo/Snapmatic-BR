// Toolbar: the layers switched on, and the theme button. Headless Chrome reports a light device,
// so the page opens light.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

// Runs in the page: the layers whose buttons are pressed, and how many pins are on the map.
function readLayers() {
  return {
    pressed: [...document.querySelectorAll('[data-layer][aria-pressed="true"]')].map(
      (button) => button.dataset.layer,
    ),
    pins: document.querySelectorAll(".pin").length,
    cardPins: document.querySelectorAll(".pin--cards").length,
  };
}

test("a first visit opens with the cards layer switched on, and no other", async () => {
  const layers = await site.visit("/", readLayers);

  assert.deepEqual(layers.pressed, ["cards"]);
  assert.ok(layers.cardPins > 0, "the cards' pins are on the map");
  assert.equal(layers.pins, layers.cardPins, "and they are the only pins there");
});

test("a visitor who switched the cards off finds them off on the next visit", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const off = await session.visit(
    "/",
    `() => {
      document.querySelector('[data-layer="cards"]').click();

      return (${readLayers})();
    }`,
  );

  assert.deepEqual(off, { pressed: [], pins: 0, cardPins: 0 });
  assert.deepEqual(await session.visit("/", readLayers), off);
});

// Runs in the page: the theme the root names, what the button offers, the colours on screen and the
// ones the status bar is given.
function readTheme() {
  const button = document.querySelector('[data-action="theme"]');
  const root = getComputedStyle(document.documentElement);

  return {
    theme: document.documentElement.dataset.theme ?? null,
    label: button.getAttribute("aria-label"),
    tooltip: button.dataset.tooltip,
    icon: button.querySelector("i").className,
    scheme: root.colorScheme,
    text: root.getPropertyValue("--ui-text").trim(),
    stored: localStorage.getItem("snapmatic:theme"),
    statusBar: [...document.querySelectorAll('meta[name="theme-color"]')].map((bar) => bar.content),
  };
}

const pressAndRead = `() => {
  document.querySelector('[data-action="theme"]').click();

  return (${readTheme})();
}`;

test("with no theme chosen the page follows the device, and the button offers the other theme", async () => {
  const page = await site.visit("/", readTheme);

  assert.equal(page.theme, null);
  assert.equal(page.stored, null);
  assert.equal(page.label, "Tema escuro");
  assert.equal(page.tooltip, "Tema escuro");
  assert.equal(page.icon, "ph ph-moon");
  assert.deepEqual(page.statusBar, ["#2f90b0", "#2f90b0"], "the light ocean, for a light device");
});

test("the theme button switches the theme, and the next visit opens in it", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const light = await session.visit("/", readTheme);
  const dark = await session.visit("/", pressAndRead);

  assert.equal(dark.theme, "dark");
  assert.equal(dark.stored, "dark");
  assert.equal(dark.scheme, "dark");
  assert.equal(dark.label, "Tema claro");
  assert.equal(dark.icon, "ph ph-sun");
  assert.notEqual(dark.text, light.text, "the colours change with the theme");
  assert.deepEqual(dark.statusBar, ["#003b5c", "#003b5c"], "the status bar goes dark with it");

  // Nothing pressed: the page comes back dark by itself.
  assert.deepEqual(await session.visit("/", readTheme), dark);

  const back = await session.visit("/", pressAndRead);

  assert.equal(back.theme, "light");
  assert.equal(back.stored, "light");
  assert.equal(back.scheme, "light");
  assert.equal(back.label, "Tema escuro");
  assert.equal(back.icon, "ph ph-moon");
  assert.equal(back.text, light.text);
  assert.deepEqual(back.statusBar, ["#2f90b0", "#2f90b0"]);
});

test("the status bar takes the page's own colour on the pages, and the map's ocean on the map and on Compartilhar", async (t) => {
  // Runs in the page: the colour both status bar tags name, or null where they differ, beside the
  // colours it could be. A colour of the theme is read as the browser resolves it on an element.
  const readBar = `() => {
    const root = getComputedStyle(document.documentElement);
    const bars = [...document.querySelectorAll('meta[name="theme-color"]')].map((bar) => bar.content);
    const resolved = (name) => {
      const probe = document.body.appendChild(document.createElement("i"));

      probe.style.background = "var(" + name + ")";

      const colour = getComputedStyle(probe).backgroundColor;

      probe.remove();

      return colour;
    };

    return {
      bar: bars.every((bar) => bar === bars[0]) ? bars[0] : null,
      background: resolved("--ui-background"),
      foreground: resolved("--ui-foreground"),
      ocean: root.getPropertyValue("--map-ocean").trim(),
    };
  }`;

  // Opened at each view's own address. On a phone a page is the foreground colour from edge to
  // edge; on a wider screen it is a panel over the background colour, which is what the bar meets.
  for (const [address, phone, wide] of [
    ["/", "ocean", "ocean"],
    ["/share", "ocean", "ocean"],
    ["/news", "foreground", "background"],
    ["/trophies", "foreground", "background"],
    ["/profile", "foreground", "background"],
  ]) {
    const narrow = await site.visit(address, readBar, { width: 375 });
    const broad = await site.visit(address, readBar, { width: 1024 });

    assert.equal(narrow.bar, narrow[phone], `${address} takes the ${phone} on a phone`);
    assert.equal(broad.bar, broad[wide], `${address} takes the ${wide} on a wider screen`);
    assert.equal(new Set([narrow.background, narrow.foreground, narrow.ocean]).size, 3);
  }

  // Reached through the navbar, without loading the page again.
  const steps = await site.visit(
    "/",
    `() => {
      const read = ${readBar};

      return ["news", "share", "trophies", "map", "profile"].map((view) => {
        document.querySelector('.navbar__button[data-view="' + view + '"]').click();

        return read();
      });
    }`,
    { width: 375 },
  );

  assert.deepEqual(
    steps.map((step) => step.bar),
    ["foreground", "ocean", "foreground", "ocean", "foreground"].map((colour) => steps[0][colour]),
  );

  // A chosen theme changes the colour of the page, and the bar's with it, on the next visit too.
  const session = await site.session();

  t.after(() => session.close());

  const light = await session.visit("/trophies", readBar, { width: 375 });

  await session.visit("/", () => document.querySelector('[data-action="theme"]').click());

  const dark = await session.visit("/trophies", readBar, { width: 375 });

  assert.equal(dark.bar, dark.foreground);
  assert.notEqual(dark.bar, light.bar);
  assert.notEqual(dark.bar, "rgb(0, 0, 0)", "the dark page, not the black behind it");

  // Back on the map, the dark ocean.
  const map = await session.visit(
    "/trophies",
    `() => {
      document.querySelector('.navbar__button[data-view="map"]').click();

      return (${readBar})();
    }`,
    { width: 375 },
  );

  assert.equal(map.bar, "#003b5c");
});

test("the theme is put back by a script ahead of the styles, before anything is drawn", async () => {
  const head = await site.visit("/", () => {
    const script = document.querySelector("head > script:not([type])");
    const styles = document.querySelector('link[rel="stylesheet"]');

    return {
      setsTheme: script.textContent.includes("dataset.theme"),
      setsStatusBar: script.textContent.includes("theme-color"),
      aheadOfStyles: Boolean(
        script.compareDocumentPosition(styles) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    };
  });

  assert.deepEqual(head, { setsTheme: true, setsStatusBar: true, aheadOfStyles: true });
});

test("the dark theme dims the map's tiles and its ocean, and leaves the pins alone", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const read = () => ({
    tiles: getComputedStyle(document.querySelector(".leaflet-tile")).filter,
    pane: getComputedStyle(document.querySelector(".leaflet-tile-pane")).filter,
    ocean: getComputedStyle(document.querySelector("#map")).backgroundColor,
    pins: getComputedStyle(document.querySelector(".leaflet-marker-pane")).filter,
  });

  assert.deepEqual(await session.visit("/", read), {
    tiles: "none",
    pane: "none",
    ocean: "rgb(47, 144, 176)",
    pins: "none",
  });

  const dark = await session.visit(
    "/",
    `() => {
      document.querySelector('[data-action="theme"]').click();

      return (${read})();
    }`,
  );

  // On each tile, never on the pane: Safari draws the tiles past a filter set on the pane.
  assert.equal(dark.tiles, 'url("#map-dark") saturate(1.5)');
  assert.equal(dark.pane, "none");
  assert.equal(dark.ocean, "rgb(0, 59, 92)");
  assert.equal(dark.pins, "none");
});

test("crowded pins gather into bubbles that count them, and stand alone from zoom 6", async () => {
  const clusters = await site.visit("/", async ({ wait }) => {
    const bubbles = [...document.querySelectorAll(".pin-cluster")];
    const counted = bubbles.reduce((sum, bubble) => sum + Number(bubble.textContent), 0);
    const alone = document.querySelectorAll(".pin").length;

    map.setZoom(6, { animate: false });
    await wait(300);

    return {
      bubbles: bubbles.length,
      shown: counted + alone,
      cards: CARDS.length,
      bubblesAtSix: document.querySelectorAll(".pin-cluster").length,
    };
  });

  assert.ok(clusters.bubbles > 0, "the whole map shows bubbles");
  assert.equal(clusters.shown, clusters.cards, "bubbles and lone pins add up to every card");
  assert.equal(clusters.bubblesAtSix, 0, "no bubbles from zoom 6 on");
});

test("pins are drawn in white ink on the light theme and in black ink on the dark", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const read = async ({ wait }) => {
    // Zoom first, then move: the cluster group does not lay its pins out again when both change in
    // one jump without animation.
    map.setZoom(6, { animate: false });
    await wait(300);
    map.panTo([CARDS[0].lat, CARDS[0].lon], { animate: false });
    await wait(300);

    const pin = getComputedStyle(document.querySelector(".pin--cards > .blip"));

    return { border: pin.borderTopColor, icon: pin.color, fill: pin.backgroundColor };
  };

  const light = await session.visit("/", read);

  assert.equal(light.border, "rgb(255, 255, 255)");
  assert.equal(light.icon, "rgb(255, 255, 255)");

  await session.visit("/", () => localStorage.setItem("snapmatic:theme", "dark"));

  const dark = await session.visit("/", read);

  assert.equal(dark.border, "rgb(0, 0, 0)");
  assert.equal(dark.icon, "rgb(0, 0, 0)");
  assert.notEqual(dark.fill, light.fill, "a brighter tone on the dark theme");
});

// Runs in the page: every layer on, then how many pins and bubbles each zoom draws on screen.
async function countByZoom({ wait }) {
  for (const button of document.querySelectorAll("[data-layer]")) {
    if (button.getAttribute("aria-pressed") !== "true") {
      button.click();
    }
  }

  const frame = document.querySelector("#map").getBoundingClientRect();
  const shown = () =>
    [...document.querySelectorAll(".leaflet-marker-pane .pin, .leaflet-marker-pane .pin-cluster")]
      .map((item) => item.getBoundingClientRect())
      .filter(
        (box) =>
          box.right > frame.left &&
          box.left < frame.right &&
          box.bottom > frame.top &&
          box.top < frame.bottom,
      ).length;
  const out = [];

  // Zoom first, then move: the cluster group does not lay its pins out again when both change in
  // one jump without animation.
  for (const zoom of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
    map.setZoom(zoom, { animate: false });
    await wait(200);
    map.panTo([-370, 340], { animate: false });
    await wait(300);
    out.push({ zoom, shown: shown() });
  }

  return out;
}

test("a computer draws no more than 100 pins and bubbles at once, whatever the zoom", async () => {
  const counts = await site.visit("/", countByZoom);

  for (const { zoom, shown } of counts) {
    assert.ok(shown <= 100, `zoom ${zoom}: ${shown} on screen`);
  }

  assert.ok(
    counts.some(({ shown }) => shown > 50),
    "a computer shows more than a phone would",
  );
});

test("a phone or tablet draws no more than 50 at once", async () => {
  for (const width of [375, 820]) {
    const counts = await site.visit("/", countByZoom, { width });

    for (const { zoom, shown } of counts) {
      assert.ok(shown <= 50, `${width}px, zoom ${zoom}: ${shown} on screen`);
    }

    assert.ok(
      counts.some(({ shown }) => shown > 0),
      `${width}px: the map does show pins`,
    );
  }
});

test("a pin or bubble swells from its own middle, so it never wanders off its point", async () => {
  const offsets = await site.visit("/", () => {
    // Caught as small as it starts: the inner box at 60%, the outer one where Leaflet put it.
    const swell = document.createElement("style");

    swell.textContent = ".blip { animation: none !important; transform: scale(0.6); }";
    document.head.append(swell);

    return [...document.querySelectorAll(".pin, .pin-cluster")].slice(0, 5).map((item) => {
      const outer = item.getBoundingClientRect();
      const inner = item.firstChild.getBoundingClientRect();

      return [
        Math.round(outer.left + outer.width / 2 - (inner.left + inner.width / 2)),
        Math.round(outer.top + outer.height / 2 - (inner.top + inner.height / 2)),
      ];
    });
  });

  assert.ok(offsets.length > 0);

  for (const offset of offsets) {
    assert.deepEqual(offset, [0, 0]);
  }
});
