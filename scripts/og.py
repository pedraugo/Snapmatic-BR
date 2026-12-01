#!/usr/bin/env python3
"""Draws the 1200 x 630 share cards behind the Open Graph and Twitter Card tags, one per page.

The card is a page of plain HTML and CSS written here: the map tiles around VIEW, the pins of
every layer over them, and the logo and texts over a shade in the theme's background colour.
Headless Chrome photographs it, so the colours are written exactly as in public/style.css.

A share card cannot follow the visitor's theme, so one is chosen when it is drawn:

  python3 scripts/og.py                  # the map's card, dark theme, into public/og.jpg
  python3 scripts/og.py --page trophies  # Troféus beside the logo, into public/og-trophies.jpg
  python3 scripts/og.py --theme light
  python3 scripts/og.py --output card.jpg

The pages, their sentences and their files are in scripts/pages.json.

Needs only the standard library, plus Google Chrome or Chromium (set CHROME to its path if it
is not found) and a connection, for the icon font the site itself loads.
"""

import argparse
import html
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from string import Template

ROOT = Path(__file__).resolve().parent.parent

WIDTH = 1200
HEIGHT = 630

# What the card shows of the map: its centre and zoom, in the map's Leaflet coordinates.
VIEW_LAT = -376
VIEW_LON = 305
VIEW_ZOOM = 3

TILE_SIZE = 256
MAX_TILE_ZOOM = 7  # the deepest zoom with tiles on disk
PIN_SIZE = 28

# The colours of each theme, the same as in public/style.css.
THEMES = {
    "light": {
        "background": "oklch(98.4% 0.003 247.858)",
        "foreground": "#fff",
        "text": "oklch(27.9% 0.041 260.031)",
    },
    "dark": {
        "background": "#000",
        "foreground": "oklch(20.8% 0.042 265.755)",
        "text": "#fff",
    },
}

# The pages of the site, each with its own card: the sentence of its description tags, the name
# shown beside the logo (none on the map's), and the file the card goes to in public/. The same
# file feeds scripts/pages.mjs, which writes those tags.
PAGES = json.loads((ROOT / "scripts" / "pages.json").read_text(encoding="utf-8"))

# Each pin layer: its file in src/assets/, its Phosphor icon and its name in the legend.
LAYERS = {
    "cards": ("ph-cards", "Cartas"),
    "meditation": ("ph-barbell", "Meditação"),
    "magazines": ("ph-book-bookmark", "Revistas"),
    "underwater": ("ph-treasure-chest", "Subaquáticas"),
}

# The same icon font, at the same version, as src/index.html.
ICONS = "https://unpkg.com/@phosphor-icons/web@2.1.2/src/fill"

CHROME_CANDIDATES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
]

