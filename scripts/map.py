#!/usr/bin/env python3
"""Writes src/assets/map.js, the places of Leonida whose address Compartilhar shows for its pin.

The places are the GTA VI landmarks of gtadb.org, map/data/6/landmarks.json in its repository
(https://github.com/rolux/gtadb.org), shared under CC BY 4.0. gtadb asks that its data be taken
from the repository and not from its live site, so the file is read from GitHub, or from a clone:

  python3 scripts/map.py                               # from GitHub
  python3 scripts/map.py --source ../gtadb.org         # from a clone of the repository

Each landmark has an in-game address, "Name, Street, District, City" with the parts it lacks left
out and "?" for a name not known yet, and a position in the game's own coordinates, in metres.
Here each becomes { name, street, area, lat, lon } in this map's Leaflet coordinates. A landmark
with no name keeps its street and its area: the pin can still say where it is.

The game's metres become the map's coordinates by a scale and an offset fitted by hand, landmarks
drawn over the tiles until bridges, piers and runways lined up, from Port Gellhorn to Key Lento.
They land within about a unit of the map, some 30 metres. Keep it in step with the tiles if the
map image ever changes.

Needs only the standard library, and a connection unless --source is given.
"""

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

SOURCE = "https://raw.githubusercontent.com/rolux/gtadb.org/main/map/data/6/landmarks.json"
USER_AGENT = "snapmatic-map/1.0 (+https://snapmatic.com.br)"

# Game metres to map units: lon = SCALE * x + OFFSET_LON, lat = SCALE * y + OFFSET_LAT.
SCALE = 0.031279
OFFSET_LON = 374.644
OFFSET_LAT = -374.7

# The map's own extent, in its Leaflet coordinates: MAP_WIDTH and MAP_HEIGHT of public/script.js
# at zoom 7. A landmark outside it is in the open sea, past the edge of the tiles.
MAP_LON = (0, 68000 / 2**7)
MAP_LAT = (-88000 / 2**7, 0)

# The part of an address that is a street: a type of street at its end, or a numbered route.
STREET = re.compile(r"\s(Ave|Blvd|Cir|Ct|Cswy|Dr|Hwy|Ln|Pkwy|Pl|Rd|St|Ter|Trl|Way)$|^(Historic )?Route \d+$")


def read_landmarks(source):
    if source:
        path = Path(source)
        path = path / "map" / "data" / "6" / "landmarks.json" if path.is_dir() else path
        return json.loads(path.read_text(encoding="utf-8"))

    request = urllib.request.Request(SOURCE, headers={"User-Agent": USER_AGENT})

    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)
    except (OSError, ValueError) as error:
        sys.exit(f"map: could not read {SOURCE}: {error}")


def place(address, x, y):
    """A landmark as a place of the map, or None when it says nothing the regions do not."""
    parts = [part.strip() for part in address.split(",")]
    name = parts.pop(0).strip('"')

    # A name still unknown ("?", "? (S)"), or only guessed ("Vice Tower?"), is left out.
    if not name or "?" in name:
        name = None

    street = parts.pop(0) if parts and STREET.search(parts[0]) else None
    area = ", ".join(parts) or None

    if not (name or street or area):
        return None

    lon = round(SCALE * x + OFFSET_LON, 3)
    lat = round(SCALE * y + OFFSET_LAT, 3)

    if not (MAP_LON[0] <= lon <= MAP_LON[1] and MAP_LAT[0] <= lat <= MAP_LAT[1]):
        return None

    entry = {"name": name, "street": street, "area": area, "lat": lat, "lon": lon}

    return {key: value for key, value in entry.items() if value is not None}


def main():
    parser = argparse.ArgumentParser(description="Writes src/assets/map.js from gtadb.org's landmarks.")
    parser.add_argument("--source", help="a clone of gtadb.org, or its landmarks.json")
    parser.add_argument("--output", type=Path, default=ROOT / "src" / "assets" / "map.js")
    args = parser.parse_args()

    landmarks = read_landmarks(args.source)
    places = []

    # Each landmark is [address, position, ...]; those with no position yet are left out.
    for data in landmarks.values():
        if data[1] and (entry := place(data[0], *data[1])):
            places.append(entry)

    # North to south, then west to east: the file changes little when gtadb adds a landmark.
    places.sort(key=lambda entry: (-entry["lat"], entry["lon"]))

    lines = ",\n".join(f"  {json.dumps(entry, ensure_ascii=False)}" for entry in places)
    args.output.write_text(
        "// Places of Leonida, for the address Compartilhar shows under its bar: the GTA VI landmarks\n"
        "// of gtadb.org, GTA VI Landmarks Data (CC BY 4.0), https://map.gtadb.org. Written by\n"
        "// scripts/map.py, which turns their in-game positions into this map's Leaflet coordinates;\n"
        "// do not edit by hand. `name` is left out where gtadb does not know it yet, and `street`\n"
        "// where the address names none. `area` is the district, city or county, smallest first.\n"
        f"const PLACES = [\n{lines}\n];\n",
        encoding="utf-8",
    )

    named = sum("name" in entry for entry in places)
    streets = sum("street" in entry for entry in places)
    print(f"map: {len(places)} places ({named} named, {streets} on a street) in {args.output}")


if __name__ == "__main__":
    main()
