// Opens the site in headless Chrome for the tests. There is nothing to install: Node and Google
// Chrome or Chromium are enough (set CHROME to its path if it is not found), plus a connection
// the first time, for the libraries and fonts the page itself loads.
//
// The site is served straight from the repository, laid out as scripts/build.sh lays it out in
// dist/: src/ is the root and public/ sits inside it. A test hands over a function, which runs
// inside the page once it has loaded, and gets back what the function returns:
//
//   const site = await startSite();
//   const title = await site.visit("/profile", () => document.title);
//   await site.close();
//
// The function is sent to the page as text, so it sees the page and nothing of the test file
// around it. It is given { wait }, to let the page catch up: await wait(200).
//
// Every visit is a fresh page load. Visits made through one session share a browser profile, so
// what the page saved in localStorage on one visit is there on the next:
//
//   const session = await site.session();
//   await session.visit("/", () => localStorage.setItem("snapmatic:name", "Lucia"));
//   const name = await session.visit("/", () => localStorage.getItem("snapmatic:name"));
//   await session.close();
//
// A visit can ask for a narrow screen, { width: 360 }. Chrome's window does not go that narrow,
// so the page then opens in a frame of that width, which is all its layout can tell.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

// The same places scripts/og.py looks in.
const CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
];

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".xml": "application/xml",
};

// The page's libraries and fonts come from other sites. A run loads the page a hundred times
// over, each time in a browser with nothing kept, and now and then one of those requests stalls:
// a test then fails for no fault of the site. So each file is fetched once, kept in the system's
// temporary folder, and served to the page from here. The files are the same byte for byte,
// which the integrity attributes in index.html go on checking. To fetch them afresh, delete the
// folder.
const MIRRORED = ["unpkg.com", "fonts.googleapis.com", "fonts.gstatic.com"];
const MIRROR_FOLDER = join(tmpdir(), "snapmatic-test-mirror");
const MIRROR_TRIES = 3;

// Google Fonts picks the font format by the browser that asks: this asks as a current Chrome.
const MIRROR_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/130.0.0.0 Safari/537.36";

const mirroring = new Map(); // the fetch of each address under way or done, by address

// Addresses on the mirrored sites, turned into addresses on this server.
function toMirror(text) {
  return MIRRORED.reduce(
    (result, host) => result.replaceAll(`https://${host}/`, `/__mirror/${host}/`),
    text,
  );
}

async function fetchMirrored(address) {
  const file = join(MIRROR_FOLDER, createHash("sha256").update(address).digest("hex"));

  try {
    return { type: await readFile(`${file}.type`, "utf8"), body: await readFile(file) };
  } catch {
    // Not kept yet: fetched below.
  }

  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(address, {
        headers: { "User-Agent": MIRROR_AGENT },
        signal: AbortSignal.timeout(20000),
      });

      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }

      const type = response.headers.get("content-type") || "application/octet-stream";
      const body = Buffer.from(await response.arrayBuffer());

      // Written under another name and then renamed, so no other test file reads half of it.
      await mkdir(MIRROR_FOLDER, { recursive: true });
      await writeFile(`${file}.${process.pid}.tmp`, body);
      await rename(`${file}.${process.pid}.tmp`, file);
      await writeFile(`${file}.type`, type);

      return { type, body };
    } catch (error) {
      if (attempt === MIRROR_TRIES) {
        throw new Error(`tests: could not fetch ${address}: ${error.message}`);
      }
    }
  }
}

function mirrored(address) {
  if (!mirroring.has(address)) {
    mirroring.set(address, fetchMirrored(address));
  }

  return mirroring.get(address);
}

const WINDOW = [1280, 800];
const FRAME_HEIGHT = 800;

// How long the page's own clock may run before Chrome reads the page, in milliseconds. Chrome
// fast-forwards through it, so a test that waits costs no real time.
const TIME_BUDGET = 10000;

// How long, in real time, Chrome is given to answer before it is taken to have hung.
const CHROME_TIMEOUT = 30000;

