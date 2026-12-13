#!/usr/bin/env python3
"""Validate the generated thumbnail manifest without image dependencies.

The manifest has two tiers: window.THUMBS (standard, images/thumbs/) and
window.THUMBS_SM (phone, images/thumbs/sm/). Each maps an original filename
to a derivative filename.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
IMAGES = ROOT / "images"
THUMBS = IMAGES / "thumbs"
SM = THUMBS / "sm"
MANIFEST = THUMBS / "index.js"

MAPPING_RE = re.compile(
    r'^\s*("(?:\\.|[^"\\])*"):\s*("(?:\\.|[^"\\])*")\s*,\s*$',
    re.MULTILINE,
)


def fail(message: str) -> None:
    print(f"error: {message}", file=sys.stderr)
    raise SystemExit(1)


def block(text: str, name: str) -> str:
    """Return the body between `window.<name> = {` and its closing `};`."""
    m = re.search(re.escape(f"window.{name}") + r"\s*=\s*\{(.*?)\n\};", text, re.DOTALL)
    if not m:
        fail(f"manifest is missing the {name} map")
    return m.group(1)


def pairs_of(body: str) -> list[tuple[str, str]]:
    return [
        (json.loads(src), json.loads(thumb))
        for src, thumb in MAPPING_RE.findall(body)
    ]


def check_tier(pairs, out_dir: Path, label: str) -> set[str]:
    sources = [s for s, _ in pairs]
    outputs = [t for _, t in pairs]
    if len(sources) != len(set(sources)):
        fail(f"{label}: duplicate originals")
    if len(outputs) != len(set(outputs)):
        fail(f"{label}: duplicate derivatives")
    for source_name, thumb_name in pairs:
        source = IMAGES / source_name
        thumb = out_dir / thumb_name
        if not source.is_file():
            fail(f"{label}: mapped original is missing: images/{source_name}")
        if not thumb.is_file():
            fail(f"{label}: mapped derivative is missing: {thumb.relative_to(ROOT)}")
        if thumb.stat().st_size >= source.stat().st_size:
            fail(f"{label}: derivative not smaller than original: {thumb_name}")
    return set(outputs)


if not MANIFEST.is_file():
    fail("images/thumbs/index.js is missing")

text = MANIFEST.read_text(encoding="utf-8-sig")
std_pairs = pairs_of(block(text, "THUMBS"))
sm_pairs = pairs_of(block(text, "THUMBS_SM"))

if not std_pairs:
    fail("standard thumbnail manifest has no entries")

std_outputs = check_tier(std_pairs, THUMBS, "THUMBS")
sm_outputs = check_tier(sm_pairs, SM, "THUMBS_SM")

# every phone entry should also have a standard entry (same originals)
std_sources = {s for s, _ in std_pairs}
sm_sources = {s for s, _ in sm_pairs}
missing = sorted(sm_sources - std_sources)
if missing:
    fail("phone tier has originals the standard tier lacks: " + ", ".join(missing))

# orphan derivatives: files on disk that no map references
std_files = {
    p.name for p in THUMBS.iterdir()
    if p.is_file() and p.name != MANIFEST.name
}
orphans = sorted(std_files - std_outputs)
if orphans:
    fail("unmapped standard derivatives: " + ", ".join(orphans))

if SM.is_dir():
    sm_files = {p.name for p in SM.iterdir() if p.is_file()}
    sm_orphans = sorted(sm_files - sm_outputs)
    if sm_orphans:
        fail("unmapped phone derivatives: " + ", ".join(sm_orphans))

print(f"thumbnail manifest valid ({len(std_pairs)} standard, {len(sm_pairs)} phone)")
