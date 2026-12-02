#!/bin/sh
# Assembles the site that GitHub Pages publishes into dist/.
#
# In the repository the page lives in src/ and reaches its styles, script and images
# through ../public/. Published, src/ becomes the site root and public/ sits inside it:
#
#   src/* (files, CNAME too)   ->  dist/
#   src/assets/*.js            ->  dist/assets/
#   src/cards/                 ->  dist/cards/   (the cards' pictures)
#   src/tiles/                 ->  dist/tiles/   (symlink, the deploy follows it)
#   public/                    ->  dist/public/  (without the .psd source)
#   index.html, once per view  ->  dist/share.html, trophies.html, profile.html (scripts/pages.mjs)
#   src/sitemap.xml            ->  dist/sitemap.xml, each address with its <lastmod>
#
# Nothing else in the repository is published: tests/ and scripts/ stay out of dist/.
#
# Preview the result with: python3 -m http.server 8000 -d dist
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
DIST="$ROOT/dist"

rm -rf "$DIST"
mkdir -p "$DIST/assets" "$DIST/public"

# Root files. The map image and its backup stay out: only the tiles are served.
for file in "$ROOT"/src/*; do
  if [ -f "$file" ]; then
    cp "$file" "$DIST/"
  fi
done

cp "$ROOT"/src/assets/*.js "$DIST/assets/"

# The pictures cards.js names in `image`.
mkdir "$DIST/cards"
cp "$ROOT"/src/cards/* "$DIST/cards/"

for file in "$ROOT"/public/*; do
  case "$file" in
    *.psd) ;;
    *) cp "$file" "$DIST/public/" ;;
  esac
done

# 122,000 tiles: linked instead of copied. actions/upload-pages-artifact dereferences it.
ln -s "$ROOT/src/tiles" "$DIST/tiles"

# public/ is now beside the page instead of one level up.
for file in index.html manifest.json; do
  sed 's#\.\./public/#public/#g' "$ROOT/src/$file" > "$DIST/$file"
done

# The sitemap tells search engines when each page last changed. Every page is the same app, so all
# of them change with any deploy: the date is the last commit's, which is what gets published, or
# today's where there is no repository to ask.
LASTMOD=$(git -C "$ROOT" log -1 --format=%cs 2>/dev/null || true)
LASTMOD=${LASTMOD:-$(date -u +%Y-%m-%d)}

awk -v date="$LASTMOD" '
  { print }
  /<loc>/ { print "    <lastmod>" date "</lastmod>" }
' "$ROOT/src/sitemap.xml" > "$DIST/sitemap.xml"

# Cache busting. GitHub Pages serves every file with a 10-minute cache that cannot be changed, so a
# visitor could get the new page with last deploy's styles or scripts. Each stylesheet and script
# the page loads is linked with ?v= and a hash of its content: a file that changed gets a new
# address, which no browser has cached, and one that did not keeps its address and its cache.
hash_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -c1-10
  else
    shasum -a 256 "$1" | cut -c1-10
  fi
}

for path in "$DIST"/public/style.css "$DIST"/public/script.js "$DIST"/assets/*.js; do
  file=${path#"$DIST/"}
  version=$(hash_of "$path")
  sed -E "s#(src|href)=\"$file\"#\1=\"$file?v=$version\"#" "$DIST/index.html" > "$DIST/index.html.tmp"
  mv "$DIST/index.html.tmp" "$DIST/index.html"
done

# Every stylesheet and script of the site's own must have its version by now.
if grep -nE '(src|href)="(public|assets)/[^"]+\.(css|js)"' "$DIST/index.html"; then
  echo "build: the files above were left without a version" >&2
  exit 1
fi

# A page of its own for each view but the map, with its own link preview: share.html, trophies.html
# and profile.html, which GitHub Pages serves at /share, /trophies and /profile.
node "$ROOT/scripts/pages.mjs" "$DIST"

# Any other "../" would point outside the published site.
if grep -n '\.\./' "$DIST"/*.html "$DIST/manifest.json" "$DIST/public/script.js" "$DIST/public/style.css"; then
  echo "build: the paths above leave the site root" >&2
  exit 1
fi

echo "build: site ready in $DIST"
