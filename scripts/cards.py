#!/usr/bin/env python3
"""Converts the JPG pictures of the cards in src/cards/ to compressed WebP.

Every JPG in the folder gets a WebP of the same name beside it, and src/assets/cards.js, which
names each card's picture in `image`, is pointed at the WebP. A picture whose WebP is already
newer than its JPG is skipped, so the script can be run again after adding pictures.

  python3 scripts/cards.py                # converts, keeps the JPGs
  python3 scripts/cards.py --delete       # removes each JPG once its WebP is in place
  python3 scripts/cards.py --quality 70   # 0 to 100, 80 when not given
  python3 scripts/cards.py --force        # converts again the pictures already up to date
  python3 scripts/cards.py other/cards    # pictures kept in another folder; cards.js is left alone

Needs only the standard library and cwebp, Google's WebP encoder: brew install webp.
"""

import argparse
import os
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CARDS_FOLDER = ROOT / "src" / "cards"
CARDS_DATA = ROOT / "src" / "assets" / "cards.js"


def find_jpgs(folder):
    return sorted(path for path in folder.iterdir() if path.suffix.lower() in (".jpg", ".jpeg"))


def is_up_to_date(jpg):
    webp = jpg.with_suffix(".webp")

    return webp.is_file() and webp.stat().st_mtime >= jpg.stat().st_mtime


def convert(jpg, quality):
    """Writes the WebP beside the JPG. Returns what went wrong, or None when nothing did."""
    webp = jpg.with_suffix(".webp")

    # Written under another name and renamed when whole: a run cut short never leaves half a
    # picture behind looking newer than its JPG.
    draft = jpg.with_name(f".{jpg.stem}.draft.webp")

    # -m 6 is the slowest and smallest of cwebp's methods, which costs nothing on files this
    # small; -sharp_yuv keeps the edges of the cards' lettering and frames from smearing.
    result = subprocess.run(
        ["cwebp", "-quiet", "-q", str(quality), "-m", "6", "-sharp_yuv", str(jpg), "-o", str(draft)],
        capture_output=True,
        text=True,
    )

    if result.returncode != 0 or not draft.is_file() or draft.stat().st_size == 0:
        draft.unlink(missing_ok=True)
        lines = (result.stderr or result.stdout).strip().splitlines()

        return lines[0] if lines else f"cwebp exited with status {result.returncode}"

    os.replace(draft, webp)

    return None


def point_data_at(webps):
    """Rewrites in cards.js the address of each picture that now has a WebP. Returns how many."""
    names = {webp.stem for webp in webps}
    text = CARDS_DATA.read_text(encoding="utf-8")
    count = 0

    def swap(match):
        nonlocal count

        if match.group(1) not in names:
            return match.group(0)

        count += 1

        return f'"cards/{match.group(1)}.webp"'

    changed = re.sub(r'"cards/([^"/]+)\.jpe?g"', swap, text)

    if changed != text:
        CARDS_DATA.write_text(changed, encoding="utf-8")

    return count


def size_of(paths):
    return sum(path.stat().st_size for path in paths)


def main():
    parser = argparse.ArgumentParser(description="Converts the cards' JPG pictures to compressed WebP.")
    parser.add_argument("folder", nargs="?", type=Path, default=CARDS_FOLDER)
    parser.add_argument("--quality", type=int, default=80, help="WebP quality, 0 to 100 (default 80)")
    parser.add_argument("--delete", action="store_true", help="remove each JPG once its WebP is in place")
    parser.add_argument("--force", action="store_true", help="convert again the pictures already up to date")
    args = parser.parse_args()

    if not 0 <= args.quality <= 100:
        parser.error("--quality goes from 0 to 100")

    if not args.folder.is_dir():
        parser.error(f"{args.folder} is not a folder")

    if not shutil.which("cwebp"):
        sys.exit("cards: cwebp not found, install it with: brew install webp")

    jpgs = find_jpgs(args.folder)
    todo = [jpg for jpg in jpgs if args.force or not is_up_to_date(jpg)]
    waiting = set(todo)
    done = [jpg for jpg in jpgs if jpg not in waiting]
    failures = []

    print(f"cards: {len(jpgs)} JPGs in {args.folder}, {len(todo)} to convert")

    # The work happens in the cwebp processes, so plain threads are enough to use every core.
    with ThreadPoolExecutor(max_workers=os.cpu_count()) as executor:
        errors = executor.map(lambda jpg: convert(jpg, args.quality), todo)

        for jpg, error in zip(todo, errors):
            if error:
                failures.append((jpg, error))
            else:
                done.append(jpg)

    webps = [jpg.with_suffix(".webp") for jpg in done]
    before, after = size_of(done), size_of(webps)

    # Only the site's own folder is the one cards.js names.
    pointed = point_data_at(webps) if args.folder.resolve() == CARDS_FOLDER else 0

    # A JPG goes only when its WebP is in place, whether from this run or an earlier one.
    if args.delete:
        for jpg in done:
            jpg.unlink()

    for jpg, error in failures:
        print(f"cards: {jpg}: {error}", file=sys.stderr)

    converted = len(todo) - len(failures)
    removed = f", {len(done)} JPGs removed" if args.delete else ""

    print(
        f"cards: {converted} converted, {len(jpgs) - len(todo)} already up to date, "
        f"{len(failures)} failed{removed}"
    )

    if done:
        saved = 100 - round(100 * after / before)
        print(f"cards: {before / 1024:.0f} KB of JPG are {after / 1024:.0f} KB of WebP, {saved}% less")

    if pointed:
        print(f"cards: {pointed} addresses in {CARDS_DATA.relative_to(ROOT)} now end in .webp")

    if failures:
        sys.exit(1)


if __name__ == "__main__":
    main()
