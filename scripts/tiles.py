#!/usr/bin/env python3
"""Converts the PNG tiles under src/tiles/ to JPG, the only format the map asks for.

Every PNG at any depth inside a zoom folder (src/tiles/*/**) gets a JPG of the same name
beside it. A tile whose JPG is already newer than its PNG is skipped, so the script can be
run again after adding or redrawing tiles.

  python3 scripts/tiles.py                # converts, keeps the PNGs
  python3 scripts/tiles.py --delete       # removes each PNG once its JPG is in place
  python3 scripts/tiles.py --quality 90   # 0 to 100, 85 when not given
  python3 scripts/tiles.py --force        # converts again the tiles already up to date
  python3 scripts/tiles.py other/tiles    # tiles kept in another folder

Needs only the standard library and sips, the image tool that comes with macOS. JPG has no
transparency: sips paints transparent pixels white.
"""

import argparse
import os
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

PROGRESS_STEP = 1000  # tiles between two progress lines


def find_pngs(folder):
    """The PNGs inside each zoom folder, at any depth. Files loose in `folder` itself are left out."""
    pngs = []

    for zoom in sorted(folder.iterdir()):
        if not zoom.is_dir():
            continue

        for directory, _, names in os.walk(zoom):
            pngs += [Path(directory, name) for name in names if name.lower().endswith(".png")]

    return sorted(pngs)


def is_up_to_date(png):
    jpg = png.with_suffix(".jpg")

    return jpg.is_file() and jpg.stat().st_mtime >= png.stat().st_mtime


def convert(png, quality):
    """Writes the JPG beside the PNG. Returns what went wrong, or None when nothing did."""
    jpg = png.with_suffix(".jpg")

    # Written under another name and renamed when whole: a run cut short never leaves half a
    # tile behind looking newer than its PNG.
    draft = png.with_name(f".{png.stem}.draft.jpg")

    result = subprocess.run(
        ["sips", "-s", "format", "jpeg", "-s", "formatOptions", str(quality), str(png), "--out", str(draft)],
        capture_output=True,
        text=True,
    )

    if result.returncode != 0 or not draft.is_file() or draft.stat().st_size == 0:
        draft.unlink(missing_ok=True)
        lines = (result.stderr or result.stdout).strip().splitlines()

        return lines[0] if lines else f"sips exited with status {result.returncode}"

    os.replace(draft, jpg)

    return None


def main():
    parser = argparse.ArgumentParser(description="Converts the PNG tiles under src/tiles/ to JPG.")
    parser.add_argument("folder", nargs="?", type=Path, default=ROOT / "src" / "tiles")
    parser.add_argument("--quality", type=int, default=85, help="JPG quality, 0 to 100 (default 85)")
    parser.add_argument("--delete", action="store_true", help="remove each PNG once its JPG is in place")
    parser.add_argument("--force", action="store_true", help="convert again the tiles already up to date")
    args = parser.parse_args()

    if not 0 <= args.quality <= 100:
        parser.error("--quality goes from 0 to 100")

    if not args.folder.is_dir():
        parser.error(f"{args.folder} is not a folder")

    if not shutil.which("sips"):
        sys.exit("tiles: sips not found, this script needs macOS")

    pngs = find_pngs(args.folder)
    todo = [png for png in pngs if args.force or not is_up_to_date(png)]
    waiting = set(todo)
    done = [png for png in pngs if png not in waiting]
    failures = []

    print(f"tiles: {len(pngs)} PNGs in {args.folder}, {len(todo)} to convert")

    # The work happens in the sips processes, so plain threads are enough to use every core.
    executor = ThreadPoolExecutor(max_workers=os.cpu_count())

    try:
        errors = executor.map(lambda png: convert(png, args.quality), todo)

        for count, (png, error) in enumerate(zip(todo, errors), start=1):
            if error:
                failures.append((png, error))
            else:
                done.append(png)

            if count % PROGRESS_STEP == 0:
                print(f"tiles: {count} / {len(todo)}")
    except KeyboardInterrupt:
        # Tiles not started are dropped, the ones in flight clean up after themselves.
        executor.shutdown(cancel_futures=True)
        sys.exit("\ntiles: stopped, run again to carry on")

    executor.shutdown()

    # A PNG goes only when its JPG is in place, whether from this run or an earlier one.
    if args.delete:
        for png in done:
            png.unlink()

    for png, error in failures:
        print(f"tiles: {png}: {error}", file=sys.stderr)

    converted = len(todo) - len(failures)
    removed = f", {len(done)} PNGs removed" if args.delete else ""

    print(
        f"tiles: {converted} converted, {len(pngs) - len(todo)} already up to date, "
        f"{len(failures)} failed{removed}"
    )

    if failures:
        sys.exit(1)


if __name__ == "__main__":
    main()
