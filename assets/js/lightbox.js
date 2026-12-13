/* ================================================================
   SHARED — small helpers + the lightbox, used by both pages.
   Load order: works.js, images/thumbs/index.js, this, page script.
   ================================================================ */

/* escape free text before it lands in innerHTML or an attribute —
   titles are arbitrary ("<3" is a real title in the manifest) */
function esc(s){
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

/* inline images use the generated thumbs (images/thumbs/index.js).
   No manifest entry — or no manifest at all — falls back to the
   original file, so a missing thumb can never break the site. */
function thumbFor(work){
  const file = work.src.split('/').pop();
  const t = window.THUMBS && window.THUMBS[file];
  if(!t) return work.src;                       /* no thumb -> original (the fallback) */
  /* phones get the lighter phone tier (images/thumbs/sm/) when one exists;
     wider screens get the standard tier. the tray in the lightbox and the
     field/grid tiles all go through here, so all of them benefit. */
  if(window.innerWidth <= 640 && window.THUMBS_SM && window.THUMBS_SM[file])
    return 'images/thumbs/sm/' + window.THUMBS_SM[file];
  return 'images/thumbs/' + t;
}

/* build the standard <figure> for a work: thumb inline, escaped
   caption, and a silent fallback to the original if the thumb 404s.
   The number is a bare <b>; the title+year sit in a <span class="meta">
   so a page can hide them with CSS (the grid shows the number only)
   without the title ever leaving the manifest. */
function buildFigure(work, i, className){
  const fig = document.createElement('figure');
  fig.className = className;
  fig.tabIndex = 0;
  const num = String(WORKS.length - i).padStart(2, '0');
  fig.innerHTML = `
    <img src="${esc(thumbFor(work))}" alt="${esc(work.title)}" loading="lazy" decoding="async" draggable="false">
    <figcaption><b>${num}</b><span class="meta">${esc(work.title)} — ${esc(work.year)}</span></figcaption>`;
  const img = fig.querySelector('img');
  img.addEventListener('error', () => { img.src = work.src; }, { once:true });
  return fig;
}

const Lightbox = (() => {
  const box = document.getElementById('box');
  const stage = document.getElementById('boxStage');
  const img = document.getElementById('boxImg');
  const cap = document.getElementById('boxCap');
  const dl  = document.getElementById('boxDl');
  const reel = document.getElementById('boxReel');
  const prev = document.getElementById('prev');
  const next = document.getElementById('next');
  const closeBtn = document.getElementById('close');
  /* Tab cycles the chrome controls only; the reel is a mouse/touch
     discovery extra (the arrows / arrow keys cover ordered navigation) */
  const focusables = [prev, next, dl, closeBtn].filter(Boolean);
  let current = 0, lastFocus = null, reelItems = null, loadToken = 0;

  /* the strip under the image: every work once, in a shuffled order so
     it reads as a mix rather than a continuation of the current run.
     Built lazily on first open — a page that never opens it pays nothing. */
  function buildReel(){
    if(reelItems || !reel) return;
    reelItems = new Array(WORKS.length);
    const order = WORKS.map((_, i) => i);
    for(let i = order.length - 1; i > 0; i--){        /* fisher-yates */
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const frag = document.createDocumentFragment();
    order.forEach(i => {
      const w = WORKS[i];
      const t = document.createElement('img');
      t.src = thumbFor(w); t.alt = w.title;
      t.loading = 'lazy'; t.decoding = 'async'; t.draggable = false;
      t.tabIndex = -1;
      t.addEventListener('error', () => { t.src = w.src; }, { once:true });
      t.addEventListener('click', () => open(i));
      reelItems[i] = t;
      frag.appendChild(t);
    });
    reel.appendChild(frag);
  }

  function open(i){
    current = (i + WORKS.length) % WORKS.length;
    const w = WORKS[current];
    img.alt = w.title;
    /* progressive: show the thumb at once (it's already cached from the
       grid, so the view never sits blank on a slow phone), then swap up
       to the full-res original the moment it has decoded. a token guards
       against a fast swipe landing the wrong image after its load. */
    const token = ++loadToken;
    const thumb = thumbFor(w);
    img.src = thumb;
    if(thumb !== w.src){
      const full = new Image();
      full.decoding = 'async';
      full.onload = () => { if(token === loadToken) img.src = w.src; };
      full.src = w.src;
    }
    const num = String(WORKS.length - current).padStart(2, '0');
    cap.innerHTML = `<b>${num}</b>${esc(w.title)} — ${esc(w.year)}`;
    if(dl){                          /* save the original, under its own filename */
      dl.href = w.src;
      dl.setAttribute('download', w.src.split('/').pop());
    }
    if(!box.classList.contains('open')){
      lastFocus = document.activeElement;
      box.classList.add('open');
      document.body.style.overflow = 'hidden';
      closeBtn.focus();
    }
    buildReel();                     /* box is displayed now, so the reel can centre */
    if(reelItems){
      reelItems.forEach((el, k) => el && el.classList.toggle('here', k === current));
      const here = reelItems[current];
      if(here) here.scrollIntoView({ inline:'center', block:'nearest' });
    }
  }
  function close(){
    box.classList.remove('open');
    document.body.style.overflow = '';
    if(lastFocus && lastFocus.focus) lastFocus.focus();
  }
  const step = d => open(current + d);
  const isOpen = () => box.classList.contains('open');

  closeBtn.addEventListener('click', close);
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  box.addEventListener('click', e => { if(e.target === box || e.target === stage) close(); });

  window.addEventListener('keydown', e => {
    if(!isOpen()) return;
    if(e.key === 'Escape') close();
    if(e.key === 'ArrowLeft') step(-1);
    if(e.key === 'ArrowRight') step(1);
    if(e.key === 'Tab'){             /* keep focus inside the dialog */
      e.preventDefault();
      const idx = focusables.indexOf(document.activeElement);
      const to = e.shiftKey
        ? (idx <= 0 ? focusables.length - 1 : idx - 1)
        : (idx === -1 || idx === focusables.length - 1 ? 0 : idx + 1);
      focusables[to].focus();
    }
  });

  return { open, close, step, isOpen };
})();
