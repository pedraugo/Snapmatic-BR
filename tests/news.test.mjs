// Notícias: Rockstar's own posts about GTA VI, from assets/news.js, at /news.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { startSite } from "./browser.mjs";

let site;

before(async () => {
  site = await startSite();
});

after(() => site.close());

// Runs in the page: the cards of the news page as they read.
function readNews() {
  return [...document.querySelectorAll("#news-list > li")].map((card) => ({
    kind: card.querySelector(".news__kind")?.textContent,
    date: card.querySelector(".news__date")?.getAttribute("datetime"),
    shownDate: card.querySelector(".news__date")?.textContent,
    title: card.querySelector(".news__title")?.textContent,
    description: card.querySelector(".news__description")?.textContent,
    items: [...card.querySelectorAll(".news__items li")].map((item) => item.textContent),
    itemsShown: card.querySelector(".news__items")
      ? !card.querySelector(".news__items").hidden
      : null,
    link: card.querySelector(".news__link")?.getAttribute("href") ?? null,
    text: card.textContent.trim(),
  }));
}

// Runs in the page: the page opened with these posts in place of the file's.
const withNews = (posts) => `() => {
  NEWS.splice(0, NEWS.length, ...${JSON.stringify(posts)});
  document.querySelector("#news-list").replaceChildren();
  document.querySelector('.navbar__button[data-view="map"]').click();
  document.querySelector('.navbar__button[data-view="news"]').click();

  return (${readNews})();
}`;

test("Notícias sits in the navbar between Compartilhar and Troféus, and opens at /news", async () => {
  const navbar = await site.visit("/news", () => ({
    order: [...document.querySelectorAll(".navbar__button")].map((button) => button.dataset.view),
    icon: document.querySelector('.navbar__button[data-view="news"] i').className,
    current: document.querySelector('.navbar__button[aria-current="page"]').dataset.view,
    shown: !document.querySelector("#news").hidden,
  }));

  assert.deepEqual(navbar.order, ["map", "share", "news", "trophies", "profile"]);
  assert.equal(navbar.icon, "ph ph-newspaper");
  assert.equal(navbar.current, "news");
  assert.equal(navbar.shown, true);
});

test("every post in assets/news.js is complete, and links to Rockstar", async () => {
  const posts = await site.visit("/", () => NEWS);

  for (const post of posts) {
    assert.match(post.date, /^\d{4}-\d{2}-\d{2}$/, `${post.title}: date`);
    assert.ok(["news", "update"].includes(post.kind), `${post.title}: kind`);
    assert.ok(post.title?.trim(), "title");
    assert.ok(post.description?.trim(), `${post.title}: description`);
    assert.ok(Array.isArray(post.items ?? []), `${post.title}: items`);
    assert.match(post.url, /^https:\/\/([a-z0-9-]+\.)*rockstargames\.com\//, `${post.title}: url`);
  }
});

test("posts show newest first, with kind, date, title, summary, points and a link", async () => {
  const cards = await site.visit(
    "/news",
    withNews([
      {
        date: "2026-10-02",
        kind: "news",
        title: "Antiga",
        description: "Resumo antigo.",
        items: [],
        url: "https://www.rockstargames.com/newswire/article/1",
      },
      {
        date: "2026-11-20",
        kind: "update",
        version: "1.04",
        title: "Nova",
        description: "Resumo novo.",
        items: ["Correção A", "Correção B"],
        url: "https://support.rockstargames.com/articles/2",
      },
    ]),
  );

  assert.deepEqual(
    cards.map(({ kind, date, shownDate, title, description, items, itemsShown, link }) => ({
      kind,
      date,
      shownDate,
      title,
      description,
      items,
      itemsShown,
      link,
    })),
    [
      {
        kind: "Atualização 1.04",
        date: "2026-11-20",
        shownDate: "20 de novembro de 2026",
        title: "Nova",
        description: "Resumo novo.",
        items: ["Correção A", "Correção B"],
        itemsShown: true,
        link: "https://support.rockstargames.com/articles/2",
      },
      {
        kind: "Notícia",
        date: "2026-10-02",
        shownDate: "2 de outubro de 2026",
        title: "Antiga",
        description: "Resumo antigo.",
        items: [],
        itemsShown: false,
        link: "https://www.rockstargames.com/newswire/article/1",
      },
    ],
  );
});

test("a post carries no markup, and no link that leads away from Rockstar", async () => {
  const [card] = await site.visit(
    "/news",
    withNews([
      {
        date: "2026-11-20",
        kind: "news",
        title: "<img src=x onerror=alert(1)>",
        description: "<b>texto</b>",
        items: ["<script>x</script>"],
        url: "https://rockstargames.com.evil.example/",
      },
    ]),
  );

  assert.equal(card.title, "<img src=x onerror=alert(1)>", "shown as text");
  assert.equal(card.description, "<b>texto</b>");
  assert.equal(card.link, null);
});

test("with no posts the page says so", async () => {
  const cards = await site.visit("/news", withNews([]));

  assert.deepEqual(
    cards.map((card) => card.text),
    ["Nenhuma notícia por enquanto."],
  );
});
