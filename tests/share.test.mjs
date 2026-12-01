// Compartilhar: a pin stands in the middle of the map, and the address names the place under it
// as /share?lat=&lon=&zoom=, with &name= when the profile has a name. A bar across the top
// holds that link, a button that copies it and one that sends it by WhatsApp.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

// Runs in the page: what the address says, where the map is, where the pin stands, and the bar.
function readShare() {
  const { lat, lng } = map.getCenter();
  const pin = document.querySelector(".share-pin");
  const frame = document.querySelector("#map").getBoundingClientRect();
  const box = pin.getBoundingClientRect();
  const send = document.querySelector("#share-send").href;

  // An address read as its parameters, with the view its path names as "page": /share?lat=1 reads
  // { page: "share", lat: "1" }, and the map's own address, with no view in its path, has no page.
  // A ?page= left in the address shows up as stray.
  const read = (address) => {
    const url = new URL(address, location.href);
    const view = url.pathname.slice(url.pathname.lastIndexOf("/") + 1).replace(/\.html$/, "");
    const params = Object.fromEntries(url.searchParams);

    return params.page ? { stray: params.page } : { ...(view ? { page: view } : {}), ...params };
  };

  return {
    address: read(location.href),
    center: { lat, lon: lng },
    zoom: map.getZoom(),
    current: document.querySelector('.navbar__button[aria-current="page"]').dataset.view,
    pinShown: !pin.hidden,
    pinFilter: getComputedStyle(pin).filter,
    // How far the pin is from the middle of the map: across, measured at the pin's own middle, and
    // down, measured at its tip, which is 94% of the way down its box.
    pinAcross: box.left + box.width / 2 - (frame.left + frame.width / 2),
    pinDown: box.top + box.height * 0.94 - (frame.top + frame.height / 2),
    barShown: !document.querySelector(".share").hidden,
    // The bar's link, as an address and as its parameters.
    link: document.querySelector("#share-link").value,
    linkParams: read(document.querySelector("#share-link").value),
    here: location.origin + location.pathname,
    // Where the send button leads, and the message it carries.
    sendTo: send.split("?")[0],
    message: send ? new URL(send).searchParams.get("text") : null,
  };
}

// The same reading, taken after a press on a navbar button.
const pressAndRead = (view) => `() => {
  document.querySelector('.navbar__button[data-view="${view}"]').click();

  return (${readShare})();
}`;

// Leaflet sets the map down on whole pixels, so its middle is a place to within a pixel. At a
// zoom, one pixel spans this much of the map's coordinates.
const pixel = (zoom) => 1 / 2 ** zoom;

function assertNames(params, share, what) {
  assert.equal(params.page, "share");
  assert.equal(params.zoom, String(share.zoom));

  for (const [param, side] of [
    ["lat", "lat"],
    ["lon", "lon"],
  ]) {
    assert.match(
      params[param],
      /^-?\d+(\.\d{1,3})?$/,
      `${what}: ${param} has three decimals at most`,
    );
    assert.ok(
      Math.abs(Number(params[param]) - share.center[side]) <= pixel(share.zoom),
      `${what}: ${param} is the middle of the map`,
    );
  }
}

test("the pin stands in the middle of the map on Compartilhar, and nowhere else", async () => {
  const onMap = await site.visit("/", readShare);

  assert.equal(onMap.pinShown, false);

  const onShare = await site.visit("/", pressAndRead("share"));

  assert.equal(onShare.pinShown, true);
  assert.ok(Math.abs(onShare.pinAcross) <= 1, "the pin is in the middle, left to right");
  assert.ok(Math.abs(onShare.pinDown) <= 1, "the pin's tip is in the middle, top to bottom");
  assert.match(onShare.pinFilter, /rgb\(255, 255, 255\)/, "the pin has a white border");

  const onTrophies = await site.visit("/share", pressAndRead("trophies"));

  assert.equal(onTrophies.pinShown, false);
});

test("on Compartilhar the address names the middle of the map and its zoom", async () => {
  const share = await site.visit("/", pressAndRead("share"));

  assert.deepEqual(Object.keys(share.address), ["page", "lat", "lon", "zoom"]);
  assertNames(share.address, share, "the address");
});

test("a link to Compartilhar that names no place is completed with the one on screen", async () => {
  const share = await site.visit("/share", readShare);

  assert.deepEqual(Object.keys(share.address), ["page", "lat", "lon", "zoom"]);
  assertNames(share.address, share, "the address");
});

test("the address follows the map as it moves, without adding to the history", async () => {
  const moved = await site.visit(
    "/",
    `() => {
      document.querySelector('.navbar__button[data-view="share"]').click();

      const before = history.length;

      map.setView([-300.1234, 200.5678], 4.5, { animate: false });

      return { ...(${readShare})(), added: history.length - before };
    }`,
  );

  // lat and lon are cut to the three decimals the pins are written in.
  assert.deepEqual(moved.address, { page: "share", lat: "-300.123", lon: "200.568", zoom: "4.5" });
  assert.equal(moved.added, 0);
});

