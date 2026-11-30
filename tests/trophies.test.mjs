// Trophies page: the summary, the rows, and what the browser remembers of them.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

test("a row reads check, trophy, name and grade from left to right", async () => {
  const row = await site.visit("/?page=trophies", () => {
    const button = document.querySelector(".trophy__button");
    const frame = button.getBoundingClientRect();

    const place = (selector) => {
      const box = button.querySelector(selector).getBoundingClientRect();

      return { left: box.left, middle: box.top + box.height / 2 };
    };

    const grade = getComputedStyle(button.querySelector(".trophy__grade"));

    return {
      middle: frame.top + frame.height / 2,
      check: place(".trophy__check"),
      icon: place(".trophy__icon"),
      name: place(".trophy__name"),
      grade: place(".trophy__grade"),
      gradeCase: grade.textTransform,
      gradeWeight: grade.fontWeight,
      tags: document.querySelectorAll(".trophy__tag").length,
    };
  });

  assert.ok(row.check.left < row.icon.left, "the check comes before the trophy");
  assert.ok(row.icon.left < row.name.left, "the trophy comes before the name");
  assert.ok(row.name.left < row.grade.left, "the name comes before the grade");

  // Check, trophy and grade stand halfway up the row, give or take a pixel of rounding.
  for (const part of ["check", "icon", "grade"]) {
    assert.ok(Math.abs(row[part].middle - row.middle) <= 1, `the ${part} is halfway up the row`);
  }

  assert.equal(row.gradeCase, "capitalize");
  assert.equal(row.gradeWeight, "400");
  assert.equal(row.tags, 0, "no row carries a hidden badge");
});

test("a click marks a trophy as earned, and it is still marked on the next visit", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  // Runs in the page: the first trophy that can be marked, and what the summary says.
  const readFirst = () => {
    const button = document.querySelector(".trophy__button:not(:disabled)");
    const bar = document.querySelector(".trophy-summary .progress__track");

    return {
      name: button.querySelector(".trophy__name").textContent,
      pressed: button.getAttribute("aria-pressed"),
      counted: document.querySelector(".trophy-summary__progress span").textContent,
      barNow: bar.getAttribute("aria-valuenow"),
      barMax: bar.getAttribute("aria-valuemax"),
      total: TROPHIES.length,
      stored: JSON.parse(localStorage.getItem("snapmatic:trophies")),
    };
  };

  const fresh = await session.visit("/?page=trophies", readFirst);

  assert.equal(fresh.pressed, "false");
  assert.equal(fresh.counted, "0");
  assert.equal(fresh.barNow, "0");
  assert.equal(fresh.barMax, String(fresh.total));

  const clicked = await session.visit(
    "/?page=trophies",
    `() => {
      document.querySelector(".trophy__button:not(:disabled)").click();

      return (${readFirst})();
    }`,
  );

  assert.equal(clicked.pressed, "true");
  assert.equal(clicked.counted, "1");
  assert.equal(clicked.barNow, "1");
  assert.deepEqual(clicked.stored, [clicked.name]);

  const later = await session.visit("/?page=trophies", readFirst);

  assert.equal(later.pressed, "true");
  assert.equal(later.counted, "1");
});

test("the summary gives each grade its share, behind a trophy in its colour", async () => {
  const grades = await site.visit("/?page=trophies", () =>
    [...document.querySelectorAll(".trophy-summary__grades > span")].map((grade) => ({
      text: grade.textContent,
      icons: grade.querySelectorAll("i.ph-trophy").length,
      total: TROPHIES.filter((trophy) => grade.classList.contains(`trophy--${trophy.grade}`))
        .length,
    })),
  );

  assert.deepEqual(
    grades.map((grade) => grade.text),
    ["Platina", "Ouro", "Prata", "Bronze"].map((name, index) => `0/${grades[index].total} ${name}`),
  );

  for (const grade of grades) {
    assert.equal(grade.icons, 1);
    assert.ok(grade.total > 0);
  }
});

test("the grades of the summary share one row on a phone, even with every trophy earned", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  // Every trophy earned makes the row as long as it gets.
  await session.visit("/", () => {
    const names = TROPHIES.map((trophy) => trophy.name);

    localStorage.setItem("snapmatic:trophies", JSON.stringify(names));
  });

  for (const width of [390, 360]) {
    const tops = await session.visit(
      "/?page=trophies",
      () =>
        [...document.querySelectorAll(".trophy-summary__grades > span")].map(
          (grade) => grade.getBoundingClientRect().top,
        ),
      { width },
    );

    assert.equal(tops.length, 4);
    assert.equal(new Set(tops).size, 1, `one row at ${width}px wide`);
  }
});

test("hidden trophies are masked until shown, and the choice is remembered", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  // Runs in the page: the button, and whether the first hidden trophy shows its own name.
  const readReveal = () => {
    const hidden = TROPHIES.findIndex((trophy) => trophy.hidden);
    const names = document.querySelectorAll(".trophy__name");

    return {
      button: document.querySelector("#trophies-reveal span").textContent,
      named: names[hidden].textContent === TROPHIES[hidden].name,
      stored: localStorage.getItem("snapmatic:reveal"),
    };
  };

  const pressAndRead = `() => {
    document.querySelector("#trophies-reveal").click();

    return (${readReveal})();
  }`;

  assert.deepEqual(await session.visit("/?page=trophies", readReveal), {
    button: "Mostrar ocultos",
    named: false,
    stored: null,
  });

  assert.deepEqual(await session.visit("/?page=trophies", pressAndRead), {
    button: "Esconder ocultos",
    named: true,
    stored: "true",
  });

  // Nothing pressed this time: the page opens the way it was left.
  assert.deepEqual(await session.visit("/?page=trophies", readReveal), {
    button: "Esconder ocultos",
    named: true,
    stored: "true",
  });

  assert.deepEqual(await session.visit("/?page=trophies", pressAndRead), {
    button: "Mostrar ocultos",
    named: false,
    stored: "false",
  });
});