function findChrome() {
  for (const candidate of [process.env.CHROME, ...CHROME_CANDIDATES]) {
    if (!candidate) {
      continue;
    }

    // A bare name is looked up in PATH, as a shell would.
    const paths = candidate.includes(sep)
      ? [candidate]
      : (process.env.PATH || "").split(delimiter).map((folder) => join(folder, candidate));
    const found = paths.find((path) => existsSync(path));

    if (found) {
      return found;
    }
  }

  throw new Error("tests: Chrome or Chromium not found, set CHROME to its path");
}

// Never called here: its text is sent to the page, where it runs the test's function and leaves
// the answer in an element that Chrome's dump of the page will show. Inside a frame the answer
// goes to the page around it instead, which is the one Chrome dumps.
async function reportBack(run) {
  const helpers = { wait: (ms) => new Promise((done) => setTimeout(done, ms)) };
  let report;

  try {
    // Text is measured in the page's own fonts, not in the ones standing in while they load.
    await document.fonts.ready;
    report = { value: await run(helpers) };
  } catch (error) {
    report = { error: String(error?.stack || error) };
  }

  // "<" goes out as an escape, so nothing in the answer can close the element holding it.
  const json = JSON.stringify(report).replace(/</g, "\\u003c");

  if (window.parent !== window) {
    window.parent.postMessage(json, "*");
    return;
  }

  const holder = document.createElement("script");

  holder.type = "application/json";
  holder.id = "test-report";
  holder.textContent = json;
  document.body.append(holder);
}

// The page around a framed visit: it holds the frame and keeps the answer the frame sends up.
function framePage(source, width) {
  const address = source.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

  return `<!doctype html>
<meta charset="utf-8" />
<body style="margin: 0">
  <iframe src="${address}" width="${width}" height="${FRAME_HEIGHT}" style="border: 0"></iframe>
  <script>
    addEventListener("message", (event) => {
      const holder = document.createElement("script");

      holder.type = "application/json";
      holder.id = "test-report";
      holder.textContent = event.data;
      document.body.append(holder);
    });
  </script>
</body>`;
}

function dumpPage(chrome, profile, url) {
  const flags = [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    // Headless Chrome does not move CSS animations along, and a pin caught mid-swell throws the
    // cluster's layout off. The site leaves them out for visitors who ask for less motion, so the
    // tests ask for that too.
    "--force-prefers-reduced-motion",
    `--user-data-dir=${profile}`,
    `--window-size=${WINDOW.join(",")}`,
    `--virtual-time-budget=${TIME_BUDGET}`,
    "--dump-dom",
    url,
  ];

  // On a CI runner Chrome's sandbox often cannot start, and Chrome then refuses to open. The
  // runner is thrown away after the job and the only page opened is the site's own.
  if (process.env.CI) {
    flags.unshift("--no-sandbox");
  }

  const launch = () =>
    new Promise((done, fail) => {
      execFile(
        chrome,
        flags,
        { maxBuffer: 64 * 1024 * 1024, timeout: CHROME_TIMEOUT },
        (error, stdout) => {
          if (error) {
            fail(error);
          } else {
            done(stdout);
          }
        },
      );
    });

  // Now and then headless Chrome hangs and never answers, whatever the page; a visit takes a second
  // or two otherwise. A Chrome killed for hanging is given one more go before the test fails.
  return launch().catch((error) => {
    if (!error.killed) {
      throw error;
    }

    return launch();
  });
}

