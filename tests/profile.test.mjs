// Profile page: the name, the gauge of the whole game, and the rows under it.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

// Runs in the page: what the gauge says, and what the rows under it add up to.
function readGauge() {
  const gauge = document.querySelector("#profile-gauge");

  // Each row's count reads "found / all".
  const counts = [...document.querySelectorAll(".progress__count")].map((count) =>
    count.textContent.split(" / ").map(Number),
  );

  return {
    now: Number(gauge.getAttribute("aria-valuenow")),
    max: Number(gauge.getAttribute("aria-valuemax")),
    filled: gauge.querySelector(".gauge__value").getAttribute("stroke-dasharray"),
    percent: gauge.querySelector(".gauge__percent").textContent,
    count: gauge.querySelector(".gauge__count").textContent,
    rowsNow: counts.reduce((sum, [found]) => sum + found, 0),
    rowsMax: counts.reduce((sum, [, all]) => sum + all, 0),
    totalRows: document.querySelectorAll(".progress--total").length,
  };
}

test("the gauge starts empty and stands for every layer and the trophies together", async () => {
  const gauge = await site.visit("/?page=profile", readGauge);

  assert.equal(gauge.now, 0);
  assert.equal(gauge.percent, "0%");
  assert.equal(gauge.filled, "0 100");
  assert.ok(gauge.max > 0);
  assert.equal(gauge.max, gauge.rowsMax, "the gauge's total is the rows' totals added up");
  assert.equal(gauge.count, `0 / ${gauge.max}`);
  assert.equal(gauge.totalRows, 0, "the total is the gauge alone, not a row as well");
});

test("the gauge fills with what has been earned", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  await session.visit("/", () => {
    const names = TROPHIES.slice(0, 20).map((trophy) => trophy.name);

    localStorage.setItem("snapmatic:trophies", JSON.stringify(names));
  });

  const gauge = await session.visit("/?page=profile", readGauge);
  const share = (20 / gauge.max) * 100;

  assert.equal(gauge.now, 20);
  assert.equal(gauge.rowsNow, 20);
  assert.equal(gauge.count, `20 / ${gauge.max}`);
  assert.equal(gauge.percent, `${Math.floor(share)}%`);

  // The arc is 100 units long, so the length filled is the percentage.
  assert.equal(gauge.filled, `${share} 100`);
});

test("the footer says who made the site, with a link to their GitHub", async () => {
  const footer = await site.visit("/?page=profile", () => {
    const element = document.querySelector("#profile .page__footer");
    const link = element.querySelector("a");

    return {
      text: element.textContent.replace(/\s+/g, " ").trim(),
      linked: link.textContent,
      href: link.href,
      last: element === document.querySelector("#profile .page__panel").lastElementChild,
    };
  });

  assert.deepEqual(footer, {
    text: "Desenvolvido por Pedraugo",
    linked: "Pedraugo",
    href: "https://github.com/pedraugo",
    last: true,
  });
});

test("the name typed in is remembered", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  // Runs in the page: what the box holds as the page opens, then what it holds once typed in.
  const typeName = () => {
    const box = document.querySelector("#profile-name");
    const opened = box.value;

    box.value = "Lucia Caminos";
    box.dispatchEvent(new Event("input", { bubbles: true }));

    return { opened, stored: localStorage.getItem("snapmatic:name") };
  };

  assert.deepEqual(await session.visit("/?page=profile", typeName), {
    opened: "",
    stored: "Lucia Caminos",
  });

  const opened = await session.visit(
    "/?page=profile",
    () => document.querySelector("#profile-name").value,
  );

  assert.equal(opened, "Lucia Caminos");
});
