/* ================================================================
   THE GRID — an infinite sheet.
   The full set of tiles, in strict rows and columns, repeats
   endlessly in every direction. Drag, flick, or scroll-wheel to
   pan; space wraps on both axes.

   How: the grid block is rendered as a 3x3 patchwork of identical
   copies, and a camera slides the patchwork around. Whenever the
   camera crosses one block's width or height, it wraps by exactly
   that much — the copies are identical, so the wrap is invisible.

   Tuning:
     FRICTION — momentum decay after a flick
     GAP      — spacing (must stay matched to the CSS grid gap)
   ================================================================ */

const canvas = document.getElementById('gridcanvas');
const supergrid = document.getElementById('supergrid');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let COLS = 4, GAP = 26, BCOLS = 12; /* COLS = columns ON SCREEN (the zoom);
   BCOLS = columns PER BLOCK (the shape), recomputed in layout() */
const S_MIN = 0.6, S_MAX = 1.6;   /* zoom barriers: 0.6 keeps the 3x3
   patchwork covering the screen; 1.6 keeps thumbnails sharp */
/* enough padding tiles for the widest block we ever shape (BCOLS is
   capped at 16 in layout, so a last row never needs more than 15) */
const MAXPAD = 15;
/* the opening camera sits at the centre block's top-left, so its first
   tiles (in shuffled order) are the ones on screen at load. we fetch just
   those eagerly / at high priority, instead of letting the ~150 thumbs
   (built nine times over for the wrap) all queue up unprioritised and
   trickle in — that was the slow, blank-ish first paint on mobile. a
   generous count covers the first screenful at any breakpoint; everything
   else stays lazy and loads as it scrolls into view. */
const EAGER_TILES = 40;

supergrid.style.transformOrigin = '0 0';

let PW = 0, PH = 0;               /* the wrap periods (block + gap) */
const blocks = [];

/* the sheet is shuffled: tiles sit in a random order so the grid reads
   as a mix of everything rather than following the themed runs in which
   works are uploaded. Each tile keeps its true manifest index, so its
   number is real — the numbers just no longer run in sequence. The
   shuffle is computed once and reused by all nine blocks, so the 3x3
   patchwork stays identical and wraps seamlessly. Unseeded: a fresh
   arrangement every visit. */