export async function startSite() {
  const chrome = findChrome();
  const scripts = new Map(); // the script of each visit, by the number in its address
  const profiles = new Set();

  // Addresses:
  //   /__run/7/...        the site, with the script of visit 7 added to its page
  //   /__frame/7/360/...  a page holding /__run/7/... in a frame 360 pixels wide
  //   /__mirror/unpkg.com/...  the file at https://unpkg.com/..., kept here
  // Everything else is a file of the site: public/ from the repository's public/, the rest from src/.
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    let path = decodeURIComponent(url.pathname);
    let visit = null;

    const send = (status, type, body) => {
      response.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
      response.end(body);
    };

    const frame = path.match(/^\/__frame\/(\d+)\/(\d+)\/(.*)$/);

    if (frame) {
      send(200, TYPES[".html"], framePage(`/__run/${frame[1]}/${frame[3]}${url.search}`, frame[2]));
      return;
    }

    const mirror = url.pathname.match(/^\/__mirror\/([^/]+)(\/.*)$/);

    if (mirror) {
      if (!MIRRORED.includes(mirror[1])) {
        send(403, TYPES[".txt"], "Forbidden");
        return;
      }

      try {
        const { type, body } = await mirrored(`https://${mirror[1]}${mirror[2]}${url.search}`);

        // The stylesheet Google Fonts hands out names its font files by their full address.
        send(200, type, mirror[1] === "fonts.googleapis.com" ? toMirror(body.toString()) : body);
      } catch (error) {
        console.error(error.message);
        send(502, TYPES[".txt"], "Bad gateway");
      }

      return;
    }

    const run = path.match(/^\/__run\/(\d+)(\/.*)$/);

    if (run) {
      visit = run[1];
      path = run[2];
    }

    if (visit && path === "/__test.js") {
      send(200, TYPES[".js"], scripts.get(visit) || "");
      return;
    }

    // The views' own pages. Published, scripts/pages.mjs writes each as a copy of index.html with its
    // own link preview, and GitHub Pages serves share.html at /share. The app is the same in all of
    // them, so here index.html stands in for each.
    if (path === "/" || /^\/(share|news|trophies|profile)(\.html)?$/.test(path)) {
      path = "/index.html";
    }

    const folder = path.startsWith("/public/") ? ROOT : join(ROOT, "src");
    const file = resolve(join(folder, path));

    // Nothing outside the site is served, whatever the address says.
    if (!file.startsWith(folder + sep)) {
      send(403, TYPES[".txt"], "Forbidden");
      return;
    }

    try {
      let body = await readFile(file);

      if (path === "/index.html") {
        // In the repository the page reaches public/ one level up: published, and here, it is
        // beside the page. scripts/build.sh makes the same change.
        body = toMirror(body.toString().replaceAll("../public/", "public/"));

        if (visit) {
          body = body.replace("</body>", '<script src="__test.js"></script>\n  </body>');
        }
      }

      send(200, TYPES[extname(file)] || "application/octet-stream", body);
    } catch {
      // As GitHub Pages does: an address with no file of its own gets src/404.html, if it names no
      // file type. A missing script or picture gets a plain 404.
      if (!extname(path)) {
        send(404, TYPES[".html"], await readFile(join(ROOT, "src", "404.html")));
      } else {
        send(404, TYPES[".txt"], "Not found");
      }
    }
  });

  await new Promise((done) => server.listen(0, "127.0.0.1", done));

  const origin = `http://127.0.0.1:${server.address().port}`;

  // Chrome can still be letting go of the profile when a visit returns, hence the retries.
  const removeProfile = (profile) =>
    rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

  async function session() {
    const profile = await mkdtemp(join(tmpdir(), "snapmatic-test-"));

    profiles.add(profile);

    return {
      // address is the page's own, as "/" or "/trophies?ref=x". run is the function for the page.
      async visit(address, run, { width } = {}) {
        const id = String(scripts.size + 1);

        scripts.set(id, `addEventListener("load", () => (${reportBack})(${run}));`);

        const base = width ? `/__frame/${id}/${width}` : `/__run/${id}`;
        const dump = await dumpPage(chrome, profile, origin + base + address);
        const holder = dump.match(/<script[^>]*id="test-report"[^>]*>([\s\S]*?)<\/script>/);

        if (!holder) {
          throw new Error(`tests: ${address} did not report back within the page's time budget`);
        }

        const report = JSON.parse(holder[1]);

        if (report.error) {
          throw new Error(`tests: the function failed in the page at ${address}\n${report.error}`);
        }

        return report.value;
      },

      async close() {
        profiles.delete(profile);
        await removeProfile(profile);
      },
    };
  }

  return {
    session,

    // A single visit with a profile of its own, for a test that needs nothing remembered.
    async visit(address, run, options) {
      const one = await session();

      try {
        return await one.visit(address, run, options);
      } finally {
        await one.close();
      }
    },

    async close() {
      await Promise.all([...profiles].map(removeProfile));
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}
