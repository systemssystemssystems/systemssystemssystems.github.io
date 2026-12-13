#!/usr/bin/env bash
# ==================================================================
# make-thumbs.sh — generate images/thumbs/ from the originals.
#
# The originals in images/ are the artworks and are never touched.
# This script writes downscaled derivatives that the pages use inline;
# the lightbox always loads the original. Two tiers are written:
#   images/thumbs/      standard (max 640px) — desktop/tablet tiles
#   images/thumbs/sm/   phone    (max 400px) — served to <=640px screens
# plus images/thumbs/index.js, the manifest the site reads (window.THUMBS
# for the standard tier, window.THUMBS_SM for the phone tier).
#
# Format is chosen by *real* transparency, not just the presence of an
# alpha channel: opaque images become JPEG (much smaller), and only images
# that actually use transparency stay PNG (see thumb-has-transparency.py;
# needs python3 — without it we conservatively keep any alpha image as PNG).
# If an original has no manifest entry the site silently falls back to the
# original file, so forgetting to run this never breaks anything — it just
# costs bandwidth.
#
# Uses macOS's built-in `sips`, or dispatches to the native
# PowerShell implementation when run from Git Bash on Windows.
# Run from anywhere:
#   ./tools/make-thumbs.sh
# ==================================================================
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)

case "${OS:-}:${OSTYPE:-}" in
  Windows_NT:*|*:msys*|*:cygwin*)
    ps_script="$script_dir/make-thumbs.ps1"
    if command -v cygpath >/dev/null 2>&1; then
      ps_script=$(cygpath -w "$ps_script")
    fi

    if command -v pwsh >/dev/null 2>&1; then
      exec pwsh -NoProfile -File "$ps_script"
    elif command -v powershell.exe >/dev/null 2>&1; then
      exec powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$ps_script"
    fi

    echo "error: Windows PowerShell 5.1 or PowerShell 7 is required" >&2
    exit 1
    ;;
esac

if ! command -v sips >/dev/null 2>&1; then
  echo "error: this shell implementation needs macOS sips" >&2
  echo "on Windows, run tools\\make-thumbs.ps1 or use Git Bash" >&2
  exit 1
fi

cd "$script_dir/.."

MAX=640             # standard tier — sized for desktop tiles at max zoom
MAX_SM=400          # phone tier — small screens only (thumbFor in lightbox.js)
JPEG_QUALITY=82
JPEG_QUALITY_SM=80
mkdir -p images/thumbs images/thumbs/sm

# python3 lets us tell a *used* alpha channel from an unused one, so an
# opaque image carrying a stray alpha channel still becomes a small JPEG
# instead of a heavy PNG. Without it we fall back to "any alpha -> PNG".
PYCHECK="$script_dir/thumb-has-transparency.py"
have_py=0
if command -v python3 >/dev/null 2>&1 && [ -f "$PYCHECK" ]; then have_py=1; fi

manifest=""
manifest_sm=""
count=0
count_sm=0
keep="index.js"$'\n'          # thumb basenames to keep (prune the rest)
keep_sm=""

# build one tier; returns 0 and leaves $out in place if it earned its
# keep (smaller than the source it would stand in for), else 1.
make_tier(){   # $1 source  $2 outpath  $3 maxdim  $4 fmt(jpg|png)  $5 quality
  local f="$1" out="$2" max="$3" fmt="$4" q="$5" w h long
  w=$(sips -g pixelWidth  "$f" | awk '/pixelWidth/{print $2}')
  h=$(sips -g pixelHeight "$f" | awk '/pixelHeight/{print $2}')
  long=$(( w > h ? w : h ))
  if [ ! -f "$out" ] || [ "$f" -nt "$out" ]; then
    if [ "$fmt" = "png" ]; then
      if [ "$long" -gt "$max" ]; then sips -Z "$max" "$f" --out "$out" >/dev/null
      else cp "$f" "$out"; fi
    else
      if [ "$long" -gt "$max" ]; then sips -Z "$max" -s format jpeg -s formatOptions "$q" "$f" --out "$out" >/dev/null
      else sips -s format jpeg -s formatOptions "$q" "$f" --out "$out" >/dev/null; fi
    fi
  fi
  if [ "$(stat -f %z "$out")" -ge "$(stat -f %z "$f")" ]; then rm -f "$out"; return 1; fi
  return 0
}

while IFS= read -r f; do
  base=$(basename "$f")
  name="${base%.*}"

  # pick the format: real transparency keeps PNG, everything else -> JPEG
  alpha=$(sips -g hasAlpha "$f" | awk '/hasAlpha/{print $2}')
  fmt="jpg"
  if [ "$alpha" = "yes" ]; then
    if [ "$have_py" -eq 1 ]; then
      if python3 "$PYCHECK" "$f"; then fmt="png"; else fmt="jpg"; fi
    else
      fmt="png"
    fi
  fi

  std="images/thumbs/$name.$fmt"
  if make_tier "$f" "$std" "$MAX" "$fmt" "$JPEG_QUALITY"; then
    manifest+="  \"$base\": \"$name.$fmt\","$'\n'
    keep+="$name.$fmt"$'\n'
    count=$((count + 1))
    echo "  made $std ($(du -h "$std" | cut -f1 | tr -d ' ') from $(du -h "$f" | cut -f1 | tr -d ' '))"
    # phone tier: only worth keeping if it's actually lighter than standard
    sm="images/thumbs/sm/$name.$fmt"
    if make_tier "$f" "$sm" "$MAX_SM" "$fmt" "$JPEG_QUALITY_SM" \
       && [ "$(stat -f %z "$sm")" -lt "$(stat -f %z "$std")" ]; then
      manifest_sm+="  \"$base\": \"$name.$fmt\","$'\n'
      keep_sm+="$name.$fmt"$'\n'
      count_sm=$((count_sm + 1))
    else
      rm -f "$sm"
    fi
  else
    echo "  skipped $base — original is already small"
  fi
done < <(
  LC_ALL=C find images -maxdepth 1 -type f \
    \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' \) \
    ! -iname 'texture.png' -print | LC_ALL=C sort
)

# prune stale derivatives (e.g. an old .png left behind when a work became
# a .jpg, or a thumb for a since-deleted original) so the tree stays clean
for g in images/thumbs/*.jpg images/thumbs/*.png; do
  [ -e "$g" ] || continue
  printf '%s\n' "$keep" | grep -qxF "$(basename "$g")" || { rm -f "$g"; echo "  pruned $g"; }
done
for g in images/thumbs/sm/*.jpg images/thumbs/sm/*.png; do
  [ -e "$g" ] || continue
  printf '%s\n' "$keep_sm" | grep -qxF "$(basename "$g")" || { rm -f "$g"; echo "  pruned $g"; }
done

{
  echo "/* GENERATED by tools/make-thumbs.* - do not edit by hand. */"
  echo "window.THUMBS = {"
  printf '%s' "$manifest"
  echo "};"
  echo "window.THUMBS_SM = {"
  printf '%s' "$manifest_sm"
  echo "};"
} > images/thumbs/index.js

echo "wrote images/thumbs/index.js ($count standard, $count_sm phone)"