const order = WORKS.map((_, i) => i);
for(let i = order.length - 1; i > 0; i--){
  const j = Math.floor(Math.random() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}

/* `loading="lazy"` doesn't defer reliably inside the transformed infinite
   canvas — the browser fires nearly every thumb at once, which is what made
   the first paint crawl on mobile. So we hold the thumbs ourselves: the src
   is parked in data-src and assigned later (see wake* below). Two queues:
   the centre block's off-screen tiles (filled just after load) and the eight
   duplicate wrap-blocks (filled only once the visitor starts to pan — same
   URLs as the centre, so they're cache hits and cost nothing if nobody pans). */
const deferCentre = [], deferWrap = [];
function park(im, centre){
  im.dataset.src = im.getAttribute('src');
  im.removeAttribute('src');
  (centre ? deferCentre : deferWrap).push(im);
}

function buildBlock(tabbable){
  const g = document.createElement('div');
  g.className = 'grid gridblock';
  if(!tabbable) g.setAttribute('aria-hidden', 'true');
  order.forEach((i, pos) => {
    const fig = buildFigure(WORKS[i], i, 'tile');
    /* only the centre copy joins the tab order — nine identical
       copies would mean nine identical stops for every tile */
    if(!tabbable) fig.tabIndex = -1;
    const im = fig.querySelector('img');
    if(tabbable && pos < EAGER_TILES){
      /* the opening screenful — load it now, ahead of everything */
      im.loading = 'eager';
      im.setAttribute('fetchpriority', 'high');
    } else {
      park(im, tabbable);
    }
    fig.addEventListener('click', () => { if(dragDist < 10) Lightbox.open(i); });
    fig.addEventListener('keydown', e => { if(e.key === 'Enter') Lightbox.open(i); });
    if(tabbable) fig.addEventListener('focus', () => revealTile(fig));
    g.appendChild(fig);
  });
  /* padding tiles: repeats of the first works in the shuffled order (the
     ones at the opening top-left), shown as needed (in layout) so the
     block's final row is always full for whatever BCOLS layout picks.
     Real, clickable duplicates — on an endlessly repeating sheet, a
     repeat is native behaviour. */
  for(let p = 0; p < MAXPAD; p++){
    const idx = order[p];
    const fig = buildFigure(WORKS[idx], idx, 'tile padtile');
    fig.tabIndex = -1;
    fig.setAttribute('aria-hidden', 'true');
    park(fig.querySelector('img'), tabbable);
    fig.addEventListener('click', () => { if(dragDist < 10) Lightbox.open(idx); });
    g.appendChild(fig);
  }
  return g;
}

/* assign the parked srcs; each queue fires once */
function wake(list){
  for(const im of list) if(im.dataset.src){ im.src = im.dataset.src; delete im.dataset.src; }
  list.length = 0;
}
let centreWoken = false, wrapWoken = false;
function wakeCentre(){ if(!centreWoken){ centreWoken = true; wake(deferCentre); } }
function wakeWrap(){ if(!wrapWoken){ wrapWoken = true; wake(deferWrap); } }
const whenIdle = (cb, t) =>
  (window.requestIdleCallback ? requestIdleCallback(cb, { timeout: t }) : setTimeout(cb, t));

/* nine identical copies in a 3x3 patchwork; centre one is tabbable */
for(let by = 0; by < 3; by++){
  for(let bx = 0; bx < 3; bx++){
    const b = buildBlock(bx === 1 && by === 1);
    b.dataset.bx = bx;
    b.dataset.by = by;
    blocks.push(b);
    supergrid.appendChild(b);
  }
}

/* keyboard pan: focusing a tile drives the camera to it (the browser's
   own reveal-scroll is undone first — it would desync the wrap math) */
function revealTile(fig){
  canvas.scrollLeft = 0; canvas.scrollTop = 0;
  const r = fig.getBoundingClientRect();
  const m = 60;
  if(r.left < m) camX -= (m - r.left) / s;
  else if(r.right > innerWidth - m) camX += (r.right - (innerWidth - m)) / s;
  if(r.top < m) camY -= (m - r.top) / s;
  else if(r.bottom > innerHeight - m) camY += (r.bottom - (innerHeight - m)) / s;
  velX = velY = 0;
  needsRender = true;
}

/* size the cells so COLS of them span the viewport width (the zoom),
   while the block itself is BCOLS wide — several screens — with uniform
   gaps everywhere, including across the wrap seam */
function layout(){
  COLS = innerWidth <= 640 ? 3 : (innerWidth <= 1100 ? 4 : 6);
  GAP = innerWidth <= 640 ? 14 : 26;
  /* shape the block to the screen's aspect ratio so it's about as many
     screens wide as it is tall — both directions drift equally far before
     the sheet repeats (all N works spread over width*height ≈ N cells).
     wider than COLS (so it's never under one screen wide) and capped so
     the padtile budget holds. */
  BCOLS = Math.max(COLS, Math.min(16,
    Math.round(Math.sqrt(WORKS.length * innerWidth / innerHeight))));
  /* show just enough padding tiles to complete the block's last row */
  const need = (BCOLS - (WORKS.length % BCOLS)) % BCOLS;
  blocks.forEach(b => {
    b.querySelectorAll('.padtile').forEach((el, i) => {
      el.style.display = i < need ? '' : 'none';
    });
  });
  const cell = (window.innerWidth - COLS * GAP) / COLS;
  blocks.forEach(b => {
    b.style.gridTemplateColumns = `repeat(${BCOLS}, ${cell}px)`;
    b.style.gap = GAP + 'px';
    b.style.position = 'absolute';
  });
  /* measure one block, derive the wrap periods, position the copies */
  const bw = blocks[0].offsetWidth;
  const bh = blocks[0].offsetHeight;
  PW = bw + GAP;
  PH = bh + GAP;
  blocks.forEach(b => {
    b.style.left = (b.dataset.bx * PW) + 'px';
    b.style.top  = (b.dataset.by * PH) + 'px';
  });
}

/* ---- camera ---- */
let camX = 0, camY = 0, velX = 0, velY = 0, s = 1;
let dragging = false, lastX = 0, lastY = 0, dragDist = 0;
let needsRender = true;

function wrap(v, size){ return ((v % size) + size) % size; }

const clampS = v => Math.min(S_MAX, Math.max(S_MIN, v));

/* zoom towards a screen point: that point stays pinned under the
   fingers/cursor while the scale changes around it */
function zoomAt(px, py, s2){
  s2 = clampS(s2);
  camX += (px - innerWidth / 2) * (1 / s - 1 / s2);
  camY += (py - innerHeight / 2) * (1 / s - 1 / s2);
  s = s2;
  needsRender = true;
}

function render(){
  supergrid.style.transform =
    `translate3d(${innerWidth / 2 - s * (PW + wrap(camX, PW))}px, ` +
    `${innerHeight / 2 - s * (PH + wrap(camY, PH))}px, 0) scale(${s})`;
}

const FRICTION = .94;
function loop(){
  if(!dragging && !reduced && (Math.abs(velX) > .05 || Math.abs(velY) > .05)){
    camX += velX; camY += velY;
    velX *= FRICTION; velY *= FRICTION;
    needsRender = true;
  }
  if(needsRender){ render(); needsRender = false; }
  requestAnimationFrame(loop);
}

/* ---- input: drag / flick / wheel ---- */
const hint = document.getElementById('hint');
const gridintro = document.getElementById('gridintro');
let introGone = !gridintro;
/* the opening title dissolves — and the dimmed tiles rise to full —
   the moment the visitor first reaches into the sheet (drag, wheel,
   touch, or a key) */
function dismissIntro(){
  if(introGone) return;
  introGone = true;
  document.body.classList.add('intro-done');
}
/* first reach into the sheet: dismiss the intro and release every parked
   thumb (the wrap blocks included, since a pan is about to reveal them) */
function hideHint(){ if(hint) hint.classList.add('gone'); dismissIntro(); wakeCentre(); wakeWrap(); }

const pointers = new Map();
let prevMid = null, prevDist = 0;

canvas.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  hideHint();
  if(pointers.size === 1){
    dragging = true;
    canvas.classList.add('dragging');
    lastX = e.clientX; lastY = e.clientY;
    velX = velY = 0; dragDist = 0;
  } else if(pointers.size === 2){
    dragging = false;                        /* two fingers = pinch */
    const [a, b] = [...pointers.values()];
    prevMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    prevDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
});
window.addEventListener('pointermove', e => {
  if(!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if(pointers.size === 2){
    const [a, b] = [...pointers.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if(prevDist > 0) zoomAt(mid.x, mid.y, s * (dist / prevDist));
    camX -= (mid.x - prevMid.x) / s;         /* two-finger pan too */
    camY -= (mid.y - prevMid.y) / s;
    dragDist += Math.abs(mid.x - prevMid.x) + Math.abs(mid.y - prevMid.y)
              + Math.abs(dist - prevDist);
    prevMid = mid; prevDist = dist;
    needsRender = true;
  } else if(dragging){
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    camX -= dx / s; camY -= dy / s;
    dragDist += Math.abs(dx) + Math.abs(dy);
    velX = velX * .7 + (-dx / s) * .3;
    velY = velY * .7 + (-dy / s) * .3;
    needsRender = true;
  }
});
function releasePointer(e){
  pointers.delete(e.pointerId);
  if(pointers.size === 1){
    /* pinch ended with one finger down: hand back to dragging */
    const p = [...pointers.values()][0];
    dragging = true;
    lastX = p.x; lastY = p.y;
    velX = velY = 0;
  } else if(pointers.size === 0){
    dragging = false;
    canvas.classList.remove('dragging');
  }
}
window.addEventListener('pointerup', releasePointer);
window.addEventListener('pointercancel', releasePointer);
window.addEventListener('blur', () => {
  pointers.clear(); dragging = false; canvas.classList.remove('dragging');
});
window.addEventListener('wheel', e => {
  if(Lightbox.isOpen()) return;      /* don't pan or zoom behind the lightbox */
  e.preventDefault();
  hideHint();
  if(e.ctrlKey){                     /* trackpad pinch / ctrl+scroll = zoom */
    zoomAt(e.clientX, e.clientY, s * Math.exp(-e.deltaY * .0022));
  } else {
    camX += e.deltaX / s;
    camY += e.deltaY / s;
    needsRender = true;
  }
}, { passive:false });

window.addEventListener('keydown', () => { dismissIntro(); wakeCentre(); wakeWrap(); });

window.addEventListener('resize', () => { layout(); needsRender = true; });
/* re-measure once everything has arrived — a late font swap changes
   caption height, and a stale PH would show at the wrap seam. also, if the
   visitor just lingers on the intro, quietly fill in the rest of the centre
   block once idle so the sheet is ready the moment they do move. */
window.addEventListener('load', () => {
  layout(); needsRender = true;
  whenIdle(wakeCentre, 1200);
});
if(document.fonts && document.fonts.ready)
  document.fonts.ready.then(() => { layout(); needsRender = true; });

/* the lightbox itself lives in lightbox.js, shared with the field page */

/* go */
layout();
/* open on a block's interior top-left, not on a seam — so the padding
   tiles that complete the last row never show in the opening view, and
   nothing repeats until you pan to the bottom */
camX = innerWidth / 2;
camY = innerHeight / 2;
render();
loop();
