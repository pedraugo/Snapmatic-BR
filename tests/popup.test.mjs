// Pin popup: a click on any pin opens Leaflet's popup, styled as the site's panels, with the item's
// name, its category and where it lies, and the buttons Fechar and Item obtido.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

// Runs in the page: switches on the layer named, brings the map to its first pin, and clicks it.
// Leaflet draws only the pins on screen, and the one clicked is the one in the middle.
async function clickFirstPin(id, list) {
  for (const button of document.querySelectorAll("[data-layer]")) {
    const on = button.getAttribute("aria-pressed") === "true";

    if (on !== (button.dataset.layer === id)) {
      button.click();
    }
  }

  const spot = list[0];

  // Zoom first, then move: the cluster group does not lay its pins out again when both change in

  // one jump without animation, as the tests make them.

  map.setZoom(6, { animate: false });

  await new Promise((done) => setTimeout(done, 300));

  map.panTo([spot.lat, spot.lon], { animate: false });

  await new Promise((done) => setTimeout(done, 300));

  const middle = document.querySelector("#map").getBoundingClientRect();
  const pin = [...document.querySelectorAll(`.pin--${id}`)].find((element) => {
    const box = element.getBoundingClientRect();

    return (
      Math.abs(box.left + box.width / 2 - (middle.left + middle.width / 2)) < 2 &&
      Math.abs(box.top + box.height / 2 - (middle.top + middle.height / 2)) < 2
    );
  });

  pin.click();
}

function readPopup() {
  const popup = document.querySelector(".leaflet-popup.pin-popup");

  if (!popup) {
    return { open: false, stored: JSON.parse(localStorage.getItem("snapmatic:found")) || [] };
  }

  const found = popup.querySelector('[data-popup="found"]');

  return {
    open: true,
    title: popup.querySelector(".pin-popup__title").textContent,
    category: popup.querySelector(".pin-popup__category").textContent,
    description: popup.querySelector(".pin-popup__description").textContent,
    buttons: [...popup.querySelectorAll(".pin-popup__actions button")].map((button) =>
      button.textContent.trim(),
    ),
    pressed: found.getAttribute("aria-pressed"),
    closeButton: Boolean(popup.querySelector(".leaflet-popup-close-button")),
    radius: getComputedStyle(popup.querySelector(".leaflet-popup-content-wrapper")).borderRadius,
    gap:
      popup.querySelector(".pin-popup__category").getBoundingClientRect().top -
      popup.querySelector(".pin-popup__title").getBoundingClientRect().bottom,
    stored: JSON.parse(localStorage.getItem("snapmatic:found")) || [],
  };
}

const openAndRead = (id, list) => `async () => {
  await (${clickFirstPin})("${id}", ${list});

  return (${readPopup})();
}`;

test("a card's pin opens a popup with its name, category and place", async () => {
  const popup = await site.visit("/", openAndRead("cards", "CARDS"));

  // CARDS[0] is "America's Next Top Hooker card: Angel (Bronze)".
  assert.equal(popup.open, true);
  assert.equal(popup.title, "Angel");
  assert.equal(popup.category, "America's Next Top Hooker · Bronze");
  assert.equal(popup.description, "No deck.");
  assert.deepEqual(popup.buttons, ["Fechar", "Item obtido"]);
  assert.equal(popup.pressed, "false");
  assert.equal(popup.closeButton, false, "Leaflet's own × gives way to Fechar");
  assert.equal(popup.radius, "0px", "square, as the site's panels");
  assert.ok(popup.gap <= 4, `title and category ${popup.gap}px apart`);
  assert.deepEqual(popup.stored, [], "opening the popup marks nothing");
});

test("every layer's pins open a popup, with the layer as the category", async () => {
  const layers = {
    meditation: ["MEDITATION", "Pontos de meditação"],
    magazines: ["MAGAZINES", "Revistas, livros e quadrinhos"],
    underwater: ["UNDERWATER", "Descobertas subaquáticas"],
    treasures: ["TREASURES", "Tesouros de Kenton"],
    animals: ["ANIMALS", "Animais e pontos de caça"],
    ramps: ["RAMPS", "Rampas de salto"],
    meteorites: ["METEORITES", "Meteoritos"],
    flamingos: ["FLAMINGOS", "Flamingos de cocaína"],
  };

  for (const [id, [list, category]] of Object.entries(layers)) {
    const popup = await site.visit("/", openAndRead(id, list));

    assert.equal(popup.open, true, `${id} opens a popup`);
    assert.equal(popup.category, category);
    assert.deepEqual(popup.buttons, ["Fechar", "Item obtido"]);
  }
});

test("Fechar closes the popup and marks nothing", async () => {
  const closed = await site.visit(
    "/",
    `async ({ wait }) => {
      await (${clickFirstPin})("cards", CARDS);
      document.querySelector('[data-popup="close"]').click();
      await wait(400); // Leaflet fades the popup out before taking it away

      return (${readPopup})();
    }`,
  );

  assert.deepEqual(closed, { open: false, stored: [] });
});

