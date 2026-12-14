/* ================================================================
   THE FIELD — a scrollless, flowing window (field.html).

   A fixed full-screen window. Big pieces surface, linger, and
   dissolve on their own; you only watch and click one open. No
   scroll, no dragging — reception, not authorship (dragging and
   arranging is the collage's job; this is the window you sit at).

   The "flow" is the turnover: a steady population of pieces, one
   fading out and another surfacing somewhere else every second or
   so — always something moving, never a stampede. Hovering a piece
   holds it (so one you like doesn't vanish under the cursor).

   Reuses .piece styling from site.css. Tuning lives in TIERS
   (how many on screen + size range) and the rnd() lifetimes below.
   ================================================================ */
(function(){
  const field = document.getElementById('field');
  if(!field) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pointerFine = matchMedia('(hover:hover) and (pointer:fine)').matches;

  const FADE_MS = 2200;   /* must match the opacity transition on body.flow .piece in site.css */

  /* per-tier: how many pieces live on screen at once, their width
     range in px (field art is shown big — bigger than the grid, and
     a wide range so some surface large and some small), and the
     coarse zone grid [cols, rows] placement spreads them across. */
  const TIERS = [
    { max:  640, count: 3, w:[140, 300], zones:[2, 2] },   /* phone  */
    { max: 1024, count: 5, w:[180, 440], zones:[3, 2] },   /* tablet */
    { max: 1e9,  count: 7, w:[240, 600], zones:[3, 3] },   /* desktop+ */
  ];
  let T = TIERS.find(t => innerWidth <= t.max);

  const active = new Set();   /* { el, cx, cy, w, h, hovered, timer } */
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* shuffled queue so every work surfaces before any repeats (serendipity) */
  let queue = [], lastShown = -1;
  function refill(){
    queue = WORKS.map((_, i) => i);
    for(let i = queue.length - 1; i > 0; i--){
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
  }
  function nextWork(){
    if(!queue.length) refill();
    let idx = queue.pop();
    if(idx === lastShown && queue.length){ queue.unshift(idx); idx = queue.pop(); }
    lastShown = idx;
    return idx;
  }

  /* place into the emptiest zone, so coverage stays even across the
     screen instead of piling up in the middle — but the spot inside
     the zone is random, so it never reads as a grid */
  function choosePos(w, h){
    const pad = 12;
    const [ZC, ZR] = T.zones;
    const occ = new Array(ZC * ZR).fill(0);
    for(const p of active){
      const zc = Math.min(ZC - 1, Math.max(0, Math.floor(p.cx / innerWidth  * ZC)));
      const zr = Math.min(ZR - 1, Math.max(0, Math.floor(p.cy / innerHeight * ZR)));
      occ[zr * ZC + zc]++;
    }
    const least = Math.min(...occ);
    const open = [];
    for(let z = 0; z < occ.length; z++) if(occ[z] === least) open.push(z);
    const z = open[Math.floor(Math.random() * open.length)];
    const zc = z % ZC, zr = Math.floor(z / ZC);
    const zw = innerWidth / ZC, zh = innerHeight / ZR;
    const cx0 = (zc + Math.random()) * zw;   /* a random point within the chosen zone */
    const cy0 = (zr + Math.random()) * zh;
    let x = cx0 - w / 2, y = cy0 - h / 2;
    x = Math.max(pad, Math.min(x, innerWidth  - w - pad));
    y = Math.max(pad, Math.min(y, innerHeight - h - pad));
    return { x, y, cx: x + w / 2, cy: y + h / 2 };
  }

  function spawn(immortal){
    const i = nextWork();
    const fig = buildFigure(WORKS[i], i, 'piece');
    fig.style.setProperty('--humDur', rnd(4, 9).toFixed(2) + 's');
    fig.style.setProperty('--humDelay', (-rnd(0, 8)).toFixed(2) + 's');

    let w = Math.round(rnd(T.w[0], T.w[1]));
    if(Math.random() < 0.16) w = Math.round(w * rnd(1.25, 1.6));   /* an occasional feature-size piece */
    const wCap = Math.min(innerWidth * 0.66, innerHeight * 0.72 / 1.2);
    w = Math.max(T.w[0], Math.min(w, Math.round(wCap)));           /* never let it overflow the screen */
    const h = w * 1.2;                      /* conservative estimate so tall pieces don't hang off */
    const pos = choosePos(w, h);
    fig.style.width  = w + 'px';
    fig.style.left   = pos.x + 'px';
    fig.style.top    = pos.y + 'px';
    fig.style.zIndex = Math.floor(rnd(1, 20));

    fig.addEventListener('click', () => Lightbox.open(i));
    fig.addEventListener('keydown', e => { if(e.key === 'Enter') Lightbox.open(i); });

    const rec = { el: fig, cx: pos.cx, cy: pos.cy, w, h, hovered: false, timer: null };

    if(!reduced){
      let lingerTimer;
      fig.addEventListener('mouseenter', () => {
        rec.hovered = true;
        clearTimeout(rec.timer);                 /* hold: don't let it fade while hovered */
        lingerTimer = setTimeout(() => {
          fig.classList.add('linger');
          if(window.__hum) window.__hum.excite(true);
        }, 500);
      });
      fig.addEventListener('mouseleave', () => {
        rec.hovered = false;
        clearTimeout(lingerTimer);
        fig.classList.remove('linger');
        if(window.__hum) window.__hum.excite(false);
        scheduleDeath(rec, rnd(1600, 3200));     /* short grace after you leave */
      });
    }

    if(!immortal) fig.classList.add('moving');  /* start invisible, then fade in */
    field.appendChild(fig);
    active.add(rec);

    if(!immortal){
      requestAnimationFrame(() => requestAnimationFrame(() => fig.classList.remove('moving')));
      scheduleDeath(rec, rnd(6500, 12000));     /* visible lifetime before fade-out */
    }
    return rec;
  }

  function scheduleDeath(rec, ms){
    clearTimeout(rec.timer);
    rec.timer = setTimeout(() => {
      if(rec.hovered){ scheduleDeath(rec, 1500); return; }   /* never vanish under the cursor */
      rec.el.classList.add('moving');                        /* fade out */
      setTimeout(() => {
        rec.el.remove();
        active.delete(rec);
        setTimeout(() => spawn(false), rnd(250, 1100));      /* keep the population flowing */
      }, FADE_MS);
    }, ms);
  }

  function clearAll(){
    for(const p of active){ clearTimeout(p.timer); p.el.remove(); }
    active.clear();
  }

  function start(){
    if(reduced){
      for(let k = 0; k < T.count + 2; k++) spawn(true);     /* static arrangement, no flow */
      return;
    }
    for(let k = 0; k < T.count; k++){
      setTimeout(() => spawn(false), k * 380 + rnd(0, 300)); /* fill in over the first couple seconds */
    }
  }

  /* real width changes re-tier and rebuild; pure height changes
     (a phone's address bar) are ignored */
  let lastW = innerWidth, resizeTimer;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if(innerWidth === lastW) return;
      lastW = innerWidth;
      T = TIERS.find(t => innerWidth <= t.max);
      clearAll();
      start();
    }, 350);
  });

  /* edge static: a fizz that rises as the cursor nears a piece
     (desktop fine pointer only; the :hover brighten is pure CSS) */
  if(pointerFine && !reduced){
    const RANGE = 260, MAXSTATIC = 0.5;
    let mx = -9e4, my = -9e4, queued = false;
    function updateStatic(){
      queued = false;
      for(const p of active){
        const r = p.el.getBoundingClientRect();
        const dx = Math.max(r.left - mx, 0, mx - r.right);
        const dy = Math.max(r.top - my, 0, my - r.bottom);
        const amt = Math.max(0, 1 - Math.hypot(dx, dy) / RANGE) * MAXSTATIC;
        p.el.style.setProperty('--staticAmt', amt.toFixed(3));
      }
    }
    addEventListener('mousemove', e => {
      mx = e.clientX; my = e.clientY;
      if(!queued){ queued = true; requestAnimationFrame(updateStatic); }
    }, { passive: true });
  }

  start();
})();
