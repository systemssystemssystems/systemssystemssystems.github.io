# CLAUDE.md

Art gallery site for **systemssystemssystems**, live at https://systemssystemssystems.faith/,
served by GitHub Pages straight from `main` of this repo (push = deploy, ~1 minute). Public-facing
docs are in `README.md`; this file is operating instructions.

## Hard rules

1. **`images/` originals are the artworks.** Never resize, recompress, re-encode, rename, or delete
   them. Derivatives belong in `images/thumbs/`, produced only by `tools/make-thumbs.sh` (macOS or
   Windows Git Bash) or `tools/make-thumbs.ps1` (Windows PowerShell).
2. **No frameworks, no build step, no dependencies, ever.** Plain HTML/CSS/JS files served as-is is
   a deliberate property of this project, not an accident. Don't introduce npm, bundlers, or CDNs
   (the two Google Fonts links are the only external requests).
3. **Production paths are case-sensitive.** `images/z.PNG` ≠ `images/z.png` on GitHub Pages even
   though both work on a Mac. Always verify the manifest's `src` matches the filename byte-for-byte.
4. **Keep the voice.** Everything lowercase, palette from the `:root` variables in
   `assets/css/site.css` (`--ground`, `--smoke`, `--bone`, `--dim`, `--hot`), VT323 for display
   type, IBM Plex Mono for the rest, letterspaced 10–11px marks. New UI must look like it was
   always there.
5. **Respect `prefers-reduced-motion`** in anything animated you add, and never autoplay audio —
   the hum starts only from the user's click (browsers block it anyway).
6. **Don't commit or push unless asked.** A push publishes to the live site.

## Layout of things

Layout rule: HTML pages, `works.js`, `CNAME`, `.nojekyll`, and favicons stay at the root (Pages
and browser conventions require the pages/favicons there; `works.js` is content the artist edits).
All code lives under `assets/js/` and `assets/css/`. Generated files live under `images/thumbs/`
and `images/cutouts/`.

- `works.js` (root) — the manifest; one `{ src, title, year }` per artwork, **newest first**. The
  visible numbering is derived (`WORKS.length - index`), so inserting at the top renumbers
  everything automatically. Titles are free text and get HTML-escaped by `esc()` at render time
  (`"<3"` is a real title — keep the escaping). Optional `cutout:true` / `invert:true` flags mark a
  work for the cutouts page and are **ignored** by the field and grid.
- `assets/js/lightbox.js` — shared helpers (`esc`, `thumbFor`, `buildFigure`) + the lightbox
  singleton. Loaded on the **field and grid** pages **after** `works.js` and `images/thumbs/index.js`,
  **before** the page script. Both those page scripts depend on it (the cutouts page has no lightbox).
