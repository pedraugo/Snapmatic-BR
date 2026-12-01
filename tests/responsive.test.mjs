// Responsiveness: the layout at a phone's, a tablet's and a computer's width. Each view is opened
// in a frame of that width and measured: nothing may run off the side, and each part takes the
// shape its width calls for. style.css switches at 768px, so the tablet is the first width past it.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { startSite } from "./browser.mjs";

const DEVICES = [
  { name: "mobile", width: 375, wide: false },
  { name: "tablet", width: 820, wide: true },
  { name: "computer", width: 1440, wide: true },
];

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

// Runs in the page: whether anything is wider than the screen, and where the navbar sits.
function readFrame() {
  const navbar = document.querySelector(".navbar").getBoundingClientRect();
  const offenders = [...document.querySelectorAll("body *")]
    .filter((element) => {
      // Left out: the map's own panes, which reach past the screen as the map is dragged, what is
      // hidden, and the title kept for screen readers, which is placed off screen on purpose.
      if (
        element.closest("#map .leaflet-pane, [hidden], .visually-hidden") ||
        !element.getClientRects().length
      ) {
        return false;
      }

      const box = element.getBoundingClientRect();

      // Hidden on purpose: a tooltip waiting off screen, or text cut short with an ellipsis.
      return box.width > 0 && (box.right > innerWidth + 0.5 || box.left < -0.5);
    })
    .map((element) => element.className || element.tagName);

  return {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth,
    innerHeight,
    navbar: { top: navbar.top, bottom: navbar.bottom, width: navbar.width },
    offenders: [...new Set(offenders)],
  };
}

// Tooltips are drawn beside their button even while unseen: they do not count as running off.
function noOffenders(frame) {
  return frame.offenders.filter((name) => !String(name).includes("leaflet-tooltip"));
}

