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
  const gauge = await site.visit("/profile", readGauge);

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

  const gauge = await session.visit("/profile", readGauge);
  const share = (20 / gauge.max) * 100;

  assert.equal(gauge.now, 20);
  assert.equal(gauge.rowsNow, 20);
  assert.equal(gauge.count, `20 / ${gauge.max}`);
  assert.equal(gauge.percent, `${Math.floor(share)}%`);

  // The arc is 100 units long, so the length filled is the percentage.
  assert.equal(gauge.filled, `${share} 100`);
});

test("the footer says who made the site, with a link to their GitHub", async () => {
  const footer = await site.visit("/profile", () => {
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

  assert.deepEqual(await session.visit("/profile", typeName), {
    opened: "",
    stored: "Lucia Caminos",
  });

  const opened = await session.visit(
    "/profile",
    () => document.querySelector("#profile-name").value,
  );

  assert.equal(opened, "Lucia Caminos");
});

// A profile as its link carries it: JSON in base64url.
const encode = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");

// Runs in the page: the profile's own controls and its band for someone else's profile.
function readProfileState() {
  const band = document.querySelector("#shared-profile");

  return {
    title: document.querySelector("#profile-title").textContent,
    bandShown: !band.hidden,
    bandTitle: band.querySelector(".shared-profile__title").textContent,
    who: band.querySelector(".shared-profile__who").textContent,
    ownShown: !document.querySelector("#own-profile").hidden,
    shareShown: !document.querySelector("#profile-share").hidden,
    link: document.querySelector("#profile-link").value,
    copyDisabled: document.querySelector("#profile-copy").disabled,
    sendDisabled: document.querySelector("#profile-send").getAttribute("aria-disabled"),
    send: document.querySelector("#profile-send").getAttribute("href"),
    noteShown: !document.querySelector("#profile-share-note").hidden,
    note: document.querySelector("#profile-share-note").textContent.trim(),
    gauge: document.querySelector(".gauge__count").textContent,
    rows: [...document.querySelectorAll(".progress__count")].map((count) => count.textContent),
    search: location.search,
  };
}

test("the share box at the foot stays off, with a note saying why, until the profile has a name", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const unnamed = await session.visit("/profile", readProfileState);

  assert.equal(unnamed.shareShown, true);
  assert.equal(unnamed.link, "");
  assert.equal(unnamed.copyDisabled, true);
  assert.equal(unnamed.sendDisabled, "true");
  assert.equal(unnamed.send, null);
  assert.equal(unnamed.noteShown, true);
  assert.equal(unnamed.note, "O nome é obrigatório para compartilhar o perfil.");

  const named = await session.visit(
    "/profile",
    `() => {
      const box = document.querySelector("#profile-name");

      box.value = "Lucia";
      box.dispatchEvent(new Event("input", { bubbles: true }));

      return (${readProfileState})();
    }`,
  );

  assert.ok(named.link.includes("?data="));
  assert.equal(named.copyDisabled, false);
  assert.equal(named.sendDisabled, "false");
  assert.ok(named.send.startsWith("https://wa.me/?text="));
  assert.equal(named.noteShown, false);

  // A name of nothing but spaces is no name.
  const spaces = await session.visit(
    "/profile",
    `() => {
      const box = document.querySelector("#profile-name");

      box.value = "   ";
      box.dispatchEvent(new Event("input", { bubbles: true }));

      return (${readProfileState})();
    }`,
  );

  assert.equal(spaces.copyDisabled, true);
});

test("the console chosen is remembered", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  const options = await session.visit("/profile", () => {
    const select = document.querySelector("#profile-console");
    const before = select.value;

    select.value = "xbox";
    select.dispatchEvent(new Event("change", { bubbles: true }));

    return { before, options: [...select.options].map((option) => [option.value, option.text]) };
  });

  assert.equal(options.before, "");
  assert.deepEqual(options.options, [
    ["", "Não informado"],
    ["ps", "PlayStation"],
    ["xbox", "Xbox"],
  ]);
  assert.equal(
    await session.visit("/profile", () => document.querySelector("#profile-console").value),
    "xbox",
  );
});

