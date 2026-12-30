// ==UserScript==
// @name         Civitai Quickview
// @namespace    https://github.com/RealBeepMcJeep/something-civitai-userjs
// @version      1.2.0
// @description  Review Civitai galleries in place. Preload nearby images, browse with arrows or J/K and toggle native reactions with 1–4. 5 dislikes locally, 0 clears. Skip seen or reacted images.
// @match        https://civitai.com/*
// @match        https://civitai.red/*
// @homepageURL  https://github.com/RealBeepMcJeep/something-civitai-userjs
// @supportURL   https://github.com/RealBeepMcJeep/something-civitai-userjs/issues
// @updateURL    https://raw.githubusercontent.com/RealBeepMcJeep/something-civitai-userjs/main/civitai-quickview.user.js
// @downloadURL  https://raw.githubusercontent.com/RealBeepMcJeep/something-civitai-userjs/main/civitai-quickview.user.js
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @inject-into  content
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  const LINK =
    'a[href^="/images/"],a[href^="https://civitai.com/images/"],a[href^="https://civitai.red/images/"]';
  const CARD =
    '[data-images-card],[data-card-hover],.mantine-Carousel-slide,[data-carousel-slide],[class*="_slide "]';
  const FEED =
    '[class*="_queries"],[class*="MasonryContainer"],.mantine-Carousel-root,[data-carousel],[data-quickview-feed]';
  const LABELS = ['Like', 'Heart', 'Laugh', 'Cry'];
  const ICONS = ['👍', '❤️', '😂', '😢'];
  const blocked =
    'input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role=textbox],[role=combobox],[role=slider],[role=spinbutton]';
  const modal = '[role=dialog],[role=alertdialog],[aria-modal=true],dialog[open],[role=menu]';
  const supported = () =>
    /^\/(?:images\/?$|models\/\d+(?:\/|$)|search\/images(?:\/|$)|user\/[^/]+\/images(?:\/|$)|collections(?:\/|$))/.test(
      location.pathname,
    );
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const hidden = new Set(GM_getValue('hidden', []));
  const stars = new Set(GM_getValue('stars', []));
  // Keep private ratings independent of Civitai reactions, favorites and visibility.
  // GM storage is shared across the two hosts and survives clearing site cookies.
  const dislikes = new Set(GM_getValue('dislikes', []));
  const dislikeTitle = 'Toggle local dislike (5) · Saved in Violentmonkey only';
  const host = document.createElement('div');
  host.id = 'civitai-quickview';
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483600;pointer-events:none';
  const ui = host.attachShadow({ mode: 'open' });
  document.body.append(host);
  ui.innerHTML =
    '<style></style><section hidden role="dialog" aria-modal="true" tabindex="-1" aria-label="Civitai Quickview"><header><strong>QUICKVIEW</strong><span id="id"></span><button data-k="f" title="Local favorite (F)">☆ Favorite</button><button data-k="h" title="Hide locally (H)">Hide</button><button data-k="c" title="Save to a Civitai collection (C)">Collection</button><button data-k="i" title="Generation data (I)">Info</button><button data-k="enter" title="Image page (Enter)">Open ↗</button><button data-k="escape" aria-label="Close (Esc)">✕</button></header><main><div id="stage"></div><button class="prev" data-k="k" aria-label="Previous (K or left)">‹</button><button class="next" data-k="j" aria-label="Next (J or right)">›</button><aside hidden tabindex="0"></aside></main><footer><div id="react"></div><small>← → / J K &nbsp; Browse　·　I &nbsp; Info　·　F &nbsp; Favorite　·　H &nbsp; Hide　·　Esc &nbsp; Back</small></footer></section><output hidden role="status" aria-live="polite"></output>';
  const $ = (s) => ui.querySelector(s);
  $('style').textContent = [
    ':host{color-scheme:dark}*{box-sizing:border-box} [hidden]{display:none!important}',
    'section,output{font:14px/1.4 system-ui,sans-serif;color:#edf0f6}',
    'section{position:absolute;inset:0;pointer-events:auto;background:#080a0efc;display:grid;grid-template-rows:auto minmax(0,1fr) auto;outline:none;overscroll-behavior:contain}',
    'header,footer,#react{display:flex;align-items:center;justify-content:center;gap:7px;flex-wrap:wrap}',
    'header,footer{padding:12px 16px;background:#12151c;border-bottom:1px solid #ffffff14}footer{flex-direction:column;border-top:1px solid #ffffff14}',
    'strong{letter-spacing:.13em;color:#89dbca;font-size:12px}#id{margin-right:auto;color:#afb6c3;font-variant-numeric:tabular-nums}',
    'button{border:1px solid #ffffff1c;background:#202530;color:inherit;border-radius:8px;cursor:pointer;padding:7px 12px;font:inherit}',
    'button:hover,button:focus-visible{background:#343d4d}button[aria-pressed=true]{color:#a2f5e0;border-color:#68c6b4;background:#133e3a}',
    '#react button{font-size:19px;padding:5px 15px} small,kbd{color:#aeb6c6;font:12px system-ui}kbd{margin-right:9px}',
    '#react button[data-k="5"]{margin-left:4px}#react button[data-k="5"][aria-pressed=true]{color:#ffe6e0;background:#652f32;border-color:#ff968a}',
    'main{position:relative;min-height:0;display:flex}#stage{flex:1;min-width:0;display:grid;place-items:center;grid-template:100% / 100%;overflow:hidden}',
    'img,video{width:100%;height:100%;object-fit:contain}img.zoom{cursor:zoom-in}#stage.expanded{display:block;overflow:auto;overscroll-behavior:contain}#stage.expanded img{width:auto;height:auto;min-width:100%;cursor:zoom-out}',
    'aside{width:min(390px,44vw);background:#151922;overflow:auto;overscroll-behavior:contain;padding:20px;color:#dee5f1;overflow-wrap:anywhere;white-space:pre-wrap;user-select:text}',
    'h3{color:#89dbca;font-size:13px;letter-spacing:.04em;margin:18px 0 5px}h3:first-child{margin-top:0}',
    '.next,.prev{position:absolute;top:48%;font-size:32px;background:#111722b8;line-height:1;padding:8px 13px}.next{right:14px}.prev{left:14px}main:has(aside:not([hidden])) .next{right:calc(min(390px,44vw) + 14px)}',
    'output{position:absolute;bottom:15%;left:50%;transform:translateX(-50%);max-width:90%;background:#202733;border:1px solid #728394;border-radius:10px;padding:10px 18px;box-shadow:0 4px 25px #0006;text-align:center}',
    '#when{font-size:11px}#react [data-k="0"]{font-size:13px;min-height:39px}button[data-skip]{font-size:12px}button[data-skip][aria-pressed=true]::before{content:"✓ "}',
    '#history{pointer-events:auto;background:#151922;color:#edf0f6;font:14px system-ui;border-radius:14px;border:1px solid #434b5c;width:min(740px,94vw);padding:0}#history::backdrop{background:#0009}#history .tablewrap{max-height:60vh;overflow:auto}#history table{width:100%;border-collapse:collapse}#history th{position:sticky;top:0;background:#242a36}#history td,#history th{padding:9px 12px;text-align:left;border-bottom:1px solid #ffffff13}#history a{color:#99e3d1}#history input{background:#252d3c;color:white;font:inherit;padding:8px;border:1px solid #51596a;border-radius:6px;max-width:165px}#history footer{flex-direction:row}#history button:disabled{opacity:.4}',
    '@media(max-width:720px){header,footer{padding:6px}button{padding:5px 8px}strong,small{display:none}#react button{padding:5px 9px}}',
  ].join('\n');
  const viewer = $('section'),
    stage = $('#stage'),
    info = $('aside');
  const keys = LABELS.map((name, i) => {
    const b = document.createElement('button');
    b.dataset.k = String(i + 1);
    b.title = 'Toggle ' + name + ' (' + (i + 1) + ')';
    b.innerHTML = '<kbd>' + (i + 1) + '</kbd>' + ICONS[i];
    $('#react').append(b);
    return b;
  });
  const down = document.createElement('button');
  down.dataset.k = '5';
  down.title = dislikeTitle;
  down.setAttribute('aria-label', 'Local dislike (5)');
  down.innerHTML = '<kbd>5</kbd>👎';
  $('#react').append(down);
  const css = document.createElement('style');
  css.textContent =
    '[data-cq-hidden]>*{visibility:hidden!important;pointer-events:none!important}[data-cq-hidden]::after{content:"Hidden · H to restore";position:absolute;inset:0;display:grid;place-items:center;background:#181d27;color:#a7b3c9;font:14px system-ui;pointer-events:none}[data-cq-star]{outline:3px solid #e6b54d!important;outline-offset:-3px}';
  css.textContent += `
    [data-cq-tile] > button[data-cq-down] {
      position:absolute; z-index:12; top:46%; left:10px; transform:translateY(-50%);
      border:1px solid #ffffff55; border-radius:9px; box-shadow:0 2px 6px #0004;
      background:#151922eb; color:white; padding:6px 8px; cursor:pointer;
      font:16px/1.2 system-ui; opacity:0; pointer-events:none;
    }
    [data-cq-tile]:hover > button[data-cq-down],
    [data-cq-tile] > button[data-cq-down]:focus-visible,
    [data-cq-tile] > button[data-cq-down][aria-pressed=true] {opacity:1;pointer-events:auto}
    [data-cq-tile] > button[data-cq-down][aria-pressed=true] {background:#652f32f5;border-color:#ff968a}
    [data-cq-tile] > button[data-cq-down]:hover {outline:2px solid #fff}
    [data-cq-tile][data-masonry-item] > button[data-cq-down] {left:calc(10px + var(--cq-inset,0px))}
  `;
  document.head.append(css);
  let current,
    origin,
    pointer,
    flashTimer,
    previewTimer,
    collectionBusy = false;
  let stamp = 0,
    lastURL = location.href;
  const flash = (msg) => {
    const out = $('output');
    out.textContent = msg;
    out.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (out.hidden = true), 1900);
  };

  // One pair of UTC millisecond timestamps per image. Partition writes so one
  // visit never needs to rewrite the user's entire viewing history.
  const bucketCount = 256;
  const historyKey = (n) => 'views.' + n;
  const buckets = new Map();
  const pendingViews = new Map();
  let flushTimer;
  function times(id) {
    const n = Number(id) % bucketCount;
    if (!buckets.has(n)) buckets.set(n, GM_getValue(historyKey(n), {}));
    const stored = buckets.get(n)[id] || [0, 0];
    const pending = pendingViews.get(id);
    return pending ? [Math.max(stored[0], pending[0]), Math.max(stored[1], pending[1])] : stored;
  }
  function record(id, field) {
    const pair = pendingViews.get(id) || [0, 0];
    pair[field] = Date.now();
    pendingViews.set(id, pair);
    if (!flushTimer) flushTimer = setTimeout(flushViews, 350);
  }
  function flushViews() {
    clearTimeout(flushTimer);
    flushTimer = 0;
    const dirty = new Map();
    for (const [id, pair] of pendingViews) {
      const n = Number(id) % bucketCount;
      if (!dirty.has(n)) dirty.set(n, GM_getValue(historyKey(n), {}));
      const pack = dirty.get(n),
        old = pack[id] || [0, 0];
      pack[id] = [Math.max(old[0], pair[0]), Math.max(old[1], pair[1])];
    }
    for (const [n, pack] of dirty) {
      GM_setValue(historyKey(n), pack);
      buckets.set(n, pack);
    }
    pendingViews.clear();
  }
  const formatDate = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    hour12: true,
  });
  const when = (t) => (t ? formatDate.format(t) : '—');
  function historyDialog() {
    close();
    pauseGrid();
    flushViews();
    const rows = [];
    for (let n = 0; n < bucketCount; n++) {
      const pack = GM_getValue(historyKey(n), {});
      for (const [id, pair] of Object.entries(pack)) {
        if (/^\d+$/.test(id)) rows.push([id, ...pair]);
      }
    }
    rows.sort((a, b) => Math.max(b[1], b[2]) - Math.max(a[1], a[2]));
    const dialog = document.createElement('dialog');
    dialog.id = 'history';
    dialog.innerHTML =
      '<header><strong>VIEWING HISTORY</strong><input type="search" placeholder="Find image ID" aria-label="Find image ID"><button id="export">Export CSV</button><button id="done">Close</button></header><div class="tablewrap"><table><thead><tr><th>Image</th><th>Last in gallery</th><th>Last in Quickview</th></tr></thead><tbody></tbody></table></div><footer><button id="back">Previous</button><span></span><button id="more">Next</button></footer>';
    ui.append(dialog);
    let page = 0,
      results = rows;
    const size = 50;
    function draw() {
      const body = $('#history tbody');
      body.replaceChildren();
      for (const [id, g, v] of results.slice(page * size, (page + 1) * size)) {
        const tr = body.insertRow(),
          a = document.createElement('a');
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        a.href = '/images/' + id;
        a.textContent = '#' + id;
        tr.insertCell().append(a);
        tr.insertCell().textContent = when(g);
        tr.insertCell().textContent = when(v);
      }
      $('#history footer span').textContent = results.length
        ? page * size + 1 + '–' + Math.min((page + 1) * size, results.length) + ' of ' + results.length
        : 'No matches';
      $('#back').disabled = page === 0;
      $('#more').disabled = (page + 1) * size >= results.length;
      $('#history .tablewrap').scrollTop = 0;
    }
    $('#back').onclick = () => {
      page--;
      draw();
    };
    $('#more').onclick = () => {
      page++;
      draw();
    };
    $('#history input').oninput = (e) => {
      const q = e.target.value.trim().replace(/^#/, '');
      results = rows.filter(([id]) => id.includes(q));
      page = 0;
      draw();
    };
    $('#export').onclick = () => {
      const iso = (t) => (t ? new Date(t).toISOString() : '');
      const blob = new Blob(
        [
          'image_id,last_gallery_utc,last_quickview_utc\r\n',
          rows.map(([id, g, v]) => [id, iso(g), iso(v)].join(',')).join('\r\n'),
        ],
        { type: 'text/csv' },
      );
      const link = document.createElement('a');
      link.download = 'quickview-history.csv';
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    };
    $('#done').onclick = () => dialog.close();
    dialog.onclose = () => {
      dialog.remove();
      resumeGrid();
    };
    draw();
    dialog.showModal();
  }

  // A rendered thumbnail is not necessarily visible. Ignore background tabs,
  // recycled nodes, media behind dialogs and the feed scrolling under Quickview.
  const candidates = new Map();
  function allowGrid() {
    return !current && supported() && !document.hidden && !ui.querySelector('dialog[open]');
  }
  function visibleMedia(media, entry) {
    if (!allowGrid() || !entry || hidden.has(entry.id) || !media.isConnected) return false;
    const t = item(entry.link);
    if (t?.id !== entry.id || !entry.link.contains(media)) return false;
    if (media.tagName === 'IMG' && !media.naturalWidth) return false;
    const r = media.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(media).visibility !== 'visible') return false;
    const x1 = Math.max(r.left, 0),
      y1 = Math.max(r.top, 0);
    const x2 = Math.min(r.right, innerWidth),
      y2 = Math.min(r.bottom, innerHeight);
    if (x2 <= x1 || y2 <= y1 || (x2 - x1) * (y2 - y1) < r.width * r.height * 0.5) return false;
    const hit = document.elementFromPoint((x1 + x2) / 2, (y1 + y2) / 2);
    return !!hit && t.root.contains(hit);
  }
  function stopViewing(media) {
    const c = candidates.get(media);
    if (!c) return;
    clearTimeout(c.timer);
    if (c.seen) record(c.id, 0);
    candidates.delete(media);
  }
  function startViewing(media, entry) {
    if (!allowGrid() || candidates.has(media) || !entry || hidden.has(entry.id)) return;
    const candidate = { id: entry.id };
    candidates.set(media, candidate);
    candidate.timer = setTimeout(() => {
      if (candidates.get(media) !== candidate) return;
      if (!visibleMedia(media, entry) || nativeOverlay()) return stopViewing(media);
      candidate.seen = true;
      record(entry.id, 0);
    }, 750);
  }
  const mediaEntries = new WeakMap();
  const visibility = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting && e.intersectionRatio >= 0.5)
          startViewing(e.target, mediaEntries.get(e.target));
        else stopViewing(e.target);
      }
    },
    { threshold: [0, 0.5] },
  );
  function untrack(entry) {
    if (!entry?.media) return;
    visibility.unobserve(entry.media);
    stopViewing(entry.media);
    mediaEntries.delete(entry.media);
    entry.media = null;
  }
  function track(entry) {
    const media = entry.link.querySelector('video') || entry.link.querySelector('img');
    if (entry.media === media) return;
    untrack(entry);
    if (!media || hidden.has(entry.id)) return;
    entry.media = media;
    mediaEntries.set(media, entry);
    if (allowGrid()) visibility.observe(media);
  }
  function pauseGrid() {
    visibility.disconnect();
    for (const media of candidates.keys()) stopViewing(media);
    flushViews();
  }
  function resumeGrid() {
    if (!allowGrid()) return;
    for (const entry of tiles.values()) if (entry.media) visibility.observe(entry.media);
  }
  document.addEventListener(
    'load',
    (e) => {
      if (mediaEntries.has(e.target) && allowGrid()) {
        visibility.unobserve(e.target);
        visibility.observe(e.target);
      }
    },
    true,
  );
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseGrid();
    else {
      buckets.clear();
      resumeGrid();
    }
  });

  const skip = { opened: false, gallery: false, reacted: false, ...GM_getValue('skip', {}) };
  const skipLabels = { opened: 'Skip opened', gallery: 'Skip gallery', reacted: 'Skip reacted' };
  const historyLine = document.createElement('small');
  historyLine.id = 'when';
  $('footer').append(historyLine);
  for (const [key, label] of Object.entries(skipLabels)) {
    const b = document.createElement('button');
    b.dataset.skip = key;
    b.textContent = label;
    b.setAttribute('aria-pressed', String(skip[key]));
    b.title = {
      opened: 'Skip images previously opened in Quickview',
      gallery: 'Skip thumbnails seen for at least 750 ms',
      reacted: 'Skip your active Civitai reactions and local dislikes',
    }[key];
    b.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      toggleSkip(key);
      viewer.focus({ preventScroll: true });
    });
    $('header').insertBefore(b, $('[data-k=f]'));
  }
  function toggleSkip(key) {
    stamp++;
    skip[key] = !skip[key];
    GM_setValue('skip', { ...skip });
    $('[data-skip="' + key + '"]').setAttribute('aria-pressed', String(skip[key]));
    flash(skipLabels[key] + (skip[key] ? ' on' : ' off'));
  }
  function excluded(t) {
    if (skip.opened || skip.gallery) {
      const [gallery, opened] = times(t.id);
      if ((skip.opened && opened) || (skip.gallery && gallery)) return true;
    }
    return skip.reacted && (dislikes.has(t.id) || LABELS.some((name) => pressed(badge(t, name))));
  }
  // Preserve the current image as an anchor even if it now matches a skip rule.
  function neighbor(list, idx, dir) {
    if (idx < 0) return;
    for (let i = idx + dir; i >= 0 && i < list.length; i += dir) {
      if (!excluded(list[i])) return list[i];
    }
  }

  function cardFor(link) {
    const root = link.closest(CARD);
    if (root) return root;
    const tile = link.closest('[data-masonry-item]');
    if (tile) return tile;
    for (let p = link.parentElement, n = 0; p && n < 6; p = p.parentElement, n++) {
      if (p.querySelectorAll(LINK).length !== 1) break;
      if (p.querySelector('button[aria-label$="reaction"],button[aria-label="More options"]')) return p;
    }
    return null;
  }
  function item(link) {
    if (!link || !link.isConnected || link.origin !== location.origin) return null;
    const id = /^\/images\/(\d+)\/?$/.exec(link.pathname)?.[1];
    const media = link.querySelector('video') || link.querySelector('img');
    const root = id && media && cardFor(link);
    if (!root || root.closest('[inert]') || !link.getClientRects().length) return null;
    if (media.closest('[class*="_blurred"],[data-blurred="true"],[class~="blur"]')) return null;
    const src =
      media.currentSrc ||
      media.getAttribute('src') ||
      media.querySelector('source')?.src ||
      media.srcset?.split(' ')[0];
    if (!src || !/^https:\/\//i.test(src)) return null;
    const url = new URL(src);
    if (!/(^|\.)civitai\.(com|red)$/i.test(url.hostname) || /(?:blur|blurred)=[1-9t]/i.test(src))
      return null;
    for (let el = media; el && el !== root; el = el.parentElement) {
      const filter = getComputedStyle(el).filter;
      if (filter.includes('blur(')) return null;
    }
    const group =
      root.closest(FEED) ||
      root.closest('.transform-3d')?.parentElement ||
      root.closest('main') ||
      document.body;
    return { id, link, root, group, src, video: media.tagName === 'VIDEO', href: link.href };
  }
  function here(node) {
    if (!node?.closest || node.closest(modal)) return null;
    const a = node.closest(LINK);
    if (a) return item(a);
    const box = node.closest(CARD + ', [data-masonry-item],[data-cq-hidden],[data-cq-tile]');
    return box && item(box.querySelector(LINK));
  }
  const live = (t) =>
    t?.link.isConnected &&
    t.root.contains(t.link) &&
    t.link.pathname.replace(/\/$/, '') === '/images/' + t.id &&
    cardFor(t.link) === t.root;
  const hovered = () => pointer && here(document.elementFromPoint(pointer.x, pointer.y));
  function listing(group) {
    const ids = new Set(),
      list = [];
    for (const a of group.querySelectorAll(LINK)) {
      const t = item(a);
      if (!t || t.group !== group || ids.has(t.id) || hidden.has(t.id)) continue;
      const box = t.root.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      ids.add(t.id);
      list.push({ ...t, top: Math.round(box.top), left: box.left });
    }
    return list.sort((a, b) => a.top - b.top || a.left - b.left);
  }
  function scrollParent(el) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
      if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1)
        return p;
    return document.scrollingElement;
  }
  function annotate(root, id) {
    root.toggleAttribute('data-cq-hidden', hidden.has(id));
    root.toggleAttribute('data-cq-star', stars.has(id));
  }
  // One control per mounted card. The handle is bound to the exact link and ID.
  // A recycled tile cannot transfer a pending click to its next occupant.
  const tiles = new Map();
  function refreshMarks() {
    const active = new Set();
    if (supported())
      for (const a of document.querySelectorAll(LINK)) {
        const id = /^\/images\/(\d+)\/?$/.exec(a.pathname)?.[1];
        if (!id || a.origin !== location.origin || !a.querySelector('img,video') || a.closest(modal))
          continue;
        const root = cardFor(a);
        if (!root || active.has(root)) continue;
        active.add(root);
        annotate(root, id);
        let entry = tiles.get(root);
        if (entry?.id !== id || entry.link !== a || entry.button.parentNode !== root) {
          untrack(entry);
          entry?.button.remove();
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.cqDown = '';
          button.setAttribute('aria-label', 'Local dislike (5)');
          button.title = dislikeTitle;
          button.textContent = '👎';
          root.setAttribute('data-cq-tile', '');
          if (root.hasAttribute('data-masonry-item')) {
            button.style.setProperty('--cq-inset', getComputedStyle(root).paddingLeft);
          }
          button.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!e.isTrusted || current || hidden.has(id) || !supported() || nativeOverlay()) return;
            const t = item(a);
            if (t?.id === id && t.root === root) run('5', t);
          });
          root.append(button);
          entry = { button, link: a, id };
          tiles.set(root, entry);
        }
        if (hidden.has(id)) untrack(entry);
        else track(entry);
        entry.button.setAttribute('aria-pressed', String(dislikes.has(id)));
      }
    for (const [root, entry] of tiles) {
      if (active.has(root)) continue;
      untrack(entry);
      entry.button.remove();
      root.removeAttribute('data-cq-tile');
      annotate(root, '');
      tiles.delete(root);
    }
  }
  function reloadDislikes() {
    const saved = GM_getValue('dislikes', []);
    dislikes.clear();
    for (const id of saved) dislikes.add(id);
  }
  window.addEventListener('focus', () => {
    buckets.clear();
    reloadDislikes();
    refreshMarks();
    syncButtons();
  });
  let markTimer;
  function queueMarks() {
    if (!markTimer)
      markTimer = setTimeout(() => {
        markTimer = 0;
        refreshMarks();
      }, 140);
  }
  const watch = new MutationObserver((records) => {
    if (
      (supported() || tiles.size) &&
      !markTimer &&
      records.some(
        (r) =>
          r.type === 'attributes' ||
          [...r.addedNodes, ...r.removedNodes].some(
            (e) =>
              e.nodeType === 1 &&
              (e.matches(LINK) ||
                e.querySelector(LINK) ||
                e.matches('[data-cq-tile],img,video') ||
                e.querySelector('[data-cq-tile]')),
          ),
      )
    )
      queueMarks();
  });
  watch.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href'],
  });
  refreshMarks();

  // Always click the site's own named button. Counts and button positions vary.
  function badge(t, name) {
    const candidates = [...t.root.querySelectorAll('button[aria-label]')].filter((b) => {
      const label = b.getAttribute('aria-label');
      return (
        new RegExp('^' + name + '(?:\\s+[^ ]+)? reaction$', 'i').test(label) &&
        !b.classList.contains('invisible') &&
        getComputedStyle(b).visibility !== 'hidden'
      );
    });
    return candidates.length === 1 ? candidates[0] : null;
  }
  function pressed(b) {
    if (!b) return false;
    if (b.hasAttribute('aria-pressed')) return b.getAttribute('aria-pressed') === 'true';
    return b.dataset.variant === 'light' || /hasReacted/i.test(b.className);
  }
  function syncButtons() {
    if (!current) return;
    keys.forEach((b, i) => {
      const active = live(current) && pressed(badge(current, LABELS[i]));
      if (b.getAttribute('aria-pressed') !== String(active)) b.setAttribute('aria-pressed', String(active));
    });
    down.setAttribute('aria-pressed', String(dislikes.has(current.id)));
    $('[data-k=f]').setAttribute('aria-pressed', String(stars.has(current.id)));
    $('[data-k=f]').textContent = stars.has(current.id) ? '★ Saved' : '☆ Favorite';
    $('[data-k=h]').textContent = hidden.has(current.id) ? 'Unhide' : 'Hide';
  }
  const reactionWatch = new MutationObserver(syncButtons);
  const busy = new Set();
  async function react(t, index) {
    const name = LABELS[index],
      key = t.id + ':' + name;
    if (busy.has(key) || clearing.has(t.id) || !live(t)) return;
    busy.add(key);
    const wasViewer = !!current;
    const valid = () =>
      live(t) &&
      supported() &&
      (wasViewer ? current?.link === t.link : !current && hovered()?.link === t.link);
    try {
      let b = badge(t, name);
      if (!b) {
        const plus = t.root.querySelector('button[aria-label="Add reaction" i]');
        if (plus && !plus.disabled) {
          plus.click();
          for (let i = 0; i < 24 && valid() && !(b = badge(t, name)); i++) await sleep(25);
        }
      }
      if (!valid()) return;
      if (!b || !b.isConnected || !t.root.contains(b))
        return flash('No ' + name + ' control here. Check sign-in and reaction visibility.');
      if (b.disabled || b.getAttribute('aria-disabled') === 'true')
        return flash('Reaction unavailable. Sign in or wait for Civitai.');
      const before = pressed(b);
      b.click();
      for (let i = 0; i < 24; i++) {
        await sleep(35);
        if (!live(t)) return;
        const after = badge(t, name);
        if (after && pressed(after) !== before) {
          if (valid()) flash(ICONS[index] + (before ? ' removed' : ' added') + '  ·  #' + t.id);
          return;
        }
      }
      if (valid()) flash('No visible change. Check Civitai before retrying.');
    } finally {
      busy.delete(key);
    }
  }

  const clearing = new Set();
  const reset = document.createElement('button');
  reset.dataset.k = '0';
  reset.title = 'Clear my active Civitai reactions and local dislike (0)';
  reset.innerHTML = '<kbd>0</kbd>Clear';
  $('#react').append(reset);
  async function clearReactions(t) {
    if (!live(t) || clearing.has(t.id)) return;
    const wasViewer = !!current;
    const valid = () =>
      live(t) &&
      supported() &&
      (wasViewer ? current?.link === t.link : !current && hovered()?.link === t.link);
    if (!valid()) return;
    clearing.add(t.id);
    try {
      reloadDislikes();
      const local = dislikes.has(t.id);
      if (local) toggle(dislikes, 'dislikes', t.id);
      // Only existing, active reactions may be clicked. Never guess based on
      // position or click a second time if the site rolls back a toggle.
      const active = () => LABELS.filter((name) => pressed(badge(t, name)));
      const blockedButton = (b) =>
        b.disabled || b.getAttribute('aria-disabled') === 'true' || b.hasAttribute('data-disabled');
      const updating = () => LABELS.some((name) => busy.has(t.id + ':' + name));
      for (let i = 0; i < 40 && valid() && updating(); i++) await sleep(35);
      if (!valid()) return;
      if (updating()) return flash('Reaction still pending. Check the image before clearing.');
      const selected = active();
      let sent = 0;
      for (const name of selected) {
        if (!valid()) return;
        const button = badge(t, name);
        if (!button || !pressed(button) || blockedButton(button) || !t.root.contains(button)) continue;
        button.click();
        sent++;
      }
      if (!selected.length)
        return flash((local ? 'Local dislike cleared' : 'No active reactions shown') + ' · #' + t.id);
      if (!sent)
        return flash(
          'Civitai reactions unavailable · #' + t.id + (local ? ' · Local dislike cleared' : ''),
        );
      for (let i = 0; i < 60; i++) {
        await sleep(50);
        if (!valid()) return;
        if (
          !selected.some((name) => {
            const b = badge(t, name);
            return b && (pressed(b) || blockedButton(b));
          })
        )
          break;
      }
      if (valid()) flash((active().length ? 'Some reactions remain' : 'Reactions cleared') + ' · #' + t.id);
    } finally {
      clearing.delete(t.id);
    }
  }

  // Per-tab, bounded cache of successful responses with in-flight deduplication.
  // Do not save prompts in the persistent viewing history.
  const metadata = new Map(),
    pendingMeta = new Map();
  function resetMetadata() {
    for (const { controller } of pendingMeta.values()) controller.abort();
    pendingMeta.clear();
    metadata.clear();
  }
  function generationData(id) {
    const hit = metadata.get(id);
    if (hit) {
      metadata.delete(id);
      if (hit.expires > Date.now()) {
        metadata.set(id, hit);
        return Promise.resolve(hit.data);
      }
    }
    const pending = pendingMeta.get(id);
    if (pending) return pending.promise;
    if (pendingMeta.size >= 4) {
      const [old, request] = pendingMeta.entries().next().value;
      request.controller.abort();
      pendingMeta.delete(old);
    }
    const controller = new AbortController();
    const input = encodeURIComponent(JSON.stringify({ json: { id: Number(id), authed: true } }));
    const timer = setTimeout(() => controller.abort(), 15000);
    const promise = fetch(location.origin + '/api/trpc/image.getGenerationData?input=' + input, {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw Error('Metadata unavailable');
        return response.json();
      })
      .then((reply) => {
        if (controller.signal.aborted || reply?.error || !reply?.result)
          throw Error('Metadata unavailable');
        const payload = reply.result.data;
        const data = payload && Object.hasOwn(payload, 'json') ? payload.json : payload;
        if (data && typeof data === 'object') {
          metadata.set(id, { data, expires: Date.now() + 30 * 60 * 1000 });
          if (metadata.size > 128) metadata.delete(metadata.keys().next().value);
        }
        return data;
      })
      .finally(() => {
        clearTimeout(timer);
        if (pendingMeta.get(id)?.controller === controller) pendingMeta.delete(id);
      });
    pendingMeta.set(id, { controller, promise });
    return promise;
  }
  let infoVersion = 0;
  async function generation(t) {
    const version = ++infoVersion;
    if (info.hidden || !current) return;
    info.textContent = 'Loading generation data…';
    try {
      const data = await generationData(t.id);
      if (version !== infoVersion || current !== t || info.hidden) return;

      const meta = data?.meta || {};
      info.replaceChildren();
      function row(label, value) {
        if (value == null || value === '') return;
        const h = document.createElement('h3');
        h.textContent = label;
        info.append(
          h,
          document.createTextNode(
            typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value),
          ),
        );
      }
      row('Prompt', meta.prompt ?? data?.prompt);
      row('Negative prompt', meta.negativePrompt);
      row(
        'Parameters',
        ['sampler', 'steps', 'cfgScale', 'seed', 'width', 'height', 'clipSkip', 'Model']
          .filter((k) => meta[k] != null)
          .map((k) => k + '  ' + meta[k])
          .join('\n'),
      );
      row(
        'Resources',
        data?.resources
          ?.map((r) =>
            [r.modelName || r.name, r.versionName, r.strength != null ? '× ' + r.strength : '']
              .filter(Boolean)
              .join(' · '),
          )
          .join('\n'),
      );
      if (!info.hasChildNodes())
        info.textContent = 'No generation details shared. Press Enter to open the image page.';
      info.scrollTop = 0;
    } catch {
      if (version === infoVersion && current === t && !info.hidden)
        info.textContent = 'Generation data unavailable. Press Enter to inspect the image page.';
    }
  }

  // Leave the native collection chooser in charge of destination and confirmation.
  async function collection(t) {
    if (collectionBusy || !live(t)) return;
    const button =
      t.root.querySelector('button[aria-label="More options" i]') ||
      t.root.querySelector('svg.tabler-icon-dots-vertical')?.closest('button');
    if (!button) return flash('Image menu unavailable. Open the image page with Enter.');
    collectionBusy = true;
    const prior = new Set(document.querySelectorAll('[role=menu]'));
    if (current) close(false);
    try {
      button.click();
      for (let n = 0; n < 80 && live(t); n++) {
        await sleep(35);
        if (!live(t) || current || button.getAttribute('aria-expanded') === 'false') return;
        const menuID = button.getAttribute('aria-controls');
        const menus = [...document.querySelectorAll('[role=menu]')].filter(
          (m) =>
            m.getClientRects().length &&
            (menuID
              ? m.id === menuID
              : !prior.has(m) &&
                (!m.getAttribute('aria-labelledby') || m.getAttribute('aria-labelledby') === button.id)),
        );
        if (menus.length !== 1) continue;
        const choice = [...menus[0].querySelectorAll('[role=menuitem],button')].find((el) =>
          /^(?:save|add) (?:image )?to (?:a )?collection$/i.test(
            el.textContent.trim().replace(/\s+/g, ' '),
          ),
        );
        if (choice) {
          choice.click();
          return;
        }
      }
      flash('Use the image menu to save to a collection.');
    } finally {
      collectionBusy = false;
    }
  }

  // Bound memory use. Only upgrade the width of existing, unblurred CDN images.
  const cache = new Map();
  const sharp = (src) =>
    src.replace(/([/,])width=(\d+)(?=[,/])/i, (m, p, w) => (+w < 1920 ? p + 'width=1920' : m));
  function prime(src, priority = 'low') {
    let image = cache.get(src);
    if (image) cache.delete(src);
    else {
      image = new Image();
      image.decoding = 'async';
      image.fetchPriority = priority;
      image.onerror = () => {
        if (cache.get(src) === image) cache.delete(src);
      };
      image.src = src;
    }
    cache.set(src, image);
    while (cache.size > 6) {
      const key = cache.keys().next().value,
        old = cache.get(key);
      cache.delete(key);
      if (!old.complete) old.removeAttribute('src');
    }
    return image;
  }
  function render(t) {
    current = t;
    const [lastGrid, lastOpen] = times(t.id);
    historyLine.textContent =
      'Last in gallery  ' + when(lastGrid) + '   ·   Previously opened  ' + when(lastOpen);
    record(t.id, 1);
    clearTimeout(previewTimer);
    stage.className = '';
    stage.querySelector('video')?.pause();
    stage.replaceChildren();
    $('#id').textContent = '#' + t.id;
    const media = document.createElement(t.video ? 'video' : 'img');
    if (t.video) {
      media.controls = true;
      media.loop = true;
      media.muted = true;
      media.playsInline = true;
      media.autoplay = true;
    } else {
      media.alt = 'Image ' + t.id;
      media.className = 'zoom';
      media.addEventListener('click', () => stage.classList.toggle('expanded'));
    }
    media.onerror = () => {
      if (current === t) flash('Preview unavailable. Enter opens the image page.');
    };
    media.src = t.src;
    stage.append(media);
    if (!t.video && sharp(t.src) !== t.src) {
      const large = prime(sharp(t.src), 'high');
      large
        .decode()
        .then(() => {
          if (current === t && large.naturalWidth) media.src = large.src;
        })
        .catch(() => {
          /* Keep the loaded thumbnail. */
        });
    }
    reactionWatch.disconnect();
    reactionWatch.observe(t.root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'aria-pressed', 'data-variant', 'disabled'],
    });
    syncButtons();
    generation(t);
    previewTimer = setTimeout(() => {
      if (current !== t || navigator.connection?.saveData) return;
      const list = listing(t.group),
        idx = list.findIndex((a) => a.id === t.id);
      if (idx < 0) return;
      const next = neighbor(list, idx, 1);
      const second = next && neighbor(list, list.indexOf(next), 1);
      for (const card of [next, neighbor(list, idx, -1), second]) {
        if (card && !card.video) prime(sharp(card.src));
      }
    }, 135);
  }
  function open(t) {
    if (!live(t)) return;
    stamp++;
    lastURL = location.href;
    const el = scrollParent(t.root);
    origin = { el, top: el.scrollTop, left: el.scrollLeft, focus: document.activeElement };
    pauseGrid();
    viewer.hidden = false;
    viewer.focus({ preventScroll: true });
    render(t);
  }
  function close(restore = true) {
    if (!current) return;
    stamp++;
    current = null;
    clearTimeout(previewTimer);
    infoVersion++;
    flushViews();
    reactionWatch.disconnect();
    viewer.hidden = true;
    info.hidden = true;
    info.replaceChildren();
    stage.querySelector('video')?.pause();
    stage.replaceChildren();
    $('output').hidden = true;
    cache.clear();
    if (restore && origin.el.isConnected) {
      origin.el.scrollTo({ top: origin.top, left: origin.left, behavior: 'instant' });
      if (origin.focus?.isConnected) origin.focus.focus?.({ preventScroll: true });
    }
    origin = null;
    resumeGrid();
  }
  // Follow the site's mounted cards, including masonry columns recycled during scrolling.
  function center(t) {
    if (!live(t)) return;
    const box = t.root.getBoundingClientRect();
    const el = origin?.el || scrollParent(t.root);
    const y = el === document.scrollingElement ? 0 : el.getBoundingClientRect().top;
    const offset = box.top + box.height / 2 - y;
    if (offset < el.clientHeight * 0.24 || offset > el.clientHeight * 0.76)
      el.scrollBy({ top: offset - el.clientHeight / 2, behavior: 'instant' });
  }
  async function move(dir, from = current) {
    if (!from) return;
    const token = ++stamp;
    let last = from;
    // Move the search anchor through skipped cards so a whole screen of
    // excluded thumbnails can scroll out and make room for new results.
    const visited = new Set([from.id]);
    const scroller = origin?.el || scrollParent(from.root);
    const before = scroller.scrollTop;
    const filtersActive = skip.opened || skip.gallery || skip.reacted;
    for (let i = 0; i < 26 && token === stamp; i++) {
      const list = listing(last.group);
      const idx = list.findIndex((t) => t.id === last.id);
      if (idx >= 0) last = list[idx];
      const next = neighbor(list, idx, dir);
      if (next) {
        if (current) render(next);
        else open(next);
        center(next);
        return;
      }
      if (filtersActive && idx >= 0 && list[idx + dir]) {
        const edge = dir > 0 ? list.at(-1) : list[0];
        if (!visited.has(edge.id)) {
          visited.add(edge.id);
          last = edge;
          center(last);
          await sleep(110);
          continue;
        }
      }
      if (i === 0) center(last);
      if (i === 4 && dir > 0 && last.root.closest('[data-masonry-item]')) {
        const el = origin?.el || scrollParent(last.root);
        el.scrollBy({ top: Math.min(260, el.clientHeight * 0.3), behavior: 'instant' });
      }
      await sleep(60);
    }
    if (token === stamp) {
      if (filtersActive) scroller.scrollTo({ top: before, behavior: 'instant' });
      flash(
        filtersActive
          ? 'No matching image loaded in that direction'
          : dir > 0
            ? 'No next image loaded'
            : 'No previous image loaded',
      );
    }
  }

  function toggle(set, key, id) {
    if (set.has(id)) set.delete(id);
    else set.add(id);
    GM_setValue(key, [...set]);
    refreshMarks();
    syncButtons();
  }
  function run(k, t) {
    if (!t) return;
    stamp++;
    if (k === 'escape' || (k === ' ' && current)) {
      close();
      return;
    }
    if (k === 'enter') {
      window.open(t.href, '_blank', 'noopener,noreferrer');
      return;
    }
    if (k === '0') {
      clearReactions(t);
      return;
    }
    if (k === '5') {
      reloadDislikes();
      toggle(dislikes, 'dislikes', t.id);
      flash((dislikes.has(t.id) ? '👎 Disliked locally' : 'Local dislike removed') + '  ·  #' + t.id);
      return;
    }
    if (k === 'f') {
      toggle(stars, 'stars', t.id);
      flash((stars.has(t.id) ? '★ Saved locally' : 'Removed local favorite') + '  ·  #' + t.id);
      return;
    }
    if (k === 'h') {
      let next;
      if (current && !hidden.has(t.id)) {
        const list = listing(t.group),
          i = list.findIndex((x) => x.id === t.id);
        if (i >= 0) next = neighbor(list, i, 1) || neighbor(list, i, -1);
      }
      toggle(hidden, 'hidden', t.id);
      if (current && hidden.has(t.id)) {
        if (next) {
          render(next);
          center(next);
        } else close();
      }
      flash((hidden.has(t.id) ? 'Hidden locally' : 'Restored') + '  ·  #' + t.id);
      return;
    }
    if (['arrowright', 'arrowdown', 'j', 'k', 'arrowleft', 'arrowup'].includes(k)) {
      move(['arrowright', 'arrowdown', 'j'].includes(k) ? 1 : -1, t);
      return;
    }
    if (!live(t)) return flash('Card no longer loaded. Close and reopen it.');
    if (k === 'c') {
      collection(t);
      return;
    }
    if (/^[1-4]$/.test(k)) {
      react(t, Number(k) - 1);
      return;
    }
    if (!current) open(t);
    if (k === 'i') {
      info.hidden = !info.hidden;
      generation(current);
    }
  }
  function nativeOverlay() {
    return [...document.querySelectorAll(modal)].some(
      (el) =>
        el.getClientRects().length &&
        el.getAttribute('aria-hidden') !== 'true' &&
        getComputedStyle(el).visibility !== 'hidden',
    );
  }
  function route() {
    if (location.href === lastURL) return;
    lastURL = location.href;
    stamp++;
    if (current) close(false);
    queueMarks();
  }
  window.addEventListener('popstate', route);
  window.addEventListener('pageshow', route);
  window.addEventListener('pagehide', () => {
    close();
    pauseGrid();
    resetMetadata();
  });
  window.addEventListener('pageshow', resumeGrid);
  // pushState doesn't fire popstate, including when native filters change.
  setInterval(route, 500);
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.isTrusted) pointer = { x: e.clientX, y: e.clientY };
    },
    { passive: true, capture: true },
  );
  document.documentElement.addEventListener('pointerleave', () => (pointer = null));
  window.addEventListener('blur', () => (pointer = null));
  window.addEventListener(
    'click',
    (e) => {
      if (
        !e.isTrusted ||
        e.button !== 0 ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        e.defaultPrevented ||
        current ||
        !supported() ||
        e.target === host ||
        e.target.closest('button,[role=button],input,textarea,video,' + modal)
      )
        return;
      const a = e.target.closest(LINK);
      if (!a || !a.querySelector('img,video')) return;
      const t = item(a);
      if (!t) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (hidden.has(t.id)) return flash('Press H over this tile to unhide it.');
      open(t);
    },
    true,
  );
  const commands = new Set([
    ' ',
    'escape',
    'enter',
    'arrowleft',
    'arrowright',
    'arrowup',
    'arrowdown',
    'j',
    'k',
    '1',
    '2',
    '3',
    '4',
    '5',
    '0',
    'f',
    'h',
    'c',
    'i',
  ]);
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        !e.isTrusted ||
        ui.querySelector('dialog[open]') ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing ||
        e.defaultPrevented
      )
        return;
      route();
      if (!supported() || e.target.closest?.(blocked) || e.target.isContentEditable) return;
      if (current && e.key === 'Tab') {
        const order = [...ui.querySelectorAll('button:not(:disabled),aside:not([hidden])')];
        let i = order.indexOf(ui.activeElement);
        if (i < 0) i = e.shiftKey ? 0 : -1;
        e.preventDefault();
        e.stopImmediatePropagation();
        order[(i + (e.shiftKey ? -1 : 1) + order.length) % order.length].focus();
        return;
      }
      if (e.shiftKey) return;
      const k = e.key.toLowerCase();
      if (!commands.has(k) || (!current && (k === 'escape' || nativeOverlay()))) return;
      if (
        !current &&
        e.target.matches?.(':focus-visible') &&
        e.target.closest?.('button,select,[role=button],' + modal) &&
        (k === 'enter' || k === ' ' || k.startsWith('arrow'))
      )
        return;
      if (current && ui.activeElement?.matches('button') && (k === 'enter' || k === ' ')) return;
      if (!current && !pointer) return;
      const t = current || hovered();
      if (!t || (!current && hidden.has(t.id) && k !== 'h') || ui.querySelector('dialog[open]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat && !['j', 'k', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) return;
      run(k, t);
    },
    true,
  );
  viewer.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const btn = e.target.closest('button[data-k]');
    if (btn) {
      viewer.focus({ preventScroll: true });
      run(btn.dataset.k, current);
    } else if (e.target === stage) close();
  });
  viewer.addEventListener(
    'wheel',
    (e) => {
      if (!info.contains(e.target) && !stage.classList.contains('expanded') && !e.ctrlKey)
        e.preventDefault();
    },
    { passive: false },
  );
  function library(set, label, key) {
    if (!set.size) return flash('No ' + label.toLowerCase() + ' yet.');
    const dlg = document.createElement('dialog');
    dlg.style.cssText =
      'max-height:78vh;overflow:auto;border:1px solid #515967;border-radius:12px;background:#141821;color:#edf0f6;padding:20px;width:min(420px,90vw);pointer-events:auto;font:15px system-ui';
    const title = document.createElement('h3');
    title.textContent = label + ' (' + set.size + ')';
    const done = document.createElement('button');
    done.textContent = 'Close';
    done.onclick = () => dlg.close();
    dlg.append(title, done);
    for (const id of [...set].reverse()) {
      if (!/^\d+$/.test(id)) continue;
      const row = document.createElement('p'),
        a = document.createElement('a'),
        del = document.createElement('button');
      a.href = '/images/' + id;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Image #' + id;
      a.style.cssText = 'color:#98e3d4;margin-right:18px';
      del.textContent = key === 'hidden' ? 'Unhide' : 'Remove';
      del.onclick = () => {
        if (set === dislikes) reloadDislikes();
        if (set.has(id)) toggle(set, key, id);
        row.remove();
        title.textContent = label + ' (' + set.size + ')';
      };
      row.append(a, del);
      dlg.append(row);
    }
    dlg.onclose = () => {
      dlg.remove();
      resumeGrid();
    };
    pauseGrid();
    ui.append(dlg);
    dlg.showModal();
  }
  GM_registerMenuCommand('Quickview · Local favorites', () => {
    close();
    library(stars, 'Local favorites', 'stars');
  });
  GM_registerMenuCommand('Quickview · Hidden images', () => {
    close();
    library(hidden, 'Hidden images', 'hidden');
  });
  GM_registerMenuCommand('Quickview · Local dislikes', () => {
    close();
    reloadDislikes();
    library(dislikes, 'Local dislikes', 'dislikes');
  });
  GM_registerMenuCommand('Quickview · Viewing history', historyDialog);
  for (const [key, label] of Object.entries(skipLabels)) {
    GM_registerMenuCommand('Quickview · Toggle ' + label.toLowerCase(), () => toggleSkip(key));
  }
})();