test("the profile's name goes in the address, and only when there is one", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  await session.visit("/", () => localStorage.setItem("snapmatic:name", "Lucia Caminos"));

  const named = await session.visit("/", pressAndRead("share"));

  assert.equal(named.address.name, "Lucia Caminos");

  // A name of nothing but spaces is no name.
  await session.visit("/", () => localStorage.setItem("snapmatic:name", "   "));

  const unnamed = await session.visit("/", pressAndRead("share"));

  assert.equal("name" in unnamed.address, false);
});

test("a link that names a place opens the map there, and is left as it came", async () => {
  const link = { page: "share", lat: "-300", lon: "200", zoom: "4", name: "Jason" };
  const share = await site.visit("/share?lat=-300&lon=200&zoom=4&name=Jason", readShare);

  assert.equal(share.current, "share");
  assert.equal(share.pinShown, true);
  assert.equal(share.zoom, 4);
  assert.ok(Math.abs(share.center.lat - -300) <= pixel(4), "the map is at the latitude named");
  assert.ok(Math.abs(share.center.lon - 200) <= pixel(4), "the map is at the longitude named");
  assert.deepEqual(share.address, link, "the name it came with is still in the address");
});

test("a link that names a place off the map opens as if it named none", async () => {
  const share = await site.visit("/share?lat=99999&lon=99999&zoom=4", readShare);

  assert.equal(share.current, "share");
  assertNames(share.address, share, "the address");
});

test("leaving Compartilhar takes the place out of the address", async () => {
  const link = "/share?lat=-300&lon=200&zoom=4&name=Jason";

  assert.deepEqual((await site.visit(link, pressAndRead("trophies"))).address, {
    page: "trophies",
  });

  assert.deepEqual((await site.visit(link, pressAndRead("map"))).address, {});
});

test("back on Compartilhar returns the map to the place that entry names", async () => {
  const back = await site.visit(
    "/",
    `async ({ wait }) => {
      const press = (view) =>
        document.querySelector('.navbar__button[data-view="' + view + '"]').click();

      press("share");
      map.setView([-300, 200], 4, { animate: false });

      // On the map again, somewhere else: the address does not follow the map there.
      press("trophies");
      press("map");
      map.setView([-500, 400], 6, { animate: false });

      history.back();
      await wait(500);
      history.back();
      await wait(500);

      return (${readShare})();
    }`,
  );

  assert.equal(back.current, "share");
  assert.equal(back.zoom, 4);
  assert.ok(Math.abs(back.center.lat - -300) <= pixel(4));
  assert.ok(Math.abs(back.center.lon - 200) <= pixel(4));
  assert.deepEqual(back.address, { page: "share", lat: "-300", lon: "200", zoom: "4" });
});

test("the share bar is on Compartilhar alone, and its link is the address", async () => {
  assert.equal((await site.visit("/", readShare)).barShown, false);
  assert.equal((await site.visit("/trophies", readShare)).barShown, false);

  const share = await site.visit("/", pressAndRead("share"));

  assert.equal(share.barShown, true);
  const { page, ...params } = share.address;

  assert.equal(page, "share");
  assert.equal(share.link, `${share.here}?${new URLSearchParams(params)}`);
});

test("the bar's link leaves behind what else the address carries", async () => {
  const share = await site.visit("/?ref=x", pressAndRead("share"));

  assert.equal(share.address.ref, "x");
  assert.deepEqual(Object.keys(share.linkParams), ["page", "lat", "lon", "zoom"]);
});

test("the bar's link follows the map as it moves", async () => {
  const moved = await site.visit(
    "/",
    `() => {
      document.querySelector('.navbar__button[data-view="share"]').click();
      map.setView([-300, 200], 4, { animate: false });

      return (${readShare})();
    }`,
  );

  assert.deepEqual(moved.linkParams, { page: "share", lat: "-300", lon: "200", zoom: "4" });
});

test("the send button opens WhatsApp with the link, under a line that names no one", async () => {
  const share = await site.visit("/", pressAndRead("share"));

  assert.equal(share.sendTo, "https://wa.me/");
  assert.equal(share.message, `Estou compartilhando essa localização com você\n\n${share.link}`);
});

test("with a name on the profile, the message and the link carry it", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  await session.visit("/", () => localStorage.setItem("snapmatic:name", "Lucia Caminos"));

  const share = await session.visit("/", pressAndRead("share"));

  assert.equal(share.linkParams.name, "Lucia Caminos");
  assert.equal(
    share.message,
    `O Lucia Caminos está compartilhando essa localização com você\n\n${share.link}`,
  );
});