PAGE = Template(
    """<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>Snapmatic</title>
    <!-- Preloaded so the page only counts as loaded once the icons can be drawn. -->
    <link rel="preload" as="font" type="font/woff2" href="$icons/Phosphor-Fill.woff2" crossorigin />
    <link rel="stylesheet" href="$icons/style.css" />
    <style>
      :root {
        --ui-background: $background;
        --ui-foreground: $foreground;
        --ui-text: $text;
        --ui-text-dim: color-mix(in oklch, var(--ui-text) 72%, transparent);
        --ui-font: "Helvetica Neue", Helvetica, Arial, sans-serif;

        /* Sunset gradient, and the pins as the light theme of public/style.css draws them, deep tones
           with white ink, whichever theme the card is drawn in. */
        --accent-stops:
          oklch(49.1% 0.27 292.581), oklch(66.7% 0.295 322.15), oklch(71.8% 0.202 349.761),
          oklch(82.8% 0.189 84.429);
        --pin-cards: #d6337a;
        --pin-meditation: #6f4fc4;
        --pin-magazines: #c75a12;
        --pin-underwater: #1f8a4f;
      }

      html,
      body {
        width: ${width}px;
        height: ${height}px;
        margin: 0;
        overflow: hidden;
      }

      body {
        position: relative;
        background: #2f90b0; /* the open ocean of the tiles, where the map ends */
        color: var(--ui-text);
        font-family: var(--ui-font);
        -webkit-font-smoothing: antialiased;
      }

      body > * {
        position: absolute;
      }

      .map img {
        position: absolute;
        display: block;
      }

      .pin {
        display: grid;
        place-items: center;
        box-sizing: border-box;
        width: ${pin}px;
        height: ${pin}px;
        border: 2px solid #fff;
        border-radius: 5px;
        background: var(--pin);
        box-shadow: 0 2px 5px rgba(0, 0, 0, 0.45);
        color: #fff;
        font-size: 15px;
      }

      .map .pin {
        position: absolute;
      }

      .pin--cards {
        --pin: var(--pin-cards);
      }

      .pin--meditation {
        --pin: var(--pin-meditation);
      }

      .pin--magazines {
        --pin: var(--pin-magazines);
      }

      .pin--underwater {
        --pin: var(--pin-underwater);
      }

      /* The text side: the background colour, thinning out to show the map on the right. */
      .shade {
        inset: 0;
        background: linear-gradient(
          90deg,
          color-mix(in oklch, var(--ui-background) 94%, transparent) 0%,
          color-mix(in oklch, var(--ui-background) 90%, transparent) 36%,
          transparent 68%
        );
      }

      .strip {
        top: 0;
        right: 0;
        left: 0;
        height: 8px;
        background: linear-gradient(90deg, var(--accent-stops));
      }

      .logo {
        top: 72px;
        left: 72px;
        width: 160px;
        height: 160px;
      }

      .title,
      .description,
      .legend,
      .url {
        left: 72px;
        margin: 0;
        line-height: 1;
        white-space: nowrap;
      }

      .page {
        top: 128px;
        left: 268px;
        margin: 0;
        font-size: 44px;
        font-weight: 700;
        line-height: 1;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }

      .title {
        top: 264px;
        margin-left: -2px; /* the S has side bearing: this lines its edge up with the logo */
        font-size: 82px;
        font-weight: 700;
        letter-spacing: 0.015em;
      }

      /* Two lines of about the same length, about as wide as the title. */
      .description {
        top: 364px;
        width: 560px;
        color: var(--ui-text-dim);
        font-size: 24px;
        font-weight: 500;
        line-height: 1.32;
        white-space: normal;
        text-wrap: balance;
      }

      .legend {
        top: 468px;
        display: flex;
        gap: 22px;
        padding: 0;
        list-style: none;
        font-size: 14px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .legend li {
        display: flex;
        align-items: center;
        gap: 9px;
      }

      .legend .grade {
        font-size: 26px;
      }

      /* The share card's pin, as Compartilhar draws it over the map: the sunset gradient with a white
         border, its tip on the point shared. */
      .share-pin {
        background: linear-gradient(180deg, var(--accent-stops));
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
        filter: drop-shadow(3px 0 0 #fff) drop-shadow(-3px 0 0 #fff) drop-shadow(0 3px 0 #fff)
          drop-shadow(0 -3px 0 #fff) drop-shadow(0 6px 10px rgba(0, 0, 0, 0.55));
      }

      body > .share-pin {
        left: 900px;
        top: 315px;
        font-size: 120px;
        line-height: 1;
        transform: translate(-50%, -94%);
      }

      /* The profile card's gauge, as the profile page draws it: half a ring filled in the sunset
         gradient as far as the percentage, straight over the map. */
      .gauge {
        left: 900px;
        top: 315px;
        display: grid;
        justify-items: center;
        gap: 12px;
        transform: translate(-50%, -50%);
      }

      .gauge svg {
        grid-area: 1 / 1;
        width: 320px;
        fill: none;
        stroke-width: 22;
        filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.6));
      }

      .gauge__percent,
      .gauge__label {
        text-shadow: 0 2px 12px rgba(0, 0, 0, 0.8);
      }

      .gauge__percent {
        grid-area: 1 / 1;
        align-self: end;
        font-size: 64px;
        font-weight: 700;
        line-height: 1;
      }

      .gauge__label {
        font-size: 18px;
        font-weight: 700;
        line-height: 1;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .legend .share-pin {
        font-size: 28px;
        filter: drop-shadow(1.5px 0 0 #fff) drop-shadow(-1.5px 0 0 #fff) drop-shadow(0 1.5px 0 #fff)
          drop-shadow(0 -1.5px 0 #fff);
      }

      .url {
        top: 565px;
        color: var(--ui-text-dim);
        font-size: 19px;
        font-weight: 700;
        letter-spacing: 0.12em;
        text-transform: uppercase;
      }
    </style>
  </head>
  <body>
    <div class="map">
      $tiles
      $pins
    </div>
    <div class="shade"></div>
    $marker
    <div class="strip"></div>
    <img class="logo" src="$logo" alt="" />
    $page
    <p class="title">SNAPMATIC</p>
    <p class="description">$description</p>
    <ul class="legend">
      $legend
    </ul>
    <p class="url">snapmatic.com.br</p>
  </body>
</html>
"""
)


