#!/usr/bin/env python3
"""Tells whether Rockstar has put out GTA VI patch notes that src/assets/news.js does not list yet.

Rockstar Support, where the official notes live, turns away automated readers, so the check reads
the RSS feed of GTA6Track, one of the outlets news.js is written from, which reports each patch the
day it comes out. Its posts that name a version (930.087.001, 01.002.002) or speak of patch notes or
a title update count as patch notes; the rest of its news is left out.

A patch counts as listed when its version is in news.js, or, for a post without one, when news.js
already has an entry on that day or later: news.js leaves out the version of some notes, such as
the launch updates, which the outlet calls 01.002.002.

  python3 scripts/news.py

Exits 0 when news.js is up to date, 1 when there are new patch notes, and 2 when the feed could
not be read. The summaries in news.js are still written by hand, in Portuguese, from the notes.

Needs only the standard library and a connection.
"""

import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

FEED = "https://www.gta6track.com/rss.xml"
USER_AGENT = "snapmatic-news-check/1.0 (+https://snapmatic.com.br)"

# A title update's version, as Rockstar numbers them: 930.087.001, 01.002.002.
VERSION = re.compile(r"\b\d{1,3}\.\d{3}\.\d{3}\b")
PATCH = re.compile(r"patch notes|title update|hotfix", re.IGNORECASE)


def listed():
    """The versions in news.js, and the date of its newest entry."""
    source = (ROOT / "src" / "assets" / "news.js").read_text(encoding="utf-8")
    versions = set(re.findall(r'"version":\s*"([^"]+)"', source))
    dates = [date.fromisoformat(day) for day in re.findall(r'"date":\s*"(\d{4}-\d{2}-\d{2})"', source)]

    if not dates:
        sys.exit("news: no dated entry found in src/assets/news.js")

    return versions, max(dates)


def read_feed():
    """The feed's posts about patch notes, oldest first, each as (date, version or None, title, link)."""
    request = urllib.request.Request(FEED, headers={"User-Agent": USER_AGENT})

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            root = ET.fromstring(response.read())
    except (OSError, ET.ParseError) as error:
        print(f"news: could not read {FEED}: {error}", file=sys.stderr)
        sys.exit(2)

    posts = []

    for item in root.iterfind("./channel/item"):
        title = (item.findtext("title") or "").strip()
        version = VERSION.search(title)

        if not version and not PATCH.search(title):
            continue

        day = parsedate_to_datetime(item.findtext("pubDate")).date()
        posts.append((day, version and version.group(), title, (item.findtext("link") or "").strip()))

    return sorted(posts)


def main():
    versions, newest = listed()
    posts = read_feed()
    new = {}

    for day, version, title, link in posts:
        if version in versions or (version is None and day <= newest) or day < newest:
            continue

        # Outlets often write more than one post about the same patch: they are shown together.
        new.setdefault(version or title, []).append((day, title, link))

    if not new:
        print(f"news: up to date, newest entry {newest.isoformat()} ({len(posts)} patch posts in the feed)")
        return 0

    print(f"news: {len(new)} patch notes not in src/assets/news.js (newest entry {newest.isoformat()}):\n")

    for key, found in new.items():
        print(f"  {key}" if VERSION.fullmatch(key) else "  (no version)")

        for day, title, link in found:
            print(f"    {day.isoformat()}  {title}\n                {link}")

        print()

    return 1


if __name__ == "__main__":
    sys.exit(main())
