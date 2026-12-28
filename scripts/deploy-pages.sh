#!/bin/sh
# Builds the GitHub Pages version (no Online mode) and publishes it to the
# gh-pages branch of origin. Usage: npm run deploy
set -e
cd "$(dirname "$0")/.."
npm run build:pages --silent
url=$(git remote get-url origin)
cd dist-pages
touch .nojekyll
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" commit -q -m "Deploy $(date '+%Y-%m-%d %H:%M')"
git push -q -f "$url" gh-pages
rm -rf .git
echo "Deployed to gh-pages"
