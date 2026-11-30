#!/bin/sh
# Assembles the site that GitHub Pages publishes into dist/.
#
# In the repository the page lives in src/ and reaches its styles, script and images
# through ../public/. Published, src/ becomes the site root and public/ sits inside it:
#
#   src/* (files, CNAME too)   ->  dist/
#   src/assets/*.js            ->  dist/assets/
#   src/tiles/                 ->  dist/tiles/   (symlink, the deploy follows it)
#   public/                    ->  dist/public/  (without the .psd source)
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

# Any other "../" would point outside the published site.
if grep -n '\.\./' "$DIST/index.html" "$DIST/manifest.json" "$DIST/public/script.js" "$DIST/public/style.css"; then
  echo "build: the paths above leave the site root" >&2
  exit 1
fi

echo "build: site ready in $DIST"
