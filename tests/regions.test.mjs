// Place names over the map: counties from afar, then cities, then districts up close, never
// overlapping one another.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

// Runs in the page: the names in sight at a zoom, by level, and whether any two of them overlap.
const readAt = (zoom, lat, lon) => `async ({ wait }) => {
  map.setView([${lat}, ${lon}], ${zoom}, { animate: false });
  await wait(300);

  const shown = [...document.querySelectorAll(".region")].filter(
    (label) => label.style.visibility !== "hidden",
  );
  const boxes = shown.map((label) => label.firstChild.getBoundingClientRect());
  const overlaps = boxes.some((a, i) =>
    boxes.some(
      (b, j) => i < j && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
    ),
  );

  return {
    levels: [...new Set(shown.map((label) => Number(label.className.match(/region--([123])/)[1])))].sort(),
    names: shown.map((label) => label.textContent.replaceAll("\\n", " ")),
    stacked: shown.map((label) => label.textContent),
    overlaps,
    clickable: shown.some((label) => getComputedStyle(label.firstChild).pointerEvents !== "none"),
  };
}`;

test("every name in assets/regions.js has a level and lies on the map", async () => {
  const regions = await site.visit("/", () => REGIONS);

  assert.ok(regions.length > 0);

  for (const { name, level, lat, lon } of regions) {
    assert.ok(name?.trim(), "name");
    assert.ok([1, 2, 3].includes(level), `${name}: level`);
    assert.ok(lat <= 0 && lat >= -687.5 && lon >= 0 && lon <= 531.25, `${name}: on the map`);
  }
});

test("from afar the map names the counties, and only them", async () => {
  const far = await site.visit("/", readAt(0, -350, 270));

  assert.deepEqual(far.levels, [1]);
  assert.ok(far.names.includes("Leonida Keys"));
  assert.ok(far.stacked.includes("Leonida\nKeys"), "one word to a line");
  assert.equal(far.overlaps, false);
  assert.equal(far.clickable, false, "names take no clicks");
});

test("closer in come the cities, and up close the districts, never overlapping", async () => {
  const middle = await site.visit("/", readAt(2, -370, 340));

  assert.deepEqual(middle.levels, [2]);
  assert.ok(middle.names.includes("Vice City"));
  assert.equal(middle.overlaps, false);

  const close = await site.visit("/", readAt(5, -372, 340));

  assert.ok(close.levels.includes(3), "districts show up close");
  assert.equal(close.overlaps, false);
});

test("names are black with a white halo on the light theme, white with a black halo on the dark", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const read = () => {
    const name = getComputedStyle(document.querySelector(".region span"));

    return { ink: name.color, halo: name.textShadow.match(/rgba?\([^)]*\)/)[0] };
  };

  assert.deepEqual(await session.visit("/", read), {
    ink: "rgb(0, 0, 0)",
    halo: "rgba(255, 255, 255, 0.9)",
  });

  await session.visit("/", () => localStorage.setItem("snapmatic:theme", "dark"));

  assert.deepEqual(await session.visit("/", read), {
    ink: "rgb(255, 255, 255)",
    halo: "rgba(0, 0, 0, 0.9)",
  });
});

test("every name shows at some zoom, none lost behind another for good", async () => {
  const never = await site.visit("/", async ({ wait }) => {
    const seen = new Set();

    for (let zoom = 0; zoom <= 8; zoom += 0.5) {
      map.setZoom(zoom, { animate: false });
      await wait(100);

      for (const label of document.querySelectorAll(".region")) {
        if (label.style.visibility !== "hidden") {
          seen.add(label.textContent.replaceAll("\n", " "));
        }
      }
    }

    return REGIONS.map((region) => region.name).filter((name) => !seen.has(name));
  });

  assert.deepEqual(never, []);
});