test("a link opened from someone else is handed on in the visitor's own name", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const link = "/share?lat=-300&lon=200&zoom=4&name=Jason";

  // No name on this profile: the place is handed on as it was written, and Jason's name is not.
  const unnamed = await session.visit(link, readShare);

  assert.deepEqual(unnamed.linkParams, { page: "share", lat: "-300", lon: "200", zoom: "4" });
  assert.match(unnamed.message, /^Estou compartilhando essa localização com você\n\n/);

  await session.visit("/", () => localStorage.setItem("snapmatic:name", "Lucia"));

  const named = await session.visit(link, readShare);

  assert.deepEqual(named.linkParams, {
    page: "share",
    lat: "-300",
    lon: "200",
    zoom: "4",
    name: "Lucia",
  });
  assert.match(named.message, /^O Lucia está compartilhando essa localização com você\n\n/);
});

test("Copiar puts the link on the clipboard and says so for a moment", async () => {
  const copy = await site.visit("/share?lat=-300&lon=200&zoom=4", async ({ wait }) => {
    const button = document.querySelector("#share-copy");
    let copied = null;

    // The page's clipboard is stood in for, so the test reads what was written to it.
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text) => void (copied = text) },
      configurable: true,
    });

    const before = button.textContent;

    button.click();
    await wait(50);

    const after = button.textContent;

    await wait(2500);

    return {
      before,
      after,
      later: button.textContent,
      copied,
      link: document.querySelector("#share-link").value,
    };
  });

  assert.equal(copy.before, "Copiar");
  assert.equal(copy.after, "Copiado");
  assert.equal(copy.later, "Copiar");
  assert.equal(copy.copied, copy.link);
});

test("where there is no clipboard, Copiar selects the link to be copied by hand", async () => {
  const copy = await site.visit("/share?lat=-300&lon=200&zoom=4", async ({ wait }) => {
    const button = document.querySelector("#share-copy");
    const link = document.querySelector("#share-link");

    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });

    button.click();
    await wait(50);

    return {
      label: button.textContent,
      selected: link.value.slice(link.selectionStart, link.selectionEnd),
      link: link.value,
    };
  });

  assert.equal(copy.label, "Copiar");
  assert.equal(copy.selected, copy.link);
});

test("an older link with ?page=share opens Compartilhar there and moves to /share, as it came", async () => {
  const share = await site.visit("/?page=share&lat=-300&lon=200&zoom=4&name=Jason", readShare);

  assert.equal(share.current, "share");
  assert.equal(share.zoom, 4);
  assert.deepEqual(share.address, {
    page: "share",
    lat: "-300",
    lon: "200",
    zoom: "4",
    name: "Jason",
  });
});

// The address under the bar: the landmark of assets/map.js under the pin, its street and district.
function readAddress() {
  const line = document.querySelector("#share-address");

  return {
    shown: !line.hidden && line.getBoundingClientRect().height > 0,
    text: document.querySelector("#share-address-text").textContent,
    credit: line.querySelector(".share__credit")?.href,
  };
}

// Moves the map to a place, on Compartilhar, and reads the address line there.
const addressAt = (place) => `() => {
  document.querySelector('.navbar__button[data-view="share"]').click();
  const place = ${place};
  map.setView([place.lat, place.lon], 6, { animate: false });

  return (${readAddress})();
}`;

test("on a landmark the bar names it, its street and its district, and credits gtadb.org", async () => {
  const address = await site.visit(
    "/",
    addressAt(`PLACES.find((place) => place.name === "Dominion Hotel")`),
  );

  assert.equal(address.shown, true);
  assert.equal(address.text, "Dominion Hotel, Shore Dr, Ocean Beach, Vice Beach");
  assert.equal(address.credit, "https://map.gtadb.org/");
});

test("away from any landmark with a name the bar names the district alone", async () => {
  const address = await site.visit(
    "/",
    addressAt(`PLACES.find(
      (place) =>
        !place.name &&
        !place.street &&
        place.area &&
        PLACES.every(
          (other) =>
            !(other.name || other.street) ||
            (other.lat - place.lat) ** 2 + (other.lon - place.lon) ** 2 > 16,
        ),
    )`),
  );

  assert.equal(address.shown, true);
  assert.ok(address.text && !address.text.includes("undefined"), address.text);
});

test("out at sea, far from every landmark, the bar has no address line", async () => {
  const address = await site.visit("/", addressAt(`({ lat: -680, lon: 520 })`));

  assert.equal(address.shown, false);
});

test("the address follows the pin as the map moves, and leaves with Compartilhar", async () => {
  const address = await site.visit(
    "/",
    `() => {
      document.querySelector('.navbar__button[data-view="share"]').click();
      map.setView([-680, 520], 6, { animate: false });
      const before = (${readAddress})();
      const hotel = PLACES.find((place) => place.name === "Dominion Hotel");
      map.setView([hotel.lat, hotel.lon], 6, { animate: false });
      const after = (${readAddress})();
      document.querySelector('.navbar__button[data-view="map"]').click();

      return { before, after, barShown: !document.querySelector(".share").hidden };
    }`,
  );

  assert.equal(address.before.shown, false);
  assert.equal(address.after.shown, true);
  assert.equal(address.barShown, false);
});
