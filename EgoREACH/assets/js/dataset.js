// Dataset views: the verb planet (canvas) and the domain / task-category charts (SVG + HTML), from assets/data/*.json.
(function () {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtH = (h) => (h >= 10 ? Math.round(h) : h >= 1 ? h.toFixed(1) : h.toFixed(2)) + ' h';
  const getJSON = (u) => fetch(u, { cache: 'no-cache' }).then((r) => r.json());
  const onVisible = (el, fn, opts) => new IntersectionObserver((es) => es.forEach((e) => fn(e.isIntersecting)), opts).observe(el);

  // ------------------------------------------------------------------ verb planet
  // Orthographic sphere. World z is the planet axis; the view is a yaw about z, then a tilt toward the viewer.
  function planet(data) {
    const lighten = (hex, w) => {
      const n = parseInt(hex.slice(1), 16);
      return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(x + (255 - x) * w)).join(',')})`;
    };
    const cv = document.getElementById('planet');
    const ctx = cv.getContext('2d');
    const info = document.getElementById('planet-info');
    const legend = document.getElementById('planet-legend');
    const N = 30;  // points on each dot's outline
    const V = data.verbs.map((v) => {
      const p = v.p, r = v.r;
      const a = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      let e1 = [p[1] * a[2] - p[2] * a[1], p[2] * a[0] - p[0] * a[2], p[0] * a[1] - p[1] * a[0]];
      const n1 = Math.hypot(...e1); e1 = e1.map((x) => x / n1);
      const e2 = [p[1] * e1[2] - p[2] * e1[1], p[2] * e1[0] - p[0] * e1[2], p[0] * e1[1] - p[1] * e1[0]];
      const ring = [];
      for (let k = 0; k < N; k++) {
        const t = (2 * Math.PI * k) / N, c = Math.cos(t), s = Math.sin(t);
        ring.push([0, 1, 2].map((i) => Math.cos(r) * p[i] + Math.sin(r) * (c * e1[i] + s * e2[i])));
      }
      return { ...v, ring, color: lighten(data.domains[v.d].color, 0.18) };  // a touch lighter on the dark planet
    });
    const grat = [];
    for (let lat = -60; lat <= 60; lat += 30) {
      const b = (lat * Math.PI) / 180, L = [];
      for (let k = 0; k <= 90; k++) { const t = (2 * Math.PI * k) / 90; L.push([Math.cos(t) * Math.cos(b), Math.sin(t) * Math.cos(b), Math.sin(b)]); }
      grat.push(L);
    }
    for (let lon = 0; lon < 360; lon += 30) {
      const a = (lon * Math.PI) / 180, L = [];
      for (let k = 0; k <= 45; k++) { const u = -Math.PI / 2 + (Math.PI * k) / 45; L.push([Math.cos(u) * Math.cos(a), Math.cos(u) * Math.sin(a), Math.sin(u)]); }
      grat.push(L);
    }

    let yaw = 0.6, tilt = 0.32, size = 0, dpr = 1, R = 0, cx = 0, cy = 0;
    let hover = -1, pinned = -1, dom = -1, dragging = false, last = null, visible = false, lastT = 0, idleUntil = 0;
    const view = (x, y, z) => {  // world -> view (X right, Y up, Z toward the viewer)
      const cy_ = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
      const x1 = cy_ * x - sy * y, y1 = sy * x + cy_ * y;
      const Y0 = z, Z0 = -y1;
      return [x1, Y0 * ct - Z0 * st, Y0 * st + Z0 * ct];
    };
    const unview = (X, Y, Z) => {  // view -> world
      const ct = Math.cos(tilt), st = Math.sin(tilt), cy_ = Math.cos(yaw), sy = Math.sin(yaw);
      const Y0 = Y * ct + Z * st, Z0 = -Y * st + Z * ct;
      const x1 = X, y1 = -Z0, z = Y0;
      return [cy_ * x1 + sy * y1, -sy * x1 + cy_ * y1, z];
    };
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = cv.clientWidth;
      cv.width = Math.round(size * dpr); cv.height = Math.round(size * dpr);
      R = size * 0.43; cx = size / 2; cy = size / 2;
      draw();
    }
    function draw() {
      if (!size) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      // atmosphere and body (lit from the upper left)
      let g = ctx.createRadialGradient(cx, cy, R * 0.98, cx, cy, R * 1.12);
      g.addColorStop(0, 'rgba(90,140,235,0.35)'); g.addColorStop(1, 'rgba(90,140,235,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, 2 * Math.PI); ctx.fill();
      g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      g.addColorStop(0, '#22345a'); g.addColorStop(1, '#0c1222');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = 'rgba(120,165,255,0.45)'; ctx.lineWidth = 1.2; ctx.stroke();
      // graticule, front half only
      ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
      for (const L of grat) {
        ctx.beginPath(); let pen = false;
        for (const q of L) {
          const [X, Y, Z] = view(...q);
          if (Z < 0) { pen = false; continue; }
          const sx = cx + R * X, sy = cy - R * Y;
          pen ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); pen = true;
        }
        ctx.stroke();
      }
      // dots, back to front
      const vis = [];
      V.forEach((v, i) => { const c = view(...v.p); if (c[2] > -Math.sin(v.r)) vis.push([c[2], i, c]); });
      vis.sort((a, b) => a[0] - b[0]);
      const focus = pinned >= 0 ? pinned : hover;
      for (const [z, i, c] of vis) {
        const v = V[i];
        ctx.beginPath();
        v.ring.forEach((q, k) => {
          let [X, Y, Z] = view(...q);
          if (Z < 0) { const n = Math.hypot(X, Y) || 1; X /= n; Y /= n; }  // pull hidden outline points onto the limb
          const sx = cx + R * X, sy = cy - R * Y;
          k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
        });
        ctx.closePath();
        const dim = dom >= 0 && v.d !== dom;
        ctx.globalAlpha = dim ? 0.13 : 0.55 + 0.45 * Math.max(0, z);
        ctx.fillStyle = v.color; ctx.fill();
        ctx.globalAlpha = dim ? 0.1 : 0.5;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.7; ctx.stroke();
        ctx.globalAlpha = 1;
        if (i === focus) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2; ctx.stroke(); }
        // the verb's name inside its dot once it fits at a legible size (white, no outline or shadow)
        const rpx = R * Math.sin(v.r) * Math.sqrt(Math.max(0, c[2]));
        if (!dim && c[2] > 0.25 && rpx > 9) {
          const sx = cx + R * c[0], sy = cy - R * c[1];
          ctx.font = `600 ${Math.min(rpx * 0.55, 20)}px Inter, system-ui, sans-serif`;
          let fs = Math.min(rpx * 0.55, 20);
          const w = ctx.measureText(v.v).width;
          if (w > rpx * 1.75) fs *= (rpx * 1.75) / w;
          if (fs >= 8.5) {
            ctx.font = `600 ${fs}px Inter, system-ui, sans-serif`;
            ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(v.v, sx, sy + 0.5);
          }
        }
      }
    }
    function pick(mx, my) {
      const X = (mx - cx) / R, Y = -(my - cy) / R, d2 = X * X + Y * Y;
      if (d2 > 1) return -1;
      const q = unview(X, Y, Math.sqrt(1 - d2));
      let best = -1, bestR = 9;
      V.forEach((v, i) => {
        if (dom >= 0 && v.d !== dom) return;
        const dot = v.p[0] * q[0] + v.p[1] * q[1] + v.p[2] * q[2];
        if (Math.acos(Math.min(1, dot)) < v.r && v.r < bestR) { best = i; bestR = v.r; }
      });
      return best;
    }
    const total = data.total_hours;
    function showInfo(i) {
      if (i < 0) {
        info.innerHTML = `<p class="idle">Hover a dot for details; click a domain to highlight its verbs.</p>`;
        return;
      }
      const v = V[i];
      // fixed-size panel (the block keeps its height): one line per row, long task-type names end in an ellipsis
      info.innerHTML = `<div class="verb"><i style="background:${v.color}"></i><span>${esc(v.v)}</span></div>
        <div class="meta">${fmtH(v.h)} (${((100 * v.h) / total).toFixed(v.h / total > 0.01 ? 1 : 2)}% of the task hours) &middot; ${v.t.toLocaleString()} tasks &middot; mostly ${esc(data.domains[v.d].name)}</div>
        <ol>${v.top.map(([n, h]) => `<li title="${esc(n)}"><div class="tt"><span class="n">${esc(n)}</span><span class="h">${fmtH(h)}</span></div></li>`).join('')}</ol>`;
    }
    legend.innerHTML = data.domains.map((d, k) => `<li data-k="${k}"><i style="background:${d.color}"></i>${esc(d.name)}<em>${V.filter((v) => v.d === k).length} verbs</em></li>`).join('');
    legend.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => {
      const k = +li.dataset.k; dom = dom === k ? -1 : k;
      legend.querySelectorAll('li').forEach((x) => x.classList.toggle('on', +x.dataset.k === dom));
      draw();
    }));
    const local = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => { dragging = true; last = [e.clientX, e.clientY]; cv.classList.add('dragging'); cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (dragging) {
        yaw += (e.clientX - last[0]) * 0.008; tilt = Math.max(-1.3, Math.min(1.3, tilt + (e.clientY - last[1]) * 0.006));
        last = [e.clientX, e.clientY]; idleUntil = performance.now() + 2500; draw(); return;
      }
      const i = pick(...local(e));
      if (i !== hover) { hover = i; if (pinned < 0) showInfo(i); draw(); }
      idleUntil = performance.now() + (i >= 0 ? 4000 : 800);
    });
    const end = (e) => { if (!dragging) return; dragging = false; cv.classList.remove('dragging'); };
    cv.addEventListener('pointerup', (e) => {
      const moved = last && Math.hypot(e.clientX - last[0], e.clientY - last[1]) > 3;
      end(e);
      if (!moved) { const i = pick(...local(e)); pinned = i === pinned ? -1 : i; showInfo(pinned >= 0 ? pinned : i); draw(); }
    });
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', () => { hover = -1; if (pinned < 0) showInfo(-1); draw(); });
    function frame(t) {
      if (visible) {
        const dt = Math.min(0.05, (t - (lastT || t)) / 1000);
        // a slow spin is the planet's point, so it also turns (at half speed) when the visitor prefers reduced motion
        if (!dragging && t > idleUntil) { yaw += dt * (reduceMotion ? 0.08 : 0.16); draw(); }
      }
      lastT = t;
      requestAnimationFrame(frame);
    }
    showInfo(-1);
    new ResizeObserver(resize).observe(cv);
    onVisible(cv, (v) => { visible = v; }, { rootMargin: '100px 0px' });
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ domain / workplace-type doughnut
  function donut(stats) {
    const svg = document.getElementById('donut');
    const center = document.getElementById('donut-center');
    const legend = document.getElementById('donut-legend');
    const total = stats.domains.reduce((s, d) => s + d.hours, 0);
    const NS = 'http://www.w3.org/2000/svg';
    const arc = (r0, r1, a0, a1) => {
      const p = (r, a) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
      const big = a1 - a0 > Math.PI ? 1 : 0;
      return `M${p(r1, a0)}A${r1} ${r1} 0 ${big} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 ${big} 0 ${p(r0, a0)}Z`;
    };
    const mix = (hex, w) => {  // blend with white
      const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(x + (255 - x) * w));
      return `rgb(${c.join(',')})`;
    };
    const setCenter = (big, small, name) => {
      center.innerHTML = (name ? `<span class="nm">${esc(name)}</span>` : '') + `<b>${big}</b><span>${small}</span>`;
    };
    const idle = () => setCenter(`${Math.round(total)} h`, `${stats.domains.length} domains · ${stats.workplace_types} workplace types`);
    let a = 0;
    const segs = [];
    stats.domains.forEach((d, k) => {
      const a0 = a, a1 = a + (2 * Math.PI * d.hours) / total;
      const inner = document.createElementNS(NS, 'path');
      inner.setAttribute('d', arc(72, 108, a0, a1)); inner.setAttribute('fill', d.color);
      inner.dataset.k = k; svg.appendChild(inner); segs.push({ el: inner, k, name: d.name, hours: d.hours });
      let b = a0;
      d.types.forEach((t, j) => {
        const b1 = b + (2 * Math.PI * t.hours) / total;
        const outer = document.createElementNS(NS, 'path');
        outer.setAttribute('d', arc(112, 146, b, b1)); outer.setAttribute('fill', mix(d.color, j % 2 ? 0.55 : 0.35));
        outer.dataset.k = k; svg.appendChild(outer); segs.push({ el: outer, k, name: t.name, hours: t.hours, type: true });
        b = b1;
      });
      a = a1;
    });
    const focus = (k, seg) => {
      svg.classList.toggle('focus', k >= 0);
      segs.forEach((s) => s.el.classList.toggle('on', seg ? s === seg : s.k === k));
      legend.querySelectorAll('li').forEach((li) => li.classList.toggle('on', +li.dataset.k === k));
      if (k < 0) return idle();
      const s = seg || segs.find((x) => x.k === k && !x.type);
      setCenter(`${fmtH(s.hours)}`, `${((100 * s.hours) / total).toFixed(1)}% of 433 h`, s.name);
    };
    segs.forEach((s) => {
      s.el.addEventListener('mouseenter', () => focus(s.k, s));
      s.el.addEventListener('mouseleave', () => focus(-1));
      const title = document.createElementNS(NS, 'title'); title.textContent = `${s.name}: ${fmtH(s.hours)}`; s.el.appendChild(title);
    });
    legend.innerHTML = stats.domains.map((d, k) => `<li data-k="${k}"><i style="background:${d.color}"></i>${esc(d.name)}<em>${Math.round(d.hours)} h</em></li>`).join('');
    legend.querySelectorAll('li').forEach((li) => {
      li.addEventListener('mouseenter', () => focus(+li.dataset.k));
      li.addEventListener('mouseleave', () => focus(-1));
    });
    idle();
  }

  // ------------------------------------------------------------------ domain -> task-category Sankey
  // Bands join the 8 domains (left, Fig. 3 colors) to the 18 task categories (right); band width = hours of task-labeled
  // video. Laid out in pixels at the card's width (re-laid out on resize), so the text never scales with the drawing.
  function sankey(stats) {
    const box = document.getElementById('sankey');
    const infoEl = document.getElementById('sankey-info');
    const NS = 'http://www.w3.org/2000/svg';
    const D = stats.domains, C = stats.task_categories, F = stats.flows;  // F: [domain, category, hours]
    const total = stats.task_hours;
    const dH = D.map((_, d) => F.reduce((s, f) => s + (f[0] === d ? f[2] : 0), 0));
    const cH = C.map((_, c) => F.reduce((s, f) => s + (f[1] === c ? f[2] : 0), 0));
    // categories ordered by the mean position of their domains, so bands cross as little as possible
    const bary = C.map((_, c) => F.reduce((s, f) => s + (f[1] === c ? f[0] * f[2] : 0), 0) / cH[c]);
    const order = C.map((_, c) => c).sort((a, b) => bary[a] - bary[b] || cH[b] - cH[a]);
    const ctx = document.createElement('canvas').getContext('2d');
    let svg = null, paths = [], labels = [], lastW = 0, revealed = false, clipRect = null, sel = null;

    function wrap(text, maxW) {
      const lines = [];
      for (const w of text.split(' ')) {
        const cand = lines.length ? lines[lines.length - 1] + ' ' + w : w;
        if (lines.length && ctx.measureText(cand).width <= maxW) lines[lines.length - 1] = cand; else lines.push(w);
      }
      return lines;
    }
    const el = (tag, attrs, parent) => {
      const e = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (parent) parent.appendChild(e);
      return e;
    };

    function render() {
      const W = Math.round(box.clientWidth);
      if (!W || W === lastW) return;
      lastW = W;
      const narrow = W < 470;
      const fs = narrow ? 11.5 : 12.5, LH = fs + 3, nw = 9, gap = 7;
      ctx.font = `${fs}px ${getComputedStyle(box).fontFamily}`;
      const tw = (t) => ctx.measureText(t).width;
      // left: domain names (hidden on phones, where the doughnut legend above names the colors); right: category + hours
      const Ll = D.map((d) => (narrow ? [] : wrap(d.name, Math.min(165, Math.max(100, W * 0.24)))));
      const LW = narrow ? 0 : Math.max(...Ll.flat().map(tw)) + gap;
      const maxR = Math.min(240, Math.max(118, W * (narrow ? 0.5 : 0.4)));
      const hrs = C.map((_, c) => fmtH(cH[c]));
      const Rl = C.map((c, j) => wrap(c.name, maxR - tw(hrs[j]) - 5));
      const RW = Math.max(...C.map((_, j) => Math.max(...Rl[j].map((l, i) => tw(l) + (i === Rl[j].length - 1 ? 5 + tw(hrs[j]) : 0))))) + gap;
      const x0 = LW, x1 = W - RW - nw, xa = x0 + nw, xm = (xa + x1) / 2;
      // vertical: a node's slot holds its band (k px per hour) or its label, whichever is taller
      const gR = 4, gL = 10;
      const height = (k) => order.reduce((s, j) => s + Math.max(k * cH[j], Rl[j].length * LH), 0) + gR * (C.length - 1);
      // side by side with the doughnut card: fill the same height; stacked: a height of its own
      const peer = document.querySelector('.donut-wrap'), pr = peer && peer.getBoundingClientRect(), br = box.getBoundingClientRect();
      const fit = pr && Math.abs(pr.top - br.top) < 40 && pr.left !== br.left ? pr.bottom - br.top - (infoEl.offsetHeight + 10) : 0;
      const Ht = Math.max(fit || (narrow ? 480 : 440), height(0) * 1.12);
      let lo = 0, hi = Ht / total;
      for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (height(m) > Ht) hi = m; else lo = m; }
      const k = lo;
      const slots = (ids, h, minH, g) => { let y = 0; const out = {}; ids.forEach((i) => { const slot = Math.max(k * h[i], minH(i)); out[i] = { y: y + (slot - k * h[i]) / 2, h: k * h[i], c: y + slot / 2 }; y += slot + g; }); return [out, y - g]; };
      const [R, Hr] = slots(order, cH, (j) => Rl[j].length * LH, gR);
      const [L, Hl] = slots(D.map((_, d) => d), dH, (d) => Ll[d].length * LH, gL);
      const H = Math.ceil(Math.max(Hr, Hl)) + 2, oR = (H - Hr) / 2, oL = (H - Hl) / 2;

      box.textContent = '';
      svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Hours from domain to task category' }, box);
      const clip = el('clipPath', { id: 'sk-clip' }, el('defs', {}, svg));
      clipRect = el('rect', { x: 0, y: 0, width: revealed ? W : 0, height: H }, clip);
      const gFlows = el('g', { 'clip-path': 'url(#sk-clip)' }, svg);
      // bands: leave each domain in category order, enter each category in domain order
      const outY = D.map((_, d) => L[d].y + oL), inY = C.map((_, j) => R[j].y + oR);
      const flows = F.slice().sort((a, b) => a[0] - b[0] || order.indexOf(a[1]) - order.indexOf(b[1]));
      const inOff = {};
      F.slice().sort((a, b) => a[0] - b[0]).forEach((f) => { inOff[f] = inY[f[1]]; inY[f[1]] += k * f[2]; });
      paths = flows.map((f) => {
        const t = k * f[2], ya = outY[f[0]], yb = inOff[f];
        outY[f[0]] += t;
        const p = el('path', { class: 'fl', fill: D[f[0]].color,
          d: `M${xa},${ya}C${xm},${ya} ${xm},${yb} ${x1},${yb}L${x1},${yb + t}C${xm},${yb + t} ${xm},${ya + t} ${xa},${ya + t}Z` }, gFlows);
        p.dataset.f = F.indexOf(f);
        return { el: p, d: f[0], c: f[1], f: F.indexOf(f) };
      });
      labels = [];
      D.forEach((d, i) => {
        el('rect', { class: 'nd', x: x0, y: L[i].y + oL, width: nw, height: Math.max(1.5, L[i].h), rx: 2, fill: d.color, 'data-d': i }, svg);
        if (!Ll[i].length) return;
        const t = el('text', { x: x0 - gap, y: L[i].c + oL - ((Ll[i].length - 1) * LH) / 2 + fs * 0.36, 'text-anchor': 'end', 'data-d': i, 'font-size': fs }, svg);
        Ll[i].forEach((ln, li) => { const s = el('tspan', { x: x0 - gap, dy: li ? LH : 0 }, t); s.textContent = ln; });
        labels.push({ el: t, d: i });
      });
      C.forEach((c, j) => {
        el('rect', { class: 'nd nd-c', x: x1, y: R[j].y + oR, width: nw, height: Math.max(1.5, R[j].h), rx: 2, 'data-c': j }, svg);
        const t = el('text', { x: x1 + nw + gap, y: R[j].c + oR - ((Rl[j].length - 1) * LH) / 2 + fs * 0.36, 'data-c': j, 'font-size': fs }, svg);
        Rl[j].forEach((ln, li) => { const s = el('tspan', { x: x1 + nw + gap, dy: li ? LH : 0 }, t); s.textContent = ln; });
        const h = el('tspan', { class: 'h', dx: 5 }, t); h.textContent = hrs[j];
        labels.push({ el: t, c: j });
      });
      svg.addEventListener('mouseover', (e) => {
        const t = e.target.closest('[data-d],[data-c],[data-f]');
        if (!t) return focus(null);
        focus(t.dataset.f !== undefined ? { f: +t.dataset.f } : t.dataset.d !== undefined ? { d: +t.dataset.d } : { c: +t.dataset.c });
      });
      svg.addEventListener('mouseleave', () => focus(null));
      focus(sel);
    }

    const pct = (a, b) => `${Math.round((100 * a) / b)}%`;
    const list = (pairs) => pairs.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, h]) => `${esc(n)} ${fmtH(h)}`).join(', ');
    function focus(s) {
      sel = s;
      if (!svg) return;
      svg.classList.toggle('focus', !!s);
      const on = (p) => !!s && (s.f === p.f || s.d === p.d || s.c === p.c);
      paths.forEach((p) => p.el.classList.toggle('on', on(p)));
      const hotD = new Set(paths.filter(on).map((p) => p.d)), hotC = new Set(paths.filter(on).map((p) => p.c));
      labels.forEach((l) => l.el.classList.toggle('on', !!s && (l.d !== undefined ? hotD.has(l.d) : hotC.has(l.c))));
      if (!s) {
        infoEl.innerHTML = `<span class="idle">Hover a domain, a category or a band.</span>`;
      } else if (s.f !== undefined) {
        const [d, c, h] = F[s.f];
        infoEl.innerHTML = `<b>${esc(D[d].name)}</b> &rarr; <b>${esc(C[c].name)}</b>: ${fmtH(h)}, ${pct(h, cH[c])} of the category and ${pct(h, dH[d])} of the domain's task hours.`;
      } else if (s.d !== undefined) {
        infoEl.innerHTML = `<b>${esc(D[s.d].name)}</b> &middot; ${fmtH(dH[s.d])} &rarr; ${list(F.filter((f) => f[0] === s.d).map((f) => [C[f[1]].name, f[2]]))}`;
      } else {
        const c = C[s.c];
        infoEl.innerHTML = `<b>${esc(c.name)}</b> &middot; ${fmtH(cH[s.c])} &middot; ${c.types.toLocaleString()} task types, e.g. ${c.top.map((t) => esc(t[0])).join(', ')} &larr; ${list(F.filter((f) => f[1] === s.c).map((f) => [D[f[0]].name, f[2]]))}`;
      }
    }

    const reveal = () => {  // bands sweep in from the domains once, the first time the chart is seen
      if (revealed) return;
      revealed = true;
      const t0 = performance.now(), dur = 1100;
      const step = (t) => {
        const u = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - u, 3);
        clipRect.setAttribute('width', lastW * e);
        if (u < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
      render();
      new ResizeObserver(render).observe(box);
      onVisible(box, (v) => { if (v) reveal(); }, { threshold: 0.25 });
    });
  }

  getJSON('assets/data/planet.json').then(planet);
  getJSON('assets/data/stats.json').then((s) => { donut(s); sankey(s); });
})();