def project(lat, lon):
    """Where a map position falls on the card, in pixels from its top left corner.

    Leaflet's CRS.Simple: one unit is one pixel at zoom 0, and latitude grows upwards.
    """
    scale = 2**VIEW_ZOOM
    x = (lon - VIEW_LON) * scale + WIDTH / 2
    y = (VIEW_LAT - lat) * scale + HEIGHT / 2
    return x, y


def tiles_html():
    """One <img> for each tile on disk that touches the card."""
    zoom = min(math.ceil(VIEW_ZOOM), MAX_TILE_ZOOM)
    size = TILE_SIZE * 2 ** (VIEW_ZOOM - zoom)  # tiles of a deeper zoom are drawn smaller

    # The card's top left corner, in pixels of the whole map at VIEW_ZOOM.
    left = VIEW_LON * 2**VIEW_ZOOM - WIDTH / 2
    top = -VIEW_LAT * 2**VIEW_ZOOM - HEIGHT / 2

    images = []

    for x in range(math.floor(left / size), math.floor((left + WIDTH) / size) + 1):
        for y in range(math.floor(top / size), math.floor((top + HEIGHT) / size) + 1):
            tile = ROOT / "src" / "tiles" / str(zoom) / str(x) / f"{y}.jpg"

            # Outside the map there are no tiles: the ocean background shows there.
            if tile.is_file():
                images.append(
                    f'<img src="{tile.as_uri()}" alt="" style="left: {x * size - left:g}px; '
                    f'top: {y * size - top:g}px; width: {size:g}px; height: {size:g}px" />'
                )

    if not images:
        sys.exit("og: no tiles found for this view, check VIEW_* and src/tiles/")

    return "\n      ".join(images)


def read_pins(layer):
    """The pins of a layer. Its file is JavaScript, but each pin is a JSON object on its own line."""
    source = (ROOT / "src" / "assets" / f"{layer}.js").read_text(encoding="utf-8")

    return [json.loads(line) for line in re.findall(r"^\s*(\{.*\}),?\s*$", source, re.MULTILINE)]


def pin_html(layer, style=""):
    icon, _ = LAYERS[layer]

    return f'<span class="pin pin--{layer}"{style}><i class="ph-fill {icon}"></i></span>'


def pins_html():
    """The pins that touch the card, the lower ones drawn over the upper ones as Leaflet does."""
    pins = []

    for layer in LAYERS:
        for pin in read_pins(layer):
            x, y = project(pin["lat"], pin["lon"])

            if -PIN_SIZE < x < WIDTH + PIN_SIZE and -PIN_SIZE < y < HEIGHT + PIN_SIZE:
                pins.append((y, x, layer))

    return "\n      ".join(
        pin_html(layer, f' style="left: {x - PIN_SIZE / 2:.1f}px; top: {y - PIN_SIZE / 2:.1f}px"')
        for y, x, layer in sorted(pins)
    )


def legend_html():
    return "\n      ".join(f"<li>{pin_html(layer)}{label}</li>" for layer, (_, label) in LAYERS.items())


# The share card's pin, and its legend.
SHARE_PIN = '<i class="ph-fill ph-map-pin share-pin"></i>'
SHARE_LEGEND = f"<li>{SHARE_PIN}Localização compartilhada</li>"

# The profile card's gauge, filled to an example share of the whole game. Its arc is 100 units
# long, so the length filled is the percentage itself, as on the profile page.
GAUGE_PERCENT = 66
GAUGE = f"""<div class="gauge">
      <svg viewBox="0 0 200 100">
        <defs>
          <linearGradient id="gauge-gradient" gradientUnits="userSpaceOnUse" x1="0" x2="200">
            <stop offset="0" stop-color="oklch(49.1% 0.27 292.581)" />
            <stop offset="0.333" stop-color="oklch(66.7% 0.295 322.15)" />
            <stop offset="0.667" stop-color="oklch(71.8% 0.202 349.761)" />
            <stop offset="1" stop-color="oklch(82.8% 0.189 84.429)" />
          </linearGradient>
        </defs>
        <path d="M 11 100 A 89 89 0 0 1 189 100" style="stroke: rgba(255, 255, 255, 0.28)" />
        <path d="M 11 100 A 89 89 0 0 1 189 100" pathLength="100" stroke="url(#gauge-gradient)"
          stroke-dasharray="{GAUGE_PERCENT} 100" />
      </svg>
      <span class="gauge__percent">{GAUGE_PERCENT}%</span>
      <span class="gauge__label">Progresso total</span>
    </div>"""