for (const device of DEVICES) {
  describe(`${device.name}, ${device.width}px wide`, () => {
    const visit = (address, run) => site.visit(address, run, { width: device.width });

    for (const page of ["map", "share", "news", "trophies", "profile"]) {
      test(`${page}: nothing runs off the side, and the navbar sits at the bottom`, async () => {
        const address = page === "map" ? "/" : `/${page}`;
        const frame = await visit(address, readFrame);

        assert.equal(frame.innerWidth, device.width);
        assert.ok(frame.scrollWidth <= device.width, "no sideways scroll");
        assert.deepEqual(noOffenders(frame), [], "every part within the screen");
        assert.equal(frame.navbar.width, device.width, "the navbar spans the screen");
        assert.ok(
          Math.abs(frame.navbar.bottom - frame.innerHeight) <= 1,
          "the navbar at the bottom",
        );
      });
    }

    test("toolbar: cells and icons sized for the width, within the screen", async () => {
      const toolbar = await visit("/", () => {
        const cell = document.querySelector(".toolbar__button").getBoundingClientRect();
        const bar = document.querySelector(".toolbar").getBoundingClientRect();
        const navbar = document.querySelector(".navbar").getBoundingClientRect();

        return {
          width: cell.width,
          height: cell.height,
          icon: getComputedStyle(document.querySelector(".toolbar__button")).fontSize,
          bottom: bar.bottom,
          navbarTop: navbar.top,
        };
      });

      assert.deepEqual(
        { width: toolbar.width, height: toolbar.height, icon: toolbar.icon },
        device.wide
          ? { width: 56, height: 52, icon: "24px" }
          : { width: 48, height: 44, icon: "20px" },
      );
      assert.ok(toolbar.bottom <= toolbar.navbarTop, "the toolbar stays clear of the navbar");
    });

    test("navbar: labels show on a computer or tablet, and only the icons on a phone", async () => {
      const labels = await visit("/", () =>
        [...document.querySelectorAll(".navbar__button")].map((button) => {
          const label = button.querySelector(".navbar__label");

          return {
            name: label.textContent,
            seen: label.getBoundingClientRect().width > 1,
            icon: button.querySelector("i").getBoundingClientRect().width > 0,
          };
        }),
      );

      assert.deepEqual(
        labels.map((label) => label.name),
        ["Mapa", "Compartilhar", "Notícias", "Troféus", "Perfil"],
        "every cell keeps its name for screen readers",
      );

      for (const label of labels) {
        assert.equal(
          label.seen,
          device.wide,
          `${label.name}: label ${device.wide ? "shown" : "hidden"}`,
        );
        assert.equal(label.icon, true);
      }
    });

    test("navbar: cells share the strip on a phone, and gather in the middle past it", async () => {
      const cells = await visit("/", () =>
        [...document.querySelectorAll(".navbar__button")].map((button) => {
          const box = button.getBoundingClientRect();

          return { left: box.left, width: box.width };
        }),
      );

      assert.equal(cells.length, 5);

      if (device.wide) {
        for (const cell of cells) {
          assert.equal(cell.width, 128);
        }

        const last = cells.at(-1);
        const middle = (cells[0].left + last.left + last.width) / 2;

        assert.ok(Math.abs(middle - device.width / 2) <= 1, "the cells are in the middle");
      } else {
        const width = cells.reduce((sum, cell) => sum + cell.width, 0);

        assert.ok(Math.abs(width - device.width) <= 1, "the cells fill the strip");
      }
    });

    for (const page of ["trophies", "profile"]) {
      test(`${page}: flat on a phone, a framed panel of 840px at most past it`, async () => {
        const panel = await visit(`/${page}`, () => {
          const element = document.querySelector(".page:not([hidden]) .page__panel");
          const box = element.getBoundingClientRect();

          return {
            left: box.left,
            width: box.width,
            border: getComputedStyle(element).borderTopWidth,
          };
        });

        if (device.wide) {
          const width = Math.min(840, device.width - 32);

          assert.equal(panel.width, width);
          assert.ok(Math.abs(panel.left - (device.width - width) / 2) <= 1, "in the middle");
          assert.equal(panel.border, "2px");
        } else {
          assert.equal(panel.left, 0);
          assert.equal(panel.width, device.width);
          assert.equal(panel.border, "0px");
        }
      });
    }

    test("trophies: the grades of the summary share one row", async () => {
      const tops = await visit("/trophies", () =>
        [...document.querySelectorAll(".trophy-summary__grades > span")].map(
          (grade) => grade.getBoundingClientRect().top,
        ),
      );

      assert.equal(tops.length, 4);
      assert.equal(new Set(tops).size, 1);
    });

    test("share: the bar is within the screen, 560px wide at most, with both buttons in it", async () => {
      const share = await visit("/share", () => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        const bar = box(".share");

        return {
          left: bar.left,
          right: bar.right,
          width: bar.width,
          height: box(".share__bar").height,
          title: document.querySelector(".share__title").textContent,
          titleAbove: box(".share__title").bottom <= box(".share__bar").top,
          copyRight: box("#share-copy").right,
          sendRight: box("#share-send").right,
        };
      });

      assert.ok(share.left >= 16 && share.right <= device.width - 16, "a 16px gutter each side");
      assert.ok(share.width <= 560);
      assert.equal(share.height, device.wide ? 52 : 44);
      assert.equal(share.title, "Compartilhe sua localização");
      assert.equal(share.titleAbove, true, "the title sits over the bar");
      assert.ok(share.copyRight <= share.right && share.sendRight <= share.right);
    });

    test("pin popup: opens within the map, clear of the toolbar", async () => {
      const popup = await visit("/", async ({ wait }) => {
        const card = CARDS[0];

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

        // Headless Chrome does not run the map's glide: the map jumps to where it would end.
        const panTo = map.panTo;

        map.panTo = (place, options) => panTo.call(map, place, { ...options, animate: false });
        pin.click();
        await wait(100);

        const box = document.querySelector(".pin-popup").getBoundingClientRect();
        const map_ = document.querySelector("#map").getBoundingClientRect();
        const toolbar = document.querySelector(".toolbar").getBoundingClientRect();

        return {
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
          mapBottom: map_.bottom,
          toolbarRight: toolbar.right,
        };
      });

      assert.ok(popup.right <= device.width, "within the screen on the right");
      assert.ok(popup.top >= 0 && popup.bottom <= popup.mapBottom, "within the map's height");
      assert.ok(popup.left >= popup.toolbarRight, "clear of the toolbar");
    });
  });
}
