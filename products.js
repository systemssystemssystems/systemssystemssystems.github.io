/* THE SHOP — one line per thing for sale, in the order they show.
   Edit this like works.js. Each line:
     kind   — "postcard" or "poster" (decides how the mock-up is drawn)
     work   — the artwork's src, exactly as it's written in works.js
     detail — a note for you ("postcard", "5 postcards") — not shown
     price  — a note for you — not shown on the page for now
              (on the page, size says it: small = postcard, big = poster)
     count  — optional: how many cards in a pack (draws a stack)
     link   — the Stripe Payment Link. leave it "" and nothing shows under it.
              with a link, a "buy" link appears. use a TEST-mode link while
              trying it out (test links start https://buy.stripe.com/test_)

   Everything here is placeholder for now: mock-ups, made-up prices. */
const PRODUCTS = [
  { kind:"postcard", work:"images/1.2.png",  detail:"postcard",     price:"£3",  link:"" },
  { kind:"poster",   work:"images/7.2.png",  detail:"poster",       price:"£25", link:"" },
  { kind:"postcard", work:"images/k.png",    detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/a.png",    detail:"5 postcards",  price:"£12", count:5,  link:"" },
  { kind:"postcard", work:"images/8.2.png",  detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/cw.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"poster",   work:"images/3.2.png",  detail:"poster",       price:"£25", link:"" },
  { kind:"postcard", work:"images/j.png",    detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/bg.jpeg",  detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/4.3.png",  detail:"25 postcards", price:"£45", count:25, link:"" },
  { kind:"postcard", work:"images/ao.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"poster",   work:"images/2.2.png",  detail:"poster",       price:"£35", link:"" },
  { kind:"postcard", work:"images/dd.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/n.png",    detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/ca.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"poster",   work:"images/ah.png",   detail:"poster",       price:"£25", link:"" },
  { kind:"postcard", work:"images/bn.jpeg",  detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/z.PNG",    detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/el.png",   detail:"5 postcards",  price:"£12", count:5,  link:"" },
  { kind:"poster",   work:"images/b.png",    detail:"poster",       price:"£35", link:"" },
  { kind:"postcard", work:"images/ar.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/cp.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/c.png",    detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/dx.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"poster",   work:"images/bw.png",   detail:"poster",       price:"£25", link:"" },
  { kind:"postcard", work:"images/h.jpeg",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/ak.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/cf.png",   detail:"5 postcards",  price:"£12", count:5,  link:"" },
  { kind:"postcard", work:"images/bt.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"poster",   work:"images/de.png",   detail:"poster",       price:"£25", link:"" },
  { kind:"postcard", work:"images/l.png",    detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/ay.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/ef.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/bk.jpeg",  detail:"postcard",     price:"£3",  link:"" },
  { kind:"poster",   work:"images/s.png",    detail:"poster",       price:"£35", link:"" },
  { kind:"postcard", work:"images/cm.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/ad.jpeg",  detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/dr.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/w.png",    detail:"postcard",     price:"£3",  link:"" },
  { kind:"poster",   work:"images/bc.png",   detail:"poster",       price:"£25", link:"" },
  { kind:"postcard", work:"images/ei.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/cs.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/am.png",   detail:"postcard",     price:"£3",  link:"" },
  { kind:"postcard", work:"images/f.png",    detail:"postcard",     price:"£3",  link:"" },
];
