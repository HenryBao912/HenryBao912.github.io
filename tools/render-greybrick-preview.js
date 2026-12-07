// Renders the hover clip of the Greybrick home tile (assets/home-greybrick.mp4) and its still.
//
// Needs Google Chrome, ffmpeg and playwright-core. Install playwright-core in a folder outside this repo
// (npm i playwright-core) and run the script from that folder:
//   node tools/render-greybrick-preview.js <frames-dir> [path to greybrick/docs/index.html]
//   ffmpeg -framerate 30 -i <frames-dir>/f%04d.png -c:v libx264 -preset slow -crf 25 -tune animation \
//          -pix_fmt yuv420p -movflags +faststart -an assets/home-greybrick.mp4
//   ffmpeg -i <frames-dir>/f0000.png -q:v 3 assets/home-greybrick.jpg
// Then raise the ?v= of both files in index.html.
//
const { chromium } = require(require.resolve('playwright-core', { paths: [process.cwd()] }));
const fs = require('fs');
const path = require('path');
const OUT = process.argv[2] || 'frames';
const PAGE = path.resolve(process.argv[3] || path.join(require('os').homedir(), 'Projects/greybrick/docs/index.html'));
const FPS = 30, DUR = 7.5, N = Math.round(FPS * DUR), W = 1280, H = 720;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, colorScheme: 'dark', deviceScaleFactor: 1 });
  await page.goto('file://' + PAGE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '.page{padding-top:220px !important} #tip{display:none} .lead ~ *, .gb-top{visibility:hidden}' });

  // Same drawing as the page, but correct at any yaw: the two near sides of the decoder box are picked
  // from the yaw. Each label stays at the height it has at rest; its leader line stays level and only
  // grows or shrinks to meet the right edge of its part, so no label jumps while the drawing turns.
  await page.evaluate(() => {
    const orig = window.drawExploded;
    window.drawExploded = function (svg, f, k, S, fixedTop, floor) {
      if (svg.id === 'iso') window.__hero = [svg, f, k, S, fixedTop, floor];
      return orig.apply(this, arguments);
    };
    window.drawTurn = function (yaw) {
      const [svg, f, k, S, fixedTop, floor] = window.__hero;
      svg.replaceChildren();
      const C = Math.cos(Math.PI / 6), Wd = 8, gap = 4.2, cs = Math.cos(yaw), sn = Math.sin(yaw);
      const grids = [...f.rows].reverse();
      const zb = grids.length * gap, hb = 1 + 2.2 * f.mul / 12288, zt = zb + hb + 4.8;
      const top = fixedTop != null ? fixedTop : zt, base = floor ? 2.4 : 0;
      const ox = 8 * C * S + 6, oy = (Wd + top) * S + 14, colx = ox + 8 * C * S + 20, Hh = oy + 12 + base * S;
      svg.setAttribute('viewBox', '0 0 ' + (colx + 158).toFixed(0) + ' ' + Hh.toFixed(0));
      const P = (x, y, z) => { const dx = x - 4, dy = y - 4, xr = dx * cs - dy * sn, yr = dx * sn + dy * cs; return [ox + (xr - yr) * C * S, oy - (xr + yr + 8) * 0.5 * S - z * S]; };
      const pts = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
      const seg = (a, b, cls) => el('path', { class: cls, d: 'M' + pts([a]) + 'L' + pts([b]) });
      const line = (a, b, cls) => svg.appendChild(seg(a, b, cls));
      const poly = (a, cls) => svg.appendChild(el('polygon', { class: cls, points: pts(a) }));
      const quad = (x0, y0, x1, y1, z, cls) => poly([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)], cls);
      const right = (cands) => cands.reduce((a, b) => (b[0] > a[0] + 0.01 ? b : a));
      const P0 = (x, y, z) => [ox + (x - y) * C * S, oy - (x - 4 + y - 4 + 8) * 0.5 * S - z * S];   // the same point at rest
      // the right edge, at height y, of a part given as polygons (for a convex part, the union of its faces)
      const edgeAt = (polys, y) => {
        let best = -Infinity;
        for (const pl of polys) for (let i = 0; i < pl.length; i++) {
          const a = pl[i], c = pl[(i + 1) % pl.length];
          if ((a[1] - y) * (c[1] - y) > 0 || a[1] === c[1]) continue;
          best = Math.max(best, a[0] + (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1]));
        }
        return best > -Infinity ? best : Math.max(...polys.flat().map(q => q[0]));
      };
      const tag = (rest, polys, texts) => { const y = rest[1]; label([edgeAt(polys, y), y], texts); };
      function label(p, texts) {
        line(p, [colx - 4, p[1]], 'thin');
        texts.forEach((t, n) => svg.appendChild(el('text', { x: colx, y: p[1] + 4 + 13 * n, class: n ? '' : 'lbl' }, t)));
      }
      if (floor) {
        const id = svg.id + '-fade', c0 = P(4, 4, -base), rx = 12 * C * S, ry = 6 * S;
        const grad = el('radialGradient', { id }), mask = el('mask', { id: id + '-m', maskUnits: 'userSpaceOnUse', x: c0[0] - rx, y: c0[1] - ry, width: 2 * rx, height: 2 * ry });
        grad.append(el('stop', { offset: 0.3, 'stop-color': '#fff' }), el('stop', { offset: 1, 'stop-color': '#000' }));
        mask.appendChild(el('ellipse', { cx: c0[0], cy: c0[1], rx, ry, fill: 'url(#' + id + ')' }));
        const defs = el('defs'), g = el('g', { mask: 'url(#' + id + '-m)' }); defs.append(grad, mask);
        for (let i = -4; i <= 12; i += 2) g.append(seg(P(i, -4, -base), P(i, 12, -base), 'floor'), seg(P(-4, i, -base), P(12, i, -base), 'floor'));
        svg.append(defs, g);
        const o = [36, Hh - 22], n = 22;
        const u = [o[0] + (cs - sn) * C * n, o[1] - (cs + sn) * 0.5 * n], v = [o[0] - (sn + cs) * C * n, o[1] - (cs - sn) * 0.5 * n];
        line(o, u, 'axis'); line(o, v, 'axis');
        svg.appendChild(el('text', { x: u[0] + 4, y: u[1] + 2 }, 'u')); svg.appendChild(el('text', { x: v[0] - 10, y: v[1] + 2 }, 'v'));
      }
      const corners = (x0, y0, x1, y1, z) => [P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)];
      const cx = 3.5, cy = 3.5;
      grids.forEach((g, n) => {
        const z = n * gap, cells = Wd / g.c, lines = Math.min(cells, 16);
        quad(0, 0, Wd, Wd, z, 'face');
        for (let i = 1; i < lines; i++) { const t = Wd * i / lines; line(P(t, 0, z), P(t, Wd, z), 'thin'); line(P(0, t, z), P(Wd, t, z), 'thin'); }
        const i0 = Math.floor(cx / g.c - 0.5), j0 = Math.floor(cy / g.c - 0.5);
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          quad((i0 + a) * g.c, (j0 + b) * g.c, (i0 + a + 1) * g.c, (j0 + b + 1) * g.c, z, 'hot');
          line(P((i0 + a + 0.5) * g.c, (j0 + b + 0.5) * g.c, z), P(cx, cy, zb), 'dash');
        }
        tag(P0(Wd, 0, z), [corners(0, 0, Wd, Wd, z)], [g.side.toLocaleString('en-US') + '² cells, ' + g.b + ' bits', g.blend ? '4 cells, blended' : '4 cells, side by side']);
      });
      const b = 1;
      quad(cx - b, cy - b, cx + b, cy + b, zb + hb, 'face');
      // the four sides with their outward normals; a side is near when its normal points down the screen
      const sides = [[[cx - b, cy - b], [cx + b, cy - b], 0, -1], [[cx + b, cy - b], [cx + b, cy + b], 1, 0],
                     [[cx + b, cy + b], [cx - b, cy + b], 0, 1], [[cx - b, cy + b], [cx - b, cy - b], -1, 0]];
      for (const [p, q, nx, ny] of sides) {
        const xr = nx * cs - ny * sn, yr = nx * sn + ny * cs;
        if (xr + yr < 0) poly([P(p[0], p[1], zb), P(q[0], q[1], zb), P(q[0], q[1], zb + hb), P(p[0], p[1], zb + hb)], 'face');
      }
      tag(P0(cx + b, cy - b, zb + hb / 2), [corners(cx - b, cy - b, cx + b, cy + b, zb), corners(cx - b, cy - b, cx + b, cy + b, zb + hb),
        ...sides.map(([p, q]) => [P(p[0], p[1], zb), P(q[0], q[1], zb), P(q[0], q[1], zb + hb), P(p[0], p[1], zb + hb)])], ['decoder ' + f.hid.join(','), f.mul.toLocaleString('en-US') + ' multiplies']);
      line(P(cx, cy, zb + hb), P(cx, cy, zt), 'dash');
      quad(0, 0, Wd, Wd, zt, 'face');
      for (let i = 1; i < Wd; i++) { line(P(i, 0, zt), P(i, Wd, zt), 'thin'); line(P(0, i, zt), P(Wd, i, zt), 'thin'); }
      quad(cx - 0.5, cy - 0.5, cx + 0.5, cy + 0.5, zt, 'hot');
      tag(P0(Wd, 0, zt), [corners(0, 0, Wd, Wd, zt)], ['mip ' + k + ': ' + f.size.toLocaleString('en-US') + '² texels', 'one texel, 8 channels']);
    };
    // make the page redraw once so the wrapper records the hero's arguments
    const iso = document.querySelector('#iso'); iso._yaw = 1e-4; dispatchEvent(new Event('scroll'));
  });
  await page.waitForFunction(() => !!window.__hero);

  const box = await page.evaluate(() => {
    const r = (s) => { const x = document.querySelector(s).getBoundingClientRect(); return { x: x.x + scrollX, y: x.y + scrollY, w: x.width, h: x.height }; };
    return { lead: r('.lead'), iso: r('#iso') };
  });
  // start: the whole title block, as the still shows it; end: the drawing and its labels
  const w0 = box.lead.w * 1.21, c0 = [box.lead.x + box.lead.w / 2, box.lead.y + box.lead.h / 2];
  const h1 = box.iso.h * 1.08, w1 = h1 * 16 / 9, c1 = [box.iso.x + box.iso.w * 0.5, box.iso.y + box.iso.h * 0.5];

  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const sine = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : (1 - Math.cos(Math.PI * t)) / 2);
  const zoomAt = (t) => ease((t - 0.35) / 1.25) - ease((t - 5.75) / 1.3);   // 0 = still, 1 = close
  const yawAt = (t) => 2 * Math.PI * sine((t - 1.15) / 4.9);

  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < N; i++) {
    const t = i / FPS, s = zoomAt(t);
    const w = w0 * Math.pow(w1 / w0, s), k = (w0 - w) / (w0 - w1);           // zoom about a fixed point
    const cx = c0[0] + (c1[0] - c0[0]) * k, cy = c0[1] + (c1[1] - c0[1]) * k, h = w * 9 / 16;
    await page.evaluate(([y, o]) => { window.drawTurn(y); document.querySelector('.lead > div').style.opacity = o; }, [yawAt(t) % (2 * Math.PI), Math.max(0, 1 - 1.8 * s)]);
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true,
      clip: { x: cx - w / 2, y: cy - h / 2, width: w, height: h, scale: W / w },
    });
    fs.writeFileSync(`${OUT}/f${String(i).padStart(4, '0')}.png`, Buffer.from(data, 'base64'));
  }
  await browser.close();
  console.log('frames', N, 'w0', w0.toFixed(0), 'w1', w1.toFixed(0));
})();