# The map as the site's dark theme draws it, for the profile card: the tone curve of the
# #map-dark filter in src/index.html, then more saturation, over the ocean colour that filter makes
# of #2f90b0. Keep it in step with --map-filter and --map-ocean in public/style.css.
DARK_MAP = """<svg width="0" height="0" style="position: absolute">
      <filter id="map-dark" color-interpolation-filters="sRGB">
        <feComponentTransfer>
          <feFuncR type="table" tableValues="0 .02 .06 .11 .16 .21 .27 .42 .66 .78" />
          <feFuncG type="table" tableValues="0 .02 .06 .11 .16 .21 .27 .42 .66 .78" />
          <feFuncB type="table" tableValues="0 .02 .06 .11 .16 .21 .27 .42 .66 .78" />
        </feComponentTransfer>
      </filter>
    </svg>
    <style>
      body { background: #003b5c; }
      .map { filter: url(#map-dark) saturate(1.5); }
    </style>"""

# The trophy grades from the rarest down, with their names and colours as in public/style.css.
GRADES = {
    "platinum": ("Platina", "#7c9cc0"),
    "gold": ("Ouro", "#d4a017"),
    "silver": ("Prata", "#939ba6"),
    "bronze": ("Bronze", "#b56b3a"),
}


def grades_html():
    """The legend of the trophies' card: a trophy in each grade's colour, with how many there are."""
    trophies = (ROOT / "src" / "assets" / "trophies.js").read_text(encoding="utf-8")
    counts = {grade: len(re.findall(rf'"grade": "{grade}"', trophies)) for grade in GRADES}

    return "\n      ".join(
        f'<li><i class="ph-fill ph-trophy grade" style="color: {colour}"></i>{counts[grade]} {label}</li>'
        for grade, (label, colour) in GRADES.items()
    )


def find_chrome():
    for candidate in [os.environ.get("CHROME"), *CHROME_CANDIDATES]:
        path = shutil.which(candidate) if candidate else None

        if path:
            return path

    sys.exit("og: Chrome or Chromium not found, set CHROME to its path")


def main():
    parser = argparse.ArgumentParser(description="Draws a page's share card, public/og.jpg and the like.")
    parser.add_argument("--page", choices=list(PAGES), default="map")
    parser.add_argument("--theme", choices=sorted(THEMES), default="dark")
    parser.add_argument("--output", type=Path, help="defaults to the page's image in public/")
    args = parser.parse_args()
    page_info = PAGES[args.page]
    args.output = args.output or ROOT / "public" / page_info["image"]
    label = "" if args.page == "map" else f'<p class="page">{html.escape(page_info["label"])}</p>'

    # Chrome picks the image format from the extension, and a share card should stay light.
    if args.output.suffix.lower() not in (".jpg", ".jpeg"):
        parser.error("--output must end in .jpg")

    chrome = find_chrome()
    page = PAGE.substitute(
        THEMES[args.theme],
        width=WIDTH,
        height=HEIGHT,
        pin=PIN_SIZE,
        icons=ICONS,
        logo=(ROOT / "public" / "logo.png").as_uri(),
        # "GTA VI" is kept on one line.
        description=html.escape(page_info["description"].rstrip(".")).replace("GTA VI", "GTA&nbsp;VI"),
        page=label,
        tiles=tiles_html(),
        # Only the map's card shows the items' pins and their legend. The trophies' shows the grades;
        # the share card, the one pin of a shared point; the profile's, a gauge of the whole game.
        pins=pins_html() if args.page == "map" else "",
        legend={"map": legend_html(), "trophies": grades_html(), "share": SHARE_LEGEND}.get(args.page, ""),
        marker={"share": SHARE_PIN, "profile": DARK_MAP + GAUGE}.get(args.page, ""),
    )

    with tempfile.TemporaryDirectory() as directory:
        directory = Path(directory)
        page_file = directory / "og.html"
        shot = directory / "og.jpg"

        page_file.write_text(page, encoding="utf-8")

        subprocess.run(
            [
                chrome,
                "--headless=new",
                "--hide-scrollbars",
                "--force-device-scale-factor=1",
                f"--window-size={WIDTH},{HEIGHT}",
                # Its own empty profile, so a Chrome that is already open is left alone.
                f"--user-data-dir={directory / 'profile'}",
                # Keeps the shutter closed until the icon font has surely been drawn.
                "--virtual-time-budget=5000",
                f"--screenshot={shot}",
                page_file.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=120,
        )

        # The card in place is replaced only by a picture that is really there and really a JPEG.
        if not shot.is_file() or shot.read_bytes()[:2] != b"\xff\xd8":
            sys.exit("og: Chrome wrote no JPEG, it may be too old to pick the format by extension")

        shutil.copyfile(shot, args.output)

    print(f"og: {args.theme} card ready in {args.output}")


if __name__ == "__main__":
    main()
