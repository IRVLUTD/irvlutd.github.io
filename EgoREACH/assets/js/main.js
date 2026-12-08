// Theme toggle, lazy looping clips, the episode viewer, and BibTeX copy.
(function () {
  const KEY = 'egoreach-theme';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  document.getElementById('theme-toggle').addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    localStorage.setItem(KEY, next);
  });
  // Follow the system setting until the visitor picks a theme.
  media.addEventListener('change', (e) => {
    if (!localStorage.getItem(KEY)) root.dataset.theme = e.matches ? 'dark' : 'light';
  });

  // Nav: transparent over the hero, solid once the page scrolls.
  const nav = document.getElementById('topnav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 30);
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // Hero: two aligned mosaics. The plain video is shown left of the divider, the 3D hands right of it;
  // the divider follows the pointer. Both clips restart together so the halves stay on the same frame.
  const stage = document.getElementById('stage');
  const base = document.getElementById('hero-mesh');
  const over = document.getElementById('hero-plain');
  const setCut = (clientX) => {
    const r = stage.getBoundingClientRect();
    stage.style.setProperty('--cut', Math.max(0, Math.min(r.width, clientX - r.left)) + 'px');
  };
  stage.addEventListener('mousemove', (e) => setCut(e.clientX));
  stage.addEventListener('touchstart', (e) => e.touches[0] && setCut(e.touches[0].clientX), { passive: true });
  stage.addEventListener('touchmove', (e) => e.touches[0] && setCut(e.touches[0].clientX), { passive: true });
  const restart = () => { base.currentTime = 0; over.currentTime = 0; base.play().catch(() => {}); over.play().catch(() => {}); };
  base.addEventListener('ended', restart);
  base.addEventListener('timeupdate', () => { if (Math.abs(over.currentTime - base.currentTime) > 0.08) over.currentTime = base.currentTime; });
  let started = false;
  const tryStart = () => { if (!started && base.readyState >= 2 && over.readyState >= 2) { started = true; restart(); } };
  base.addEventListener('canplay', tryStart); over.addEventListener('canplay', tryStart); tryStart();
  new IntersectionObserver(([e]) => {
    if (!started) return;
    if (e.isIntersecting) { base.play().catch(() => {}); over.play().catch(() => {}); } else { base.pause(); over.pause(); }
  }).observe(stage);

  // Clips load when they come near the viewport and pause when they leave it.
  const io = new IntersectionObserver((entries) => {
    for (const { target: v, isIntersecting } of entries) {
      if (isIntersecting) {
        if (!v.src && v.dataset.src) v.src = v.dataset.src;
        v.play().catch(() => {});
      } else if (!v.paused) {
        v.pause();
      }
    }
  }, { rootMargin: '200px 0px' });
  document.querySelectorAll('video.lazy').forEach((v) => io.observe(v));

  // Episode viewer: RGB, 3D scene and depth panels of one episode, kept in step with the RGB panel; the atomic-action timeline and the current description (coloured by the Fig. 1 template roles) follow it.
  const box = document.getElementById('episode');
  const vids = {};
  box.querySelectorAll('video[data-role]').forEach((v) => { vids[v.dataset.role] = v; });
  const main = vids.rgb;
  const others = Object.values(vids).filter((v) => v !== main);
  const track = document.getElementById('lang-track');
  const playhead = document.getElementById('lang-playhead');
  const textEl = document.getElementById('lang-text');
  const whereEl = document.getElementById('lang-where');
  const picker = document.getElementById('episode-picker');
  let episodes = [], cur = null, curSeg = -1, visible = false;

  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function showSeg(i) {
    if (i === curSeg) return;
    curSeg = i;
    track.querySelectorAll('.lang-seg').forEach((s, k) => s.classList.toggle('on', k === i));
    if (i < 0) { textEl.className = 'lang-text idle'; textEl.textContent = 'no atomic action in this interval'; return; }
    textEl.className = 'lang-text';
    textEl.innerHTML = cur.segments[i].parts.map(([r, w]) => `<span class="role-${r}">${esc(w)}</span>`).join(' ');
  }
  function tick() {
    if (!cur) return;
    const t = main.currentTime;
    playhead.style.left = (100 * Math.min(t, cur.duration) / cur.duration) + '%';
    showSeg(cur.segments.findIndex((s) => t >= s.t0 && t < s.t1));
    for (const v of others) if (Math.abs(v.currentTime - t) > 0.15) v.currentTime = t;
  }
  function playAll() { [main, ...others].forEach((v) => { v.currentTime = 0; v.play().catch(() => {}); }); }
  function load(i) {
    cur = episodes[i]; curSeg = -2;
    for (const [role, v] of Object.entries(vids)) {
      v.poster = 'assets/video/' + cur.media[role].replace('.mp4', '.webp');
      v.src = 'assets/video/' + cur.media[role];
    }
    whereEl.textContent = `${cur.domain} · ${cur.environment}`;
    track.querySelectorAll('.lang-seg').forEach((s) => s.remove());
    cur.segments.forEach((s, k) => {
      const d = document.createElement('div');
      d.className = 'lang-seg';
      d.style.left = (100 * s.t0 / cur.duration) + '%';
      d.style.width = (100 * (s.t1 - s.t0) / cur.duration) + '%';
      d.title = s.parts.map((p) => p[1]).join(' ');
      d.addEventListener('click', () => { main.currentTime = s.t0 + 0.01; tick(); });
      track.insertBefore(d, playhead);
    });
    picker.querySelectorAll('.tab').forEach((b, k) => b.setAttribute('aria-selected', String(k === i)));
    tick();
    if (visible) playAll();
  }
  main.addEventListener('ended', playAll);  // loop all panels together
  main.addEventListener('timeupdate', tick);
  (function frame() { if (visible && !main.paused) tick(); requestAnimationFrame(frame); })();

  // revalidate each visit: the file changes whenever episodes are added or re-encoded
  fetch('assets/data/episodes.json', { cache: 'no-cache' }).then((r) => r.json()).then((list) => {
    episodes = list;
    list.forEach((ep, i) => {
      const b = document.createElement('button');
      b.className = 'tab'; b.type = 'button'; b.setAttribute('role', 'tab');
      b.textContent = ep.environment; b.title = ep.domain;
      b.addEventListener('click', () => load(i));
      picker.appendChild(b);
    });
    load(0);
  });
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (!cur) return;
    if (visible) [main, ...others].forEach((v) => v.play().catch(() => {}));
    else [main, ...others].forEach((v) => v.pause());
  }, { rootMargin: '200px 0px' }).observe(box);

  // Robot rollouts: clips of one group start together; a clip that ends early holds its last frame (the success /
  // failure badge) until the longest one ends, then the whole group restarts.
  function rolloutGroup(row) {
    const vs = [...row.querySelectorAll('video')];
    let shown = false, pending = null;
    const restart = () => { clearTimeout(pending); vs.forEach((v) => { v.currentTime = 0; v.play().catch(() => {}); }); };
    vs.forEach((v) => v.addEventListener('ended', () => {
      if (vs.every((x) => x.ended) && shown) pending = setTimeout(restart, 700);
    }));
    new IntersectionObserver(([e]) => {
      shown = e.isIntersecting;
      if (shown) {
        vs.forEach((v) => { if (!v.src && v.dataset.src) v.src = v.dataset.src; });
        if (vs.every((v) => v.ended || v.currentTime === 0)) restart(); else vs.forEach((v) => { if (!v.ended) v.play().catch(() => {}); });
      } else { clearTimeout(pending); vs.forEach((v) => v.pause()); }
    }, { rootMargin: '150px 0px' }).observe(row);
    return { vs, restart, isShown: () => shown };
  }
  const taskGroup = rolloutGroup(document.getElementById('vla-task'));
  const TASKS = [
    ['microwave', 'Microwave', 'Open the microwave door, place the food inside the microwave, close the door, and press the start button.'],
    ['hammer', 'Hammer', 'Use the hammer to drive the nail into the wooden board.'],
    ['water', 'Water', 'Grasp the watering can and apply water to the plant.'],
    ['fold', 'Fold', 'Fold the glasses and place them into the case.'],
    ['pick', 'Pick', 'Place the boxed food into the bucket and then lift the bucket.'],
    ['assembly', 'Assembly', 'Grasp the tray with the left hand and the peg with the right hand, then insert the peg into the hole.'],
  ];
  const vlaTabs = document.getElementById('vla-tabs');
  const instr = document.getElementById('vla-instr');
  function showTask(k) {
    const [key, , text] = TASKS[k];
    ['standard', 'distractors'].forEach((c, i) => {
      const v = taskGroup.vs[i];
      v.dataset.src = `assets/video/vla_${key}_${c}.mp4`;
      v.poster = `assets/video/vla_${key}_${c}.webp`;
      if (v.src || taskGroup.isShown()) v.src = v.dataset.src;
    });
    instr.innerHTML = `<b>${TASKS[k][1]}.</b> &ldquo;${text}&rdquo;`;  // EgoREACH-pretrained policy, episode 0 of the task in both settings
    vlaTabs.querySelectorAll('.tab').forEach((b, i) => b.setAttribute('aria-selected', String(i === k)));
    if (taskGroup.isShown()) taskGroup.restart();
  }
  TASKS.forEach(([, name], k) => {
    const b = document.createElement('button');
    b.className = 'tab'; b.type = 'button'; b.setAttribute('role', 'tab'); b.textContent = name;
    b.addEventListener('click', () => showTask(k));
    vlaTabs.appendChild(b);
  });
  showTask(0);

  // VLA success rates as columns: Standard above Distractors, tasks aligned, so the drop under distractors reads
  // straight down. The numbers come from the results table (their single copy), which stays below in <details>.
  (function vlaChart() {
    const host = document.getElementById('vla-chart');
    const table = document.querySelector('table.results');
    if (!host || !table) return;
    const MODELS = ['VITRA', 'EgoDex', 'EgoREACH'], CONDS = ['Standard', 'Distractors'];
    const rows = [...table.tBodies[0].rows].map((tr) => ({
      task: tr.cells[0].textContent.trim(), mean: tr.classList.contains('mean'),
      v: [...tr.cells].slice(1).map((td) => ({ x: parseFloat(td.textContent), best: td.classList.contains('best') })),
    }));
    const panel = (ci) => `<div class="vp"><div class="vp-title">${CONDS[ci]}</div><div class="vp-plot">
        <div class="vp-grid">${[100, 75, 50, 25, 0].map((t) => `<span style="bottom:${t}%" data-t="${t}"></span>`).join('')}</div>
        ${rows.map((r, ri) => `<div class="vg${r.mean ? ' mean' : ''}" data-r="${ri}" style="--i:${ri + ci * 4}">${r.v.slice(3 * ci, 3 * ci + 3)
          .map((c, m) => `<i class="vb m${m}" style="--h:${c.x / 100}"></i>`).join('')}</div>`).join('')}
      </div></div>`;
    host.innerHTML = `<div class="vc-head"><span class="vc-axis">Success rate (%)</span><span class="vc-legend">${MODELS
      .map((m, i) => `<span><i class="m${i}"></i>${m}</span>`).join('')}</span></div>
      ${panel(0)}${panel(1)}
      <div class="vp-x">${rows.map((r) => `<span${r.mean ? ' class="mean"' : ''}>${r.task}</span>`).join('')}</div>
      <div class="vc-read" aria-live="polite"></div>`;
    const read = host.querySelector('.vc-read');
    const show = (ri) => {
      const r = rows[ri];
      read.innerHTML = `<b>${r.task}</b>` + CONDS.map((c, ci) => `<span class="cond"><em>${c}</em>${r.v.slice(3 * ci, 3 * ci + 3)
        .map((v, m) => `<span class="val${v.best ? ' best' : ''}"><i class="m${m}"></i>${v.x.toFixed(1)}</span>`).join('')}</span>`).join('');
      host.classList.toggle('focus', !r.mean);
      host.querySelectorAll('.vg').forEach((g) => g.classList.toggle('on', +g.dataset.r === ri));
    };
    const meanRow = rows.findIndex((r) => r.mean);
    host.querySelectorAll('.vg').forEach((g) => {
      g.addEventListener('mouseenter', () => show(+g.dataset.r));
      g.addEventListener('mouseleave', () => show(meanRow));
    });
    show(meanRow);
    new IntersectionObserver(([e], obs) => {
      if (e.isIntersecting) { host.classList.add('shown'); obs.disconnect(); }
    }, { threshold: 0.3 }).observe(host);
  })();

  // Hand accuracy clips: one 2 x 7 video per clip (no text in it); the header above each column gives the method and
  // its camera-frame MPJPE at the current frame, from assets/data/s5.json.
  (function s5() {
    const box = document.getElementById('s5');
    if (!box) return;
    const vid = box.querySelector('video');
    const head = document.getElementById('s5-head');
    const tabs = document.getElementById('s5-tabs');
    let data = null, cur = null, shown = false, cells = [];
    const tick = () => {
      if (!cur) return;
      const k = Math.max(0, Math.min(cur.frames - 1, Math.floor(vid.currentTime * cur.fps)));
      data.methods.forEach((m, j) => { const v = cur.mpjpe_mm[m][k]; cells[j].textContent = v == null ? '–' : `${Math.round(v)} mm`; });
    };
    (function loop() { if (shown && !vid.paused) tick(); requestAnimationFrame(loop); })();
    vid.addEventListener('seeked', tick);
    vid.addEventListener('loadeddata', tick);
    const load = (i) => {
      cur = data.clips[i];
      vid.poster = 'assets/video/' + cur.media.replace('.mp4', '.webp');
      vid.dataset.src = 'assets/video/' + cur.media;
      if (shown || vid.getAttribute('src')) { vid.src = vid.dataset.src; vid.play().catch(() => {}); }
      tabs.querySelectorAll('.tab').forEach((b, k) => b.setAttribute('aria-selected', String(k === i)));
      vid.currentTime = 0;
      tick();
    };
    fetch('assets/data/s5.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => {
      data = d;
      head.innerHTML = d.methods.map((m, j) => `<div class="s5-col${j === 0 ? ' ours' : ''}"><span>${m}</span><b>&ndash;</b></div>`).join('');
      cells = [...head.querySelectorAll('b')];
      d.clips.forEach((c, i) => {
        const b = document.createElement('button');
        b.className = 'tab'; b.type = 'button'; b.setAttribute('role', 'tab'); b.textContent = `Clip ${i + 1}`;
        b.addEventListener('click', () => load(i));
        tabs.appendChild(b);
      });
      load(0);
    });
    new IntersectionObserver(([e]) => {
      shown = e.isIntersecting;
      if (shown) { if (!vid.getAttribute('src') && vid.dataset.src) vid.src = vid.dataset.src; vid.play().catch(() => {}); }
      else vid.pause();
    }, { rootMargin: '200px 0px' }).observe(box);
  })();

  const copy = document.getElementById('copy-bibtex');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(document.getElementById('bibtex-code').textContent.trim());
      copy.textContent = 'Copied';
    } catch (err) {
      copy.textContent = 'Select and copy';
    }
    setTimeout(() => { copy.textContent = 'Copy'; }, 1600);
  });
})();
