/* ================================================================
   SHOP — draws products.js as a loose, raw catalogue.
   Each item is the artwork's thumb dressed up in CSS as a postcard
   (thin border, a stack for packs) or a poster (wide margin). Sizes
   and placement are rolled fresh on every load (unseeded, like the
   grid's shuffle), so the page never sits quite the same way twice.
   No words at all: size says what it is — little ones are postcards,
   big ones are posters. A "buy" link appears only once a product has one.
   The buy link is the product's Stripe Payment Link; checkout happens
   on Stripe's own page, so there's no cart, server or database here.
   Load order: works.js, products.js, thumbs/index.js, lightbox.js, this.
   ================================================================ */
(() => {
  const grid = document.getElementById('shopgrid');
  /* products.js uses a top-level const, which isn't on window — test with typeof */
  if(!grid || typeof PRODUCTS === 'undefined') return;

  const pick = a => a[Math.floor(Math.random() * a.length)];

  PRODUCTS.forEach(p => {
    const wi = WORKS.findIndex(w => w.src === p.work);
    /* a product can point at a work that isn't in works.js (a typo, or a
       piece made just for the shop) — fall back to the src itself */
    const work = wi >= 0 ? WORKS[wi] : { src:p.work, title:'', year:'' };
    const kind = p.kind === 'poster' ? 'poster' : 'postcard';
    /* packs draw up to 4 cards behind the front one */
    const layers = kind === 'postcard' && p.count > 1 ? Math.min(4, p.count - 1) : 0;

    const item = document.createElement('article');
    item.className = 'product ' + kind + (layers ? ' pack' : '');
    item.style.setProperty('--layers', layers);
    /* the messy grid: every item starts in an even grid cell, then is
       rolled a size (over 100% spills into the neighbours), a nudge off
       its cell, and a stacking order — so pieces pile over each other */
    /* size = type: postcards stay small in one cell, posters are big
       across two and spill out of them */
    const poster = kind === 'poster';
    item.style.setProperty('--span', poster ? 2 : 1);
    item.style.setProperty('--fill', (poster ? pick([95, 110, 125, 140]) : pick([45, 55, 65, 75])) + '%');
    item.style.setProperty('--dx', pick([-40, -20, 0, 0, 20, 40, 70]) + 'px');
    item.style.setProperty('--dy', pick([-60, -30, 0, 0, 30, 60]) + 'px');
    item.style.zIndex = 1 + Math.floor(Math.random() * 6);

    /* no link yet = no words under it at all */
    const buy = p.link ? `<div class="info"><a class="buy" href="${esc(p.link)}" rel="noopener">buy</a></div>` : '';

    item.innerHTML = `
      <button class="mock" type="button" aria-label="view larger">
        ${'<span class="layer"></span>'.repeat(layers)}
        <span class="sheet">
          <img src="${esc(thumbFor(work))}" alt="" loading="lazy" decoding="async" draggable="false">
        </span>
      </button>
      ${buy}`;

    const img = item.querySelector('img');
    img.addEventListener('error', () => { img.src = work.src; }, { once:true });
    /* clicking the mock-up opens the artwork itself in the lightbox */
    if(wi >= 0) item.querySelector('.mock').addEventListener('click', () => Lightbox.open(wi));

    grid.appendChild(item);
  });
})();