test("Item obtido marks the item as found and closes the popup; it opens again as found", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const press = `async ({ wait }) => {
    await (${clickFirstPin})("cards", CARDS);
    document.querySelector('[data-popup="found"]').click();
    await wait(400); // Leaflet fades the popup out before taking it away

    return {
      ...(${readPopup})(),
      foundPins: document.querySelectorAll(".pin--cards.pin--found").length,
      first: CARDS[0],
    };
  }`;

  const marked = await session.visit("/", press);

  assert.equal(marked.open, false);
  assert.deepEqual(marked.stored, [`cards:${marked.first.lat},${marked.first.lon}`]);
  assert.equal(marked.foundPins, 1);

  const again = await session.visit("/", openAndRead("cards", "CARDS"));

  assert.equal(again.pressed, "true");
  assert.deepEqual(again.buttons, ["Fechar", "Obtido"]);

  // Pressed once more, the item is unmarked.
  assert.deepEqual((await session.visit("/", press)).stored, []);
});

test("a pin's tooltip is 140px wide at most, and a long name wraps", async () => {
  const tooltip = await site.visit("/", async ({ wait }) => {
    // The longest card name, so the tooltip has to wrap.
    const card = CARDS.reduce((long, each) => (each.name.length > long.name.length ? each : long));

    // Zoom first, then move: the cluster group does not lay its pins out again when both change in

    // one jump without animation, as the tests make them.

    map.setZoom(6, { animate: false });

    await new Promise((done) => setTimeout(done, 300));

    map.panTo([card.lat, card.lon], { animate: false });

    await new Promise((done) => setTimeout(done, 300));

    const middle = document.querySelector("#map").getBoundingClientRect();
    const pin = [...document.querySelectorAll(".pin--cards")].find((element) => {
      const box = element.getBoundingClientRect();

      return (
        Math.abs(box.left + box.width / 2 - (middle.left + middle.width / 2)) < 2 &&
        Math.abs(box.top + box.height / 2 - (middle.top + middle.height / 2)) < 2
      );
    });

    pin.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    await wait(100);

    const element = document.querySelector(".leaflet-tooltip.pin-tooltip");
    const box = element.getBoundingClientRect();

    return {
      width: box.width,
      lines: Math.round(box.height / parseFloat(getComputedStyle(element).lineHeight)),
    };
  });

  assert.ok(tooltip.width <= 140, `${tooltip.width}px wide`);
  assert.ok(tooltip.lines > 1, "the long name runs onto more than one line");
});

test("as the popup opens, the map centres pin and popup on the screen", async () => {
  const placed = await site.visit(
    "/",
    `async ({ wait }) => {
      // Headless Chrome does not run the map's glide, so here the map jumps straight to where the
      // glide would end.
      const panTo = map.panTo;

      map.panTo = (place, options) => panTo.call(map, place, { ...options, animate: false });

      await (${clickFirstPin})("cards", CARDS);
      await wait(100);

      const frame = document.querySelector("#map").getBoundingClientRect();
      const popup = document.querySelector(".pin-popup").getBoundingClientRect();
      const pin = [...document.querySelectorAll(".pin--cards")]
        .map((element) => element.getBoundingClientRect())
        .find((box) => Math.abs(box.left + box.width / 2 - (popup.left + popup.width / 2)) < 2);

      return {
        across: popup.left + popup.width / 2 - (frame.left + frame.width / 2),
        // The middle of what is shown, from the popup's top to the pin's middle.
        down: (popup.top + pin.top + pin.height / 2) / 2 - (frame.top + frame.height / 2),
      };
    }`,
  );

  assert.ok(Math.abs(placed.across) <= 2, `across off by ${placed.across}px`);
  assert.ok(Math.abs(placed.down) <= 24, `down off by ${placed.down}px`);
});

test("every pin of every layer carries a description", async () => {
  const pins = await site.visit("/", () =>
    Object.entries({
      CARDS,
      MAGAZINES,
      MEDITATION,
      UNDERWATER,
      TREASURES,
      ANIMALS,
      RAMPS,
      METEORITES,
      FLAMINGOS,
    }).map(([layer, list]) => ({
      layer,
      missing: list.filter((pin) => !pin.description?.trim()).map((pin) => pin.name),
      regions: list.filter((pin) => /^Região: [A-Z][\w ]+\.$/.test(pin.description)).length,
      total: list.length,
    })),
  );

  for (const { layer, missing, regions, total } of pins) {
    assert.deepEqual(missing, [], `${layer}: every pin has a description`);

    // Where a source says where exactly an item lies, the description says so; the rest fall back
    // to the region. Kenton's treasures are all placed; the ramps are placed by no source yet.
    if (layer === "TREASURES") {
      assert.equal(regions, 0, "every treasure says where it lies");
    } else if (layer === "RAMPS") {
      assert.equal(regions, total, "every ramp names its region");
    } else {
      assert.ok(regions < total, `${layer}: ${total - regions} of ${total} say where they lie`);
    }
  }
});
