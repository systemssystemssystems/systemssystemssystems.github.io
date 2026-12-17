/* ==================================================================
   CUTOUTS — a compositor page.
   Draws a handful of transparent-background works from the manifest,
   layered and occluding at a wild scale range on the dark ground.
   A reload deals a new hand; nothing is a browse-index here.

   Reads WORKS (works.js) for entries flagged `cutout:true`. Uses the
   alpha-preserving derivative in images/cutouts/ when present and
   falls back to the full original otherwise (see make-cutouts.sh).
   `invert:true` lifts a dark-ink cutout to light so it reads on the
   ground. Loaded after works.js.

   NOTE: the on-screen controls (blend / scale / motion / count) are a
   deciding tool. Once the look is settled they can be removed and the
   chosen values hard-coded in DEFAULTS below.
   ================================================================== */
(function () {
  "use strict";

  var stage = document.getElementById('cutstage');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // build the pool from the manifest. works.js declares `const WORKS`, a
  // global lexical binding (not a property of window), same as field/grid read.
  var ALL = (typeof WORKS !== 'undefined' && WORKS) ? WORKS : [];
  var POOL = ALL.filter(function (w) { return w.cutout; }).map(function (w) {
    return {
      thumb: w.src.replace('images/', 'images/cutouts/'), // derivative tier
      full:  w.src,                                        // fallback original
      invert: !!w.invert
    };
  });

  // cutout-only extras (cutouts-extra.js) — present only on this page. Their
  // src already points at the committed derivative in images/cutouts/.
  var EXTRA = (typeof CUTOUTS_EXTRA !== 'undefined' && CUTOUTS_EXTRA) ? CUTOUTS_EXTRA : [];
  EXTRA.forEach(function (c) {
    POOL.push({ thumb: c.src, full: c.src, invert: !!c.invert });
  });

  if (!POOL.length) {
    stage.innerHTML = '<p style="position:fixed;inset:0;display:flex;align-items:center;' +
      'justify-content:center;color:var(--dim);letter-spacing:.2em">no cutouts yet</p>';
    return;
  }

  // phones get fewer, smaller pieces — a packed 20 at desktop scale is too
  // heavy on a narrow screen.
  var isMobile = innerWidth <= 640;
  // starts low now that the page is a collage tool — build up from here (0..30).
  // phones open with fewer (3) since a narrow screen packs tighter.
  var DEFAULTS = { blend: 'normal', scaleMode: 'violent', motion: 'still', count: isMobile ? 3 : 5 };
  var BASE = isMobile ? 300 : 460; // px width at scale 1
  // jagged motion is livelier on desktop (more room + power) than on phones
  var JAG_SPEED = isMobile ? 0.9 : 1.8;
  var JAG_JITTER = isMobile ? 2.6 : 5.5;
  var state = {
    blend: DEFAULTS.blend, scaleMode: DEFAULTS.scaleMode,
    motion: DEFAULTS.motion, count: Math.min(DEFAULTS.count, POOL.length + 4),
    frame: 'screen'   // 'screen' = whole window; 'phone' = a 9:16 portrait frame (desktop)
  };
  var PHONE_W = 1080, PHONE_H = 1920;   // export resolution for the phone frame
  var pieces = [];

  function pick(a) { return a[(Math.random() * a.length) | 0]; }
  function scaleFor() {
    // skewed large so pieces cover the ground and overlap (that's what fills the
    // screen and, under screen-blend, brightens); still a wide range for drama.
    return state.scaleMode === 'violent'
      ? 0.5 * Math.pow(6, Math.random())     // 0.5x - 3x, median ~1.2x
      : 0.8 + Math.random() * 0.4;           // 0.8x - 1.2x, the "messy grid"
  }
  function place(p) {
    var t = 'translate(' + p.x + 'px,' + p.y + 'px) translate(-50%,-50%)';
    if (p.rot) t += ' rotate(' + p.rot + 'deg)';
    p.el.style.transform = t;
  }

  // opts (all optional): cutout (specific pool item), x, y (place here), scale
  function spawnPiece(z, opts) {
    opts = opts || {};
    var c = opts.cutout || pick(POOL);
    var inv = (opts.invert != null) ? opts.invert : c.invert;   // per-piece colour state
    var el = document.createElement('div');
    el.className = 'cutout';
    var img = document.createElement('img');
    img.decoding = 'async';
    img.alt = '';
    img.src = c.thumb;
    (function (img, full) {                     // fall back to the original if no derivative
      img.onerror = function () { img.onerror = null; img.src = full; };
    })(img, c.full);
    // dark-ink pieces get inverted so they read light; a touch of contrast
    // firms them up. The blend mode does the rest.
    var filt = inv ? 'invert(1) contrast(1.2)' : 'contrast(1.2)';
    img.style.filter = filt;
    var s = opts.scale || scaleFor();
    el.style.width = (BASE * s) + 'px';
    el.style.mixBlendMode = state.blend;
    el.appendChild(img);
    var reg = spawnRegion();   // full window, or inside the phone frame when it's on
    var p = {
      el: el,
      x: opts.x != null ? opts.x : reg.x + Math.random() * reg.w,
      y: opts.y != null ? opts.y : reg.y + Math.random() * reg.h,
      s: s,
      vx: (Math.random() * 2 - 1),
      vy: (Math.random() * 2 - 1),
      phase: Math.random() * Math.PI * 2,       // float sway offset
      spin: (Math.random() * 2 - 1) * 0.25,     // spin speed, deg/frame
      rot: opts.rot || 0,
      z: z,                                      // paint order; raised when pinned
      pinned: false,
      baseFilter: filt,
      cut: c,                                    // which cutout — lets a piece be duplicated
      inv: inv,                                  // per-piece colour invert
      opacity: (opts.opacity != null ? opts.opacity : 1)   // per-piece opacity (web slider)
    };
    if (p.opacity !== 1) el.style.opacity = p.opacity;
    place(p);
    stage.appendChild(el);
    pieces.push(p);
    return p;
  }
  function recompose() {
    // a fresh hand isn't the shared collage any more: drop its ?c= from the address bar
    if (fromCode || /[?&]c=/.test(location.search)) {
      fromCode = false;
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
    }
    setActive(null);
    stage.innerHTML = '';
    pieces = [];
    for (var i = 0; i < state.count; i++) spawnPiece(i);
  }

  // motion loop.
  //   drift  — slow, smooth, rate tied to scale = free parallax
  //   jagged — nervous + random: abrupt direction changes and per-frame jitter
  //   float  — gentle organic sway, each piece on its own phase
  //   spin   — slow drift plus rotation (the field stays square; this page is
  //            the place to break that rule if you want it)
  var raf = null, frame = 0;
  function tick() {
    frame++;
    var m = state.motion;
    var pad = Math.max(innerWidth, innerHeight) * 0.7;
    for (var i = 0; i < pieces.length; i++) {
      var p = pieces[i];
      if (p.pinned) continue;          // pinned pieces are frozen in place
      if (m === 'jagged') {
        if (Math.random() < 0.14) { p.vx = Math.random() * 2 - 1; p.vy = Math.random() * 2 - 1; }
        p.x += p.vx * p.s * JAG_SPEED + (Math.random() - 0.5) * JAG_JITTER;
        p.y += p.vy * p.s * JAG_SPEED + (Math.random() - 0.5) * JAG_JITTER;
      } else if (m === 'float') {
        p.x += Math.sin(frame * 0.013 + p.phase) * 0.7 * p.s;
        p.y += Math.cos(frame * 0.011 + p.phase * 1.3) * 0.7 * p.s;
      } else if (m === 'spin') {
        p.x += p.vx * p.s * 0.2;
        p.y += p.vy * p.s * 0.2;
        p.rot += p.spin;
      } else { // drift
        p.x += p.vx * p.s * 0.35;
        p.y += p.vy * p.s * 0.35;
      }
      if (p.x < -pad) p.x = innerWidth + pad;
      if (p.x > innerWidth + pad) p.x = -pad;
      if (p.y < -pad) p.y = innerHeight + pad;
      if (p.y > innerHeight + pad) p.y = -pad;
      place(p);
    }
    raf = requestAnimationFrame(tick);
  }
  function setMotion(m) {
    state.motion = m;
    if (m !== 'still' && !reduce) { if (!raf) raf = requestAnimationFrame(tick); }
    else if (raf) { cancelAnimationFrame(raf); raf = null; }
    syncButtons();
  }

  // ---- pin a cutout: tap/click freezes it and brings it to front ----
  // Cutouts are mostly transparent, so a bounding-box click would almost always
  // grab a big piece's empty area. We sample each image's alpha at the tap point
  // and pin the topmost piece that's actually opaque there.
  var alphaCache = {}, zTop = 1000, active = null;
  function alphaMap(img) {
    var key = img.currentSrc || img.src;
    if (alphaCache[key]) return alphaCache[key];
    if (!(img.complete && img.naturalWidth)) return null;
    var mw = 64, mh = Math.max(1, Math.round(64 * img.naturalHeight / img.naturalWidth));
    var cv = document.createElement('canvas'); cv.width = mw; cv.height = mh;
    var ctx = cv.getContext('2d'), d;
    try { ctx.drawImage(img, 0, 0, mw, mh); d = ctx.getImageData(0, 0, mw, mh).data; }
    catch (e) { return null; }
    var a = new Uint8Array(mw * mh);
    for (var i = 0; i < mw * mh; i++) a[i] = d[i * 4 + 3];
    return (alphaCache[key] = { w: mw, h: mh, a: a });
  }
  function hitPiece(cx, cy) {
    var order = pieces.slice().sort(function (a, b) { return b.z - a.z; }); // topmost first
    for (var i = 0; i < order.length; i++) {
      var p = order[i], img = p.el.firstChild, m = alphaMap(img);
      if (!m) continue;
      var W = parseFloat(p.el.style.width), H = W * (m.h / m.w);
      var dx = cx - p.x, dy = cy - p.y;
      if (p.rot) { var r = -p.rot * Math.PI / 180, co = Math.cos(r), si = Math.sin(r), nx = dx * co - dy * si; dy = dx * si + dy * co; dx = nx; }
      var u = dx / W + 0.5, v = dy / H + 0.5;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      var ai = Math.min(m.h - 1, (v * m.h) | 0) * m.w + Math.min(m.w - 1, (u * m.w) | 0);
      if (m.a[ai] > 40) return p;
    }
    return null;
  }
  function applyFilter(p) {                    // halos follow the shape's alpha, not a bbox
    var f = p.baseFilter;
    if (p.pinned) f += ' drop-shadow(0 0 7px rgba(228,226,221,.55))';    // locked
    if (p === active) f += ' drop-shadow(0 0 6px rgba(255,255,255,.9))';  // selected
    p.el.firstChild.style.filter = f;
  }
  function pinPiece(p, on) {
    p.pinned = on;
    if (on) { p.z = ++zTop; p.el.style.zIndex = zTop; }
    applyFilter(p);
  }
  function togglePin(p) {
    pinPiece(p, !p.pinned);
    // low-count "build a collage" mode: pinning one you like drops in a fresh
    // candidate, so the composition grows piece by piece.
    if (p.pinned && state.count < 5 && pieces.length < 40) spawnPiece(pieces.length);
  }
  // Direct manipulation of pieces:
  //   tap        = pin/unpin
  //   drag       = move (when the piece isn't being animated: still mode, or pinned)
  //   wheel / trackpad pinch = resize (desktop; a pinch resizes the selection)
  //   two-finger = resize (pinch) + rotate (twist), mobile
  //   drop on bin = remove
  var bin = document.getElementById('cutbin');
  function draggable(p) { return state.motion === 'still' || p.pinned; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function resizeTo(p, s) { p.s = clamp(s, 0.03, 18); p.el.style.width = (BASE * p.s) + 'px'; place(p); }
  function removePiece(p) {
    var i = pieces.indexOf(p); if (i >= 0) pieces.splice(i, 1);
    if (p.el && p.el.parentNode) p.el.parentNode.removeChild(p.el);
  }
  function overBin(x, y) {
    if (!bin) return false;
    var r = bin.getBoundingClientRect(), pad = 26;
    return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  }

  var ptrs = {}, grab = null, pinch = null;
  function pdist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function pangle(a, b) { return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; }

  stage.addEventListener('pointerdown', function (e) {
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(ptrs);
    if (ids.length === 1) {
      var p = hitPiece(e.clientX, e.clientY);   // topmost piece actually opaque here
      // A press on a *transparent* part of the already-selected piece still grabs
      // it, so it drags reliably from anywhere (a trackpad misses opaque-only
      // hit-tests). But that must not swallow taps meant to switch selection: an
      // opaque tap on any other piece selects it (hitPiece already found it), and a
      // tap here that never becomes a drag deselects (handled in endPointer).
      var fromTransparent = false;
      if (!p && active && inRect(e.clientX, e.clientY, active.el.getBoundingClientRect())) {
        p = active; fromTransparent = true;
      }
      if (p) {
        if (!fromTransparent) setActive(p);     // opaque hit → select that piece
        grab = { p: p, ox: e.clientX - p.x, oy: e.clientY - p.y, x0: e.clientX, y0: e.clientY, moved: false, fromTransparent: fromTransparent };
        try { stage.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
      } else {
        setActive(null);                       // pressed empty canvas → deselect
      }
    } else if (ids.length === 2 && grab && draggable(grab.p)) {
      // two fingers = pinch to resize AND twist to rotate, together (one finger still moves)
      if (!grab.undone) { pushUndo(); grab.undone = true; }   // one undo step for the whole gesture
      pinch = {
        p: grab.p,
        d0: pdist(ptrs[ids[0]], ptrs[ids[1]]) || 1, s0: grab.p.s,
        a0: pangle(ptrs[ids[0]], ptrs[ids[1]]), r0: grab.p.rot
      };
      grab.moved = true;
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    }
  });
  stage.addEventListener('pointermove', function (e) {
    if (!ptrs[e.pointerId]) return;
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (pinch) {
      var ids = Object.keys(ptrs);
      if (ids.length >= 2) {
        // twist both fingers to rotate; set rot first, then resizeTo (it calls place())
        pinch.p.rot = (((pinch.r0 + (pangle(ptrs[ids[0]], ptrs[ids[1]]) - pinch.a0)) % 360) + 360) % 360;
        resizeTo(pinch.p, pinch.s0 * (pdist(ptrs[ids[0]], ptrs[ids[1]]) / pinch.d0));
        if (active === pinch.p) { syncSize(); syncRot(); }
      }
      return;
    }
    if (!grab) return;
    if (!grab.moved && (Math.abs(e.clientX - grab.x0) > 5 || Math.abs(e.clientY - grab.y0) > 5)) {
      grab.moved = true;
      if (draggable(grab.p)) { pushUndo(); grab.undone = true; grab.p.z = ++zTop; grab.p.el.style.zIndex = zTop; }  // snapshot pre-move, then lift to front
    }
    if (grab.moved && draggable(grab.p)) {
      grab.p.x = e.clientX - grab.ox; grab.p.y = e.clientY - grab.oy; place(grab.p);
      if (bin) { bin.classList.add('show'); bin.classList.toggle('over', overBin(e.clientX, e.clientY)); }
    }
  });
  function endPointer(e) {
    var droppedOnBin = grab && grab.moved && draggable(grab.p) && overBin(e.clientX, e.clientY);
    delete ptrs[e.pointerId];
    if (pinch) {
      if (Object.keys(ptrs).length < 2) { pinch = null; grab = null; if (bin) bin.classList.remove('show', 'over'); }
      return;
    }
    if (grab) {
      // tap (no move) already selected on pointerdown; a move that ends on the
      // bin removes the piece; a tap on a transparent bit of the selected piece
      // (never a drag) deselects, so you can clear a selection without hunting for
      // truly-empty canvas outside a big piece's bounding box
      if (grab.moved && droppedOnBin) { removePiece(grab.p); if (active === grab.p) setActive(null); }
      else if (!grab.moved && grab.fromTransparent) setActive(null);
      grab = null; if (bin) bin.classList.remove('show', 'over');
    }
  }
  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', endPointer);

  // desktop resize via wheel / trackpad pinch. Chrome & Firefox report a
  // trackpad pinch as a wheel event with ctrlKey set; when a piece is selected
  // we resize *that* piece, so the pinch works wherever the cursor is (it needn't
  // sit on an opaque pixel). A plain wheel keeps resizing whatever's under the
  // cursor, locked onto the piece you started on so a growing piece can't slip away.
  var wheelTarget = null, wheelTimer = null;
  stage.addEventListener('wheel', function (e) {
    e.preventDefault();   // always — stops a trackpad pinch zooming the page over the canvas
    var pinchGesture = e.ctrlKey;            // a trackpad pinch, not a plain scroll
    var fresh = !wheelTarget;
    var p = (pinchGesture && active) ? active
          : (wheelTarget && pieces.indexOf(wheelTarget) >= 0) ? wheelTarget
          : hitPiece(e.clientX, e.clientY);
    // the selection is always resizable (same as its slider); a piece merely
    // under the cursor must be draggable (still / pinned) to be touched
    if (!p || (p !== active && !draggable(p))) return;
    if (fresh) pushUndo();   // one undo step per continuous wheel-resize
    wheelTarget = p;
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(function () { wheelTarget = null; }, 260);
    // proportional to the gesture: a pinch sends small deltas, so it needs a
    // bigger factor than a mouse wheel to feel responsive. Both still reach the
    // extremes (0.03x speck .. 18x fills-the-screen).
    resizeTo(p, p.s * Math.exp(-e.deltaY * (pinchGesture ? 0.02 : 0.0015)));
    if (active === p) syncSize();
  }, { passive: false });

  // Safari reports a trackpad pinch as gesture* events (not a ctrl-wheel), so
  // handle those too: resize the selected piece (or the one under the cursor).
  var gTarget = null, gS0 = 1;
  stage.addEventListener('gesturestart', function (e) {
    e.preventDefault();
    gTarget = active || hitPiece(e.clientX, e.clientY);
    if (!gTarget || (gTarget !== active && !draggable(gTarget))) { gTarget = null; return; }
    gS0 = gTarget.s;
    pushUndo();   // one undo step per pinch
  }, { passive: false });
  stage.addEventListener('gesturechange', function (e) {
    e.preventDefault();
    if (!gTarget || pieces.indexOf(gTarget) < 0) return;
    resizeTo(gTarget, gS0 * e.scale);        // e.scale is cumulative from gesturestart (1 = no change)
    if (active === gTarget) syncSize();
  }, { passive: false });
  stage.addEventListener('gestureend', function (e) { e.preventDefault(); gTarget = null; }, { passive: false });

  // ---- selection: click a piece to select it; the 'size' row + lock + remove
  // act on the selection. The slider is the most dependable resize on web, with
  // trackpad pinch and the wheel as alternatives (all kept in sync). ----
  var editRows = document.querySelectorAll('.cedit');
  var sizeEl = document.getElementById('cutsize');
  var rotEl = document.getElementById('cutrot');
  var lockEl = document.getElementById('cutlock');
  var delEl = document.getElementById('cutdel');
  var dupEl = document.getElementById('cutdup');
  var pinvEl = document.getElementById('cutpinv');
  var SLO = Math.log(0.03), SHI = Math.log(18);
  function showEdit(on) { for (var i = 0; i < editRows.length; i++) editRows[i].classList.toggle('show', on); }
  function syncSize() { if (active && sizeEl) sizeEl.value = Math.round((Math.log(clamp(active.s, 0.03, 18)) - SLO) / (SHI - SLO) * 1000); }
  function syncRot() { if (active && rotEl) rotEl.value = (((Math.round(active.rot) % 360) + 360) % 360); }
  function setActive(p) {
    var prev = active; active = p;
    if (prev && prev !== p) applyFilter(prev);
    if (p) {
      p.z = ++zTop; p.el.style.zIndex = zTop; applyFilter(p);
      showEdit(true);
      if (lockEl) { lockEl.classList.toggle('on', !!p.pinned); lockEl.setAttribute('aria-pressed', p.pinned ? 'true' : 'false'); }
      if (pinvEl) { pinvEl.classList.toggle('on', !!p.inv); pinvEl.setAttribute('aria-pressed', p.inv ? 'true' : 'false'); }
      syncSize(); syncRot(); syncOpacity();
    } else showEdit(false);
  }
  if (sizeEl) {
    sizeEl.addEventListener('input', function () { if (active) { sliderSnap(); resizeTo(active, Math.exp(SLO + (SHI - SLO) * (+sizeEl.value / 1000))); } });
    sizeEl.addEventListener('change', sliderDone);
  }
  if (rotEl) {
    rotEl.addEventListener('input', function () { if (active) { sliderSnap(); active.rot = +rotEl.value; place(active); } });
    rotEl.addEventListener('change', sliderDone);
  }

  // fine nudges (web only — hidden on phones): the sliders sweep coarse, these
  // +/- give an exact small step for the last bit of precision a trackpad can't.
  function nudgeSize(dir) { if (active) { pushUndo(); resizeTo(active, active.s * Math.pow(1.05, dir)); syncSize(); } }   // ~5% per click
  function nudgeRot(dir) { if (active) { pushUndo(); active.rot = ((Math.round(active.rot) + dir * 2) % 360 + 360) % 360; place(active); syncRot(); } }   // 2° per click
  function nudge(id, fn, dir) { var b = document.getElementById(id); if (b) b.addEventListener('click', function () { fn(dir); }); }
  nudge('cutsizedn', nudgeSize, -1); nudge('cutsizeup', nudgeSize, 1);
  nudge('cutrotdn', nudgeRot, -1); nudge('cutrotup', nudgeRot, 1);
  if (lockEl) lockEl.addEventListener('click', function () {
    if (!active) return;
    pushUndo();
    pinPiece(active, !active.pinned);
    lockEl.classList.toggle('on', active.pinned);
    lockEl.setAttribute('aria-pressed', active.pinned ? 'true' : 'false');
  });
  if (delEl) delEl.addEventListener('click', function () { if (active) { pushUndo(); removePiece(active); setActive(null); } });
  if (dupEl) dupEl.addEventListener('click', function () {
    if (!active) return;   // copy the selected piece (same cutout, size, rotation, colour, opacity), offset a touch
    pushUndo();
    var p = spawnPiece(pieces.length, { cutout: active.cut, x: active.x + 30, y: active.y + 30, scale: active.s, rot: active.rot, invert: active.inv, opacity: active.opacity });
    setActive(p);
  });
  if (pinvEl) pinvEl.addEventListener('click', function () {
    if (!active) return;   // invert just this piece's colour
    pushUndo();
    active.inv = !active.inv;
    active.baseFilter = active.inv ? 'invert(1) contrast(1.2)' : 'contrast(1.2)';
    applyFilter(active);
    pinvEl.classList.toggle('on', active.inv);
    pinvEl.setAttribute('aria-pressed', active.inv ? 'true' : 'false');
  });

  // ---- opacity (web only): a slider fades the selected piece ----
  var opacEl = document.getElementById('cutopac');
  function setOpacity(p, v) { p.opacity = clamp(v, 0.05, 1); p.el.style.opacity = p.opacity; }
  function syncOpacity() { if (active && opacEl) opacEl.value = Math.round((active.opacity != null ? active.opacity : 1) * 100); }

  // ---- undo (web only): snapshot the composition before each edit and rebuild
  // it on undo. One mechanism covers add / remove / move / resize / rotate /
  // opacity / recompose, so there's no per-action inverse to maintain. ----
  var undoStack = [], UNDO_CAP = 80, undoBtn = document.getElementById('cutundo');
  function snapPieces() {
    return pieces.map(function (p) {
      return { cut: p.cut, x: p.x, y: p.y, s: p.s, rot: p.rot, inv: p.inv, pinned: p.pinned, opacity: (p.opacity != null ? p.opacity : 1), z: p.z };
    });
  }
  function updateUndo() { if (undoBtn) undoBtn.disabled = undoStack.length === 0; }
  function pushUndo() { undoStack.push(snapPieces()); if (undoStack.length > UNDO_CAP) undoStack.shift(); updateUndo(); }
  function restoreSnapshot(snap) {
    setActive(null);
    stage.innerHTML = ''; pieces = [];
    var maxZ = zTop;
    snap.slice().sort(function (a, b) { return a.z - b.z; }).forEach(function (e) {   // ascending z → DOM order = paint order
      var p = spawnPiece(e.z, { cutout: e.cut, x: e.x, y: e.y, scale: e.s, rot: e.rot, invert: e.inv, opacity: e.opacity });
      p.z = e.z; p.pinned = e.pinned;
      if (e.pinned) p.el.style.zIndex = e.z;
      if (e.z > maxZ) maxZ = e.z;
      applyFilter(p);
    });
    zTop = maxZ;
  }
  function undo() { if (undoStack.length) { restoreSnapshot(undoStack.pop()); updateUndo(); } }
  if (undoBtn) undoBtn.addEventListener('click', undo);
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); }
  });

  // sliders (size / rotate / opacity) = one undo step per drag: snapshot at the
  // first 'input' (active still holds the pre-drag value), reset on 'change'
  var sliderDirty = false;
  function sliderSnap() { if (!sliderDirty) { sliderDirty = true; pushUndo(); } }
  function sliderDone() { sliderDirty = false; }
  if (opacEl) {
    opacEl.addEventListener('input', function () { if (active) { sliderSnap(); setOpacity(active, +opacEl.value / 100); } });
    opacEl.addEventListener('change', sliderDone);
  }

  // block the browser's own pinch-zoom / gesture navigation on this page so a
  // trackpad pinch can't zoom the page or pop the tab overview
  document.addEventListener('wheel', function (e) { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) {
    document.addEventListener(t, function (e) { e.preventDefault(); }, { passive: false });
  });

  // ---- capture the current frame as a PNG. Redrawn to a canvas so a 'with
  // background' save looks like the site: paper texture + top vignette under the
  // pieces and film grain over them (the page's own background layers). The
  // legibility scrims are deliberately NOT drawn — they only exist to make the
  // controls readable, so they'd just darken the saved artwork. The transient
  // selection / lock halos are left out too (drawn with each piece's baseFilter). ----
  var BLEND_MAP = { normal: 'source-over', screen: 'screen', lighten: 'lighten', difference: 'difference', exclusion: 'exclusion', multiply: 'multiply' };

  // preload the two image layers the page paints itself with, so they're ready
  // by the time you hit save (skipped gracefully if not yet decoded)
  var texImg = new Image(); texImg.src = 'images/texture.png';
  var grainImg = new Image();
  var grainEl = document.querySelector('.grain');
  if (grainEl) {
    var gbg = getComputedStyle(grainEl).backgroundImage.match(/url\(["']?(.*?)["']?\)/);
    if (gbg) grainImg.src = gbg[1];
  }

  function fillTiled(ctx, W, H, img, tileW) {   // repeat img from 0,0 at tileW wide (height keeps ratio)
    if (!(img.complete && img.naturalWidth)) return;
    var tw = tileW, th = tw * (img.naturalHeight / img.naturalWidth);
    var pat = ctx.createPattern(img, 'repeat');
    if (pat && pat.setTransform) { pat.setTransform(new DOMMatrix([tw / img.naturalWidth, 0, 0, th / img.naturalHeight, 0, 0])); ctx.fillStyle = pat; ctx.fillRect(0, 0, W, H); }
    else { for (var y = 0; y < H; y += th) for (var x = 0; x < W; x += tw) ctx.drawImage(img, x, y, tw, th); }
  }
  function drawGround(ctx, W, H, k) {            // body background: ground + texture.png + top vignette
    ctx.fillStyle = '#08080a'; ctx.fillRect(0, 0, W, H);
    fillTiled(ctx, W, H, texImg, 500 * k);
    var g = ctx.createRadialGradient(W * 0.5, -0.2 * H, 0, W * 0.5, -0.2 * H, Math.max(W, H));
    g.addColorStop(0, 'rgba(18,18,21,0.5)'); g.addColorStop(0.6, 'rgba(18,18,21,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function drawGrain(ctx, W, H, k) {            // the .grain SVG noise, at its live opacity + animation offset
    if (!(grainImg.complete && grainImg.naturalWidth)) return;
    var ts = 300 * k, tx = 0, ty = 0;
    if (grainEl) {
      var tr = getComputedStyle(grainEl).transform;
      if (tr && tr !== 'none') { try { var m = new DOMMatrix(tr); tx = m.m41 * k; ty = m.m42 * k; } catch (e) {} }
    }
    var ox = ((-100 * k + tx) % ts + ts) % ts, oy = ((-100 * k + ty) % ts + ts) % ts;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = parseFloat(grainEl ? getComputedStyle(grainEl).opacity : '0.09') || 0.09;
    var pat = ctx.createPattern(grainImg, 'repeat');
    if (pat && pat.setTransform) { pat.setTransform(new DOMMatrix([ts / grainImg.naturalWidth, 0, 0, ts / grainImg.naturalHeight, ox, oy])); ctx.fillStyle = pat; ctx.fillRect(0, 0, W, H); }
    else { for (var y = oy - ts; y < H; y += ts) for (var x = ox - ts; x < W; x += ts) ctx.drawImage(grainImg, x, y, ts, ts); }
    ctx.restore();
  }
  function drawComposition(k, opts, cv) {
    cv = cv || document.createElement('canvas');   // reusable target (the recorder passes one)
    cv.width = Math.round(innerWidth * k); cv.height = Math.round(innerHeight * k);   // assigning size also clears + resets state
    var W = cv.width, H = cv.height, ctx = cv.getContext('2d');
    if (opts.background) drawGround(ctx, W, H, k);              // ground + texture + vignette, under the pieces
    var order = pieces.slice().sort(function (a, b) { return a.z - b.z; }); // bottom-up
    for (var i = 0; i < order.length; i++) {
      var p = order[i], img = p.el.firstChild;
      if (!(img.complete && img.naturalWidth)) continue;
      var w = parseFloat(p.el.style.width) * k, h = w * (img.naturalHeight / img.naturalWidth);
      ctx.save();
      ctx.globalCompositeOperation = BLEND_MAP[state.blend] || 'source-over';
      ctx.globalAlpha = (p.opacity != null ? p.opacity : 1);       // per-piece opacity
      try { ctx.filter = p.baseFilter || 'none'; } catch (e) {}   // colour only — no halo
      ctx.translate(p.x * k, p.y * k);
      if (p.rot) ctx.rotate(p.rot * Math.PI / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    if (opts.background) drawGrain(ctx, W, H, k);   // grain over the pieces (scrims are UI-only, left out)
    // negative look: invert the whole stack's RGB but keep alpha — matches the
    // page's filter:invert(1), and (without a background) keeps the pieces cut out
    if (opts.negative) {
      ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
      try {
        var im = ctx.getImageData(0, 0, W, H), a = im.data;
        for (var j = 0; j < a.length; j += 4) { a[j] = 255 - a[j]; a[j + 1] = 255 - a[j + 1]; a[j + 2] = 255 - a[j + 2]; }
        ctx.putImageData(im, 0, 0);
      } catch (e) {}
    }
    return cv;
  }
  function exportImage(opts) {
    opts = opts || { background: true, negative: false };
    var cv;
    if (state.frame === 'phone') {
      // render the whole window at a scale that makes the frame region PHONE_W
      // wide, then crop that region out to an exact PHONE_W x PHONE_H canvas
      var r = phoneRect(), k = PHONE_W / r.w;
      var full = drawComposition(k, opts);
      cv = document.createElement('canvas'); cv.width = PHONE_W; cv.height = PHONE_H;
      cv.getContext('2d').drawImage(full, Math.round(r.x * k), Math.round(r.y * k), Math.round(r.w * k), Math.round(r.h * k), 0, 0, PHONE_W, PHONE_H);
    } else {
      var k2 = Math.max(1.3, Math.min(2, window.devicePixelRatio || 1));
      cv = drawComposition(k2, opts);
    }
    var url;
    try { url = cv.toDataURL('image/png'); } catch (e) { return; }  // synchronous + reliable
    var a = document.createElement('a');
    a.href = url;
    a.download = 'systemssystemssystems-collage-' + Date.now() + '.png';
    a.target = '_blank';                   // iOS ignores download: opens the image to long-press-save
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---- record a short clip of the motion to a .webm (web only). Each animation
  // frame is drawn into a canvas; canvas.captureStream() + MediaRecorder encode
  // it — all native, no dependency. Bounded (~REC_MS) and one-shot, and the
  // recorder streams to the blob incrementally, so it can't pile up in memory. ----
  var REC_MS = 3000, REC_FPS = 24, REC_MAXPX = 1280;   // cap the long side for a smooth capture
  var recBtn = document.getElementById('cutrec');
  var recSupported = !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
  function recMime() {
    var t = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (var i = 0; i < t.length; i++) { try { if (MediaRecorder.isTypeSupported(t[i])) return t[i]; } catch (e) {} }
    return '';
  }
  var recording = false;
  function updateRecUI(on, secs) {
    if (!recBtn) return;
    recBtn.classList.toggle('rec', on);
    recBtn.disabled = on;
    recBtn.textContent = on ? ('recording' + (secs != null ? ' ' + secs : '')) : 'record';
  }
  function recordClip() {
    if (recording || !recSupported) return;
    var mime = recMime(); if (!mime) return;
    recording = true; setActive(null); updateRecUI(true, Math.round(REC_MS / 1000));
    var opts = { background: true, negative: document.body.classList.contains('page-inverted') };  // record what's on screen
    var phone = state.frame === 'phone', pr = phone ? phoneRect() : null;
    var k, ow, oh, cx, cy, cw, ch;
    if (phone) { k = PHONE_W / pr.w; ow = PHONE_W; oh = PHONE_H; cx = pr.x * k; cy = pr.y * k; cw = pr.w * k; ch = pr.h * k; }
    else { k = Math.min(1, REC_MAXPX / Math.max(innerWidth, innerHeight)); ow = Math.round(innerWidth * k); oh = Math.round(innerHeight * k); cx = 0; cy = 0; cw = ow; ch = oh; }
    var recCanvas = document.createElement('canvas'); recCanvas.width = ow; recCanvas.height = oh;
    var rctx = recCanvas.getContext('2d'), scratch = document.createElement('canvas');
    function drawFrame() {
      var full = drawComposition(k, opts, scratch);
      rctx.drawImage(full, Math.round(cx), Math.round(cy), Math.round(cw), Math.round(ch), 0, 0, ow, oh);
    }
    var stream = recCanvas.captureStream(REC_FPS), chunks = [];
    var mr = new MediaRecorder(stream, { mimeType: mime });
    mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = function () {
      var url = URL.createObjectURL(new Blob(chunks, { type: mime }));
      var a = document.createElement('a'); a.href = url; a.download = 'systemssystemssystems-collage-' + Date.now() + '.webm';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      recording = false; updateRecUI(false);
    };
    var start = performance.now(), lastDraw = 0, raf;
    function loop(now) {
      if (now - lastDraw >= 1000 / REC_FPS - 1) { drawFrame(); lastDraw = now; }
      updateRecUI(true, Math.max(0, Math.ceil((REC_MS - (now - start)) / 1000)));
      if (now - start >= REC_MS) { cancelAnimationFrame(raf); try { mr.stop(); } catch (e) { recording = false; updateRecUI(false); } return; }
      raf = requestAnimationFrame(loop);
    }
    try { mr.start(); } catch (e) { recording = false; updateRecUI(false); return; }
    drawFrame(); raf = requestAnimationFrame(loop);
  }
  if (recBtn) {
    if (!recSupported || !recMime()) { recBtn.disabled = true; recBtn.title = 'clip recording needs a Chromium/Firefox browser'; }
    else recBtn.addEventListener('click', recordClip);
  }

  // ---- 'save' opens a small 'save & edit' menu in place of the controls, where
  // you set how the frame is written before downloading it. (Draft.) ----
  var expOpts = { background: true, negative: false };
  function syncExport() {
    document.querySelectorAll('#expbg button').forEach(function (b) { b.classList.toggle('on', (b.dataset.v === 'with') === expOpts.background); });
    document.querySelectorAll('#explook button').forEach(function (b) { b.classList.toggle('on', (b.dataset.v === 'negative') === expOpts.negative); });
  }
  function setSaving(on) {
    document.body.classList.toggle('saving', on);
    if (on) {
      if (state.motion !== 'still') setMotion('still');   // freeze: what you save/share is what you see
      setActive(null);   // drop any selection halo before saving
      expOpts.negative = document.body.classList.contains('page-inverted');   // default to matching the screen
      syncExport();
    }
  }
  var saveBtn = document.getElementById('cutsave');
  if (saveBtn) saveBtn.addEventListener('click', function () { setSaving(true); });
  var expBack = document.getElementById('expback');
  if (expBack) expBack.addEventListener('click', function () { setSaving(false); });
  var expDl = document.getElementById('expdownload');
  if (expDl) expDl.addEventListener('click', function () { exportImage(expOpts); setSaving(false); });   // download, then back to the controls

  // ---- invert the whole page (negative look) ----
  var invertBtn = document.getElementById('cutinvert');
  function setPageInverted(on) {
    document.body.classList.toggle('page-inverted', on);
    if (invertBtn) { invertBtn.classList.toggle('on', on); invertBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  }
  if (invertBtn) invertBtn.addEventListener('click', function () {
    setPageInverted(!document.body.classList.contains('page-inverted'));
  });

  // controls toggle (phones only, hidden on desktop by CSS): the dev rows
  // (blend / scale / motion / count / actions) collapse behind this so a phone
  // opens clean. The per-piece edit rows still appear on their own when a piece
  // is selected, so editing stays one tap away regardless of this toggle.
  var ctrlsBtn = document.getElementById('cutctrls');
  if (ctrlsBtn) ctrlsBtn.addEventListener('click', function () {
    var on = document.body.classList.toggle('panel-open');
    ctrlsBtn.classList.toggle('on', on);
    ctrlsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    ctrlsBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
  });

  // clear view: hide all the chrome (marks, panel, tray, bin) for a clean look;
  // the little toggle itself stays so you can bring it back
  var clearBtn = document.getElementById('cutclear');
  if (clearBtn) clearBtn.addEventListener('click', function () {
    var on = document.body.classList.toggle('clear');
    clearBtn.classList.toggle('on', on);
    clearBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    clearBtn.textContent = on ? 'show ui' : 'hide ui';   // label the actual action, not "clear"
    if (on) setActive(null);   // drop the selection halo too
  });

  // ---- cutout palette (right-edge tray): drag a specific cutout onto the
  // canvas to place it, or (mobile) tap one to drop it in. Placed pieces land
  // unpinned so motion applies to them (tap to pin/lock in place). ----
  var tray = document.getElementById('cuttray');
  var trayItems = document.getElementById('trayItems');
  var trayHandle = document.getElementById('trayHandle');

  function dropCutout(cutout, x, y) {
    pushUndo();   // adding a piece from the tray is one undo step
    var s = 0.9 + Math.random() * 0.5;
    // left unpinned so the motion effects apply to it when motion is on; in
    // still mode it simply stays where you dropped it (tap it to pin/lock).
    spawnPiece(pieces.length, { cutout: cutout, x: x, y: y, scale: s });
  }
  function centreDrop(cutout) {
    dropCutout(cutout, innerWidth / 2 + (Math.random() * 90 - 45), innerHeight * 0.42 + (Math.random() * 90 - 45));
  }

  if (tray && trayItems) {
    POOL.forEach(function (c) {
      var it = document.createElement('div');
      it.className = 'tray-item';
      var im = document.createElement('img');
      im.src = c.thumb; im.alt = ''; im.draggable = false;
      im.style.filter = c.invert ? 'invert(1)' : 'none';
      (function (im, full) { im.onerror = function () { im.onerror = null; im.src = full; }; })(im, c.full);
      it.appendChild(im);
      it.addEventListener('pointerdown', function (e) { startDrag(e, c, im, it); });
      trayItems.appendChild(it);
    });
    if (trayHandle) trayHandle.addEventListener('click', function () {
      var open = tray.classList.toggle('open');
      trayHandle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // Drag a cutout out of the tray onto the canvas — mouse or touch. On touch the
  // tray still scrolls vertically (touch-action:pan-y): a mostly-horizontal drag
  // pulls the cutout out, a vertical swipe scrolls the strip, a tap adds at centre.
  var drag = null;
  function startDrag(e, cutout, srcImg, itemEl) {
    if (e.button != null && e.button !== 0) return;
    if (e.pointerType === 'mouse') e.preventDefault();
    drag = { cutout: cutout, src: srcImg, item: itemEl, type: e.pointerType,
             x0: e.clientX, y0: e.clientY, active: false, scroll: false, ghost: null };
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
    window.addEventListener('pointercancel', onDragCancel);
  }
  function moveGhost(x, y) { if (drag && drag.ghost) { drag.ghost.style.left = x + 'px'; drag.ghost.style.top = y + 'px'; } }
  function onDragMove(e) {
    if (!drag || drag.scroll) return;
    var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.active) {
      if ((drag.type === 'mouse' || Math.abs(dx) >= Math.abs(dy)) && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        drag.active = true;
        if (tray) tray.classList.add('open');
        var ghost = document.createElement('div'); ghost.className = 'drag-ghost';
        var g = document.createElement('img'); g.src = drag.src.src; g.style.filter = drag.src.style.filter;
        ghost.appendChild(g); document.body.appendChild(ghost);
        drag.ghost = ghost; ghost.classList.add('show');
      } else if (Math.abs(dy) > 10) { drag.scroll = true; return; }  // vertical → let the strip scroll
      else return;
    }
    moveGhost(e.clientX, e.clientY);
  }
  function onDragUp(e) {
    if (!drag) return;
    if (drag.active) {
      var overTray = tray && inRect(e.clientX, e.clientY, tray.getBoundingClientRect());
      if (!overTray) dropCutout(drag.cutout, e.clientX, e.clientY);
    } else if (!drag.scroll) { centreDrop(drag.cutout); flash(drag.item); }  // a tap → add at centre
    cleanupDrag();
  }
  function onDragCancel() { cleanupDrag(); }
  function cleanupDrag() {
    if (!drag) return;
    if (drag.ghost) drag.ghost.remove();
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragUp);
    window.removeEventListener('pointercancel', onDragCancel);
    drag = null;
  }
  function flash(el) { if (!el) return; el.classList.add('added'); setTimeout(function () { el.classList.remove('added'); }, 220); }
  function inRect(x, y, r) { return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }

  // ---- phone (9:16) frame: compose inside a portrait rectangle and export it
  // at PHONE_W x PHONE_H. Desktop only (a phone is already phone-shaped). ----
  var frameEl = document.getElementById('phoneframe');
  function phoneRect() {                       // the frame's on-screen rectangle, fit into the window
    var TW = 9, TH = 16, h = innerHeight, w = h * TW / TH;
    if (w > innerWidth) { w = innerWidth; h = w * TH / TW; }
    return { x: (innerWidth - w) / 2, y: (innerHeight - h) / 2, w: w, h: h };
  }
  function positionFrame() {
    if (!frameEl) return;
    var r = phoneRect();
    frameEl.style.left = r.x + 'px'; frameEl.style.top = r.y + 'px';
    frameEl.style.width = r.w + 'px'; frameEl.style.height = r.h + 'px';
  }
  function spawnRegion() {                      // where fresh pieces land
    if (state.frame === 'phone') { var r = phoneRect(); return { x: r.x - r.w * 0.05, y: r.y, w: r.w * 1.1, h: r.h }; }
    return { x: -0.1 * innerWidth, y: -0.1 * innerHeight, w: 1.2 * innerWidth, h: 1.2 * innerHeight };
  }
  function setFrame(v) {
    state.frame = v;
    document.body.classList.toggle('frame-phone', v === 'phone');
    if (v === 'phone') positionFrame();
    lastView = viewRect();               // a shared collage re-fits against the current view
    syncButtons();
  }


  // ---- collage codes: the whole composition written as a short text code, so
  // a collage can be shared as a link (cutouts.html?c=CODE) and rebuilt exactly.
  // (Later the same code can ride along with a print order.)
  //
  // Layout of the code (bytes, then base64url so it's safe in a URL):
  //   header, 6 bytes: version · blend+flags · view width (2) · view height (2)
  //     flags: 8 = page inverted, 16 = made in the phone frame
  //   then 11 bytes per piece, bottom-most first (that order IS the stacking):
  //     cutout key (2) · x (2) · y (2) · size (2) · rotation (2) · flags+opacity (1)
  // Positions and sizes are stored relative to the "view" (the window, or the
  // phone frame), so a collage made on a phone fits itself to a laptop and back.
  // Cutouts are named by a 16-bit fingerprint of their filename, not their place
  // in the list, so adding new works to works.js never breaks old links.
  var CODE_VERSION = 1, PIECE_BYTES = 11, HEAD_BYTES = 6;
  function cutKey(c) {                          // FNV-1a hash of the filename, folded to 16 bits
    var s = c.thumb.split('/').pop(), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return ((h >>> 16) ^ h) & 0xffff;
  }
  var BY_KEY = {};
  POOL.forEach(function (c) { var k = cutKey(c); if (!BY_KEY[k]) BY_KEY[k] = c; });

  function viewRect() {                         // the area a collage is "of"
    return state.frame === 'phone' ? phoneRect() : { x: 0, y: 0, w: innerWidth, h: innerHeight };
  }
  // squeeze a number in lo..hi into 0..65535 (and back)
  function q16(v, lo, hi) { return Math.round(clamp((v - lo) / (hi - lo), 0, 1) * 65535); }
  function uq16(q, lo, hi) { return lo + (q / 65535) * (hi - lo); }
  var POS_LO = -2, POS_HI = 3;                  // pieces may sit well off the edges
  var SIZE_LO = -7, SIZE_HI = 4;                // log of (piece width / view width)

  function encodeCollage(view) {
    view = view || viewRect();
    var W = clamp(Math.round(view.w), 1, 65535), H = clamp(Math.round(view.h), 1, 65535);
    var flags = (Math.max(0, BLENDS.indexOf(state.blend)) & 7)
              | (document.body.classList.contains('page-inverted') ? 8 : 0)
              | (state.frame === 'phone' ? 16 : 0);
    var b = [CODE_VERSION, flags, W >> 8, W & 255, H >> 8, H & 255];
    pieces.slice().sort(function (a, c) { return a.z - c.z; }).forEach(function (p) {
      var k = cutKey(p.cut);
      var qx = q16((p.x - view.x) / W, POS_LO, POS_HI);
      var qy = q16((p.y - view.y) / H, POS_LO, POS_HI);
      var qs = q16(Math.log(Math.max(1e-6, parseFloat(p.el.style.width) / W)), SIZE_LO, SIZE_HI);
      var rot = Math.round(((((p.rot || 0) % 360) + 360) % 360) / 360 * 65536) & 0xffff;
      var op = Math.round((clamp(p.opacity != null ? p.opacity : 1, 0.05, 1) - 0.05) / 0.95 * 63);
      b.push(k >> 8, k & 255, qx >> 8, qx & 255, qy >> 8, qy & 255, qs >> 8, qs & 255, rot >> 8, rot & 255,
             (p.inv ? 128 : 0) | (p.pinned ? 64 : 0) | op);
    });
    return btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeCollage(code) {                // → a plain description, or null if it isn't a valid code
    var s, b = [];
    try { s = atob(String(code).replace(/-/g, '+').replace(/_/g, '/')); } catch (e) { return null; }
    for (var i = 0; i < s.length; i++) b.push(s.charCodeAt(i));
    if (b.length < HEAD_BYTES || b[0] !== CODE_VERSION || (b.length - HEAD_BYTES) % PIECE_BYTES) return null;
    var d = {
      blend: BLENDS[b[1] & 7] || 'normal', inverted: !!(b[1] & 8), phone: !!(b[1] & 16),
      W: (b[2] << 8) | b[3], H: (b[4] << 8) | b[5], items: []
    };
    if (!d.W || !d.H) return null;
    for (var j = HEAD_BYTES; j < b.length && d.items.length < 60; j += PIECE_BYTES) {
      var cut = BY_KEY[(b[j] << 8) | b[j + 1]];
      if (!cut) continue;                       // a cutout that's since been removed: skip it
      d.items.push({
        cut: cut,
        u: uq16((b[j + 2] << 8) | b[j + 3], POS_LO, POS_HI),
        v: uq16((b[j + 4] << 8) | b[j + 5], POS_LO, POS_HI),
        r: Math.exp(uq16((b[j + 6] << 8) | b[j + 7], SIZE_LO, SIZE_HI)),
        rot: ((b[j + 8] << 8) | b[j + 9]) / 65536 * 360,
        inv: !!(b[j + 10] & 128), pinned: !!(b[j + 10] & 64),
        opacity: 0.05 + (b[j + 10] & 63) / 63 * 0.95
      });
    }
    return d;
  }

  // lay a decoded collage out, fitted (whole, centred) into this screen's view
  function buildCollage(d) {
    setActive(null);
    state.blend = d.blend;
    setPageInverted(d.inverted);
    setFrame(d.phone && !isMobile ? 'phone' : 'screen');   // phones are already phone-shaped
    var T = viewRect(), f = Math.min(T.w / d.W, T.h / d.H);
    var ox = T.x + (T.w - d.W * f) / 2, oy = T.y + (T.h - d.H * f) / 2;
    stage.innerHTML = ''; pieces = [];
    d.items.forEach(function (it) {
      var p = spawnPiece(pieces.length, {
        cutout: it.cut, x: ox + it.u * d.W * f, y: oy + it.v * d.H * f,
        scale: it.r * d.W * f / BASE, rot: it.rot, invert: it.inv, opacity: it.opacity
      });
      p.pinned = it.pinned;
      p.z = ++zTop; p.el.style.zIndex = p.z;   // keep the exact stacking order
      applyFilter(p);
    });
    state.count = Math.min(30, pieces.length);
    syncButtons();
  }

  // opened from a shared link? rebuild it. false = no (or a broken) code.
  var fromCode = false;
  function loadFromLink() {
    var m = location.search.match(/[?&]c=([A-Za-z0-9_-]+)/);
    var d = m && decodeCollage(m[1]);
    if (!d) return false;
    buildCollage(d);
    fromCode = true;
    return true;
  }

  // the link for what's on screen now: puts it in the address bar too, then
  // hands it to the phone's share sheet, or copies it on a computer
  var shareBtn = document.getElementById('expshare');
  function shareLink() {
    var url = location.origin + location.pathname + '?c=' + encodeCollage();
    try { history.replaceState(null, '', url); } catch (e) {}
    function said(t) {
      if (!shareBtn) return;
      shareBtn.textContent = t;
      setTimeout(function () { shareBtn.textContent = 'copy link'; }, 1800);
    }
    // if copying is blocked, the link is still sitting in the address bar
    function fallback() { said('link is in the address bar'); }
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      navigator.share({ url: url }).catch(function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { said('copied'); }, fallback);
    } else {
      fallback();
    }
  }
  if (shareBtn) shareBtn.addEventListener('click', shareLink);

  // ---- controls ----
  var BLENDS = ['normal', 'screen', 'lighten', 'difference', 'exclusion', 'multiply'];
  var SCALES = ['tame', 'violent'];
  var MOTIONS = ['still', 'drift', 'jagged', 'float', 'spin'];
  var FRAMES = ['screen', 'phone'];

  function build(id, values, onset) {
    var box = document.getElementById(id);
    box.innerHTML = '';
    values.forEach(function (v) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = v;
      b.dataset.v = v;
      b.addEventListener('click', function () { onset(v); });
      box.appendChild(b);
    });
  }
  function syncButtons() {
    document.querySelectorAll('#cutblend button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === state.blend); });
    document.querySelectorAll('#cutscale button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === state.scaleMode); });
    document.querySelectorAll('#cutmotion button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.v === state.motion);
      if (b.dataset.v !== 'still') b.disabled = reduce;
    });
    document.querySelectorAll('#cutframe button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === state.frame); });
    document.getElementById('cutcount').textContent = state.count;
  }

  build('cutblend', BLENDS, function (v) { state.blend = v; pieces.forEach(function (p) { p.el.style.mixBlendMode = v; }); syncButtons(); });
  build('cutscale', SCALES, function (v) { pushUndo(); state.scaleMode = v; recompose(); syncButtons(); });
  build('cutmotion', MOTIONS, setMotion);
  build('cutframe', FRAMES, setFrame);

  // save & edit menu: 'with' / 'without' the dark ground, and normal / negative look
  build('expbg', ['with', 'without'], function (v) { expOpts.background = (v === 'with'); syncExport(); });
  build('explook', ['normal', 'negative'], function (v) { expOpts.negative = (v === 'negative'); syncExport(); });
  syncExport();

  document.getElementById('cutmore').addEventListener('click', function () { pushUndo(); state.count = Math.min(30, state.count + 1); recompose(); syncButtons(); });
  document.getElementById('cutless').addEventListener('click', function () { pushUndo(); state.count = Math.max(0, state.count - 1); recompose(); syncButtons(); });
  document.getElementById('cutrecompose').addEventListener('click', function () { pushUndo(); recompose(); });

  var rz, lastW = innerWidth, lastView = null;
  addEventListener('resize', function () {
    clearTimeout(rz);
    rz = setTimeout(function () {
      positionFrame();                    // the phone frame is height-based — keep it fitted
      if (innerWidth === lastW) return;   // height-only change — phone URL bar
      lastW = innerWidth;
      // a collage opened from a link re-fits itself (via its own code) rather
      // than being swapped for a new random hand, e.g. when a phone rotates
      if (fromCode && lastView) { buildCollage(decodeCollage(encodeCollage(lastView))); lastView = viewRect(); return; }
      if (state.motion !== 'drift') recompose();
    }, 200);
  });

  if (reduce) state.motion = 'still';
  if (!loadFromLink()) recompose();       // a shared link rebuilds its collage; otherwise a new hand
  lastView = viewRect();
  syncButtons();
})();