test("the profile link carries name, console and every count as JSON in ?data=", async (t) => {
  const session = await site.session();

  t.after(() => session.close());

  await session.visit("/", () => {
    localStorage.setItem("snapmatic:name", "Lucia");
    localStorage.setItem("snapmatic:console", "ps");
    localStorage.setItem(
      "snapmatic:trophies",
      JSON.stringify(TROPHIES.slice(0, 3).map((trophy) => trophy.name)),
    );
    localStorage.setItem(
      "snapmatic:found",
      JSON.stringify(CARDS.slice(0, 2).map((card) => `cards:${card.lat},${card.lon}`)),
    );
  });

  const shared = await session.visit("/profile", async ({ wait }) => {
    let copied = null;

    // A clipboard the test can read.
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text) => void (copied = text) },
      configurable: true,
    });

    document.querySelector("#profile-copy").click();
    await wait(50);

    const url = new URL(copied);
    const send = new URL(document.querySelector("#profile-send").href);

    return {
      shown: document.querySelector("#profile-link").value,
      copied,
      path: url.pathname.split("/").pop(), // the site's own folder before it is the test's
      raw: url.searchParams.get("data"),
      label: document.querySelector("#profile-copy").textContent,
      sendTo: send.origin + send.pathname,
      message: send.searchParams.get("text"),
    };
  });

  assert.equal(shared.copied, shared.shown, "Copiar copies the link in the box");
  assert.equal(shared.path, "profile");
  assert.match(shared.raw, /^[A-Za-z0-9_-]+$/, "?data= is base64url, with nothing to escape");

  const data = JSON.parse(Buffer.from(shared.raw, "base64url").toString("utf8"));

  assert.equal(shared.label, "Copiado");
  assert.equal(shared.sendTo, "https://wa.me/");
  assert.equal(
    shared.message,
    `Veja o progresso de Lucia em GTA VI no Snapmatic\n\n${shared.shown}`,
  );
  assert.deepEqual(data, {
    name: "Lucia",
    console: "ps",
    cards: 2,
    meditation: 0,
    magazines: 0,
    underwater: 0,
    treasures: 0,
    animals: 0,
    ramps: 0,
    meteorites: 0,
    flamingos: 0,
    trophies: 3,
  });
});

test("a profile link shows that person's profile, plainly marked as theirs", async () => {
  const data = encode({ name: "Jason", console: "xbox", cards: 120, ramps: 7, trophies: 12 });
  const shared = await site.visit(`/profile?data=${data}`, readProfileState);

  assert.equal(shared.title, "Perfil de Jason");
  assert.equal(shared.bandShown, true);
  assert.equal(shared.bandTitle, "Perfil compartilhado");
  assert.equal(shared.who, "Você está vendo o progresso de Jason (Xbox), não o seu.");
  assert.equal(shared.ownShown, false, "the visitor's own name and console are put away");
  assert.equal(shared.shareShown, false, "and so is the share box");
  assert.ok(shared.rows.includes("120 / 487"), "the cards row shows Jason's count");
  assert.ok(
    shared.rows.some((row) => row.startsWith("12 / ")),
    "and the trophies row too",
  );
  assert.ok(shared.gauge.startsWith("139 / "), "the gauge adds them up");
});

test("a profile link cannot claim more than the game holds, or carry markup", async () => {
  const data = encode({ name: "<b>Jason</b>", console: "nintendo", cards: 99999, ramps: -5 });
  const shared = await site.visit(`/profile?data=${data}`, () => ({
    who: document.querySelector(".shared-profile__who").innerHTML,
    rows: [...document.querySelectorAll(".progress__count")].map((count) => count.textContent),
  }));

  assert.equal(shared.who, "Você está vendo o progresso de &lt;b&gt;Jason&lt;/b&gt;, não o seu.");
  assert.ok(shared.rows.includes("487 / 487"), "cards stop at all there are");
  assert.ok(shared.rows.includes("0 / 130"), "ramps do not go below none");
});

test("a profile link that cannot be read says so, and shows the visitor's own", async () => {
  const broken = await site.visit("/profile?data=%7Bnot-json", readProfileState);

  assert.equal(broken.bandShown, true);
  assert.equal(broken.bandTitle, "Link de perfil inválido");
  assert.equal(broken.ownShown, true);
  assert.equal(broken.title, "Perfil");
});

test("Ver meu perfil and the navbar lead from someone else's profile back to the visitor's own", async () => {
  const data = encode({ name: "Jason", cards: 5 });

  for (const press of ["#shared-profile-back", '.navbar__button[data-view="profile"]']) {
    const own = await site.visit(
      `/profile?data=${data}`,
      `async ({ wait }) => {
        document.querySelector('${press}').click();

        const after = (${readProfileState})();

        history.back();
        await wait(500);

        return { after, back: (${readProfileState})() };
      }`,
    );

    assert.equal(own.after.bandShown, false, `${press}: the band is gone`);
    assert.equal(own.after.ownShown, true);
    assert.equal(own.after.search, "", "the address no longer carries the profile");
    assert.equal(own.back.title, "Perfil de Jason", "a step back returns to Jason's");
  }
});

test("a name with accents survives the link, and the first links, plain JSON, still open", async () => {
  const accented = await site.visit(
    `/profile?data=${encode({ name: "Lúcia Caminhos", cards: 3 })}`,
    () => document.querySelector("#profile-title").textContent,
  );

  assert.equal(accented, "Perfil de Lúcia Caminhos");

  const older = await site.visit(
    `/profile?data=${encodeURIComponent(JSON.stringify({ name: "Jason", cards: 3 }))}`,
    () => document.querySelector("#profile-title").textContent,
  );

  assert.equal(older, "Perfil de Jason");
});