- `assets/js/field.js` — the field: a **scrollless, flowing window** (the page carries `body.flow`).
  A fixed full-screen stage holds a steady population of big pieces (per-tier `count` in `TIERS` —
  7 desktop / 5 tablet / 3 phone). Each new piece lands in the emptiest cell of a coarse zone grid
  (`TIERS[].zones`) so coverage stays even without reading as a grid, its width is rolled from a wide
  px range (with an occasional larger "feature" piece) for big/small rhythm, then it holds a random
  while and dissolves as a replacement fades up elsewhere — constant gentle turnover. A shuffled
  queue cycles the whole set before repeating (serendipity). **Hovering a piece holds it** (cancels
  its fade) so one you like doesn't vanish under the cursor; click opens the lightbox. No titles or
  numbers on the field (hidden via CSS — they show only in the lightbox). Desktop fine-pointer only:
  cursor-proximity edge static. `prefers-reduced-motion` gets a static arrangement, no flow. Width
  changes re-tier and rebuild (debounced; height-only resizes ignored — that's a phone URL bar).
  Tuning lives in `TIERS` and the `rnd()` lifetimes; the fade length must match `body.flow .piece`
  in `site.css`. The old scrolling field (bands, `SIZES`, seeded first paint, migrations, parallax)
  is gone — it's in git history if ever wanted.
- `assets/js/scroll.js` — a weighted scroll: wheel/touch damped by `GAIN`s and speed-capped by
  `MAXV`, eased by `EASE`. **Not loaded by any page** — tried, then reverted in favor of native
  scroll (see Design history below), and now doubly moot since the field is scrollless. Dead code,
  kept in the tree only in case it's ever revisited.
- `assets/js/grid.js` — the infinite sheet: a 3×3 patchwork of identical blocks, camera wraps by
  one block period (`PW`/`PH`) invisibly. Only the center block's tiles are tabbable; focusing one
  pans the camera to it (`revealTile`). `layout()` must re-run whenever block height could change
  (resize, font swap) or the wrap seam shows.
- `assets/js/sound.js` — WebAudio drone, built lazily on first "sound on". Phones get a re-voiced
  harmonic recipe (see `mobileAudio`).
- `assets/js/transmissions.js` — field page only. Click-to-toggle fallback for the "other
  transmissions" reveal (the bottom-centre `.mark.bc` block); CSS handles hover/focus-within, this
  covers touch browsers that don't reliably hover or focus a tapped `<button>`.
- `assets/js/cutouts.js` — the cutouts compositor / collage tool (`cutouts.html` only). Pool =
  `WORKS.filter(cutout)` **plus** `CUTOUTS_EXTRA`. Controls (bottom-left panel): blend (**`normal`
  default** — screen/difference wash the halftone cutouts out, normal layers them), scale range,
  motion (still/drift/jagged/float/spin), count (**default 5, range 0–30**), recompose, `save frame`
  (redraws to a canvas via `toDataURL` so blend + inversion + positions match — inverted look too),
  `invert` (page-level `filter:invert(1)`, with the controls/tray/bin double-inverted back + recoloured
  so they stay legible on the flipped ground). A small top-centre **clear** toggle (`body.clear`) hides
  all chrome (marks/panel/tray/bin) for a clean view; the toggle stays so you can come back. Right-edge
  **tray** lists every cutout: drag one onto
  the canvas (mouse or touch — `touch-action:pan-y`, so a vertical swipe scrolls the strip and a
  horizontal pull drags a cutout out) or tap to add at centre. Placed pieces are **unpinned** so the
  motion applies to them. Editing (active when a piece isn't being animated — motion `still`, or the
  piece is locked): **click a piece to select it** (bright halo + `size / rotate / motion lock / remove`
  rows appear in the panel, just above the actions row; `active` piece). The selected piece **drags from
  anywhere inside it, even a transparent area** (a trackpad misses opaque-only hit-tests too easily).
  Resize via the **size slider** (0.03×–18×, log), a **trackpad pinch** (resizes the *selected* piece —
  a ctrl-wheel on Chrome/Firefox, `gesture*` events on Safari, both handled in `cutouts.js`; sensitivity
  is the `0.02` factor in the wheel handler), the **wheel** (desktop, proportional + locks onto the piece
  under the cursor), or two-finger **pinch** on mobile — all kept in sync with the slider. **rotate
  slider** sets `p.rot` (0–360); on mobile a **two-finger twist** rotates the selected piece
  (riding on the same gesture as the pinch-resize — resize by distance, rotate by angle). **duplicate** copies the piece (same cutout/size/rotation/colour, offset
  a touch, then selected — each piece stores `p.cut`). **invert** (in the edit rows) flips just that piece's
  colour via `p.inv` / `p.baseFilter`, separate from the page-level invert. **motion lock** = pin (survives
  motion, frozen); **remove** or drag onto the top-centre **bin** deletes. The browser's own pinch-zoom / gesture
  nav is **blocked on this page** (a trackpad pinch would otherwise zoom the page / pop the tab overview
  — `ctrlKey` wheel + `gesturestart/change/end` preventDefault, and the canvas wheel always
  preventDefaults). Hit-testing is **alpha-accurate**. Primitives: `spawnPiece(z,opts)`, `pinPiece(p,on)`,
  `setActive(p)`, `applyFilter(p)`. Dev controls are intentionally still on the page while the look is decided.
- **Collage codes / share links** (in `cutouts.js`, Dec 2026): `save` → `copy link` writes the whole
  composition as a base64url code in `cutouts.html?c=CODE` (`encodeCollage` / `decodeCollage` /
  `buildCollage`). 6-byte header (version, blend + page-invert + phone-frame flags, view w/h) + 11
  bytes per piece in stacking order (cutout key, x, y, log-size, rotation, invert/pinned/opacity).
  Positions are relative to the view (window or phone frame) and **fitted** into the opener's screen.
  Cutouts are keyed by a **16-bit hash of the filename**, not list position, so adding works never
  breaks old links — but **renaming or deleting a cutout file silently drops it from old links**.
  Opening save freezes motion (what you share = what you see). A link-loaded collage re-fits on
  width change instead of being redealt; recompose drops the `?c=` from the address bar. Changing
  the byte layout means bumping `CODE_VERSION` and keeping a decoder for v1 (links are out there).
  Intended later use: the code rides along with a print order (Stripe `client_reference_id` caps at
  200 chars ≈ 14 pieces — would need compression or a cap for bigger collages).
- `assets/js/cutouts-extra.js` — `CUTOUTS_EXTRA`, the manifest of **cutout-only** works, loaded
  **only** by `cutouts.html`. Each `src` points straight at a committed derivative in
  `images/cutouts/`. Kept out of `works.js` so it can't affect field/grid numbering.
- `shop.html` + `products.js` (root, artist-edited like `works.js`) + `assets/js/shop.js` — the
  **shop**, a proof of concept (Dec 2026), reached by the `buy →` link under `sound on` on the grid
  and field (`#soundToggle.lift` raises the toggle a line to make room). A messy grid: every product
  sits in an even grid cell, then gets a random size / nudge / z-index per load so pieces overlap.
  **No words on purpose** — no titles, prices or labels; **size says the type** (postcards small in
  one cell, posters big across two). Mock-ups are CSS-dressed thumbs (border, stacked layers for
  packs). Clicking opens the work in the shared lightbox. Checkout is planned as **Stripe Payment
  Links** (static-site friendly, no server): a product's `link` turns on a small `buy` under it;
  empty `link` = nothing shown. Prices in `products.js` are placeholder notes, not displayed.
  `noindex` until it's real. Styles are scoped under `.shopbody`.
- `images/thumbs/` — generated, in **two tiers**: `images/thumbs/` (standard, max 640px) and
  `images/thumbs/sm/` (phone, max 400px). `index.js` holds two maps, `window.THUMBS` (standard) and
  `window.THUMBS_SM` (phone), both `original filename → thumb filename`. `thumbFor()` (lightbox.js)
  serves the phone tier to `innerWidth <= 640` screens and the standard tier otherwise; an image in
  neither map silently serves its original (the designed fallback — but a forgotten
  `make-thumbs.sh` run costs megabytes, so check for unmapped images). **Format is by real
  transparency, not the alpha channel**: `make-thumbs.sh` runs `thumb-has-transparency.py` (pure
  stdlib) so an opaque image with an unused alpha channel becomes a small JPEG; only images that
  actually use transparency stay PNG. That one change roughly halved the standard tier (the PNGs
  were most of the weight); the phone tier cuts mobile again (~24MB → ~7MB on phones).
- `images/cutouts/` — generated alpha-preserving derivatives for the cutouts page (JPEG thumbs
  can't carry transparency, so cutouts need their own tier). `make-cutouts.sh` builds the ones for
  `cutout`-flagged `works.js` entries; the `x**` files for `cutouts-extra.js` are committed directly
  (their full-res source lives in the artist's archive, not the repo).
- `assets/css/site.css` — the cutouts-page styles are scoped under `.cutoutbody` in a block near the
  bottom (right above the mobile block), so they can't leak into the field or grid.
- Mobile styling lives in the `@media (max-width:640px)` block at the **bottom** of
  `assets/css/site.css` (ordering matters); the JS phone breakpoint is the same 640px.

## Workflows

**Add a work** — image into `images/`, entry at top of `works.js`, run `./tools/make-thumbs.sh`
(macOS or Windows Git Bash) or `.\tools\make-thumbs.ps1` (Windows PowerShell), then verify. The
`/add-work` skill and the `curator` agent encode this.

**Add a cutout** (a transparent-background piece for the cutouts page) — two routes:
- an existing gallery work: add `cutout:true` (and `invert:true` if it's dark ink) to its `works.js`
  line, then run `./tools/make-cutouts.sh` to build its `images/cutouts/` derivative;
- a cutout-only piece: drop a downscaled alpha PNG into `images/cutouts/` and add a line to
  `assets/js/cutouts-extra.js`.
Good candidates read as a clear shape with solid mass; faint low-alpha wash scans stay near-invisible
however the blend is set. Dark ink needs `invert`.

**Verify any change** (the `site-qa` agent encodes this): serve the repo root — use the `site`
config in `.claude/launch.json` (`python3 -m http.server 4173`) — then on **both** pages check:
zero console errors; no 404s in the network log (thumbs actually served, not originals); lightbox
opens full-res, arrows/Escape work, focus returns on close; grid drags, flicks, wheels, wraps
seamlessly, Tab pans to tiles; the field flows — pieces surface and dissolve at a steady pace with
no console churn, nothing overflows the fixed viewport (no scroll), hovering a piece holds it, and
clicking opens the lightbox; sound toggles on and off again; check 375 / 768 / 1280 / 1920px widths
— the field re-tiers (piece count + sizes) and the grid re-zooms at each; `prefers-reduced-motion`
leaves a static, readable page (the field shows a still arrangement, no flow). On **cutouts**:
zero console errors, no 404s (derivatives served); reload draws a new composition; each control
(blend / scale / motion / count / recompose / save frame / invert) works; tap-to-pin grabs a
visible piece; nothing overlaps at 375px and the corner links clear the sound toggle + panel.

**Check manifest ↔ disk** after any works.js or images/ change:
every `src` exists (case-sensitive), no orphan files, no duplicate `src`, and every image ≥ ~200 KB
has a thumbs mapping.

## Gotchas learned the hard way

- Generated "thumbs" can come out **larger** than the original (small or already-lean files) — the
  scripts delete those and leave the image unmapped on purpose; don't "fix" that.
- The grid page instantiates every artwork **nine times**; anything per-tile (listeners, decode
  cost) is ×9. Keep tiles cheap.
- `works.js` says "the only file you edit day-to-day" — keep it true. Don't move the manifest into
  JSON/fetch (breaks `file://` casual use) or generate it.
- The wheel handler on the grid page is `passive:false` and calls `preventDefault()` — required for
  pan-by-wheel; it early-returns while the lightbox is open so the sheet doesn't drift underneath.
- GitHub Pages "Enforce HTTPS" is a **repo setting**, not a file — plain `http://` currently serves
  200 instead of redirecting; only the repo owner can flip it (Settings → Pages).

## Design history & decisions

This section is the memory of the site's development (built conversationally with Claude in
mid-2026, then restructured by a collaborator's PR). These are settled judgement calls, not
accidents or oversights — don't "improve" them away without the artist asking.

### The two pages are deliberate opposites
The **field** (`field.html`) is chaos: a scrollless full-screen window where big pieces surface
and dissolve on their own at a steady, gentle pace, overlapping, out-of-phase opacity "humming".
You only watch and click one open. The **grid** (`index.html`) is order: uniform tiles on an
infinite draggable 2D sheet. Same works, two moods. Don't let features from one leak into the
other (e.g. the grid intentionally has no hum — it's the calm page), and don't let the field
become something you *arrange* — that's the collage. Reception, not authorship, keeps them apart.

### The grid is the landing page (Dec 2026)
`index.html` is the **grid** — it's what opens at the domain root. The field moved to
`field.html`; `grid.html` is now a thin redirect to `/` (keeps old shared links alive). The
grid opens on an **intro**: the stacked "systems" title centred over a dimmed sheet, which
dissolves (title fades, tiles rise to full) on the first drag / wheel / touch / key — see
`.gridintro` / `body.gridlanding` in the CSS and `dismissIntro()` in `grid.js`. The opening
camera is offset to a block's interior top-left (`camX/​camY = innerWidth/innerHeight / 2`) so
the padding-tile repeats at the block seam never show in the first view. On-screen columns (the
zoom / cell size, `COLS`) were widened for a more zoomed-out first look with more works visible:
**6 desktop / 4 mid / 3 phone** (was 4/3/2) — set in `grid.js` `layout()`, mirrored in the CSS
`.grid` fallbacks. Repeats appear only if the visitor pinch-zooms out past one block (inherent to
an infinite sheet) or pans far enough to reach a block seam.

**The block is shaped to the screen, not one screen wide (Dec 2026).** The number of columns
*per block* (`BCOLS`) is **separate** from the number *on screen* (`COLS`). If they were equal the
block would be exactly one screen wide, so panning one screen sideways would wrap straight back to
the same tiles — that was the "scroll right and see the same works over and over" bug. Instead
`layout()` shapes the block to the viewport's aspect ratio —
`BCOLS = clamp(COLS .. 16, round(sqrt(N · innerWidth/innerHeight)))` — so the block is about as
many screens wide as it is tall (~2.5–3.4 screens each way at N≈148) and the sheet drifts equally
far in every direction before repeating. It's pure rearrangement of the same `N` tiles, so there's
**no extra cost**; it's a fixed budget, though — spreading the works wider makes the block
correspondingly shorter (you can't have both axes endless with a finite set). More genuine
"endlessness" needs more works or a further zoom-out, not reshaping. Padtiles are built up to
`MAXPAD` (15, covers the capped `BCOLS`) and `layout()` shows just enough to complete the last row.

**The grid is shuffled, and shows numbers only (Dec 2026).** Tiles are laid out in a random
order (the `order` shuffle near the top of `grid.js`), so the sheet reads as a mix of everything
rather than following the themed runs in which works are uploaded. Each tile keeps its *true*
manifest index, so its derived number is still correct — the numbers just no longer run in
sequence. The shuffle is computed **once** and reused by all nine blocks, so the 3×3 patchwork
stays identical and wraps seamlessly; it's **unseeded**, so each visit is a fresh arrangement
(seed it like the field's `mulberry32` if a stable layout is ever wanted). Grid tiles also show
**only the number** — the title+year live in a `<span class="meta">` (added in `buildFigure`) that
`.tile figcaption .meta{ display:none }` hides on the grid. The titles stay in the manifest (they
order the works and still show on the **field** and in the **lightbox**); they're just hidden
while browsing the sheet.

### The lightbox has a save link, a reel, and visible arrows (Dec 2026)
The shared lightbox (`lightbox.js`, used by field + grid) gained three quiet extras — kept
deliberately low-key: a **`save ↓`** link under the caption (`#boxDl`) that downloads the
full-res original under its own filename (just an `<a download>` at `work.src` — no file is ever
altered); a **reel** strip beneath it (`#boxReel`) listing every work once in a *shuffled* order,
built lazily on first open, click a thumb to jump there (the current one gets a `.here` outline
and is scrolled to centre); and the pre-existing side nav zones now carry faint **`‹` / `›`
arrows** that step in manifest order (arrow keys still work too). The markup is a `.boxstage`
wrapper (image + the two `.nav` buttons) above the caption / save / reel, so the reel always
stays on screen. Tab still cycles only the chrome (prev, next, save, close); the reel is a
mouse/touch discovery extra. Both `index.html` and `field.html` carry the same `#box` markup —
keep them in sync.

The lightbox image loads **progressively**: `open()` sets `#boxImg` to the (already-cached) thumb
at once so the view never sits blank on a slow phone, then preloads the full-res original off-DOM
and swaps it in on decode — guarded by a `loadToken` so a fast swipe can't land a stale image. The
originals are shown at full res (hard rule 1 — never shrink them); this only hides the wait. If
load time ever needs a real cut, the move is a new mid-size derivative tier (like `images/cutouts/`
but ~1600px), not touching the originals — deferred as more build machinery.

### The field became a scrollless, flowing window (Dec 2026)
Once the grid took over as the landing page, the field was no longer the front door and stopped
earning its old form (a tall, scroll-through page of banded, migrating pieces, weak on mobile). It
was reworked into a fixed, full-screen **window**: a steady handful of big pieces surface, hold, and
dissolve on their own — constant gentle turnover, never a scroll. This was chosen over cutting the
field entirely, because it keeps two things the grid can't give: it shows the work **big**, and it
keeps surfacing pieces you'd skip past in the grid. It must stay *reception, not authorship* — you
watch and click, you never drag or arrange (that's the collage; a movable field would blur the two).
Decisions settled while building it: pace is **constant and gentle**, not slow (a visitor who lands
on a piece they dislike only waits a moment for it to change) and not choppy; pieces are spread by a
coarse **zone grid** so the centre doesn't pile up; **no titles or numbers** on the field (they'd
clutter the flow — details live in the lightbox); hovering **holds** a piece so it can't vanish
mid-click. Known open thread: the works are mostly similar-aspect portraits, so variety comes from
*size* (a wide range + occasional feature-size), not shape. If shape variety is ever wanted, the
plan is a **curated** `field:"wide"` flag per work in `works.js` (artist opts specific pieces into a
landscape crop), never random auto-cropping — a random crop beheads a portrait pylon.

### Things that were tried and rejected
- **Tilted/rotated pieces** on the field — rejected; everything sits square.
- **The field as an infinite draggable plane** — built, shipped, and reverted at the artist's
  request. The *grid* is the infinite canvas; the field is now a fixed, scrollless window (see
  below). Don't re-propose a draggable field.
- **Weighted/damped scrolling** on the field (`assets/js/scroll.js`, now unloaded) — tried at
  full strength, then softened, then removed as both laggy and not to taste. Native scroll won.
- **Migration protection** (pieces refusing to move while hovered) — removed on request.
  Nothing is safe; pieces may dissolve under the cursor. That's the point.

### Numbers that look arbitrary but aren't
- **Zoom barriers 0.6–1.6** (`assets/js/grid.js`): 0.6 is the geometric floor below which the
  3×3 block patchwork stops covering the viewport (you'd see the void); 1.6 is the sharpness
  ceiling for 640px thumbnails. Raising S_MAX requires bigger thumbs; lowering S_MIN requires
  a 5×5 patchwork (~2.8× the tiles — reconsider performance first).
- **Thumbnail caps 640px / 400px** (`tools/make-thumbs.*`): the standard tier is sized for tiles
  at max zoom (was 1400px once; that made 500–900KB "thumbnails" and got cut ~4×); the phone tier
  (400px) covers a ~125px phone tile up to ~3× DPR. Raising the phone cap or `JPEG_QUALITY_SM`
  trades mobile weight for sharpness-when-zoomed.
- **The seed `20260713`** (`assets/js/field.js`, now removed): the old scrolling field opened
  with a fixed seeded arrangement. The flowing field has no seed — every visit is a fresh,
  unseeded flow (seed the spawn order like the grid if a stable field is ever wanted).

### Sound
- The hum is **synthesised live** (Web Audio, `assets/js/sound.js`), not a file — a compressed
  loop has an audible seam, and "the machine generates its own transmission" fits the site.
- **Two voicings**: desktop gets 50Hz mains + harmonics; phones (≤640px) get a 200–500Hz
  "transformer whine" with a detuned beating pair, because phone speakers physically can't
  reproduce 50Hz. Mobile audibility issues have a history: check the iOS mute switch and
  cached JS before suspecting code.
- **Lingering on a field piece excites the hum** via `window.__hum.excite()` — breathing rate,
  wobble depth and filter all ramp. It's a no-op when sound is off; keep it that way.
- **Long-term intent**: replace the synthesis with a real field recording of a substation,
  made by the artist, looped seamlessly. The synthesised hum is the placeholder.

### Miscellany worth knowing
- The `.faith` TLD is an artistic choice (pylons as objects of devotion). The github.io
  address still resolves and redirects.
- The 3-storey stacked SYSTEMS title was mobile-first, then promoted to all screens; each
  storey glitches on its own offset clock (the `animation-delay`s on the span pseudo-elements).
- Grid **padding tiles** (`.padtile`) repeat the first works in the shuffled order (the ones at
  the opening top-left) to keep the last row full at any column count — real, clickable, excluded
  from tab order. On a repeating sheet, repeats are native vocabulary, not a hack.
- Some originals have quirky names (`z.PNG` uppercase, `h.jpeg`/`i.jpeg`, dotted stems like
  `1.2.png`). They are what they are; the manifest matches them byte-for-byte (hard rule 3).
- The artist is a self-taught beginner who learned by building this. Explain changes in plain
  language, one concept at a time, and prefer small reviewable steps over sweeping refactors.

### Cutouts page — where we are (Aug 2026) & open threads
The cutouts page grew from a concept into a working collage tool over several sessions (all shipped;
see git log). Everything is in the repo — no separate handoff doc is needed; a fresh session should
read this file + skim `assets/js/cutouts.js`. Settled decisions and things still open:
- **Blend:** `normal` won as the default because the cutouts are mostly halftone/line art — `screen`
  and `difference` average or cancel them into faint grey. Don't "fix" the default back to screen.
- **The dev control panel is still visible on the live page** on purpose (the artist is deciding the
  feel). Once settled, the intent is to strip the panel and hard-code the chosen blend/scale/motion.
- **Motion vs placed pieces:** placed pieces are left unpinned so motion applies to them. Consequence
  the artist knows: arranging in `still` then switching motion on makes un-pinned pieces drift off —
  they pin (tap) the keepers first. Open question they were mulling: whether switching to a motion
  mode should leave already-placed pieces put unless explicitly unpinned. Not decided.
- **`spin`** breaks the site's "everything sits square" rule (deliberately kept on the field). It's
  offered on this page as an experiment; the artist may cut it.
- Possible next steps discussed, not built: auto-pin on edit; per-piece blend; undo; a seed/permalink
  or richer export; a `docs/cutouts.jpg` screenshot for the README (field/grid have thumbnails, cutouts
  doesn't yet). The artist drives; don't build these unprompted.
- The artist likes the **unpolished / overlapping / messy** aesthetic — don't over-polish or chase
  "clean". They've explicitly said not to fuss brightness/dimness.
