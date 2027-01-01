// ==UserScript==
// @name         Civitai Quickview
// @namespace    https://github.com/RealBeepMcJeep/something-civitai-userjs
// @version      1.18.0
// @description  Review Civitai galleries in place. Preload nearby images, browse with arrows or J/K and toggle native reactions with 1–4. 5 dislikes locally, 0 clears. Skip seen or reacted images. Optional Parallax tags with P.
// @match        https://civitai.com/*
// @match        https://civitai.red/*
// @homepageURL  https://github.com/RealBeepMcJeep/something-civitai-userjs
// @supportURL   https://github.com/RealBeepMcJeep/something-civitai-userjs/issues
// @updateURL    https://raw.githubusercontent.com/RealBeepMcJeep/something-civitai-userjs/main/civitai-quickview.user.js
// @downloadURL  https://raw.githubusercontent.com/RealBeepMcJeep/something-civitai-userjs/main/civitai-quickview.user.js
// @grant        GM_setClipboard
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      localhost
// @connect      127.0.0.1
// @connect      parallax.ipfx.io
// @connect      image.civitai.com
// @connect      image.civitai.red
// @connect      *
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
    /^\/(?:$|home\/?$|(?:images|videos)\/?$|models\/\d+(?:\/|$)|search\/images(?:\/|$)|user\/[^/]+\/(?:images|videos)(?:\/|$)|collections(?:\/|$))/.test(
      location.pathname,
    ) ||
    /^\/(?:(?:tools|hubs)\/[^/]|challenges\/\d+(?!\/edit\/?$)(?:\/|$)|user\/[^/]+\/folders\/\d+(?:\/|$))/.test(
      location.pathname,
    );
  // The front page is a stack of short blocks. Treat it as one gallery.
  const frontPage = () => /^\/(?:home\/?)?$/.test(location.pathname);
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
    '<style></style><section hidden role="dialog" aria-modal="true" tabindex="-1" aria-label="Civitai Quickview"><header><span id="position" aria-live="polite" aria-atomic="true"></span><span id="id"></span><div id="skips" role="group" aria-label="Skip while browsing"><span>Skip</span></div><button data-k="f" title="Local favorite (F)"><i>☆</i>Favorite</button><button data-k="h" title="Hide locally (H)">Hide</button><button data-k="c" title="Save to a Civitai collection (C)">Collection</button><button data-k="p" title="Parallax tags (P)">P · Tags</button><button data-k="i" title="Generation data (Enter or I)">Info</button><button data-k="page" title="Open image page in a new tab">Open ↗</button><button data-k="settings" title="Quickview settings (,)" aria-label="Quickview settings">Settings</button><button data-k="escape" aria-label="Close (Esc)">✕</button></header><main><div id="parallax" hidden tabindex="0" role="complementary" aria-label="Parallax image tags"></div><div id="stage"></div><aside hidden tabindex="0"></aside></main><footer><div id="actions"><button class="prev" data-k="k" aria-label="Previous (K or left)">‹</button><div id="react"></div><button class="next" data-k="j" aria-label="Next (J or right)">›</button><button data-k="prompt" title="Copy the full positive prompt">Copy prompt</button></div><small id="hints"><span>←→ / J K Browse</span> <span>Enter Details</span> <span>F Favorite</span> <span>H Hide</span> <span id="mediaHint"></span> <span>Esc Back</span></small></footer></section><output hidden role="status" aria-live="polite"></output>';
  const $ = (s) => ui.querySelector(s);
  $('style').textContent = [
    ':host{color-scheme:dark}*{box-sizing:border-box} [hidden]{display:none!important}',
    'section,output{font:14px/1.4 system-ui,sans-serif;color:#edf0f6}',
    'section{position:absolute;inset:0;pointer-events:auto;background:#080a0e;display:grid;outline:none;overscroll-behavior:contain}',
    'header,footer,#react{display:flex;align-items:center;justify-content:center;gap:7px;flex-wrap:wrap}',
    'header,footer{padding:12px 16px;background:#12151c;border-bottom:1px solid #ffffff14}footer{flex-direction:column;border-top:1px solid #ffffff14}',
    '#position,#id{font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}#position{color:#c9d0db}',
    'strong{letter-spacing:.13em;color:#89dbca;font-size:12px}#id{margin-right:auto;color:#7f8795}',
    'button{border:1px solid #ffffff1c;background:#202530;color:inherit;border-radius:8px;cursor:pointer;padding:7px 12px;font:inherit}',
    'button:hover,button:focus-visible{background:#343d4d}button[aria-pressed=true]{color:#a2f5e0;border-color:#68c6b4;background:#133e3a}',
    '#react button{font-size:19px;padding:5px 15px} small,kbd{color:#aeb6c6;font:12px system-ui}kbd{margin-right:9px}',
    '#react button[data-k="5"]{margin-left:4px}#react button[data-k="5"][aria-pressed=true]{color:#ffe6e0;background:#652f32;border-color:#ff968a}',
    'h3{color:#89dbca;font-size:13px;letter-spacing:.04em;margin:18px 0 5px}h3:first-child{margin-top:0}',
    '#when{font-size:11px}',
    '#history{pointer-events:auto;background:#151922;color:#edf0f6;font:14px system-ui;border-radius:14px;border:1px solid #434b5c;width:min(740px,94vw);padding:0}#history::backdrop{background:#0009}#history .tablewrap{max-height:60vh;overflow:auto}#history table{width:100%;border-collapse:collapse}#history th{position:sticky;top:0;background:#242a36}#history td,#history th{padding:9px 12px;text-align:left;border-bottom:1px solid #ffffff13}#history a{color:#99e3d1}#history input{background:#252d3c;color:white;font:inherit;padding:8px;border:1px solid #51596a;border-radius:6px;max-width:165px}#history footer{flex-direction:row}#history button:disabled{opacity:.4}',
    '@media(max-width:720px){header,footer{padding:6px}button{padding:5px 8px}strong,small{display:none}}',
  ].join('\n');
  $('style').textContent += `
    /* Side panels occupy permanent, equal gutters. Neither opening a panel nor
       changing a status label can move or resize the media. */
    section{--bar:44px;--rail:min(430px,max(25vw,min(292px,28.5vw)));grid-template-rows:var(--bar) minmax(0,1fr) var(--bar);grid-template-columns:minmax(0,1fr)}
    main{min-height:0;display:grid;grid-template: minmax(0,1fr) / var(--rail) minmax(0,1fr) var(--rail)}
    main>*{grid-row:1;min-width:0;min-height:0}
    #stage{grid-column:2;display:grid;place-items:center;grid-template:100% / 100%;overflow:hidden}
    #stage img,#stage video{display:block;width:100%;height:100%;object-fit:contain}
    img.zoom{cursor:zoom-in}
    #stage.expanded{display:block;overflow:auto;overscroll-behavior:contain}
    #stage.expanded img{width:auto;height:auto;min-width:100%;cursor:zoom-out}
    aside{grid-column:3;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;user-select:text}
    /* Fixed-width controls in one row. Changing labels must never move a button. */
    section>header{flex-wrap:nowrap;justify-content:flex-start;gap:2px;padding:0 6px 0 12px;overflow:auto hidden;scrollbar-width:none}
    section>header>*{flex:none}
    section>header button{white-space:nowrap;overflow:hidden;font-size:12.5px;line-height:20px;padding:3px 8px;border-color:transparent;background:none;border-radius:6px;color:#c9d0db}
    section>header button:hover,section>header button:focus-visible{background:#2a313d;color:#fff}
    section>header button[aria-pressed=true]{color:#a2f5e0;background:#133e3a}
    section>header i{display:inline-block;width:17px;font-style:normal;text-align:left}
    section>header [data-k=h]{width:60px;padding-inline:0}
    section>header [data-k=p]{width:104px;padding-inline:0;text-overflow:ellipsis}
    section>header [data-k=escape]{width:32px;padding-inline:0;font-size:14px}
    #position{margin-right:8px}
    #position.seeking{color:#ffcf70}
    #skips{display:flex;align-items:center;gap:2px;margin-right:6px;padding-right:8px;border-right:1px solid #ffffff1f;font-size:12px;color:#7f8795}
    #skips span{margin-right:3px}
    #skips button{border-color:#ffffff24;padding-block:1px;color:#a5adba}
    #skips button[aria-pressed=true]{border-color:#3f8b7d}
    section>footer{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:12px;padding:0 12px}
    section>footer>*{grid-row:1}
    section>footer small{font-size:11px;line-height:15px;color:#7f8795}
    #hints{grid-column:3;text-align:right;overflow:hidden;max-height:30px}
    #hints span{white-space:nowrap;margin-left:8px}
    #when{grid-column:1;font-variant-numeric:tabular-nums}
    #when span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #actions{grid-column:2;display:flex;align-items:center;justify-content:center;gap:6px;max-width:100%}
    #react{flex-wrap:nowrap;gap:4px}
    #actions button{height:34px;padding:0 10px;font-size:13px;line-height:1;white-space:nowrap;display:flex;align-items:center;justify-content:center}
    #react button:not([data-k="0"]){font-size:18px}
    #react kbd{font-size:11px;margin-right:6px;color:#7f8795}
    #actions .prev,#actions .next{font-size:22px;width:38px;padding:0 0 3px;color:#d3dfe9}
    #actions [data-k=prompt]{width:104px;padding:0;color:#9aead9;border-color:#34544f;background:#18322f}
    #actions [data-k=prompt]:hover{background:#244943}
    #actions [data-k=prompt]:disabled{opacity:.68}
    output{pointer-events:none;position:absolute;bottom:10px;left:50%;transform:translateX(-50%);max-width:95%;background:#202733;border:1px solid #728394;border-radius:8px;padding:6px 12px;text-align:center}
    section>footer output{position:static;transform:none;grid-column:3;align-self:stretch;max-width:none;display:flex;align-items:center;justify-content:flex-end;text-align:right;overflow:hidden;color:#a8f1df;background:#12151c;border:0;border-radius:0;padding:0;font-size:12.5px;line-height:15px}
    output.seeking,section>footer output.seeking{color:#ffcf70;font-variant-numeric:tabular-nums}
    @media(max-width:1180px){
      #skips>span,#react kbd{display:none}
      section>header button{padding-inline:6px}
    }
    /* Too narrow for three columns. Messages get their own line instead. */
    @media(max-width:1020px){
      section{--bar:62px}
      #when,#hints{display:none}
      section>footer{grid-template:36px 18px / minmax(0,1fr);gap:2px;place-content:center stretch}
      #actions{grid-column:1;gap:4px;justify-content:safe center;overflow-x:auto;scrollbar-width:none}
      section>footer output{grid-area:2/1;justify-content:center}
      aside .card{padding:9px}
    }
    @media(max-width:820px){
      #skips{display:none}
    }
    @media(max-width:720px){
      #react{gap:3px}
      #actions button{padding-inline:7px}
      #actions .prev,#actions .next{width:32px}
    }
  `;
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
    /* One more button in Civitai's own reaction row, in the same size and style. */
    button[data-cq-down] {
      order:1; flex:none; display:inline-flex; align-items:center; height:22px; margin:0; padding:0 3px 0 2px;
      border:0; border-radius:2px; background:none; cursor:pointer; font:14.4px/1 system-ui,sans-serif;
    }
    button[data-cq-down]:hover {background:#69696966}
    button[data-cq-down]:focus-visible {outline:2px solid #4dabf7}
    button[data-cq-down][aria-pressed=true] {background:#228be659;box-shadow:inset 0 0 0 1px #4dabf7}
    /* Keep it after the reactions, but before empty placeholders and the Buzz tip. */
    :has(> button[data-cq-down]) > .invisible {order:2}
    :has(> button[data-cq-down]) > :not([aria-label*="reaction" i],[data-cq-down]) {order:3}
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
    (current ? $('section>footer') : ui).append(out);
    out.classList.remove('seeking');
    out.setAttribute('aria-live', 'polite');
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
    if (!pendingViews.size) return;
    const cutoffs = GM_getValue('history.cleared', [0, 0]);
    const dirty = new Map();
    for (const [id, pair] of pendingViews) {
      for (const i of [0, 1]) if (pair[i] <= cutoffs[i]) pair[i] = 0;
      if (!pair[0] && !pair[1]) continue;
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
  function saveFile(name, type, text) {
    const link = document.createElement('a');
    link.download = name;
    link.href = URL.createObjectURL(new Blob([text], { type }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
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
      saveFile(
        'quickview-history.csv',
        'text/csv',
        'image_id,last_gallery_utc,last_quickview_utc\r\n' +
          rows.map(([id, g, v]) => [id, iso(g), iso(v)].join(',')).join('\r\n'),
      );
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
  const skipLabels = {
    opened: 'Skip opened images',
    gallery: 'Skip seen thumbnails',
    reacted: 'Skip images I reacted to',
  };
  const skipShort = { opened: 'Opened', gallery: 'Seen', reacted: 'Reacted' };
  const skipDescriptions = {
    opened:
      'Skip images previously opened in Quickview, including earlier visits. Seeing a thumbnail alone does not count.',
    gallery:
      'Skip individual images whose thumbnails were at least half visible for 750 ms. This can include the grid you just opened, even if you never clicked a thumbnail.',
    reacted:
      'Skip images with your Like, Heart, Laugh, Cry or local dislike. Native reactions count only when the card shows them. Favorites are unaffected.',
  };
  const historyLine = document.createElement('small');
  historyLine.id = 'when';
  const [seenLine, openedLine] = [0, 1].map(() => document.createElement('span'));
  historyLine.append(seenLine, openedLine);
  $('footer').append(historyLine);
  for (const [key, label] of Object.entries(skipLabels)) {
    const b = document.createElement('button');
    b.dataset.skip = key;
    b.textContent = skipShort[key];
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', String(skip[key]));
    b.title = label + '. ' + skipDescriptions[key];
    b.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      toggleSkip(key);
      viewer.focus({ preventScroll: true });
    });
    $('#skips').append(b);
  }
  function toggleSkip(key) {
    stamp++;
    skip[key] = !skip[key];
    GM_setValue('skip', { ...skip });
    publishSkip(key);
    settingsRefresh?.();
  }
  const reacted = (t) => Object.values(badges(t)).some(pressed);
  function excluded(t) {
    if (skip.opened || skip.gallery) {
      const [gallery, opened] = times(t.id);
      if ((skip.opened && opened) || (skip.gallery && gallery)) return true;
    }
    return skip.reacted && (dislikes.has(t.id) || (t.root ? reacted(t) : t.reacted));
  }
  // Preserve the current image as an anchor even if it now matches a skip rule.
  function neighbor(list, idx, dir) {
    if (idx < 0) return;
    for (let i = idx + dir; i >= 0 && i < list.length; i += dir) {
      if (trailIds.has(list[i].id) || (dir > 0 && excluded(list[i]))) continue;
      const t = item(list[i].link);
      if (t?.id === list[i].id) return t;
    }
  }

  function cardFor(link) {
    const root = link.closest(CARD);
    if (root) return root;
    const tile = link.closest('[data-masonry-item]');
    // A swipeable post mounts several images in one tile. Keep them apart.
    if (tile) return (tile.querySelectorAll(LINK).length > 1 && link.closest('.transform-3d')) || tile;
    for (let p = link.parentElement, n = 0; p && n < 6; p = p.parentElement, n++) {
      if (p.querySelectorAll(LINK).length !== 1) break;
      if (p.querySelector('button[aria-label$="reaction"],button[aria-label="More options"]')) return p;
    }
    return null;
  }
  const imageId = (link) => /^\/images\/(\d+)\/?$/.exec(link.pathname)?.[1];
  // Civitai lets the browser skip layout inside distant cards. Measuring the outer
  // tile keeps it that way, while measuring its contents would force that work.
  const boxOf = (root) => (root.closest('[data-masonry-item]') || root).getBoundingClientRect();
  function item(link) {
    if (!link || !link.isConnected || link.origin !== location.origin) return null;
    const id = imageId(link);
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
    const group = galleryOf(root);
    const video = media.tagName === 'VIDEO';
    const ratio = media.naturalWidth / media.naturalHeight || 0;
    return { id, link, root, group, src, ratio, video, poster: video ? media.poster : '', href: link.href };
  }
  function here(node) {
    if (!node?.closest || node.closest(modal)) return null;
    const a = node.closest(LINK);
    if (a) return item(a);
    const box = node.closest(CARD + ', [data-masonry-item],[data-cq-hidden],[data-cq-tile]');
    return box && item(box.querySelector(LINK));
  }
  // A model page shows a post as one card whose carousel mounts one image at a time.
  // Read all of its images once, by turning the carousel and putting it back before the
  // browser paints. Then each image is an ordinary stop with its own card state.
  const posts = new Map(); // image ID → the post it belongs to
  const cardQueue = new WeakMap();
  // Turning a card and reacting on it must never overlap.
  function onCard(root, fn) {
    const result = (cardQueue.get(root) || Promise.resolve()).then(fn);
    cardQueue.set(
      root,
      result.catch(() => {}),
    );
    return result;
  }
  function dotsOf(root) {
    const on = root?.querySelector('button[aria-hidden="true"][data-active]');
    // The swipeable carousel mounts every image, so the normal card lookup covers it.
    if (!on || root.querySelector('.transform-3d')) return [];
    const dots = [...on.parentElement.children];
    return dots.length > 1 && dots.every((b) => b.matches('button[aria-hidden="true"]')) ? dots : [];
  }
  async function turnTo(root, index) {
    const dot = () => dotsOf(root)[index];
    const there = () => dot()?.hasAttribute('data-active');
    if (!there()) dot()?.click();
    // Civitai normally finishes within this task, before anything is painted.
    for (let i = 0; i < 24 && dot() && !there(); i++) await (i < 4 ? null : sleep(15));
    return !!there();
  }
  // The post's card, even after scrolling has replaced it.
  function postCard(post, group) {
    const owns = (root) => {
      const a = root?.isConnected && root.querySelector(LINK);
      return a && post.ids.has(imageId(a));
    };
    if (owns(post.root)) return post.root;
    for (const a of group?.querySelectorAll(LINK) || [])
      if (post.ids.has(imageId(a))) return (post.root = cardFor(a) || post.root);
  }
  // Turn the card to this image and bind the item to what is mounted there now.
  async function showOnCard(t) {
    if (live(t)) return true;
    const post = posts.get(t.id);
    const root = post && postCard(post, t.group);
    if (!root || !(await turnTo(root, post.images.findIndex((x) => x?.id === t.id)))) return false;
    const now = item(root.querySelector(LINK));
    if (now?.id !== t.id) return false;
    Object.assign(t, { root: now.root, link: now.link });
    return live(t);
  }
  async function readPost(t) {
    let post = posts.get(t.id);
    if (post && !post.loading) return post;
    if (!(await showOnCard(t))) return post;
    const { root, group } = t;
    const start = dotsOf(root).findIndex((b) => b.hasAttribute('data-active'));
    if (start < 0) return post;
    post ||= { root, start, ids: new Set(), images: [] };
    post.loading = false;
    for (let i = 0; i < dotsOf(root).length; i++) {
      if (post.images[i] !== undefined || !(await turnTo(root, i))) continue;
      const a = root.querySelector(LINK);
      // Long posts fetch their later images once the carousel gets near them.
      if (!a && root.querySelector('.mantine-Loader-root')) {
        post.loading = true;
        break;
      }
      const image = a && item(a);
      // Blurred images and songs stay with Civitai.
      post.images[i] = image ? { ...image, group, link: null, root: null, reacted: reacted(image) } : null;
      const id = a && imageId(a);
      if (!id) continue;
      post.ids.add(id);
      posts.set(id, post);
    }
    await turnTo(root, start);
    await showOnCard(t);
    scanPositions(group);
    return post;
  }
  const learn = (t) => onCard(posts.get(t.id)?.root || t.root, () => readPost(t));
  // The post's other images on one side of this one, nearest first.
  function restOfPost(post, dir, id) {
    const images = dir > 0 ? post.images : [...post.images].reverse();
    return images
      .slice(id ? images.findIndex((x) => x?.id === id) + 1 : 0)
      .filter((x) => x && !trailIds.has(x.id) && !hidden.has(x.id) && !(dir > 0 && excluded(x)));
  }
  // The next image in this post, waiting a moment if Civitai is still fetching some.
  async function nextInPost(t, dir, token, id) {
    let post = posts.get(t.id);
    if (!post || post.loading) post = await learn(t);
    for (let i = 0; post && token === stamp; i++) {
      const [next] = restOfPost(post, dir, id);
      if (next || !post.loading || dir < 0 || i === 40) return next;
      if (i === 4) flash('Loading the rest of this post…');
      await sleep(60);
      if (token === stamp) await learn(t);
    }
  }
  const sameCard = (a, id) => a.id === id || (posts.has(id) && posts.get(id) === posts.get(a.id));
  const placeOf = (list, id) => list.findIndex((a) => sameCard(a, id));
  // The next image from the cards after this one. Posts are checked image by image.
  async function pick(list, idx, dir, token) {
    if (idx < 0) return;
    for (let i = idx + dir; i >= 0 && i < list.length; i += dir) {
      const card = list[i];
      if (!dotsOf(card.root).length) {
        if (trailIds.has(card.id) || (dir > 0 && excluded(card))) continue;
        const t = item(card.link);
        if (t?.id === card.id) return t;
        continue;
      }
      const been = () => trailIds.has(card.id) || posts.get(card.id)?.images.some((x) => trailIds.has(x?.id));
      if (been()) continue;
      const next = await nextInPost(card, dir, token);
      if (token !== stamp) return;
      if (!next) {
        if (dir > 0 && searching?.token === token) showSeeking(positionOf(card));
        // Skipping, so read the following posts together. Long ones each wait for the site.
        for (const later of list.slice(i + 1, i + 9))
          if (dir > 0 && !posts.has(later.id) && dotsOf(later.root).length) learn(later);
        continue;
      }
      const t = { ...next };
      if (await onCard(card.root, () => showOnCard(t))) return t;
    }
  }
  const live = (t) =>
    t?.link?.isConnected &&
    t.root.contains(t.link) &&
    t.link.pathname.replace(/\/$/, '') === '/images/' + t.id &&
    cardFor(t.link) === t.root;
  const hovered = () => pointer && here(document.elementFromPoint(pointer.x, pointer.y));
  function galleryOf(root) {
    if (frontPage()) return root.closest('main') || document.body;
    return (
      root.closest(FEED) ||
      root.closest('.transform-3d')?.parentElement ||
      root.closest('main') ||
      document.body
    );
  }
  // The DOM is column-major and only contains a sliding window of a masonry feed.
  // Keep ID + layout coordinates, never cards or media, for the lifetime of this gallery.
  const galleryPositions = new WeakMap();
  const visualOrder = (a, b) => a.top - b.top || a.left - b.left || (a.slide || 0) - (b.slide || 0);
  function indexGallery(group, cards) {
    const bounds = group.getBoundingClientRect();
    const seen = new Set();
    const rows = [];
    for (const { root, id, slide } of cards) {
      if (seen.has(id)) continue;
      const box = boxOf(root);
      if (!box.width || !box.height) continue;
      seen.add(id);
      rows.push({ id, slide, top: Math.round(box.top - bounds.top), left: box.left - bounds.left });
    }
    if (!rows.length) return;
    rows.sort(visualOrder);
    let state = galleryPositions.get(group);
    const overlap = state?.url === location.href ? rows.filter((r) => state.ranks.has(r.id)).length : 0;
    const first = cards.find((c) => c.id === rows[0].id).root.closest('[data-masonry-item]');
    const offset =
      first && first.getBoundingClientRect().top - first.parentElement.getBoundingClientRect().top;
    const midGrid = offset > 1;
    // A new filter can replace a whole grid without replacing the wrapper.
    if (!state || state.url !== location.href || (!overlap && !midGrid)) {
      state = { url: location.href, order: [], ranks: new Map(), partial: midGrid };
      galleryPositions.set(group, state);
    }
    if (!overlap && state.order.length) state.partial = true;
    if (overlap === state.order.length) {
      // All known cards are still present. Follow any reflow as thumbnails load.
      state.order = rows;
      state.partial = midGrid;
      rows.forEach((r, i) => state.ranks.set(r.id, i + 1));
      return;
    }
    // Scrolling down normally appends in O(new cards). Only renumber a suffix
    // if an earlier card first appears after scrolling back up or filling a gap.
    let start = state.order.length;
    for (const row of rows) {
      if (state.ranks.has(row.id)) continue;
      const order = state.order;
      let i = order.length;
      while (i > 0 && visualOrder(order[i - 1], row) > 0) i--;
      order.splice(i, 0, row);
      start = Math.min(start, i);
    }
    for (let i = start; i < state.order.length; i++) state.ranks.set(state.order[i].id, i + 1);
  }
  function scanPositions(onlyGroup) {
    const groups = new Map();
    function include(root, id) {
      const group = galleryOf(root);
      if (onlyGroup && group !== onlyGroup) return;
      if (!groups.has(group)) groups.set(group, []);
      const images = posts.get(id)?.images.filter(Boolean) || [];
      if (images.length) images.forEach((x, slide) => groups.get(group).push({ root, id: x.id, slide }));
      else groups.get(group).push({ root, id });
    }
    if (onlyGroup) {
      // The viewer may advance before the debounced card observer runs.
      for (const a of onlyGroup.querySelectorAll(LINK)) {
        const id = imageId(a);
        const root = id && a.origin === location.origin && a.querySelector('img,video') && cardFor(a);
        if (root) include(root, id);
      }
    } else {
      for (const [root, entry] of tiles) include(root, entry.id);
    }
    for (const [group, cards] of groups) indexGallery(group, cards);
  }
  function positionOf(t) {
    let state = galleryPositions.get(t.group);
    if (state?.url !== location.href || !state.ranks.has(t.id)) {
      scanPositions(t.group);
      state = galleryPositions.get(t.group);
    }
    const n = state?.ranks.get(t.id);
    return n ? (state.partial ? '≥' : '') + n.toLocaleString() : '—';
  }

  // Mounted cards in visual order. Cheap on purpose: every step reads the whole
  // list, so the costly checks in item() wait until a card is actually chosen.
  function listing(group) {
    const ids = new Set(),
      list = [];
    for (const link of group.querySelectorAll(LINK)) {
      const id = imageId(link);
      if (!id || ids.has(id) || hidden.has(id) || link.origin !== location.origin) continue;
      const root = link.querySelector('img,video') && cardFor(link);
      if (!root || galleryOf(root) !== group) continue;
      const box = boxOf(root);
      if (!box.width || !box.height) continue;
      ids.add(id);
      list.push({ id, link, root, group, top: Math.round(box.top), left: box.left });
    }
    return list.sort(visualOrder);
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
  // The row that holds a card's reactions, or its single summary button.
  const REACTION = '[aria-label*="reaction" i]';
  const reactionRow = (root) => root.querySelector(REACTION)?.parentElement;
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
        if (current?.id === id && !live(current)) {
          const replacement = item(a);
          if (replacement?.group === current.group) {
            Object.assign(current, replacement);
            bindCard(current);
          }
        }
        // Scrolling back mounts a post at its first image again.
        else if (current && !live(current) && posts.has(id) && sameCard(current, id)) settle(current);
        annotate(root, id);
        let entry = tiles.get(root);
        if (entry?.id !== id || entry.link !== a) {
          untrack(entry);
          entry?.button.remove();
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.cqDown = '';
          button.setAttribute('aria-label', 'Local dislike (5)');
          button.title = dislikeTitle;
          button.textContent = '👎';
          root.setAttribute('data-cq-tile', '');
          button.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!e.isTrusted || current || hidden.has(id) || !supported() || nativeOverlay()) return;
            const t = item(a);
            if (t?.id === id && t.root === root) run('5', t);
          });
          entry = { button, link: a, id };
          tiles.set(root, entry);
        }
        // Civitai can draw this row late or replace it. Cards without one get no button.
        const row = reactionRow(root);
        if (!row) entry.button.remove();
        else if (entry.button.parentNode !== row) row.append(entry.button);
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
    scanPositions();
  }
  // Another tab or domain may have saved marks since this one loaded.
  function reloadSet(set, key) {
    const saved = GM_getValue(key, []);
    set.clear();
    for (const id of saved) set.add(id);
  }
  window.addEventListener('focus', () => {
    buckets.clear();
    reloadSet(stars, 'stars');
    reloadSet(hidden, 'hidden');
    reloadSet(dislikes, 'dislikes');
    refreshPreferences();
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
                e.matches('[data-cq-tile],img,video,' + REACTION) ||
                e.querySelector('[data-cq-tile],' + REACTION)),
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
  function badges(t) {
    const found = {};
    for (const b of t.root.querySelectorAll('button[aria-label$="reaction" i]')) {
      const label = /^(like|heart|laugh|cry)(?:\s+[^ ]+)? reaction$/i.exec(b.getAttribute('aria-label'))?.[1];
      if (!label || b.classList.contains('invisible') || getComputedStyle(b).visibility === 'hidden') continue;
      const name = label[0].toUpperCase() + label.slice(1).toLowerCase();
      // Two matches are ambiguous, so use neither.
      found[name] = name in found ? null : b;
    }
    return found;
  }
  const badge = (t, name) => badges(t)[name] || null;
  function pressed(b) {
    if (!b) return false;
    if (b.hasAttribute('aria-pressed')) return b.getAttribute('aria-pressed') === 'true';
    return b.dataset.variant === 'light' || /hasReacted/i.test(b.className);
  }
  // Show a pressed reaction at once, then what Civitai's own button says.
  const expected = new Map();
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  function syncButtons() {
    if (!current) return;
    const native = live(current) ? badges(current) : {};
    keys.forEach((b, i) => {
      const active = String(expected.get(current.id + ':' + LABELS[i]) ?? pressed(native[LABELS[i]]));
      if (b.getAttribute('aria-pressed') !== active) b.setAttribute('aria-pressed', active);
    });
    const starred = stars.has(current.id);
    down.setAttribute('aria-pressed', String(dislikes.has(current.id)));
    $('[data-k=f]').setAttribute('aria-pressed', String(starred));
    setText($('[data-k=f] i'), starred ? '★' : '☆');
    setText($('[data-k=h]'), hidden.has(current.id) ? 'Unhide' : 'Hide');
  }
  // Civitai animates its counts. Settle for one update per frame.
  let syncFrame;
  const reactionWatch = new MutationObserver(() => {
    syncFrame ||= requestAnimationFrame(() => {
      syncFrame = 0;
      syncButtons();
    });
  });
  // Let the screen catch up first. The site's click handler can hold up the page.
  const painted = () =>
    Promise.race([new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))), sleep(50)]);
  const busy = new Set();
  async function react(t, index) {
    const name = LABELS[index],
      key = t.id + ':' + name;
    if (busy.has(key) || clearing.has(t.id) || !live(t)) return;
    busy.add(key);
    // The key press named this image. Finish on its exact card even if the user
    // has moved on, but never on a card that has been recycled or removed.
    const valid = () => live(t) && supported();
    try {
      let b = badge(t, name);
      if (current?.id === t.id && !b?.disabled) {
        expected.set(key, !pressed(b));
        syncButtons();
        await painted();
        if (valid()) b = badge(t, name);
      }
      if (!b && valid()) {
        const plus = t.root.querySelector('button[aria-label="Add reaction" i]');
        if (plus && !plus.disabled) {
          plus.click();
          for (let i = 0; i < 24 && valid() && !(b = badge(t, name)); i++) await sleep(25);
        }
      }
      const label = '  ·  #' + t.id;
      if (!valid()) return flash(ICONS[index] + ' not sent. The card was unloaded' + label);
      if (!b || !b.isConnected || !t.root.contains(b))
        return flash('No ' + name + ' control here. Check sign-in and reaction visibility.' + label);
      if (b.disabled || b.getAttribute('aria-disabled') === 'true')
        return flash('Reaction unavailable. Sign in or wait for Civitai.' + label);
      const before = pressed(b);
      b.click();
      for (let i = 0; i < 24; i++) {
        await sleep(35);
        if (!live(t)) return;
        const after = badge(t, name);
        if (after && pressed(after) !== before) {
          flash(ICONS[index] + (before ? ' removed' : ' added') + label);
          return;
        }
      }
      if (valid()) flash('No visible change. Check Civitai before retrying.' + label);
    } finally {
      busy.delete(key);
      expected.delete(key);
      syncButtons();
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
    const valid = () => live(t) && supported();
    if (!valid()) return;
    clearing.add(t.id);
    try {
      reloadSet(dislikes, 'dislikes');
      const local = dislikes.has(t.id);
      if (local) toggle(dislikes, 'dislikes', t.id);
      // Only existing, active reactions may be clicked. Never guess based on
      // position or click a second time if the site rolls back a toggle.
      const active = () => LABELS.filter((name) => pressed(badge(t, name)));
      const blockedButton = (b) =>
        b.disabled || b.getAttribute('aria-disabled') === 'true' || b.hasAttribute('data-disabled');
      const updating = () => LABELS.some((name) => busy.has(t.id + ':' + name));
      for (let i = 0; i < 40 && valid() && updating(); i++) await sleep(35);
      if (!valid()) return flash('Reactions not cleared. The card was unloaded · #' + t.id);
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

  // Next serializes its React Query cache either directly or as a devalue
  // reference table. Read plain data only. Never execute or mount page HTML.
  function pageQueries(props) {
    let state = props.trpcState ?? props.dehydratedState;
    if (typeof state === 'string') state = JSON.parse(state);
    if (Array.isArray(state)) {
      const table = state,
        memo = new Map();
      function read(index, depth = 0) {
        if (!Number.isInteger(index) || index < 0 || depth > 72) return;
        if (memo.has(index)) return memo.get(index);
        const value = table[index];
        if (!value || typeof value !== 'object') return value;
        const list = Array.isArray(value);
        if (list && typeof value[0] === 'string') {
          if (value[0] === 'Date' || value[0] === 'BigInt') return value[1];
          return;
        }
        const result = list ? [] : Object.create(null);
        memo.set(index, result);
        for (const [key, ref] of Object.entries(value)) result[key] = read(ref, depth + 1);
        return result;
      }
      state = read(0);
    }
    return (state?.json ?? state)?.queries || [];
  }
  const numericId = (value) =>
    /^\d+$/.test(String(value)) && Number.isSafeInteger(+value) && +value > 0 ? +value : null;
  function account(props) {
    return numericId(props?.session?.user?.id);
  }
  let viewerId;
  function viewerAccount() {
    if (viewerId === undefined) {
      try {
        viewerId = account(
          JSON.parse(document.getElementById('__NEXT_DATA__').textContent).props.pageProps,
        );
      } catch {
        viewerId = null;
      }
    }
    return viewerId;
  }
  async function request(path, signal) {
    const response = await fetch(location.origin + path, {
      signal,
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
    });
    if (!response.ok) throw Object.assign(Error('Request failed'), { status: response.status });
    return response;
  }
  // Civitai can refuse its private endpoints and point scripts to the public API. Do as it says
  // for the rest of this tab.
  let privateRefused = false;
  async function query(name, input, signal) {
    if (privateRefused) throw Object.assign(Error('Refused earlier'), { status: 401 });
    const url = '/api/trpc/' + name + '?input=' + encodeURIComponent(JSON.stringify({ json: input }));
    const reply = await (await request(url, signal)).json();
    if (reply?.error || !reply?.result)
      throw Object.assign(Error('Query failed'), { status: reply?.error?.json?.data?.httpStatus });
    const data = reply.result.data;
    return data && Object.hasOwn(data, 'json') ? data.json : data;
  }
  async function readImagePage(id, signal) {
    const html = await (await request('/images/' + id, signal)).text();
    const match = html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
    if (!match) return {};
    const props = JSON.parse(match[1]).props.pageProps;
    const result = {
      owner: account(props),
      gated: !!(props.flags?.generationDataRequiresLogin && !props.session?.user && !props.hasAuthCookie),
    };
    for (const { queryKey: key, state } of pageQueries(props)) {
      if (Number(key?.[1]?.input?.id) !== id || !state?.data) continue;
      const name = Array.isArray(key[0]) ? key[0].join('.') : key[0];
      if (name === 'image.get' && +state.data.id === id) result.image = state.data;
      if (name === 'image.getGenerationData') result.generation = state.data;
      if (name === 'tag.getVotableTags' && key[1].input.type === 'image') result.tags = state.data;
    }
    return result;
  }
  const nonEmpty = (v) => v != null && v !== '' && ['string', 'number', 'boolean'].includes(typeof v);
  function selectGeneration(raw) {
    const meta = raw?.meta || {};
    const params = Object.entries(meta).filter(
      ([key, value]) =>
        nonEmpty(value) &&
        !/^(prompt|negativePrompt|negative_prompt|comfy|resources|civitaiResources|hashes)$/i.test(key) &&
        (!raw.onSite ||
          !Array.isArray(raw.displayKeys) ||
          raw.displayKeys.includes(key) ||
          ['workflow', 'width', 'height'].includes(key)),
    );
    const resources = (Array.isArray(raw?.resources) ? raw.resources : []).filter(Boolean).map((r) => ({
      model: numericId(r.modelId),
      version: numericId(r.modelVersionId ?? r.versionId),
      name: r.modelName || r.name,
      versionName: r.versionName,
      base: r.baseModel,
      type: r.modelType || r.type,
      strength: r.strength,
    }));
    return {
      prompt: meta.prompt ?? raw?.prompt,
      negative: meta.negativePrompt ?? meta.negative_prompt ?? raw?.negativePrompt,
      onSite: raw?.onSite,
      process: raw?.process || meta.workflow,
      params,
      resources,
    };
  }
  function hasDetails(d) {
    return !!(d.prompt || d.negative || d.params.length || d.resources.length);
  }
  function failure(status, source = 'Generation request') {
    const prefix = 'Generation data unavailable. ';
    if (status === 429) return prefix + 'Civitai is rate limiting requests. Try again later.';
    if (status === 401 || status === 403) {
      const reason = status === 401 ? 'did not accept this request' : 'denied access';
      return (
        prefix +
        source +
        ' ' +
        reason +
        ' (HTTP ' +
        status +
        '). ' +
        (viewerAccount()
          ? 'This gallery loaded with a signed-in account.'
          : 'This page does not say whether you are signed in to ' + location.hostname + '.')
      );
    }
    return prefix + (status ? source + ' returned HTTP ' + status + '. ' : '') + 'Press Enter to retry.';
  }
  // The public API identifies resources only by version number. Look up what a person needs:
  // the model's name, its page and the version's name. One request per version in each tab.
  const versionNames = new Map();
  const unnamed = (r) => r.version && !r.model && !r.gone && (!r.name || /^Version #/.test(r.name));
  // Made to be added to a checkpoint, and often started by words in the prompt.
  const isAddon = (r) => /^(lora|locon|lycoris|dora|textualinversion|embedding)$/i.test(r.type);
  const incomplete = (r) => unnamed(r) || (r.version && !r.gone && !r.words && isAddon(r));
  function triggerWords(list) {
    const words = (Array.isArray(list) ? list : [])
      .filter((w) => typeof w === 'string')
      .map((w) => w.replace(/^[\s,]+|[\s,]+$/g, ''));
    return [...new Set(words)].filter(Boolean);
  }
  function lookUpVersion(version) {
    let lookup = versionNames.get(version);
    if (!lookup) {
      // Not tied to one image. The next one often uses the same resources.
      lookup = request('/api/v1/model-versions/' + version, AbortSignal.timeout(10000))
        .then(async (response) => {
          const v = await response.json();
          if (numericId(v?.id) !== version || !v.model?.name) throw Error('Unexpected version');
          const files = Array.isArray(v.files) ? v.files : [];
          return {
            info: {
              model: numericId(v.modelId),
              name: v.model.name,
              versionName: v.name,
              base: v.baseModel,
              type: v.model.type,
              words: triggerWords(v.trainedWords),
            },
            // What an image made elsewhere can call this version.
            aliases: files
              .flatMap((f) => [...Object.values(f?.hashes || {}), String(f?.name).replace(/\.\w+$/, '')])
              .map((x) => String(x).toLowerCase()),
          };
        })
        .catch((error) => {
          if (error.status === 404) return { info: { gone: true, name: undefined }, aliases: [] };
          versionNames.delete(version);
          throw error;
        });
      versionNames.set(version, lookup);
      if (versionNames.size > 1024) versionNames.delete(versionNames.keys().next().value);
    }
    return lookup;
  }
  async function nameResources(d, signal, update) {
    const queue = d.resources.filter(incomplete);
    if (!queue.length) return false;
    let found = false;
    async function next() {
      for (let r; !signal.aborted && (r = queue.shift()); ) {
        try {
          const { info, aliases } = await lookUpVersion(r.version);
          // Keep the name Civitai gave for this image, if it gave one.
          if (unnamed(r)) Object.assign(r, info);
          else r.words = info.words || [];
          r.strength ??= d.used?.find((u) => [u.hash, u.name].some((x) => aliases.includes(x)))?.weight;
          found = true;
        } catch (error) {
          r.failed = true;
          if (error.status === 429) for (const rest of queue.splice(0)) rest.failed = true;
        }
      }
    }
    await Promise.all([next(), next(), next(), next()]);
    if (signal.aborted) return false;
    d.resources = sortResources(d.resources);
    update?.(d);
    return found;
  }
  const sortResources = (list) => {
    const rank = (r) => (/^(checkpoint|diffusionmodel|model)$/i.test(r.type) ? 0 : /^vae$/i.test(r.type) ? 2 : 1);
    return [...list].sort((a, b) => rank(a) - rank(b));
  };
  // Only ask the current site's public API for this exact image. It can
  // return either an ordinary metadata object or {id, meta: {...}}.
  async function publicDetails(id, signal) {
    const params = new URLSearchParams({ imageId: String(id), withMeta: 'true', limit: '1' });
    // Without a level the API returns only PG images. This one is already in the user's
    // gallery, so ask for every rating.
    params.set('browsingLevel', '31');
    const response = await request('/api/v1/images?' + params, signal);
    const result = await response.json();
    const item = result?.items?.find((row) => numericId(row?.id) === id);
    if (!item || item.hideMeta) return;
    const envelope = item.meta || {};
    if (envelope.meta && envelope.id != null && numericId(envelope.id) !== id) return;
    const meta = envelope.meta || envelope;
    if (!meta || typeof meta !== 'object') return;
    const made = Array.isArray(meta.civitaiResources) ? meta.civitaiResources : [];
    const resources = new Map();
    for (const r of made) {
      const version = numericId(r?.modelVersionId);
      if (version && !resources.has(version)) resources.set(version, { ...r, strength: r.strength ?? r.weight });
    }
    // Civitai lists what it recognized in other images here, not in their metadata.
    for (const id of Array.isArray(item.modelVersionIds) ? item.modelVersionIds : []) {
      const version = numericId(id);
      if (version && !resources.has(version)) resources.set(version, { modelVersionId: version });
    }
    const d = selectGeneration({ meta, onSite: made.length > 0, resources: [...resources.values()] });
    if (!hasDetails(d)) return;
    if (!item.meta) d.notice = 'No prompt or settings shared for this image.';
    d.resources = sortResources(d.resources);
    d.publicSource = 2;
    d.used = (Array.isArray(meta.resources) ? meta.resources : [])
      .filter((r) => r && nonEmpty(r.weight))
      .map((r) => ({
        hash: r.hash && String(r.hash).toLowerCase(),
        name: r.name && String(r.name).toLowerCase(),
        weight: r.weight,
      }));
    d.shared = { username: item.username, date: item.createdAt, rating: item.browsingLevel };
    return d;
  }
  async function privateDetails(id, signal) {
    try {
      return await query('image.getGenerationData', { id }, signal);
    } catch (error) {
      if (error.status === 401) privateRefused = true;
      throw error;
    }
  }
  async function retrieve(id, signal, preview) {
    let page = {},
      pageDenied;
    try {
      page = await readImagePage(id, signal);
    } catch (error) {
      if (signal.aborted || [404, 429].includes(error.status)) throw error;
      if ([401, 403].includes(error.status)) pageDenied = error;
    }
    const { image, gated } = page;
    const creatorId = numericId(image?.user?.id);
    const extras = Promise.allSettled([
      page.tags ?? (image ? query('tag.getVotableTags', { id, type: 'image' }, signal) : null),
      creatorId ? query('user.getCreator', { id: creatorId }, signal) : null,
    ]);
    let d;
    try {
      if (pageDenied) throw pageDenied;
      const raw = gated
        ? null
        : (page.generation ?? (await privateDetails(id, signal)));
      d = selectGeneration(raw);
      if (gated)
        d.notice = viewerAccount()
          ? 'This gallery loaded with a signed-in account, but the image page did not recognize the session. Reload this gallery and try again.'
          : 'Sign in to ' + location.hostname + ' to see generation data. Then reload this gallery.';
      else if (!d.prompt && image?.hideMeta) d.notice = 'The creator has hidden the prompts.';
      else if (!hasDetails(d)) d.notice = 'No generation data shared for this image.';
    } catch (error) {
      const source = pageDenied ? 'Image page' : 'Generation API';
      d = { ...selectGeneration(), notice: failure(error.status, source) };
      if (image?.hideMeta) d.notice = 'The creator has hidden the prompts.';
      else if (
        !signal.aborted &&
        [401, 403].includes(error.status) &&
        !image?.blockedFor &&
        !image?.restricted
      ) {
        try {
          const fallback = await publicDetails(id, signal);
          if (fallback) d = fallback;
          else d.notice += ' No shared metadata was returned by the public API.';
        } catch (apiError) {
          d.notice += apiError.status
            ? ' Public API returned HTTP ' + apiError.status + '.'
            : ' Public API lookup failed.';
        }
      }
    }
    if (signal.aborted) throw Error('Cancelled');
    // Let the user read, expand and copy a prompt while the social data loads.
    if ((image || d.publicSource) && hasDetails(d)) preview(d);
    const [[tags, creator]] = await Promise.all([extras, nameResources(d, signal, preview)]);
    if (signal.aborted && !hasDetails(d)) throw Error('Cancelled');
    const user = creator.value?.username ? creator.value : image?.user || d.shared;
    const picture = user?.profilePicture || image?.user?.profilePicture;
    const stats = user?.stats;
    d.author = user?.username;
    d.avatar = picture?.nsfwLevel <= 2 && /^[\da-f-]{36}$/i.test(picture.url) ? picture.url : null;
    d.followers = stats?.followerCountAllTime;
    d.reactions = stats?.reactionCountAllTime;
    d.date = image?.publishedAt || image?.createdAt || d.shared?.date;
    d.rating = image?.nsfwLevel ?? d.shared?.rating;
    d.tags = (Array.isArray(tags.value) ? tags.value : [])
      .filter((t) => t?.name && (location.hostname !== 'civitai.com' || !(t.nsfwLevel > 2)))
      .map((t) => ({ name: t.name, id: numericId(t.id), level: t.nsfwLevel, score: t.score }));
    return { data: d, owner: page.owner };
  }

  // Keep a small working set in RAM. Disk records have no age or count cutoff.
  const metadata = new Map(),
    pendingMeta = new Map();
  const cacheKey = (id) => [location.hostname, viewerAccount() || 'tab', id].join('/');
  const legacyBucket = (i) => 'details.v1.' + (i % 16);
  const secretName = 'details.keys.' + location.hostname;
  let database,
    storageWarning = false;

  function resetMetadata() {
    for (const { controller } of pendingMeta.values()) controller.abort();
    pendingMeta.clear();
    metadata.clear();
    versionNames.clear();
  }
  function warnStorage() {
    if (storageWarning) return;
    storageWarning = true;
    flash('Couldn’t save details to disk. Quickview will keep a copy in this tab.');
  }
  function openDetails() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open('civitai-quickview', 1);
        let stopped = false;
        const fail = () => {
          stopped = true;
          clearTimeout(timer);
          reject(Error('Details database unavailable'));
        };
        const timer = setTimeout(fail, 3000);
        request.onerror = request.onblocked = fail;
        request.onupgradeneeded = () => request.result.createObjectStore('details');
        request.onsuccess = () => {
          clearTimeout(timer);
          const db = request.result;
          if (stopped) {
            db.close();
            return;
          }
          db.onversionchange = db.onclose = () => {
            db.close();
            database = null;
          };
          resolve(db);
        };
      }).catch((error) => {
        database = null;
        throw error;
      });
    }
    return database;
  }
  async function transact(mode, operation, signal) {
    const db = await openDetails();
    if (signal?.aborted) throw Error('Cancelled');
    return new Promise((resolve, reject) => {
      const tx = db.transaction('details', mode);
      tx.onabort = () => reject(tx.error || Error('Details transaction failed'));
      const request = operation(tx.objectStore('details'));
      tx.oncomplete = () => resolve(request.result);
    });
  }

  // IndexedDB belongs to the site. Keep the secret in Violentmonkey and avoid
  // leaving a readable list of image/account IDs or prompts in the database.
  async function recordKeys(key) {
    let material = GM_getValue(secretName, null);
    if (!material) {
      material = Array.from(crypto.getRandomValues(new Uint8Array(64)));
      GM_setValue(secretName, material);
    }
    const bytes = new Uint8Array(material);
    const mac = await crypto.subtle.importKey(
      'raw',
      bytes.slice(0, 32),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const index = await crypto.subtle.sign('HMAC', mac, new TextEncoder().encode(key));
    const aes = await crypto.subtle.importKey('raw', bytes.slice(32), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    return { index, aes };
  }
  async function saveRecord(key, entry, signal) {
    const { index, aes } = await recordKeys(key);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify(entry));
    const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: index }, aes, plain);
    await transact('readwrite', (store) => store.put({ iv, bytes }, index), signal);
  }
  async function readRecord(key, signal) {
    const { index, aes } = await recordKeys(key);
    const row = await transact('readonly', (store) => store.get(index), signal);
    if (!row) return;
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: row.iv, additionalData: index },
      aes,
      row.bytes,
    );
    return JSON.parse(new TextDecoder().decode(plain));
  }
  function keepInTab(key, entry) {
    metadata.delete(key);
    metadata.set(key, entry);
    if (metadata.size > 128) metadata.delete(metadata.keys().next().value);
    return entry;
  }
  function removeLegacy(id, key) {
    const bucket = legacyBucket(id);
    const rows = GM_getValue(bucket, []);
    if (rows.some((r) => r.key === key))
      GM_setValue(
        bucket,
        rows.filter((r) => r.key !== key),
      );
  }
  async function cached(id, key, signal) {
    const hit = metadata.get(key);
    if (hit) return keepInTab(key, hit);
    if (!viewerAccount()) return;
    try {
      const entry = await readRecord(key, signal);
      if (entry && !signal.aborted) return keepInTab(key, entry);
    } catch {
      /* A missing, damaged or inaccessible record is a cache miss. */
    }
    if (signal.aborted) return;
    // Migrate a 1.3 snapshot on first use, even after its old expiration date.
    const old = GM_getValue(legacyBucket(id), []).find((r) => r.key === key);
    if (old && hasDetails(old.data)) {
      const entry = { data: old.data, savedAt: old.expires - 86400000 };
      try {
        await saveRecord(key, entry, signal);
        removeLegacy(id, key);
      } catch {
        if (!signal.aborted) warnStorage();
      }
      if (!signal.aborted) return keepInTab(key, entry);
    }
  }
  async function loadDetails(id, key, task, refresh) {
    const { signal } = task.controller;
    const show = (d) => {
      task.partial = d;
      task.preview?.(d);
    };
    let old;
    if (!refresh) {
      const entry = await cached(id, key, signal);
      // Snapshots from before 1.14 can lack resources, or list them only by number.
      old = entry?.data.publicSource === true ? entry : null;
      if (entry && !old) {
        // Add names and trigger words that are missing from the snapshot, without holding it up.
        if (entry.data.resources?.some(incomplete)) {
          show(entry.data);
          nameResources(entry.data, signal, show)
            .then((found) => found && viewerAccount() && !signal.aborted && saveRecord(key, entry, signal))
            .catch(() => {});
        }
        return entry;
      }
    }
    if (signal.aborted) throw Error('Cancelled');
    let data, owner;
    try {
      ({ data, owner } = await retrieve(Number(id), signal, show));
    } catch (error) {
      if (old && !signal.aborted) return old;
      throw error;
    }
    if (old && !hasDetails(data)) return old;
    const entry = { data, savedAt: Date.now() };
    if (
      signal.aborted ||
      pendingMeta.get(key) !== task ||
      !hasDetails(data) ||
      (owner && viewerAccount() && owner !== viewerAccount())
    )
      return entry;
    keepInTab(key, entry);
    if (owner && owner === viewerAccount()) {
      try {
        await saveRecord(key, entry, signal);
        removeLegacy(id, key);
      } catch {
        if (!signal.aborted) warnStorage();
      }
    }
    return entry;
  }
  function generationData(id, refresh, preview) {
    const key = cacheKey(id);
    const pending = pendingMeta.get(key);
    if (pending) {
      if (preview) pending.preview = preview;
      if (pending.partial) preview?.(pending.partial);
      return pending.promise;
    }
    if (pendingMeta.size >= 4) {
      const [old, request] = pendingMeta.entries().next().value;
      request.controller.abort();
      pendingMeta.delete(old);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const task = { controller, preview };
    pendingMeta.set(key, task);
    task.promise = loadDetails(id, key, task, refresh).finally(() => {
      clearTimeout(timer);
      if (pendingMeta.get(key) === task) pendingMeta.delete(key);
    });
    return task.promise;
  }

  $('style').textContent += `
    aside{background:#101113;padding:12px;white-space:normal;color:#d6d8dc;line-height:1.5;scrollbar-width:thin}
    aside .card{background:#24262a;border-radius:13px;padding:16px;margin-bottom:12px}
    aside .row{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
    aside .stretch{min-width:0;flex:1}
    aside .heading{font-weight:650;font-size:18px}
    aside .sub{font-size:16px;font-weight:650}
    aside .group{margin-top:14px;border-top:1px solid #ffffff20;padding-top:12px}
    aside .group:first-child{border:none;padding-top:0}
    aside a,aside button{color:#69bcff;font:inherit;cursor:pointer}
    aside button{border:0;background:none;padding:2px 4px;font-size:12px;font-weight:600}
    aside button:hover,aside a:hover{color:#b4dfff;background:#ffffff0c}
    aside .badge,aside .tag{border-radius:4px;display:inline-block;padding:2px 8px;font:700 11px/1.45 system-ui;letter-spacing:.05em;background:#25394b;color:#8fceff;text-transform:uppercase;text-decoration:none;max-width:100%}
    aside .neutral,aside .tag{background:#34383d;color:#eef0f3}
    aside .moderated{background:#492a30;color:#ffb3b7}
    aside .rating{background:#8d2d35;color:white}
    aside .model{flex-wrap:nowrap;margin-top:9px;gap:5px}
    aside .words{gap:4px 5px;margin-top:3px}aside .words .more{margin:0}
    aside .word{max-width:100%;padding:1px 7px;border-radius:4px;background:#34383d;color:#eef0f3;font-weight:500;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    aside .name{color:inherit;text-underline-offset:3px;display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    aside .download{background:#1771bf;color:white;display:grid;place-items:center;width:22px;height:22px;border-radius:50%;text-decoration:none;font-size:15px;flex-shrink:0}
    aside .muted{color:#a6aab4;font-size:12px}
    aside .prose{white-space:pre-wrap;color:#b7bbc5;margin-top:5px}
    aside .sub+.badge,aside .sub+.badge+.badge{font-size:9px;padding:2px 6px}
    aside .clamp{position:relative}
    aside .short{white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
    aside .bio{border:1px solid #383b40;background:linear-gradient(145deg,#24272c,#161719)}
    aside .avatar{width:48px;height:48px;object-fit:cover;border-radius:50%;background:#32425a;display:grid;place-items:center;font-size:19px;color:white}
    aside .bio .row+.row{margin-top:12px}
    aside .bio .name{font-size:16px;color:white;text-decoration:none;font-weight:600}
    aside .bio .name:hover,aside .tag:hover{text-decoration:underline}
    aside .tags{padding:0 3px}
    aside .more{margin-top:5px;padding-left:0;font-size:13px}
    aside .short+.more,aside .short+.more:hover{position:absolute;right:0;bottom:0;margin:0;padding:0 0 0 34px;font-size:inherit;line-height:inherit;background:linear-gradient(to right,#24262a00,#24262a 26px)}
    aside .short+.more::before{content:"… ";color:#b7bbc5}
    aside .tools{margin-left:auto}
    aside .tools>button:not(.copy){font-size:17px;line-height:1.2}
    aside .copy::before{content:"";display:inline-block;vertical-align:-1px;margin-right:6px;width:8px;height:9px;border:1.5px solid;border-radius:2px;box-shadow:-3px -3px 0 -1px #24262a,-3px -3px 0 0 currentColor}
    aside .download:hover{background:#2386d7;color:white}
  `;
  function add(parent, tag, cls = '', text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text != null) el.textContent = String(text);
    parent.append(el);
    return el;
  }
  function link(parent, cls, text, path) {
    const el = add(parent, path ? 'a' : 'span', cls, text);
    if (path) {
      el.href = location.origin + path;
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
    }
    return el;
  }
  function action(parent, label, title, fn, cls = '') {
    const b = add(parent, 'button', cls, label);
    b.title = title;
    b.setAttribute('aria-label', title);
    b.onclick = (e) => {
      if (!e.isTrusted) return;
      if (e.detail) viewer.focus({ preventScroll: true });
      fn(b);
    };
    return b;
  }
  async function writeClipboard(value, label) {
    try {
      if (typeof GM_setClipboard === 'function') GM_setClipboard(value, 'text/plain');
      else await navigator.clipboard.writeText(value);
    } catch {
      const field = add(viewer, 'textarea');
      field.style.cssText = 'position:fixed;left:-9999px';
      field.value = value;
      field.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {}
      field.remove();
      viewer.focus({ preventScroll: true });
      if (!ok) return flash('Copy failed. Select the text and copy it manually.');
    }
    flash('Copied ' + label);
  }
  function copy(parent, label, value) {
    action(
      parent,
      label === 'all' ? 'COPY ALL' : 'Copy',
      'Copy ' + label,
      () => writeClipboard(typeof value === 'function' ? value() : value, label),
      'copy',
    );
  }
  const copyButton = $('[data-k=prompt]');
  let copyToken = 0;
  function resetPromptButton() {
    copyToken++;
    copyButton.disabled = false;
    copyButton.textContent = 'Copy prompt';
  }
  async function copyPrompt(t) {
    if (!t || current !== t || copyButton.disabled) return;
    const token = ++copyToken;
    copyButton.disabled = true;
    copyButton.textContent = 'Loading…';
    try {
      const active = pendingMeta.get(cacheKey(t.id));
      const data = active?.partial?.prompt ? active.partial : (await generationData(t.id, false)).data;
      if (token !== copyToken || current !== t) return;
      if (typeof data.prompt !== 'string' || !data.prompt.trim())
        return flash(data.notice || 'No positive prompt shared for this image.');
      await writeClipboard(data.prompt, 'prompt');
    } catch (error) {
      if (token === copyToken && current === t) flash(failure(error.status));
    } finally {
      if (token === copyToken) resetPromptButton();
    }
  }
  function expandable(parent, items, count, render) {
    items.slice(0, count).forEach((item) => render(item));
    if (items.length <= count) return;
    const extra = add(parent, 'div');
    extra.hidden = true;
    extra.style.display = 'contents';
    items.slice(count).forEach((item) => render(item, extra));
    const label = 'Show ' + (items.length - count) + ' more';
    action(
      parent,
      label,
      'Expand or collapse list',
      (b) => {
        extra.hidden = !extra.hidden;
        b.textContent = extra.hidden ? label : 'Show less';
      },
      'more',
    );
  }
  const typeNames = { TextualInversion: 'Embedding', LoCon: 'LyCORIS', diffusionmodel: 'Checkpoint' };
  let resourceGroup;
  function drawResources(d) {
    const group = resourceGroup;
    group.replaceChildren();
    add(group, 'div', 'sub', 'Resources used');
    expandable(group, d.resources, 3, (r, container) => {
      const row = add(container || group, 'div', 'row model');
      const names = add(row, 'div', 'stretch');
      const waiting = unnamed(r);
      // Civitai sends /model-versions/<number> on to the model's page.
      const path = r.model
        ? '/models/' + r.model + (r.version ? '?modelVersionId=' + r.version : '')
        : waiting
          ? '/model-versions/' + r.version
          : null;
      const label = waiting
        ? r.failed
          ? 'Open model page'
          : 'Loading name…'
        : r.name || r.versionName || (r.gone ? 'Removed or private model' : 'Resource');
      const name = link(names, 'name', label, path);
      name.title = label;
      const under = waiting
        ? r.failed && 'Name unavailable · version ' + r.version
        : r.gone
          ? 'Version ' + r.version
          : [...new Set([r.versionName, r.base])].filter(Boolean).join(' · ');
      if (under) add(names, 'div', 'muted name', under).title = under;
      if (r.version && !r.gone)
        link(row, 'download', '⤓', '/api/download/models/' + r.version).title =
          'Download ' + (waiting ? 'version ' + r.version : label);
      if (r.type) add(row, 'span', 'badge', typeNames[r.type] || r.type);
      // A checkpoint is not mixed in at a strength.
      if (+r.strength && !/^(checkpoint|diffusionmodel)$/i.test(r.type))
        add(row, 'span', 'badge neutral', r.strength);
      if (!r.words || !isAddon(r)) return;
      const words = add(container || group, 'div', 'row words');
      if (!r.words.length) return add(words, 'span', 'muted', 'No trigger words listed');
      add(words, 'span', 'muted', 'Trigger words');
      expandable(words, r.words, 5, (word, extra) =>
        action(
          extra || words,
          word,
          'Copy “' + word + '”',
          () => writeClipboard(word, word.length > 40 ? word.slice(0, 40) + '…' : word),
          'word',
        ),
      );
      copy(words, 'trigger words', r.words.join(', '));
    });
  }
  // The settings Civitai lists, in its order. The rest stay available under "Show more".
  const paramOrder =
    'workflow priority outputformat basemodel sampler scheduler cfgscale steps clipskip seed quantity size'.split(' ');
  function readableParams(d) {
    const value = (name) => d.params.find(([k]) => k.toLowerCase() === name)?.[1];
    const params = [...d.params],
      width = value('width'),
      height = value('height');
    if (width && height && !nonEmpty(value('size'))) params.push(['size', width + ' × ' + height]);
    const extra = ([k, v]) =>
      typeof v === 'boolean' ||
      (/^[A-Z]/.test(k) && k !== 'Size' && !(k === 'Model' && !d.resources.length)) ||
      (/^(width|height)$/i.test(k) && width && height) ||
      (/^(ecosystem|surface)$/i.test(k) && value('basemodel'));
    const rank = ([k]) => (paramOrder.indexOf(k.toLowerCase()) + 1 || 99);
    const shown = params.filter((p) => !extra(p)).sort((a, b) => rank(a) - rank(b));
    return { shown, rest: params.filter(extra) };
  }
  function drawDetails(d) {
    info.replaceChildren();
    const card = add(info, 'div', 'card'),
      heading = add(card, 'div', 'row');
    add(heading, 'div', 'heading', 'Generation data');
    const tools = add(heading, 'div', 'row tools');
    if (hasDetails(d)) {
      // Built when copied, because resource names can arrive after this is drawn.
      copy(tools, 'all', () =>
        [
          d.prompt,
          d.negative && 'Negative prompt: ' + d.negative,
          d.params.map(([k, v]) => k + ': ' + v).join(', '),
          ...d.resources.map((r) =>
            [
              r.name || 'Version ' + r.version,
              r.versionName,
              r.type,
              r.strength,
              isAddon(r) && r.words?.length ? 'Trigger words: ' + r.words.join(', ') : null,
            ]
              .filter(nonEmpty)
              .join(' · '),
          ),
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
    action(tools, '↻', 'Refresh details', () => generation(current, true));
    const content = add(card, 'div');
    action(tools, '⌃', 'Toggle generation data', (b) => {
      content.hidden = !content.hidden;
      b.textContent = content.hidden ? '⌄' : '⌃';
    });
    if (d.notice) add(content, 'div', 'group prose', d.notice);
    if (d.resources.length) {
      resourceGroup = add(content, 'div', 'group');
      drawResources(d);
    }
    for (const [label, text] of [
      ['Prompt', d.prompt],
      ['Negative prompt', d.negative],
    ]) {
      if (!text) continue;
      const group = add(content, 'div', 'group'),
        row = add(group, 'div', 'row');
      add(row, 'div', 'sub', label);
      if (label === 'Prompt') {
        if (d.onSite || d.publicSource === 2)
          add(row, 'span', 'badge', d.onSite ? 'Civitai Generator' : 'External Generator');
        if (d.process) add(row, 'span', 'badge', d.process);
      }
      copy(add(row, 'div', 'tools'), label.toLowerCase(), text);
      const clamp = add(group, 'div', 'clamp');
      const prose = add(clamp, 'div', 'prose short', text);
      if (prose.scrollHeight > prose.clientHeight + 1) {
        action(
          clamp,
          'Show more',
          'Expand or collapse ' + label,
          (b) => {
            b.textContent = prose.classList.toggle('short') ? 'Show more' : 'Show less';
          },
          'more',
        );
      }
    }
    if (d.params.length) {
      const group = add(content, 'div', 'group');
      add(group, 'div', 'sub', 'Other metadata');
      const chips = add(group, 'div', 'row');
      chips.style.marginTop = '6px';
      const { shown, rest } = readableParams(d);
      expandable(chips, [...shown, ...rest], shown.length, ([k, v], container) =>
        add(container || chips, 'span', 'badge', k + ': ' + v),
      );
    }
  }
  function drawContext(d) {
    if (d.author) {
      const bio = add(info, 'div', 'card bio');
      const stats = add(bio, 'div', 'row');
      const fmt = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
      for (const [name, count] of [
        ['reactions', d.reactions],
        ['followers', d.followers],
      ]) {
        if (nonEmpty(count))
          add(stats, 'span', 'badge neutral', fmt.format(count) + ' ' + name).title =
            Number(count).toLocaleString();
      }
      if (!stats.childNodes.length) stats.remove();
      const row = add(bio, 'div', 'row');
      const initial = add(row, 'span', 'avatar', d.author[0]?.toUpperCase());
      if (d.avatar) {
        const avatar = document.createElement('img');
        avatar.className = 'avatar';
        avatar.alt = '';
        avatar.onload = () => initial.replaceWith(avatar);
        avatar.src =
          'https://image.civitai.com/xG1nkqKTMzGDvpLrqFT7WA/' + d.avatar + '/width=96/avatar.jpeg';
      }
      const body = add(row, 'div', 'stretch');
      const path = '/user/' + encodeURIComponent(d.author);
      link(body, 'name', d.author, path);
      const date = new Date(d.date || NaN);
      if (Number.isFinite(date.getTime())) {
        const age = Math.max(0, (Date.now() - date.getTime()) / 1000);
        const [unit, seconds] = [
          ['year', 31536000],
          ['month', 2592000],
          ['day', 86400],
          ['hour', 3600],
          ['minute', 60],
          ['second', 1],
        ].find(([, n]) => age >= n) || ['second', 1];
        add(
          body,
          'div',
          'muted',
          'Uploaded ' + new Intl.RelativeTimeFormat().format(-Math.floor(age / seconds), unit),
        ).title = date.toLocaleString();
      }
      link(row, 'badge', 'Profile ↗', path);
    }
    const tags = add(info, 'div', 'row tags');
    const rating = { 1: 'PG', 2: 'PG-13', 4: 'R', 8: 'X', 16: 'XXX', 32: 'Blocked' }[d.rating];
    if (rating) add(tags, 'span', d.rating > 2 ? 'badge rating' : 'badge', rating);
    expandable(tags, d.tags || [], 7, (tag, container) => {
      const chip = link(
        container || tags,
        tag.level > 1 ? 'tag moderated' : 'tag',
        tag.name,
        tag.id ? '/images?tags=' + tag.id : null,
      );
      if (nonEmpty(tag.score)) chip.title = 'Tag score: ' + tag.score;
    });
  }
  let infoVersion = 0;
  async function generation(t, refresh = false, delay = false) {
    const version = ++infoVersion;
    if (info.hidden || !current) return;
    info.scrollTop = 0;
    info.textContent = 'Loading generation data…';
    const stale = () => version !== infoVersion || current !== t || info.hidden;
    if (delay) {
      await sleep(135);
      if (stale()) return;
    }
    let data, partial, savedAt;
    try {
      ({ data, savedAt } = await generationData(t.id, refresh, (d) => {
        if (stale()) return;
        // Names arrive later. Leave the rest alone, such as a prompt being read.
        if (partial === d && resourceGroup?.isConnected) drawResources(d);
        else drawDetails(d);
        partial = d;
      }));
    } catch (error) {
      data = { ...selectGeneration(), notice: failure(error.status) };
    }
    if (stale()) return;
    if (partial !== data) drawDetails(data);
    drawContext(data);
    if (savedAt && hasDetails(data)) {
      const stamp = add(
        info,
        'div',
        'muted',
        (data.publicSource ? 'From Civitai’s public API' : 'Snapshot') +
          ' · ' +
          new Date(savedAt).toLocaleString() +
          ' · ↻ to refresh',
      );
      stamp.style.margin = '14px 4px';
    }
  }

  // Opt-in Parallax integration. The only upload intent comes from a trusted
  // P shortcut or explicit viewer action, never a gallery observer or preload.
  const pxModels = [
    ['pixai-v1', 'PixAI'],
    ['wd-eva02-v3', 'WD'],
  ];
  const pxMax = 100 * 1024 * 1024,
    pxPart = 1024 * 1024;
  const pxPanel = $('#parallax'),
    pxButton = $('button[data-k="p"]');
  const pxHashes = new Map(),
    pxResults = new Map(),
    pxJobs = new Map(),
    pxUploads = new Map();

  // Retain the existing key so root-only addresses from earlier versions keep working.
  const pxSetting = 'parallax.origin';
  let pxSaved = GM_getValue(pxSetting, ''),
    pxBaseUrl = GM_getValue('parallax.enabled', true) ? pxSaved : '',
    pxPaused = !!GM_getValue('parallax.paused', false),
    pxActive,
    pxTimer;
  // A server that does not answer may be restarting, asleep or on another network. After a few
  // images in a row, leave it alone for a while and then try again. Nothing is saved.
  let pxFails = 0,
    pxRestUntil = 0;
  const pxResting = () => Date.now() < pxRestUntil;
  function pxUnanswered() {
    if (++pxFails < 3) return;
    const minutes = Math.min(5, 2 ** (pxFails - 3));
    pxRestUntil = Date.now() + minutes * 60000;
    if (pxFails === 3 && current)
      flash('Parallax is not answering. Quickview will try again in a minute, or press P.');
  }
  // Back on a network, perhaps the one with the server.
  window.addEventListener('online', () => {
    if (!pxResting()) return;
    pxRestUntil = 0;
    if (current) showParallax(current);
  });
  function checkedBaseUrl(input) {
    const url = new URL(input.trim());
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || /[?#]/.test(url.href))
      throw Error();
    // Keep reverse-proxy prefixes. Endpoint paths are appended to this base.
    return url.href.replace(/\/+$/, '');
  }
  function applyParallax(address, enabled, persist = true, paused = false) {
    stopParallax(true);
    pxUploads.clear();
    pxResults.clear();
    pxSaved = address;
    pxBaseUrl = enabled ? address : '';
    pxPaused = paused;
    pxFails = pxRestUntil = 0;
    if (persist) {
      GM_setValue(pxSetting, address);
      GM_setValue('parallax.enabled', !!pxBaseUrl);
      GM_setValue('parallax.paused', paused);
    }
    if (current) showParallax(current);
    settingsRefresh?.();
  }
  function pauseServer() {
    applyParallax(pxSaved, false, true, true);
    if (current) flash('Parallax paused. The address did not accept the lookup. Press P to check it.');
  }

  // [account, file, options, name] of a Civitai media address. The name is the creator's and can
  // itself contain slashes. The server ignores it.
  function mediaParts(url) {
    const [, account, file, options, ...name] = url.pathname.split('/');
    const word = /^[\w-]+$/;
    if (!/^image\.civitai\.(com|red)$/.test(url.hostname) || url.username || url.password || url.port) return null;
    if (!word.test(account) || !word.test(file) || !/^\w+=/.test(options || '') || !name.at(-1)) return null;
    return { account, file, options, name: name.at(-1) };
  }
  // The original of a still image, or the reason there is none.
  function pxSource(t) {
    if (t.video) return { why: 'Parallax tags still images only. This is a video.' };
    const u = new URL(t.src);
    const parts = mediaParts(u);
    if (!parts) return { why: 'Parallax can’t tag this one. Its address isn’t a normal Civitai image.' };
    const { account, file, options, name } = parts;
    if (/(?:^|,)(?:transcode=true|skip=)/i.test(options) || /\.(?:mp4|mov|webm|m4v)$/i.test(name))
      return { why: 'Parallax tags still images only. This is a frame from a video.' };
    u.pathname = ['', account, file, 'original=true', name].join('/');
    u.hash = '';
    return { url: u.href, key: ['parallax', cacheKey(t.id), account, file].join('/') };
  }
  function pxCheck(job) {
    if (job.cancel.signal.aborted || (!job.probe && job.baseUrl !== pxBaseUrl)) throw Error('Cancelled');
  }
  function pxRequest(job, url, method, headers, data, isImage = false) {
    pxCheck(job);
    return new Promise((resolve, reject) => {
      const signal = job.cancel.signal;
      let handle;
      const abort = () => {
        handle?.abort();
        reject(Error('Cancelled'));
      };
      const done = (fn, value) => {
        signal.removeEventListener('abort', abort);
        fn(value);
      };
      const fail = () =>
        done(
          reject,
          Object.assign(
            Error(
              isImage
                ? 'Original image unavailable'
                : 'Cannot reach Parallax. Check the server and Violentmonkey permissions.',
            ),
            { unanswered: !isImage },
          ),
        );
      const limit = isImage ? pxMax : 2 * pxPart;
      signal.addEventListener('abort', abort, { once: true });
      handle = GM_xmlhttpRequest({
        url,
        method,
        headers,
        data,
        anonymous: true,
        responseType: 'arraybuffer',
        timeout: job.probe ? 5000 : isImage ? 60000 : 15000,
        onprogress: (event) => {
          if (event.loaded > limit || event.total > limit) {
            done(reject, Error(isImage ? 'Original exceeds 100 MiB' : 'Parallax response too large'));
            handle?.abort();
          }
        },
        onerror: fail,
        ontimeout: fail,
        onabort: fail,
        onload: (res) => {
          if (!res.status) return fail();
          if ((res.response?.byteLength || 0) > limit)
            return done(
              reject,
              Error(isImage ? 'Original exceeds 100 MiB' : 'Parallax response too large'),
            );
          done(resolve, res);
        },
      });
    });
  }
  async function pxApi(job, path, body, method = 'POST', extra = {}, type = 'application/json') {
    const headers = { ...extra };
    if (body !== undefined) headers['Content-Type'] = type;
    const data = type === 'application/json' ? JSON.stringify(body) : body;
    // Asking twice is safe for lookups, but an upload may have arrived.
    let again = method === 'GET' || path === 'features/lookup';
    async function askAgain() {
      again = false;
      pxStatus(job, 'No answer · retrying…');
      await sleep(1000);
    }
    for (let attempt = 0; ; attempt++) {
      let r;
      try {
        r = await pxRequest(job, job.baseUrl + '/v1/' + path, method, headers, data);
      } catch (error) {
        if (error.unanswered && again && !job.cancel.signal.aborted) {
          await askAgain();
          continue;
        }
        job.serverError = !error.unanswered;
        throw error;
      }
      let json;
      try {
        json = JSON.parse(new TextDecoder().decode(r.response));
      } catch {}
      if (r.status >= 200 && r.status < 300) {
        if (!json || typeof json !== 'object') {
          job.serverError = true;
          throw Error('Unexpected Parallax response');
        }
        return json;
      }
      if ([429, 503].includes(r.status) && attempt < 3) {
        const header = /^retry-after:\s*(.+)$/im.exec(r.responseHeaders || '')?.[1]?.trim();
        const ms = Number.isFinite(Number(header))
          ? Number(header) * 1000
          : Date.parse(header) - Date.now();
        const delay = Math.max(1000 * 2 ** attempt, ms || 0, Number(json?.error?.retryAfterMs) || 0);
        if (delay <= 30000) {
          pxStatus(job, 'Server busy · retrying…');
          await sleep(delay);
          continue;
        }
      }
      const unanswered = r.status === 429 || r.status >= 500;
      if (unanswered && again && ![429, 503].includes(r.status)) {
        await askAgain();
        continue;
      }
      if (!unanswered && (path === 'features/lookup' || [401, 403, 404].includes(r.status)))
        job.serverError = true;
      const reason = String(json?.error?.code || '')
        .replace(/[^a-z0-9_-]/gi, '')
        .slice(0, 50);
      throw Object.assign(Error('Parallax HTTP ' + r.status + (reason ? ' · ' + reason : '')), {
        status: r.status,
        unanswered,
      });
    }
  }
  function pxMemo(map, key, value, limit) {
    map.delete(key);
    map.set(key, value);
    if (map.size > limit) map.delete(map.keys().next().value);
  }
  async function pxDownload(job) {
    pxStatus(job, 'Reading original…');
    const r = await pxRequest(job, job.url, 'GET', {}, undefined, true);
    if (r.status !== 200) throw Error('Original image HTTP ' + r.status);
    const bytes = r.response;
    const b = new Uint8Array(bytes);
    const match = (...prefix) => prefix.every((x, i) => b[i] === x);
    if (
      !match(255, 216, 255) &&
      !match(137, 80, 78, 71, 13, 10, 26, 10) &&
      !match(71, 73, 70, 56, 55, 97) &&
      !match(71, 73, 70, 56, 57, 97) &&
      !(match(82, 73, 70, 70) && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP')
    )
      throw Error('Expected a JPEG, PNG, GIF or WebP original');
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    pxCheck(job);
    job.bytes = bytes;
    job.sha = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
    pxMemo(pxHashes, job.key, job.sha, 2048);
    if (viewerAccount()) saveRecord(job.key, { sha: job.sha }, job.cancel.signal).catch(() => {});
  }
  async function pxHash(job) {
    if (job.sha) return;
    job.sha = pxHashes.get(job.key);
    if (!job.sha && viewerAccount()) {
      try {
        const hit = await readRecord(job.key, job.cancel.signal);
        if (/^[0-9a-f]{64}$/.test(hit?.sha)) job.sha = hit.sha;
      } catch {
        /* The original is sufficient when storage is unavailable. */
      }
    }
    pxCheck(job);
    if (!job.sha) await pxDownload(job);
  }
  async function pxUpload(job) {
    const bytes = job.bytes,
      total = bytes.byteLength;
    const meta = { mediaKind: 'image', sha256: job.sha, byteLength: total };
    pxStatus(job, 'Sending…');
    if (total <= pxPart) {
      const line = new TextEncoder().encode(JSON.stringify(meta) + '\n');
      const payload = new Uint8Array(line.length + total);
      payload.set(line);
      payload.set(new Uint8Array(bytes), line.length);
      await pxApi(job, 'extractions', payload.buffer, 'POST', {}, 'application/vnd.parallax.extract');
      return;
    }
    const { sessionId, token, partSize } = await pxApi(job, 'extract-sessions', meta);
    if (
      !/^[a-z0-9_-]{1,128}$/i.test(sessionId || '') ||
      typeof token !== 'string' ||
      !token ||
      !Number.isSafeInteger(partSize) ||
      partSize <= 0
    )
      throw Error('Invalid upload session');
    const path = 'extract-sessions/' + sessionId,
      headers = { 'x-session-token': token };
    let conflicts = 0,
      offset = 0;
    while (offset < total) {
      const end = Math.min(total, offset + partSize);
      pxStatus(job, 'Sending · ' + Math.floor((offset / total) * 100) + '%');
      let status;
      try {
        status = await pxApi(
          job,
          path + '/content',
          bytes.slice(offset, end),
          'PUT',
          { ...headers, 'Content-Range': 'bytes ' + offset + '-' + (end - 1) + '/' + total },
          'application/octet-stream',
        );
        if (status.receivedBytes !== end) throw Error('Unexpected upload offset');
      } catch (error) {
        if (error.status !== 409 || ++conflicts > 3) throw error;
        status = await pxApi(job, path, undefined, 'GET', headers);
      }
      if (status.state === 'queued') return;
      if (
        status.state !== 'open' ||
        !Number.isSafeInteger(status.receivedBytes) ||
        status.receivedBytes < 0 ||
        status.receivedBytes > total
      )
        throw Error('Upload session interrupted');
      offset = status.receivedBytes;
    }
    const result = await pxApi(job, path + '/finalize', undefined, 'POST', headers);
    if (result.state !== 'queued') throw Error('Parallax could not queue this image');
  }
  async function pxLookup(job) {
    const response = await pxApi(job, 'features/lookup', {
      sha256: [job.sha],
      tags: { minScore: 0.35, limit: 50 },
    });
    job.serverError = true;
    const result = response.results?.find((r) => r.sha256 === job.sha);
    if (!result?.models) throw Error('Unexpected Parallax lookup response');
    if (result.validation === 'invalid') {
      job.serverError = false;
      throw Error('Parallax rejected this image');
    }
    const offered = pxModels.map(([id]) => result.models[id]).filter(Boolean);
    if (!offered.length) throw Error('Neither tagger is available');
    if (
      offered.some(
        (m) =>
          !['ready', 'failed', 'pending', 'missing'].includes(m.status) ||
          (m.status === 'ready' && !Array.isArray(m.tags)),
      )
    )
      throw Error('Unexpected tagger response');
    job.serverError = false;
    pxFails = pxRestUntil = 0;
    job.models = result.models;
    return {
      pending: offered.some((m) => m.status === 'pending'),
      missing: offered.some(
        (m) => m.status === 'missing' || (m.status === 'failed' && m.reason === 'resubmit'),
      ),
      terminal: offered.find((m) => m.status === 'failed' && m.reason !== 'resubmit'),
      ready: offered.every((m) => m.status === 'ready'),
    };
  }
  async function pxRun(job, refresh) {
    await pxHash(job);
    pxCheck(job);
    if (refresh) pxResults.delete(job.sha);
    const existing = pxResults.get(job.sha);
    if (existing && !refresh) {
      job.models = existing;
      pxStatus(job, 'Ready');
      return;
    }
    let interval = 500,
      deadline = Date.now() + 100000,
      sent = false;
    pxStatus(job, 'Looking up…');
    while (true) {
      pxCheck(job);
      const state = await pxLookup(job);
      pxCheck(job);
      if (state.ready) {
        pxMemo(pxResults, job.sha, job.models, 128);
        pxStatus(job, 'Ready');
        return;
      }
      if (state.terminal && !state.pending) {
        pxStatus(job, 'Failed · ' + state.terminal.reason);
        return;
      }
      if (!state.pending && state.missing && !sent) {
        if (!job.requested) {
          job.missing = true;
          pxStatus(job, 'Not indexed');
          return;
        }
        if (!job.bytes) {
          const previous = job.sha;
          await pxDownload(job);
          if (job.sha !== previous) {
            job.models = null;
            continue;
          }
        }
        // A second card with the same file can join an upload in progress.
        let upload = pxUploads.get(job.sha);
        if (!upload) {
          upload = pxUpload(job).finally(() => pxUploads.delete(job.sha));
          pxUploads.set(job.sha, upload);
        }
        await upload;
        sent = true;
        deadline = Date.now() + 100000;
      }
      job.bytes = null;
      if (Date.now() >= deadline) throw Error('Still processing · retry lookup');
      pxStatus(job, 'Processing…');
      await sleep(interval);
      interval = Math.min(2000, interval * 1.5);
    }
  }

  $('style').textContent += `
    #parallax{grid-column:1;overflow:auto;overscroll-behavior:contain;background:#101215;padding:0 9px 10px;scrollbar-width:thin;user-select:text;container-type:inline-size}
    #parallax .px-top{display:flex;align-items:center;position:sticky;top:0;padding:8px 0 6px;background:#101215;z-index:1;gap:4px;flex-wrap:wrap}
    #parallax .px-top b{margin-right:auto;font-size:14px}
    #parallax button{font-size:11.5px;padding:3px 6px;border-radius:6px}
    #parallax .px-note{color:#afbbc9;font-size:11.5px;overflow-wrap:anywhere;margin-bottom:4px}
    #parallax .px-scores{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    #parallax .px-model{--accent:#8ddde5;--fill:#21373d;min-width:0}
    #parallax .px-model:only-child{grid-column:1/-1}
    #parallax .wd{--accent:#d5bbed;--fill:#37323f}
    #parallax .px-title{display:flex;align-items:center;justify-content:space-between;gap:2px;color:var(--accent);margin:3px 0 5px;padding-bottom:4px;border-bottom:1px solid #ffffff25;font-size:13px;font-weight:650}
    #parallax .px-title button{color:inherit;font-weight:500}
    #parallax .px-bar{display:flex;align-items:center;justify-content:space-between;gap:4px;min-height:20px;margin:2px 0;padding:2px 5px;border-radius:4px;background:linear-gradient(to right,var(--fill) var(--score),#191b20 var(--score));font-size:12px;line-height:1.32;color:#e5eaef}
    #parallax .px-bar span{min-width:0;overflow-wrap:anywhere}
    #parallax .px-bar b{font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:550;color:var(--accent)}
    #parallax .more{margin-top:4px;color:var(--accent)}
    @container (max-width:315px){#parallax .px-bar{font-size:11.5px;padding-inline:3px}#parallax .px-scores{gap:5px}}
    @container (max-width:264px){#parallax .px-scores{grid-template-columns:minmax(0,1fr)}}
  `;
  // Open or closed is the user's choice, kept from image to image. Nothing else opens the panel.
  let pxOpen = !!GM_getValue('parallax.open', false);
  function drawPanel(note, job) {
    pxPanel.hidden = !pxOpen;
    pxButton.setAttribute('aria-pressed', String(pxOpen));
    if (!pxOpen) return false;
    if (!pxPanel.firstChild) {
      pxPanel.scrollTop = 0;
      const title = add(pxPanel, 'div', 'px-top');
      add(title, 'b', '', 'Parallax');
      if (job) action(title, '↻', 'Refresh Parallax lookup', () => startParallax(job, false, true));
      action(title, '×', 'Hide Parallax tags', () => {
        openPanel(false);
        viewer.focus();
      });
      add(pxPanel, 'div', 'px-note');
      add(pxPanel, 'div', 'px-scores');
    }
    pxPanel.querySelector('.px-note').textContent = note;
    return true;
  }
  function openPanel(open) {
    if (pxOpen !== open) GM_setValue('parallax.open', open);
    pxOpen = open;
    if (pxActive) drawParallax(pxActive);
    else if (current) drawPanel(pxSource(current).why);
  }
  function drawParallax(job) {
    if (job !== pxActive) return;
    const ready = pxModels.some(([key]) => job.models?.[key]?.status === 'ready');
    pxButton.textContent = job.status.startsWith('Failed')
      ? 'P · Failed'
      : job.missing
        ? 'P · Analyze'
        : ready
          ? 'P · Tags'
          : job.error
            ? 'P · Retry'
            : job.status === 'Reading original…'
              ? 'P · Hashing…'
              : 'P · ' + job.status;
    pxButton.title = job.missing
      ? 'Send original to Parallax for tagging (P)'
      : job.status === 'Offline'
        ? 'Parallax is not answering. Quickview tries again by itself. Press P to try now.'
        : job.status;
    const note =
      job.error ||
      (job.status === 'Ready'
        ? 'Original · score ≥ 0.35'
        : job.missing
          ? 'No tags yet · P to analyze'
          : job.status);
    if (!drawPanel(note, job)) return;
    const scores = pxPanel.querySelector('.px-scores');
    const signature = JSON.stringify(job.models || {});
    if (job.lastDraw === signature && scores.childElementCount) return;
    job.lastDraw = signature;
    scores.replaceChildren();
    for (const [id, label] of pxModels) {
      const m = job.models?.[id];
      if (!m) continue;
      const block = add(scores, 'div', 'px-model' + (label === 'WD' ? ' wd' : ''));
      const heading = add(block, 'div', 'px-title', label);
      if (m.status !== 'ready') {
        add(block, 'div', 'px-note', m.reason || m.status);
        continue;
      }
      const tags = m.tags
        .filter(
          (x) => typeof x?.tag === 'string' && Number.isFinite(x.score) && x.score >= 0 && x.score <= 1,
        )
        .sort((a, b) => b.score - a.score)
        .slice(0, 50);
      if (!tags.length) {
        add(block, 'div', 'px-note', 'No tags above threshold');
        continue;
      }
      copy(heading, label + ' tags', tags.map((x) => x.tag).join(', '));
      expandable(block, tags, 20, ({ tag, score }, container) => {
        const row = add(container || block, 'div', 'px-bar');
        row.style.setProperty('--score', score * 100 + '%');
        const label = add(row, 'span');
        for (const part of tag.split(/(?<=_)/)) {
          if (label.firstChild) add(label, 'wbr');
          label.append(part);
        }
        add(row, 'b', '', score.toFixed(3));
      });
    }
  }
  function pxStatus(job, message) {
    job.status = message;
    drawParallax(job);
  }
  function pxOffline(job) {
    pxStatus(job, 'Offline');
    if (job !== pxActive) return;
    clearTimeout(pxTimer);
    pxTimer = setTimeout(() => startParallax(job), pxRestUntil - Date.now() + 50);
  }
  function startParallax(job, send = false, refresh = false) {
    if (job !== pxActive) return;
    if (send && (job.running || job.status !== 'Ready')) job.requested = true;
    if (job.running) {
      drawParallax(job);
      return;
    }
    clearTimeout(pxTimer);
    if (job.status === 'Ready' && !refresh) {
      drawParallax(job);
      return;
    }
    job.error = null;
    job.missing = false;
    job.running = true;
    pxJobs.set(job.key, job);
    pxStatus(job, 'Checking…');
    pxRun(job, refresh)
      .catch((error) => {
        if (job.cancel.signal.aborted) return;
        if (job.serverError) return pauseServer();
        if (error.unanswered) pxUnanswered();
        if (pxResting() && !job.requested) return pxOffline(job);
        job.error = error.message || 'Parallax failed';
        pxStatus(job, 'Retry');
      })
      .finally(() => {
        job.running = false;
        job.requested = false;
        if (!job.missing || job !== pxActive) job.bytes = null;
        if (pxJobs.get(job.key) === job) pxJobs.delete(job.key);
      });
  }
  function stopParallax(all = false) {
    clearTimeout(pxTimer);
    if (all) {
      for (const job of pxJobs.values()) job.cancel.abort();
      pxJobs.clear();
    }
    if (pxActive && !pxActive.requested) {
      pxActive.cancel.abort();
      pxActive.bytes = null;
      pxJobs.delete(pxActive.key);
    }
    pxActive = null;
    pxPanel.hidden = true;
    pxPanel.replaceChildren();
    pxButton.setAttribute('aria-pressed', 'false');
    pxButton.textContent = 'P · Tags';
    pxButton.title = 'Parallax tags (P)';
  }
  function showParallax(t) {
    stopParallax();
    if (!pxBaseUrl) {
      pxButton.textContent = pxPaused ? 'P · Paused' : 'P · Set up';
      pxButton.title = 'Open Parallax settings';
      return;
    }
    const source = pxSource(t);
    if (source.why) {
      pxButton.title = source.why;
      drawPanel(source.why);
      return;
    }
    const job = (pxActive = pxJobs.get(source.key) || {
      ...source,
      baseUrl: pxBaseUrl,
      cancel: new AbortController(),
      status: 'Checking…',
    });
    drawParallax(job);
    if (job.running) return;
    if (pxResting()) return pxOffline(job);
    pxTimer = setTimeout(() => startParallax(job), pxHashes.has(job.key) ? 0 : 160);
  }
  function parallaxKey(t) {
    if (!pxBaseUrl) {
      openSettings('server');
      return;
    }
    // The button says "Analyze" when there is something to send. Otherwise it is a switch.
    if (current && pxOpen && !pxActive?.missing) return openPanel(false);
    const { why } = pxSource(t);
    if (why) return flash(why);
    const fromCard = !current;
    if (fromCard) open(t);
    if (!pxActive || current !== t) return;
    openPanel(true);
    const job = pxActive;
    const offline = job.status === 'Offline';
    // While offline, P only tries the lookup again. It does not agree to an upload.
    if (fromCard || job.missing || job.error || offline)
      startParallax(job, !offline && (fromCard || !!job.missing));
  }

  // Leave the native collection chooser in charge of destination and confirmation.
  async function collection(t) {
    if (collectionBusy || !live(t)) return;
    const button =
      t.root.querySelector('button[aria-label="More options" i]') ||
      t.root.querySelector('svg.tabler-icon-dots-vertical')?.closest('button');
    if (!button) return flash('Image menu unavailable. Use Open ↗ for the image page.');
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
  // Civitai's own cards use 800 on sharp displays, so the CDN almost always has it.
  // It usually has to prepare larger sizes on the first request, and enlarges
  // images that were smaller to begin with.
  const readySize = 800;
  // A Map, because an object would list the numbers first.
  const imageSizes = new Map([
    ['auto', 'Auto · best for this window'],
    ['800', '800 px · fastest'],
    ['1200', '1200 px'],
    ['1600', '1600 px'],
    ['original', 'Original file · largest'],
  ]);
  const validSize = (value) => (imageSizes.has(String(value)) ? String(value) : 'auto');
  let imageSize = validSize(GM_getValue('image.size', 'auto'));
  // The most the window can show, in real screen pixels.
  function stagePixels() {
    const closed = viewer.hidden;
    viewer.hidden = false;
    const size = [stage.clientWidth * devicePixelRatio, stage.clientHeight * devicePixelRatio];
    viewer.hidden = closed;
    return size;
  }
  function autoWidth(ratio) {
    const [width, height] = stagePixels();
    const shown = Math.min(width, height * (ratio || 1));
    // Enlarging by a tenth is hard to see. Waiting for the next size is not.
    return [readySize, 1200].find((size) => shown <= size * 1.1) || 1600;
  }
  // The stored file can be 30 MB, so load it only on request.
  const fullImage = (src) =>
    /^image\.civitai\.(com|red)$/.test(new URL(src).hostname)
      ? src.replace(/\/[^/]*\bwidth=\d+[^/]*\//i, '/original=true/')
      : src;
  // The width a CDN address asks for. The stored original beats them all.
  const widthOf = (src) => +/[/,]width=(\d+)(?=[,/])/i.exec(src)?.[1] || Infinity;
  // What to show after the thumbnail, best last.
  function renditions({ src, ratio }) {
    const have = widthOf(src);
    if (have === Infinity) return [];
    const at = (width) => src.replace(/([/,])width=\d+(?=[,/])/i, '$1width=' + width);
    const original = imageSize === 'original';
    const want = original ? 0 : imageSize === 'auto' ? autoWidth(ratio) : +imageSize;
    const list = [];
    if (have < readySize) list.push(at(readySize));
    if (original) list.push(fullImage(src));
    else if (want > Math.max(have, readySize)) list.push(at(want));
    return list;
  }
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
    while (cache.size > 14) {
      const key = cache.keys().next().value,
        old = cache.get(key);
      cache.delete(key);
      if (!old.complete) old.removeAttribute('src');
    }
    return image;
  }

  // Cards play a 450px preview. Ask for the file Civitai's own image page plays:
  // it is served at once, while a new intermediate width can take seconds to encode.
  function fullVideo(src) {
    const url = new URL(src);
    const parts = mediaParts(url);
    if (!parts) return src;
    url.pathname = ['', parts.account, parts.file, 'transcode=true,original=true', parts.name].join('/');
    return url.href;
  }
  // Muted until the user says otherwise, then keep their choice for later videos.
  const sound = { muted: true, volume: 0.5, ...GM_getValue('video.sound', {}) };
  let warmed = null;
  function createVideo(t) {
    const v = document.createElement('video');
    v.controls = v.loop = v.playsInline = true;
    v.preload = 'auto';
    if (/^https:/i.test(t.poster || '')) v.poster = t.poster;
    v.muted = sound.muted;
    v.volume = sound.volume;
    v.src = fullVideo(t.src);
    v.onerror = () => {
      // Fall back to the card's preview before giving up.
      if (v.src !== t.src) {
        v.src = t.src;
        if (current?.id === t.id) playVideo(v);
      } else if (current?.id === t.id) flash('Video unavailable. Use Open ↗ for the image page.');
    };
    return { id: t.id, v };
  }
  function playVideo(v) {
    v.play().catch((error) => {
      // The browser may refuse sound. Play silently without changing the preference.
      if (error.name !== 'NotAllowedError' || v.muted || !v.isConnected) return;
      v.onvolumechange = null;
      v.muted = true;
      v.play().catch(() => {});
      setTimeout(() => (v.onvolumechange = () => saveSound(v)), 100);
    });
  }
  function togglePlay() {
    const v = stage.querySelector('video');
    if (!v || v.error) return flash('Video unavailable. Use Open ↗ for the image page.');
    const paused = v.paused;
    if (paused) playVideo(v);
    else v.pause();
    flash(paused ? '▶ Playing' : '⏸ Paused');
  }
  // A tap on Space plays or pauses. Holding it plays at double speed until it is released,
  // then the video carries on as it was.
  let hold = null;
  function pressVideo() {
    const v = stage.querySelector('video');
    const mine = (hold = { v, rate: v.playbackRate, paused: v.paused, fast: false });
    mine.timer = setTimeout(() => {
      if (hold !== mine || v.error) return;
      mine.fast = true;
      v.playbackRate = 2;
      if (v.paused) playVideo(v);
      flash('⏩ 2× speed');
      clearTimeout(flashTimer);
    }, 300);
  }
  function releaseVideoKey(tap = false) {
    if (!hold) return;
    const { v, rate, paused, fast, timer } = hold;
    hold = null;
    clearTimeout(timer);
    if (fast) {
      v.playbackRate = rate;
      if (paused) v.pause();
      $('output').hidden = true;
    } else if (tap) run('v', current);
  }
  function saveSound(v) {
    if (!v.isConnected || (v.muted === sound.muted && v.volume === sound.volume)) return;
    sound.muted = v.muted;
    sound.volume = v.volume;
    GM_setValue('video.sound', { ...sound });
  }
  // Pausing alone leaves a removed video downloading until garbage collection.
  function releaseVideo(v) {
    if (!v) return;
    v.onerror = v.onvolumechange = null;
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
  function warmVideo(t) {
    if (warmed?.id === t?.id) return;
    releaseVideo(warmed?.v);
    warmed = t ? createVideo(t) : null;
  }

  // A viewer session has a two-way path. Keep URLs and offsets, never old
  // card DOM trees. Virtualized feeds may recycle every card behind us.
  let trail = [],
    cursor = -1;
  const trailIds = new Set();
  function resetTrail() {
    trail = [];
    trailIds.clear();
    cursor = -1;
  }
  function addStop(t, dir = 1) {
    const { id, src, ratio, video, poster, href } = t;
    const entry = { id, src, ratio, video, poster, href, position: positionOf(t), scroll: origin.el.scrollTop };
    if (dir < 0) trail.unshift(entry);
    else trail.push(entry);
    cursor = dir < 0 ? 0 : trail.length - 1;
    trailIds.add(id);
    render(t);
  }
  function trailIndex(dir, start = cursor) {
    for (let i = start + dir; i >= 0 && i < trail.length; i += dir) {
      if (!hidden.has(trail[i].id)) return i;
    }
    return -1;
  }
  function bindCard(t) {
    reactionWatch.disconnect();
    if (live(t))
      reactionWatch.observe(t.root, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class', 'aria-pressed', 'data-variant', 'disabled'],
      });
    syncButtons();
  }
  function replay(index) {
    const entry = trail[index],
      group = current.group;
    cursor = index;
    const found = listing(group).find((t) => t.id === entry.id);
    const card = found && item(found.link);
    render(card?.id === entry.id ? card : { ...entry, group, link: null, root: null });
    const post = posts.get(entry.id);
    if (card || (post && postCard(post, group))) return follow();
    origin.el.scrollTo({ top: entry.scroll, behavior: 'instant' });
    queueMarks();
  }
  // Turn the card to the image on screen, then read the rest of its post.
  let shownPost = null;
  function settle(t) {
    const post = posts.get(t.id);
    const left = shownPost;
    shownPost = post || null;
    // Leave the grid as it was, but keep the last image on its card when the viewer closes.
    if (left && left !== post)
      onCard(left.root, async () => {
        const root = shownPost !== left && postCard(left, t.group);
        if (root) await turnTo(root, left.start);
      });
    const root = (post && postCard(post, t.group)) || t.root;
    if (!root || (!post && !dotsOf(root).length)) return;
    onCard(root, async () => {
      if (current !== t) return;
      if (await showOnCard(t)) bindCard(t);
      if (posts.get(t.id) && !posts.get(t.id).loading) return;
      await painted();
      if (current !== t || !(shownPost = (await readPost(t)) || null) || current !== t) return;
      bindCard(t);
      trail[cursor].position = positionOf(t);
      if (!searching) showPosition();
      warmNeighbors(t);
    });
  }
  // Scrolling the page behind the viewer makes Civitai mount new cards. Paint the
  // image first, then let the page catch up a few times a second at most.
  let followTimer;
  function follow() {
    followTimer ||= setTimeout(() => {
      followTimer = 0;
      if (!live(current)) return;
      center(current);
      trail[cursor].scroll = origin.el.scrollTop;
    }, 240);
  }
  // Keep the next few images ready, and one behind.
  function warmNeighbors(t) {
    if (current !== t || navigator.connection?.saveData) return;
    const list = listing(t.group);
    const after = (x, dir) => {
      const post = posts.get(x.id);
      return (post && restOfPost(post, dir, x.id)[0]) || neighbor(list, placeOf(list, x.id), dir);
    };
    const ahead = [];
    for (let at = cursor, last = t; ahead.length < 4 && last; ) {
      if (at >= 0) at = trailIndex(1, at);
      last = at >= 0 ? trail[at] : after(last, 1);
      if (last) ahead.push(last);
    }
    const back = trail[trailIndex(-1)] || after(t, -1);
    const [next, ...rest] = ahead;
    // The ready-made size first for all of them, then the final size for the nearest.
    const queue = [next, back, ...rest].filter(Boolean);
    for (const card of queue) {
      if (!card.video) {
        const [first] = renditions(card);
        if (first && first !== fullImage(card.src)) prime(first);
      } else if (/^https:/i.test(card.poster || '')) prime(card.poster);
    }
    for (const card of ahead.slice(0, imageSize === 'original' ? 1 : 3))
      if (!card.video)
        whenSized(card, () => {
          if (current !== t) return;
          for (const src of renditions(card).slice(-1)) prime(src);
          // Decode ahead too, so the next step only has to paint.
          if (card === next)
            for (const src of renditions(card))
              prime(src)
                .decode()
                .catch(() => {});
        });
    // One video at a time. They are far larger than images.
    warmVideo(next?.video ? next : null);
  }
  // An image that has not been drawn yet has no known shape, and Auto needs one.
  function whenSized(t, fn) {
    const [src] = renditions(t);
    if (t.ratio || !src) return fn();
    const image = prime(src);
    image
      .decode()
      .then(() => {
        t.ratio = image.naturalWidth / image.naturalHeight || 1;
        fn();
      })
      .catch(() => {});
  }
  // Width of the image on screen, so a late small one cannot replace a larger one.
  let shownWidth = 0;
  function mountImage(image, t) {
    image.alt = 'Image ' + t.id;
    image.className = 'zoom';
    image.onclick = () => {
      if (stage.classList.toggle('expanded') && fullImage(t.src) !== image.src)
        showWhenReady(fullImage(t.src), t, true);
    };
    return image;
  }
  function showWhenReady(src, t, zoom = false) {
    if (widthOf(src) <= shownWidth) return;
    const image = prime(src, 'high');
    image
      .decode()
      .then(() => {
        const shown = stage.querySelector('img');
        if (current !== t || !shown || widthOf(src) <= shownWidth || !image.naturalWidth) return;
        if (zoom && !stage.classList.contains('expanded')) return;
        shownWidth = widthOf(src);
        if (shown !== image) shown.replaceWith(mountImage(image, t));
      })
      .catch(() => {
        /* Keep the image already on screen. */
      });
  }

  let lastRender = 0;
  function render(t) {
    releaseVideoKey();
    current = t;
    resetPromptButton();
    $('output').hidden = true;
    const [lastGrid, lastOpen] = times(t.id);
    seenLine.textContent = 'Seen in gallery  ' + when(lastGrid);
    openedLine.textContent = 'Last opened  ' + when(lastOpen);
    record(t.id, 1);
    clearTimeout(previewTimer);
    stage.className = '';
    releaseVideo(stage.querySelector('video'));
    stage.replaceChildren();
    showPosition();
    $('#id').textContent = '#' + t.id;
    $('#mediaHint').textContent = t.video ? 'Space Play · Hold 2×' : 'Space Next';
    let media;
    if (t.video) {
      if (warmed?.id !== t.id) warmVideo(t);
      media = warmed.v;
      warmed = null;
      media.muted = sound.muted;
      media.volume = sound.volume;
      media.onvolumechange = () => saveSound(media);
    } else {
      // Start with the best image already loaded and improve on it from there.
      const known = !t.ratio && cache.get(renditions(t)[0]);
      if (known?.naturalWidth) t.ratio = known.naturalWidth / known.naturalHeight;
      const list = renditions(t);
      const best = list.findLast((src) => cache.get(src)?.complete && cache.get(src).naturalWidth);
      shownWidth = widthOf(best || t.src);
      if (best) media = mountImage(prime(best), t);
      else {
        media = mountImage(document.createElement('img'), t);
        media.onerror = () => {
          if (current === t) flash('Preview unavailable. Use Open ↗ for the image page.');
        };
        media.src = t.src;
      }
      if (list.length) showWhenReady(list[0], t);
      whenSized(t, () => {
        if (current === t) for (const src of renditions(t)) showWhenReady(src, t);
      });
    }
    stage.append(media);
    if (t.video) playVideo(media);
    bindCard(t);
    settle(t);
    generation(t, false, true);
    showParallax(t);
    // Preload at once at a normal pace. Hold off only while a key is held down.
    const now = performance.now();
    previewTimer = setTimeout(() => warmNeighbors(t), now - lastRender < 130 ? 90 : 0);
    lastRender = now;
  }
  function open(t) {
    if (!live(t)) return;
    stamp++;
    lastURL = location.href;
    const el = scrollParent(t.root);
    const { id, root } = t;
    origin = { el, top: el.scrollTop, left: el.scrollLeft, focus: document.activeElement, id, root };
    pauseGrid();
    viewer.hidden = false;
    viewer.focus({ preventScroll: true });
    resetTrail();
    addStop(t);
  }
  function close(restore = true) {
    if (!current) return;
    stamp++;
    releaseVideoKey();
    resetPromptButton();
    const last = current,
      post = posts.get(last.id),
      root = live(last) ? last.root : post && postCard(post, last.group),
      scroll = trail[cursor].scroll;
    current = null;
    shownPost = null;
    posts.clear();
    resetTrail();
    stopParallax();
    clearTimeout(previewTimer);
    clearTimeout(followTimer);
    followTimer = 0;
    infoVersion++;
    flushViews();
    reactionWatch.disconnect();
    viewer.hidden = true;
    info.hidden = true;
    info.replaceChildren();
    releaseVideo(stage.querySelector('video'));
    warmVideo(null);
    stage.replaceChildren();
    $('output').hidden = true;
    cache.clear();
    if (restore && origin.el.isConnected) leaveAt(origin, last, root, scroll, post?.ids || new Set([last.id]));
    origin = null;
    resumeGrid();
  }
  // Leave the page at the last image viewed. Don't move it at all if that image was in
  // view when the viewer opened.
  let returning = 0;
  function leaveAt(from, last, root, scroll, ids) {
    const { el } = from;
    const opened = last.id === from.id || (root && root === from.root);
    const box = root && boxOf(root);
    const top = box && offsetIn(box, el) + el.scrollTop - from.top;
    if (opened || (box && top >= 0 && top + box.height <= el.clientHeight)) {
      el.scrollTo({ top: from.top, left: from.left, behavior: 'instant' });
      if (from.focus?.isConnected) from.focus.focus?.({ preventScroll: true });
      if (!opened) glow(root);
      return;
    }
    if (root) {
      centerCard(root, el);
      glow(root);
      return;
    }
    // The feed dropped this card. Go back to where it was, and it returns in a moment.
    el.scrollTo({ top: scroll, left: from.left, behavior: 'instant' });
    const token = (returning = stamp);
    let tries = 30;
    const wait = () => {
      if (token !== stamp || current || !tries--) return;
      const scope = last.group.isConnected ? last.group : document;
      const link = [...scope.querySelectorAll(LINK)].find((a) => ids.has(imageId(a)) && cardFor(a));
      if (!link) return setTimeout(wait, 30);
      returning = 0;
      centerCard(cardFor(link), el);
      glow(cardFor(link));
    };
    wait();
  }
  // Point out the card for a moment, so it is easy to find in the grid.
  function glow(root) {
    const line = { outline: '3px solid #8ae3d0', outlineOffset: '-3px' };
    root.animate?.([line, { ...line, offset: 0.5 }, { ...line, outlineColor: '#8ae3d000' }], 1800);
  }
  // Follow the site's mounted cards, including masonry columns recycled during scrolling.
  function center(t) {
    if (live(t)) centerCard(t.root, origin?.el || scrollParent(t.root));
  }
  const offsetIn = (box, el) =>
    box.top - (el === document.scrollingElement ? 0 : el.getBoundingClientRect().top);
  function centerCard(root, el) {
    const box = boxOf(root);
    const offset = offsetIn(box, el) + box.height / 2;
    if (offset < el.clientHeight * 0.24 || offset > el.clientHeight * 0.76)
      el.scrollBy({ top: offset - el.clientHeight / 2, behavior: 'instant' });
  }
  function showPosition() {
    const position = trail[cursor].position;
    $('#position').classList.remove('seeking');
    $('#position').setAttribute('aria-live', 'polite');
    $('#position').textContent = 'Image ' + position;
    $('#position').title = position.startsWith('≥')
      ? 'Minimum gallery position. Some earlier cards were never loaded in this tab.'
      : 'Position in this gallery, including images skipped by Quickview';
  }
  // Count up on screen while a search runs, so a long skip never looks frozen.
  function showSeeking(position, waiting) {
    flash(
      '⏩ ' +
        (waiting ? 'Waiting for more images' : 'Fast-forwarding past skipped images') +
        ' · image ' +
        position +
        ' · Esc to stop',
    );
    const out = $('output');
    out.classList.add('seeking');
    // Many updates a second would flood a screen reader.
    out.setAttribute('aria-live', 'off');
    if (!current) return;
    const badge = $('#position');
    badge.setAttribute('aria-live', 'off');
    badge.classList.add('seeking');
    badge.textContent = '⏩ Image ' + position;
  }
  const rankOf = (t) => galleryPositions.get(t.group)?.ranks.get(t.id);

  // A search through skipped images. Give up only when the feed stops producing
  // new cards, or after a bounded distance. The next press picks up from there.
  const searchIdle = 26,
    searchSteps = 250;
  let searching = null,
    resumeSearch = null;
  async function move(dir, from = current) {
    if (!from) return;
    const token = ++stamp;
    if (current) {
      const index = trailIndex(dir);
      if (index >= 0) {
        replay(index);
        return;
      }
    }
    let last = from;
    // Move the search anchor through skipped cards so a whole screen of
    // excluded thumbnails can scroll out and make room for new results.
    const visited = new Set([from.id]);
    const viewing = !!current;
    const scroller = origin?.el || scrollParent(from.root);
    const before = scroller.scrollTop;
    const filtersActive = dir > 0 && (skip.opened || skip.gallery || skip.reacted);
    const filters = JSON.stringify(skip);
    const saved = resumeSearch;
    resumeSearch = null;
    if (
      filtersActive &&
      saved?.id === from.id &&
      saved.group === from.group &&
      saved.url === location.href &&
      saved.filters === filters
    ) {
      last = saved.last;
      scroller.scrollTo({ top: saved.scroll, behavior: 'instant' });
    }
    const search = (searching = { from, dir, token });
    let steps = 0,
      anchored = false;
    try {
      if (posts.has(from.id) || dotsOf(from.root).length) {
        const next = await nextInPost(from, dir, token, from.id);
        if (next && token === stamp) {
          const t = { ...next };
          if (current) addStop(t, dir);
          else if ((await onCard(from.root, () => showOnCard(t))) && token === stamp) open(t);
          return;
        }
      }
      for (let idle = 0; idle < searchIdle && steps < searchSteps && token === stamp; idle++) {
        const list = listing(last.group);
        const idx = placeOf(list, last.id);
        if (idx >= 0) {
          last = list[idx];
          anchored = true;
        }
        const next = await pick(list, idx, dir, token);
        if (token !== stamp) break;
        if (next) {
          if (current) {
            // Scroll now only if this step ran short of mounted cards.
            if (idle || steps) center(next);
            addStop(next, dir);
            follow();
          } else {
            open(next);
            center(next);
            origin.top = trail[cursor].scroll = scroller.scrollTop;
          }
          const skipped = rankOf(next) - rankOf(from) - 1;
          if (steps && skipped > 0)
            flash('⏩ Skipped ' + skipped.toLocaleString() + (skipped === 1 ? ' image' : ' images'));
          return;
        }
        // Cards remain ahead, but every one is skipped, hidden behind a blur or already visited.
        if (dir > 0 && idx >= 0 && list[idx + 1]) {
          const edge = list.at(-1);
          if (!visited.has(edge.id)) {
            steps++;
            showSeeking(positionOf(edge));
            visited.add(edge.id);
            last = edge;
            center(last);
            idle = -1;
            await sleep(110);
            continue;
          }
        }
        if (idle === 0) center(last);
        if (idle === 4 && dir > 0 && last.root?.closest('[data-masonry-item]')) {
          const el = origin?.el || scrollParent(last.root);
          el.scrollBy({ top: Math.min(260, el.clientHeight * 0.3), behavior: 'instant' });
        }
        // Front page blocks can hold models or articles for several screens.
        if (dir > 0 && frontPage() && idle > 4 && idle % 3 === 1) {
          scroller.scrollBy({ top: scroller.clientHeight * 0.8, behavior: 'instant' });
          if (!steps) showSeeking(positionOf(last), true);
        }
        if (idle === 6 && steps) showSeeking(positionOf(last), true);
        await sleep(60);
      }
      const stopped = token !== stamp;
      // Another command may already have moved, closed or replaced the viewer.
      if (stopped && !(viewing && current === from)) return;
      if (filtersActive || steps || frontPage()) {
        if (filtersActive && anchored && last.id !== from.id)
          resumeSearch = {
            id: from.id,
            group: from.group,
            url: location.href,
            filters,
            last,
            scroll: scroller.scrollTop,
          };
        scroller.scrollTo({ top: before, behavior: 'instant' });
      }
      if (stopped) return;
      flash(
        steps >= searchSteps
          ? 'Everything up to image ' + positionOf(last) + ' is skipped. Press → to keep looking.'
          : filtersActive
            ? 'No matching image loaded in that direction'
            : dir > 0
              ? 'No next image loaded'
              : 'No previous image loaded',
      );
    } finally {
      if (searching === search) {
        searching = null;
        if (viewing && current) showPosition();
        // Only replace our own progress line, never another command's message.
        const out = $('output');
        if (!out.hidden && out.classList.contains('seeking'))
          flash(viewing ? 'Stopped · Press → to continue from there' : 'Stopped');
      }
    }
  }

  function toggle(set, key, id) {
    // Apply the change the user saw on screen to the latest saved list, so
    // writing this tab's copy cannot discard marks made in another one.
    const remove = set.has(id);
    reloadSet(set, key);
    if (remove) set.delete(id);
    else set.add(id);
    GM_setValue(key, [...set]);
    refreshMarks();
    syncButtons();
  }
  // Name in the exported file, storage key, this tab's copy, label.
  const lists = [
    ['favorites', 'stars', stars, 'Local favorites'],
    ['dislikes', 'dislikes', dislikes, 'Local dislikes'],
    ['hidden', 'hidden', hidden, 'Hidden images'],
  ];
  function exportLists() {
    const data = { app: 'civitai-quickview', format: 1, exported: new Date().toISOString() };
    for (const [name, key, set] of lists) {
      reloadSet(set, key);
      data[name] = [...set];
    }
    const day = new Date();
    const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()];
    saveFile(
      'quickview-lists-' + date.map((n) => String(n).padStart(2, '0')).join('-') + '.json',
      'application/json',
      JSON.stringify(data, null, 1),
    );
  }
  // Import only adds. Check the whole file before changing any list.
  function importLists(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      // Reported below, like any other file that is not ours.
    }
    if (
      data?.app !== 'civitai-quickview' ||
      !Number.isInteger(data.format) ||
      !lists.every(([name]) => data.format > 1 || Array.isArray(data[name]))
    )
      throw new Error('This is not a Quickview lists file. Nothing was changed.');
    if (data.format > 1)
      throw new Error('This file is from a newer Quickview. Update this one first. Nothing was changed.');
    let invalid = 0;
    const added = lists.map(([name, key, set]) => {
      const ids = data[name].map(String);
      const valid = ids.filter((id) => /^[1-9]\d{0,14}$/.test(id));
      invalid += ids.length - valid.length;
      reloadSet(set, key);
      const before = set.size;
      for (const id of valid) set.add(id);
      if (set.size > before) GM_setValue(key, [...set]);
      return set.size - before;
    });
    refreshMarks();
    syncButtons();
    return { added, invalid };
  }
  const queuedKeys = new Set();
  async function leaveHidden(t, list, i) {
    const token = stamp;
    const forward = trailIndex(1),
      back = trailIndex(-1);
    if (forward >= 0) return replay(forward);
    const find = async (dir) => {
      const near = posts.has(t.id) && (await nextInPost(t, dir, token, t.id));
      return near ? { ...near } : token === stamp && pick(list, i, dir, token);
    };
    const next = await find(1);
    if (token !== stamp) return;
    if (next) {
      addStop(next);
      return follow();
    }
    if (back >= 0) return replay(back);
    const previous = await find(-1);
    if (token !== stamp) return;
    if (!previous) return close();
    addStop(previous, -1);
    follow();
  }
  function run(k, t) {
    if (!t) return;
    // Repeated or impatient presses must not restart a search under way.
    const step = ['arrowright', 'arrowdown', 'j'].includes(k) || (k === ' ' && current)
      ? 1
      : ['arrowleft', 'arrowup', 'k'].includes(k)
        ? -1
        : 0;
    if (step && searching?.dir === step && searching.token === stamp && (!current || searching.from === current)) return;
    stamp++;
    if (k === 'escape') {
      close();
      return;
    }
    if (k === 'settings' || k === ',') return openSettings();
    if (k === 'prompt') return copyPrompt(t);
    if (k === 'v') return togglePlay();
    if (k === 'page') {
      window.open(t.href, '_blank', 'noopener,noreferrer');
      return;
    }
    // Another image of this post may be on its card. Turn to the right one first.
    if (/^[0-4c]$/.test(k) && posts.has(t.id)) {
      const key = t.id + k;
      if (queuedKeys.has(key)) return;
      queuedKeys.add(key);
      onCard(posts.get(t.id).root, async () => {
        if (!(await showOnCard(t))) flash('Card no longer loaded. Close and reopen it.');
        else if (k === '0') await clearReactions(t);
        else if (k === 'c') collection(t);
        else await react(t, k - 1);
      }).finally(() => queuedKeys.delete(key));
      return;
    }
    if (k === '0') {
      clearReactions(t);
      return;
    }
    if (k === '5') {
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
      const list = current ? listing(t.group) : [];
      toggle(hidden, 'hidden', t.id);
      if (current && hidden.has(t.id)) leaveHidden(t, list, placeOf(list, t.id));
      flash((hidden.has(t.id) ? 'Hidden locally' : 'Restored') + '  ·  #' + t.id);
      return;
    }
    if (step) {
      move(step, t);
      return;
    }
    if (!live(t) && (current !== t || !['p', 'i', 'enter'].includes(k)))
      return flash('Card no longer loaded. Close and reopen it.');
    if (k === 'p') return parallaxKey(t);
    if (k === 'c') {
      collection(t);
      return;
    }
    if (/^[1-4]$/.test(k)) {
      react(t, Number(k) - 1);
      return;
    }
    if (!current) open(t);
    if (k === 'i' || k === 'enter') {
      info.hidden = k === 'i' && !info.hidden;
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

  // Version comparison. Only decorate the native buttons, retaining their
  // handlers, active styling, availability indicators and download menus.
  css.textContent += `
    [data-cq-versions]{flex:1 1 auto!important;min-width:0!important;max-width:100%!important;height:auto!important;max-height:none!important;mask-image:none!important}
    [data-cq-versions] .mantine-ScrollArea-viewport,
    [data-cq-versions] .mantine-ScrollArea-viewport>div{display:block!important;width:100%!important;min-width:0!important;max-height:none!important;height:auto!important;overflow:visible!important;mask-image:none!important}
    [data-cq-versions] .mantine-ScrollArea-scrollbar,[data-cq-versions] [class*="_leftArrow"],[data-cq-versions] [class*="_rightArrow"]{display:none!important}
    [data-cq-version-list]{display:flex!important;flex-wrap:wrap!important;gap:5px!important;width:100%!important;align-items:stretch!important}
    [data-cq-version-list]>div{min-width:0!important;max-width:100%!important}
    [data-cq-version-list][data-cq-sorted]>div{order:var(--cq-position,99999)!important}
    [data-cq-version-label]{display:flex!important;flex-direction:column!important;justify-content:center!important;align-items:flex-start!important;gap:2px!important;height:auto!important;min-height:43px!important;max-width:100%!important;padding:5px 9px!important}
    [data-cq-version-label]>span{white-space:normal!important;overflow-wrap:anywhere;text-align:left;line-height:1.2!important}
    [data-cq-version-label]::after{content:attr(data-cq-version-label);font:500 11.5px/1.2 "Arial Narrow","Roboto Condensed",system-ui,sans-serif;letter-spacing:-.025em;font-variant-numeric:tabular-nums;white-space:nowrap;opacity:.83}
    [data-cq-tools]{display:flex;gap:12px;align-items:center;margin:0 0 7px;font:500 12px/1.35 system-ui,sans-serif}
    [data-cq-tools]>span{opacity:.75}
    [data-cq-tools] button{background:transparent;padding:1px 0;border:0;color:var(--mantine-color-blue-text,#66baff);cursor:pointer;font:inherit}
    [data-cq-tools] button:hover{text-decoration:underline}
    [data-cq-daily]{max-width:calc(100% - 70px)!important;min-width:0;display:flex!important;flex-wrap:wrap!important;justify-content:flex-end!important;row-gap:2px!important}
    [data-cq-daily]::after{content:attr(data-cq-daily);display:block;flex:1 0 100%;text-align:right;color:var(--mantine-color-blue-text,#73c1ff);font:600 12px/1.35 system-ui,sans-serif;font-variant-numeric:tabular-nums}
  `;
  const modelId = () => numericId(/^\/models\/(\d+)(?:\/|$)/.exec(location.pathname)?.[1]);
  const versionName = (s) =>
    String(s ?? '')
      .trim()
      .replace(/\s+/g, ' ');
  const dailyFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  let modelState, modelTimer;
  function modelRows(data, id) {
    if (+data?.id !== id || !Array.isArray(data.modelVersions)) return [];
    return data.modelVersions
      .filter((v) => numericId(v?.id) && v.name && (!v.modelId || +v.modelId === id))
      .map((v) => {
        const count = v.hiddenMetrics?.downloads
          ? null
          : (v.rank?.downloadCountAllTime ?? v.stats?.downloadCount);
        return {
          id: +v.id,
          name: versionName(v.name),
          published: Date.parse(v.publishedAt),
          downloads: Number.isSafeInteger(count) && count >= 0 ? count : null,
        };
      });
  }
  function modelPayload(raw, id) {
    if (!raw) return [];
    try {
      const props = JSON.parse(raw).props.pageProps;
      if (props.id && +props.id !== id) return [];
      for (const { queryKey: key, state } of pageQueries(props)) {
        const method = Array.isArray(key?.[0]) ? key[0].join('.') : key?.[0];
        if (method === 'model.getById' && +key[1]?.input?.id === id) return modelRows(state?.data, id);
      }
    } catch {
      /* A deferred page may not include a query cache. */
    }
    return [];
  }
  async function getVersions(id, signal) {
    let rows = modelPayload(document.getElementById('__NEXT_DATA__')?.textContent, id);
    if (rows.length) return rows;
    // After a client-side navigation Next's original script still describes
    // the previous page. Read the new model once, never once per version.
    try {
      const html = await (await request(location.pathname, signal)).text();
      const raw = html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
      rows = modelPayload(raw, id);
    } catch (error) {
      if (error.status || signal.aborted) return [];
    }
    if (rows.length || signal.aborted) return rows;
    return modelRows(await query('model.getById', { id, excludeTrainingData: true }, signal), id);
  }
  function versionMetrics(row, now) {
    const days = (now - row.published) / 86400000;
    if (!Number.isFinite(days) || days < 0) return { label: 'Age unknown · —/day', rate: null };
    const age = days >= 1 ? Math.floor(days) + 'd' : days >= 1 / 24 ? Math.floor(days * 24) + 'h' : '<1h';
    const date = new Date(row.published).toLocaleString();
    if (row.downloads === null)
      return {
        label: age + ' · —/day',
        rate: null,
        title: 'Published ' + date + ' · Downloads unavailable',
      };
    const rate = row.downloads / Math.max(1, days);
    const value = rate > 0 && rate < 0.05 ? '<0.1' : dailyFormat.format(rate);
    const firstDay = days < 1;
    return {
      rate,
      label: age + ' · ↓ ' + value + '/day' + (firstDay ? '*' : ''),
      stats: value + ' downloads/day' + (firstDay ? ' · first day' : ''),
      title:
        'Published ' +
        date +
        ' · ' +
        row.downloads.toLocaleString('en-US') +
        ' downloads · ' +
        (firstDay ? '* First 24 hours, total so far' : value + ' downloads/day since publication'),
    };
  }
  const versionObserver = new MutationObserver(() => queueVersions());
  function clearVersions() {
    versionObserver.disconnect();
    modelState?.controller.abort();
    modelState?.tools?.remove();
    for (const el of document.querySelectorAll('[data-cq-version-label]')) {
      if (el.title === el.dataset.cqVersionTitle) el.removeAttribute('title');
      delete el.dataset.cqVersionTitle;
      delete el.dataset.cqVersionLabel;
      el.parentElement?.style.removeProperty('--cq-position');
    }
    for (const el of document.querySelectorAll(
      '[data-cq-versions],[data-cq-version-list],[data-cq-daily]',
    )) {
      delete el.dataset.cqVersions;
      delete el.dataset.cqVersionList;
      delete el.dataset.cqSorted;
      delete el.dataset.cqDaily;
    }
    modelState = null;
  }
  function versionList(scope, rows) {
    for (const vp of scope.querySelectorAll('.mantine-ScrollArea-viewport')) {
      const explicit = vp.querySelector('[aria-label^="Scroll versions " i]');
      for (const list of vp.querySelectorAll(':scope > div > div')) {
        const entries = [];
        for (const group of list.children) {
          const button = group.querySelector(':scope > button');
          if (button) entries.push({ group, button, name: versionName(button.textContent) });
        }
        if (entries.length && (explicit || entries.some((e) => rows.some((v) => v.name === e.name))))
          return { vp, list, entries };
      }
    }
  }
  function renderVersions(state) {
    const { id, rows } = state;
    if (state !== modelState || modelId() !== id) return;
    const scope =
      document.querySelector('[data-tour="model:start"]') || document.querySelector('main') || document;
    const bar = versionList(scope, rows);
    const now = Date.now();
    const values = rows.map((v) => ({ ...v, ...versionMetrics(v, now) }));
    const order = values.filter((v) => v.rate != null).sort((a, b) => b.rate - a.rate);
    const ranks = new Map(order.map((v, i) => [v.id, i]));
    let active;
    if (bar) {
      const { vp, list, entries } = bar;
      const root = vp.closest('.mantine-ScrollArea-root') || vp;
      if (state.list !== list) {
        versionObserver.disconnect();
        state.tools?.remove();
        state.tools = null;
        state.list = list;
        root.dataset.cqVersions = '';
        list.dataset.cqVersionList = '';
        vp.scrollLeft = 0;
        versionObserver.observe(list, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['class', 'aria-selected', 'aria-pressed', 'data-active'],
        });
      }
      const aligned =
        entries.length === values.length && entries.every((e, i) => e.name === values[i].name);
      for (const [i, { button, group, name }] of entries.entries()) {
        const matches = aligned ? [values[i]] : values.filter((v) => v.name === name);
        const version = matches.length === 1 ? matches[0] : null;
        if (button.title === button.dataset.cqVersionTitle) button.removeAttribute('title');
        delete button.dataset.cqVersionTitle;
        if (!version) {
          delete button.dataset.cqVersionLabel;
          group.style.removeProperty('--cq-position');
          continue;
        }
        button.dataset.cqVersionLabel = version.label;
        if (version.title && !button.title) {
          button.title = version.title;
          button.dataset.cqVersionTitle = version.title;
        }
        group.style.setProperty('--cq-position', String(ranks.get(version.id) ?? 99999));
        if (
          button.matches(
            '[class*="_filledBlue"],[aria-selected="true"],[aria-pressed="true"],[data-active="true"]',
          )
        )
          active = version;
      }
      if (
        entries.filter((e) => e.button.hasAttribute('data-cq-version-label')).length > 1 &&
        order.length > 1
      ) {
        if (!state.tools?.isConnected) {
          const tools = document.createElement('div');
          tools.dataset.cqTools = '';
          add(tools, 'span');
          const toggle = add(tools, 'button');
          toggle.type = 'button';
          toggle.title = 'Lifetime average since publication. First-day counts use one day.';
          toggle.onclick = () => {
            state.sorted = !state.sorted;
            renderVersions(state);
          };
          list.before(tools);
          state.tools = tools;
        }
        state.tools.firstChild.textContent = entries.length + ' versions';
        state.tools.lastChild.textContent = state.sorted
          ? 'Restore Civitai order'
          : 'Sort by downloads/day ↓';
        list.toggleAttribute('data-cq-sorted', state.sorted);
      } else if (state.tools) {
        state.tools.remove();
        state.tools = null;
        list.removeAttribute('data-cq-sorted');
      }
    }
    const linkedId = numericId(new URL(location.href).searchParams.get('modelVersionId'));
    active ??= values.find((v) => v.id === linkedId);
    for (const row of scope.querySelectorAll('[class*="_detailRow"]')) {
      if (row.firstElementChild?.textContent.trim() !== 'Stats') continue;
      const group = row.querySelector('svg.tabler-icon-download')?.parentElement?.parentElement;
      if (!group || group === row) continue;
      const review = row.parentElement?.querySelector('a[href*="/reviews?"][href*="modelVersionId="]');
      const reviewed = review && numericId(new URL(review.href).searchParams.get('modelVersionId'));
      const selected =
        active ?? values.find((v) => v.id === reviewed) ?? (values.length === 1 ? values[0] : null);
      if (selected?.stats) group.dataset.cqDaily = selected.stats;
      else delete group.dataset.cqDaily;
    }
  }
  function updateVersions() {
    const id = modelId();
    if (modelState && modelState.id !== id) clearVersions();
    if (!id) return;
    if (modelState) {
      renderVersions(modelState);
      return;
    }
    if (
      !document.querySelector(
        '[data-tour="model:start"],[aria-label^="Scroll versions " i],[class*="_detailsPanel"]',
      )
    )
      return;
    const state = (modelState = { id, rows: [], controller: new AbortController(), sorted: false });
    renderVersions(state);
    const timeout = setTimeout(() => state.controller.abort(), 15000);
    getVersions(id, state.controller.signal)
      .then((rows) => {
        state.rows = rows;
        renderVersions(state);
      })
      .catch(() => {
        /* Keep the wrapped native list on unavailable models. */
      })
      .finally(() => clearTimeout(timeout));
  }
  function queueVersions() {
    if (modelTimer) return;
    modelTimer = setTimeout(() => {
      modelTimer = 0;
      updateVersions();
    }, 75);
  }
  const versionTargets =
    '[data-tour="model:start"],.mantine-ScrollArea-viewport,[class*="_detailRow"],[class*="_detailsPanel"],.tabler-icon-download';
  const modelWatch = new MutationObserver((records) => {
    if (modelTimer || !location.pathname.startsWith('/models/')) return;
    if (
      records.some((r) =>
        [...r.addedNodes].some(
          (el) => el.nodeType === 1 && (el.matches(versionTargets) || el.querySelector(versionTargets)),
        ),
      )
    )
      queueVersions();
  });
  modelWatch.observe(document.body, { childList: true, subtree: true });
  queueVersions();

  function route() {
    if (location.href === lastURL) return;
    queueVersions();
    lastURL = location.href;
    stamp++;
    posts.clear();
    if (current) close(false);
    queueMarks();
  }
  window.addEventListener('popstate', route);
  window.addEventListener('pageshow', route);
  window.addEventListener('pagehide', () => {
    close();
    pauseGrid();
    stopParallax(true);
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
  // A search started from a thumbnail scrolls the page, and so does closing the viewer.
  // Give the page back on request.
  window.addEventListener(
    'wheel',
    (e) => {
      if (e.isTrusted && (searching || returning === stamp) && !current) stamp++;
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
        e.target.closest('button,[role=button],input,textarea,video[controls],' + modal)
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
    'p',
    'v',
    ',',
    'i',
  ]);
  let spaceOn = null; // what was showing when Space went down
  window.addEventListener(
    'keyup',
    (e) => {
      if (!e.isTrusted || e.key !== ' ' || !spaceOn) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      spaceOn = null;
      releaseVideoKey(true);
    },
    true,
  );
  // The release is never seen if it happens in another window.
  window.addEventListener('blur', () => {
    spaceOn = null;
    releaseVideoKey();
  });
  // Clicking a video gives it the keyboard, and then it answers Space as well. Keep the keys here.
  stage.addEventListener('focusin', (e) => {
    if (e.target.tagName === 'VIDEO') viewer.focus({ preventScroll: true });
  });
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
        const order = [
          ...ui.querySelectorAll(
            'button:not(:disabled),aside:not([hidden]),aside a[href],#parallax:not([hidden])',
          ),
        ].filter((el) => el.getClientRects().length);
        let i = order.indexOf(ui.activeElement);
        if (i < 0) i = e.shiftKey ? 0 : -1;
        e.preventDefault();
        e.stopImmediatePropagation();
        order[(i + (e.shiftKey ? -1 : 1) + order.length) % order.length].focus();
        return;
      }
      if (e.shiftKey) return;
      const k = e.key.toLowerCase();
      if (k === ',' && !current) return;
      if (k === 'v' && !current?.video) return;
      if (k === 'escape' && searching?.token === stamp) {
        // Stop the search first. A second Esc closes the viewer as usual.
        e.preventDefault();
        e.stopImmediatePropagation();
        stamp++;
        return;
      }
      if (!commands.has(k) || (!current && (k === 'escape' || nativeOverlay()))) return;
      if (
        !current &&
        e.target.matches?.(':focus-visible') &&
        e.target.closest?.('button,select,[role=button],' + modal) &&
        (k === 'enter' || k === ' ' || k.startsWith('arrow'))
      )
        return;
      if (current && ui.activeElement?.matches('button,a[href]') && (k === 'enter' || k === ' ')) return;
      if (!current && !pointer) return;
      const t = current || hovered();
      if (!t || (!current && hidden.has(t.id) && k !== 'h') || ui.querySelector('dialog[open]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (k === ' ') {
        if (!e.repeat) spaceOn = !current ? 'gallery' : current.video ? 'video' : 'image';
        // Holding Space moves through images like →. It stops at a video, and the press
        // that opened the viewer does not count.
        else if (spaceOn !== 'image' || !current || current.video) return;
        if (current?.video) return pressVideo();
      } else if (e.repeat && !['j', 'k', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) return;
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
      if (
        !info.contains(e.target) &&
        !pxPanel.contains(e.target) &&
        !stage.classList.contains('expanded') &&
        !e.ctrlKey
      )
        e.preventDefault();
    },
    { passive: false },
  );
  function library(set, label, key) {
    reloadSet(set, key);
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

  // Violentmonkey can update a command's caption by ID, but the popup
  // doesn't supply a switch widget. Keep both surfaces in sync.
  let settingsRefresh;
  function publishSkip(key) {
    const label = skipLabels[key];
    const state = skip[key] ? 'On' : 'Off';
    const button = $('[data-skip="' + key + '"]');
    button.setAttribute('aria-pressed', String(skip[key]));
    GM_registerMenuCommand('Quickview · ' + state + ' · ' + label, () => toggleSkip(key), {
      id: 'cq-skip-' + key,
      autoClose: false,
      title: skipDescriptions[key],
    });
  }
  function refreshPreferences() {
    const values = GM_getValue('skip', {});
    for (const key of Object.keys(skip)) {
      if (skip[key] !== !!values[key]) {
        skip[key] = !!values[key];
        publishSkip(key);
      }
    }
    imageSize = validSize(GM_getValue('image.size', 'auto'));
    const saved = GM_getValue(pxSetting, '');
    const enabled = saved && GM_getValue('parallax.enabled', true);
    if (saved !== pxSaved || !!enabled !== !!pxBaseUrl) applyParallax(saved, !!enabled, false);
    settingsRefresh?.();
  }
  function viewRecords(clear = -1) {
    let thumbnails = 0,
      opened = 0,
      total = 0;
    if (clear >= 0) {
      resumeSearch = null;
      clearTimeout(flushTimer);
      flushTimer = 0;
      pendingViews.clear();
      buckets.clear();
      const cutoffs = GM_getValue('history.cleared', [0, 0]);
      for (const i of [0, 1]) if (clear === 2 || clear === i) cutoffs[i] = Date.now();
      GM_setValue('history.cleared', cutoffs);
    }
    for (let n = 0; n < bucketCount; n++) {
      const pack = GM_getValue(historyKey(n), {});
      let changed = false;
      for (const [id, pair] of Object.entries(pack)) {
        if (clear >= 0) {
          if (clear !== 1) pair[0] = 0;
          if (clear !== 0) pair[1] = 0;
          if (!pair[0] && !pair[1]) delete pack[id];
          changed = true;
        }
        if (pair[0]) thumbnails++;
        if (pair[1]) opened++;
        if (pair[0] || pair[1]) total++;
      }
      if (changed) GM_setValue(historyKey(n), pack);
    }
    if (clear >= 0 && current) {
      const pair = times(current.id);
      historyLine.textContent =
        'Last in gallery  ' + when(pair[0]) + '   ·   Last opened  ' + when(pair[1]);
    }
    return [thumbnails, opened, total];
  }
  const sliders =
    '<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none" aria-hidden="true"><path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg>';
  function mountSettings() {
    const header = document.querySelector('header');
    if (!header) return;
    const anchors = [...header.querySelectorAll('button[aria-label="More create options" i]')].map(
      (b) => b.parentElement,
    );
    if (!anchors.length) {
      const b = header.querySelector(
        'button[aria-label*="notification" i],button[aria-label="Menu" i],button:has(svg.tabler-icon-bell)',
      );
      if (b) anchors.push(b);
    }
    for (const anchor of anchors) {
      if (!anchor?.parentElement || anchor.parentElement.querySelector(':scope > [data-cq-settings]'))
        continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Quickview settings');
      b.title = 'Quickview settings';
      b.dataset.cqSettings = '';
      b.innerHTML = sliders;
      b.onclick = (e) => {
        if (e.isTrusted) {
          e.preventDefault();
          e.stopPropagation();
          openSettings();
        }
      };
      anchor.after(b);
    }
  }
  css.textContent +=
    'header [data-cq-settings]{display:inline-grid;place-items:center;flex:none;width:32px;height:32px;padding:0;color:inherit;background:transparent;border:0;border-radius:8px;cursor:pointer}header [data-cq-settings]:hover{background:#8883;color:var(--mantine-color-blue-text,#72befe)}';
  const headerWatch = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          r.target.closest?.('header') ||
          [...r.addedNodes].some(
            (n) => n.nodeType === 1 && (n.matches('header') || n.querySelector('header')),
          ),
      )
    )
      mountSettings();
  });
  headerWatch.observe(document.body, { childList: true, subtree: true });
  mountSettings();

  $('style').textContent +=
    '#preferences{background:#15191f;border:1px solid #3b424e;border-radius:17px;width:min(575px,94vw);padding:0;max-height:90vh;overflow:auto;overscroll-behavior:contain;pointer-events:auto;color:#edf1f6;box-shadow:0 25px 90px #0009}#preferences::backdrop{background:#05070bc7}';
  function openSettings(tab = 'browse') {
    if (ui.querySelector('dialog[open]')) return;
    // A dialog closed a moment ago may still be waiting for its close event.
    ui.querySelector('#preferences')?.remove();
    stamp++;
    pauseGrid();
    refreshPreferences();
    const dialog = add(ui, 'dialog');
    dialog.id = 'preferences';
    dialog.setAttribute('aria-label', 'Quickview settings');
    // Keep the editable LAN address out of the page's ordinary DOM queries.
    const panel = add(dialog, 'div').attachShadow({ mode: 'closed' });
    const get = (s) => panel.querySelector(s);
    panel.innerHTML = `
      <style>
      *{box-sizing:border-box}
      :host{display:block;font:14px/1.45 system-ui,sans-serif;color:#eef2f6;color-scheme:dark}
      .top,nav,.line,.row,.bottom{display:flex;align-items:center;gap:10px}
      .top{padding:20px 22px 14px}.top svg{color:#8ae3d0}
      h2{font-size:19px;margin:0;letter-spacing:-.02em}
      h3{font-size:15px;margin:0 0 5px}
      .space{flex:1;min-width:0}
      button,input,select{font:inherit;color:inherit;border-radius:8px;padding:7px 12px;background:#262d37;border:1px solid #434c5a}
      button{cursor:pointer;font-weight:550;font-size:13px}
      button:hover{background:#333f4c}button:disabled{opacity:.45;cursor:default}
      button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #8ae3d0;outline-offset:3px}
      nav{padding:0 22px;gap:22px;border-bottom:1px solid #353c46}
      nav button,.x{background:transparent;border:none;padding:9px 0;color:#a8b3c3;border-radius:0}
      nav button{border-bottom:2px solid transparent}
      nav button:hover,.x:hover{background:none;color:white}
      nav button[aria-pressed=true]{color:#94ead7;border-color:#79d8c4}
      .x{font-size:21px;line-height:1;padding:4px}
      article{padding:20px 22px 10px}
      p{color:#b1bccb;font-size:13px;margin:4px 0 0}
      .note{padding:12px 14px;border-radius:10px;background:#202b32;color:#cee1e8;margin:0 0 5px}
      .row{padding:15px 0;justify-content:space-between}
      .row+.row{border-top:1px solid #303741}
      .row b{font-weight:600}
      [role=switch]{background:none;border:0;display:flex;gap:8px;align-items:center;font-size:12px;color:#b4becd;padding:7px 1px}
      [role=switch] i{width:38px;height:22px;background:#495461;border-radius:16px;padding:3px}
      [role=switch] i:before{content:"";background:#f7fbff;display:block;width:16px;height:16px;border-radius:50%}
      [role=switch][aria-checked=true]{color:#93e6d3}
      [role=switch][aria-checked=true] i{background:#70d6bd}
      [role=switch][aria-checked=true] i:before{transform:translateX(16px);background:#112b28}
      .row+h3{margin-top:14px;padding-top:18px;border-top:1px solid #303741}#size{font-size:13px;cursor:pointer}
      .bottom{padding:14px 22px;border-top:1px solid #353c46;justify-content:flex-end}
      #version{font-size:12px;font-weight:550;font-variant-numeric:tabular-nums;color:#c5ceda;white-space:nowrap;margin-right:6px}
      .primary{background:#84dec9;color:#102d28;border-color:transparent}
      .primary:hover{background:#a3f1df}
      .danger{color:#ffa6a4;background:#302329;border-color:#644049}
      .danger:hover{background:#502d36}
      input{background:#0f141a;width:100%;margin:6px 0 10px}
      label{display:block;font-weight:600;font-size:13px}
      .line{flex-wrap:wrap}.quiet{font-size:12px;color:#a7b3c0}
      [role=status]{font-size:13px;min-height:18px;margin:10px 0;overflow-wrap:anywhere;color:#9fe3d5}
      [role=status].bad{color:#ffb5a6}
      [hidden]{display:none!important}
      #verify{background:#2d2228;padding:12px;border-radius:10px;margin-bottom:8px}
      #verify p{margin-bottom:10px}
      </style>
      <div class="top"><h2 class="space">Quickview settings</h2><button class="x" aria-label="Close settings">×</button></div>
      <nav><button data-page="browse">Browsing</button><button data-page="lists">Lists</button><button data-page="history">History</button><button data-page="server">Parallax</button></nav>
      <article id="browse">
        <h3>Skip when finding new images</h3>
        <p class="note">← Back and → Forward replay your path. These filters apply only when you move past the last image in that path. Any enabled filter can skip an image.</p>
        <h3 id="sizeTitle">Image size</h3>
        <div class="row"><div class="space"><p id="sizeNote"></p></div><select id="size" aria-labelledby="sizeTitle" aria-describedby="sizeNote"></select></div>
      </article>
      <article id="lists">
        <h3>Favorites, dislikes and hidden images</h3>
        <p>Shared across civitai.com and civitai.red in this browser profile. Save them to a file as a backup, or to import on another computer.</p>
        <div id="sizes"></div>
        <div class="line"><button id="save" class="primary">Export to file</button><button id="load">Import from file</button><input id="file" type="file" accept=".json,application/json" aria-label="Quickview lists file" hidden></div>
        <div id="loaded" role="status"></div>
        <p>Import adds to the lists you have here. It never removes anything.</p>
      </article>
      <article id="history">
        <h3>Viewing history</h3>
        <p>Shared across civitai.com and civitai.red in this browser profile. Clearing timestamps preserves ratings, favorites, hidden images, cached data and the current back/forward path.</p>
        <div id="counts"></div>
        <div id="verify" hidden><b></b><p>This cannot be undone. Images you view after closing settings will be recorded again.</p><div class="line"><button id="cancel">Cancel</button><button id="confirm" class="danger">Confirm deletion</button></div></div>
        <div id="cleared" role="status"></div>
      </article>
      <article id="server">
        <div id="control"></div>
        <label for="endpoint">Feature API base URL</label>
        <input id="endpoint" type="url" spellcheck="false" autocomplete="off" placeholder="http://127.0.0.1:22911">
        <div class="line"><button id="test">Test connection</button><button id="apply" class="primary">Save &amp; enable</button><button id="forget" class="danger">Forget server</button></div>
        <div role="status" id="serverStatus"></div>
        <p>Include any port or proxy path, such as /api/feature. Leave off /v1. Test connection adds /health to this URL and sends no image or hash.</p>
        <p>When enabled, opening a still image downloads its original to check its SHA-256. Only P or Analyze can submit missing image bytes. Turning this off cancels Quickview’s pending requests.</p>
      </article>
      <div class="bottom"><span class="quiet space">Switches save immediately</span><span id="version" title="Userscript running in this tab"></span><button class="primary" id="done">Done</button></div>
    `;
    get('.top').insertAdjacentHTML('afterbegin', sliders);
    const version = typeof GM_info !== 'undefined' && GM_info.script?.version;
    get('#version').textContent = version ? 'Quickview v' + version : 'Version unavailable';
    function on(button, fn) {
      button.onclick = (e) => {
        if (e.isTrusted) fn();
      };
    }
    function switchRow(parent, label, desc, change) {
      const row = add(parent, 'div', 'row');
      const text = add(row, 'div', 'space');
      add(text, 'b', '', label);
      add(text, 'p', '', desc);
      const btn = add(row, 'button');
      btn.setAttribute('role', 'switch');
      btn.setAttribute('aria-label', label);
      const status = add(btn, 'span');
      add(btn, 'i');
      on(btn, change);
      return (value) => {
        btn.setAttribute('aria-checked', String(!!value));
        status.textContent = value ? 'On' : 'Off';
      };
    }
    const switches = Object.keys(skip).map((key) => {
      const set = switchRow(get('#browse'), skipLabels[key], skipDescriptions[key], () => toggleSkip(key));
      get('#sizeTitle').before(get('#browse').lastChild);
      return () => set(skip[key]);
    });
    const size = get('#size');
    for (const [value, label] of imageSizes) {
      const option = add(size, 'option', '', label);
      option.value = value;
    }
    size.onchange = (e) => {
      if (!e.isTrusted) return;
      imageSize = validSize(size.value);
      GM_setValue('image.size', imageSize);
      showSize();
      // Improve the open image straight away. A smaller choice starts with the next one.
      if (current && !current.video)
        for (const src of renditions(current)) showWhenReady(src, current);
    };
    function showSize() {
      size.value = imageSize;
      const [width, height] = stagePixels().map((n) => Math.round(n).toLocaleString());
      get('#sizeNote').textContent = {
        auto:
          `This window can show ${width} × ${height} screen pixels, so Auto loads ${autoWidth(2 / 3)} px for tall images, ` +
          `${autoWidth(1)} px for square and ${autoWidth(1.5)} px for wide.`,
        800: 'Civitai nearly always has this size ready. It is sharp for tall images on most screens.',
        original: 'Exact files, often 2–8 MB and sometimes over 30 MB. Only one is loaded ahead.',
      }[imageSize] || 'Shows the 800 px version first. Civitai often needs a second to prepare larger sizes.';
    }

    const field = get('#endpoint');
    field.value = pxSaved || 'http://127.0.0.1:22911';
    const report = (msg, bad = false) => {
      get('#serverStatus').textContent = msg;
      get('#serverStatus').classList.toggle('bad', bad);
    };
    let probe;
    function cancelProbe() {
      probe?.abort();
      probe = null;
      get('#test').disabled = false;
    }
    function target() {
      try {
        return checkedBaseUrl(field.value);
      } catch {
        report(
          'Enter an HTTP or HTTPS base URL. Leave out credentials, query strings and fragments.',
          true,
        );
        field.focus();
      }
    }
    function enable() {
      const address = target();
      if (!address) return;
      cancelProbe();
      field.value = address;
      applyParallax(address, true);
      report('Saved. Automatic lookups are on.');
    }
    const setServer = switchRow(
      get('#control'),
      'Parallax lookups',
      'Turn off to stop all Parallax requests and keep the saved address.',
      () => {
        if (!pxBaseUrl) return enable();
        cancelProbe();
        applyParallax(pxSaved, false);
        report('Off. No new lookups will run.');
      },
    );
    settingsRefresh = () => {
      switches.forEach((sync) => sync());
      showSize();
      setServer(pxBaseUrl);
      get('#forget').disabled = !pxSaved;
      if (pxPaused)
        report('Paused because the address did not accept a lookup. Check it, test it, then save to resume.', true);
    };
    settingsRefresh();
    field.oninput = () => {
      cancelProbe();
      report('Address edited. Use Save & enable to apply it.');
    };
    on(get('#apply'), enable);
    on(get('#forget'), () => {
      cancelProbe();
      applyParallax('', false);
      field.value = '';
      report('Server address removed. Parallax is off.');
    });
    on(get('#test'), async () => {
      const address = target();
      if (!address) return;
      const check = (probe = new AbortController());
      get('#test').disabled = true;
      report('Checking the Feature API…');
      try {
        const r = await pxRequest(
          { baseUrl: address, cancel: check, probe: true },
          address + '/health',
          'GET',
          {},
        );
        if (check.signal.aborted) return;
        if (r.status !== 200)
          return report(
            'Health check returned HTTP ' + r.status + '. Check the proxy path and server.',
            true,
          );
        let data;
        try {
          data = JSON.parse(new TextDecoder().decode(r.response));
        } catch {
          // A proxy may return an HTML login page or a fallback route with HTTP 200.
        }
        if (data?.status !== 'ok' || data?.service !== 'feature-api')
          return report(
            'HTTP 200, but the response did not identify a healthy Feature API. Check the proxy path and access settings.',
            true,
          );
        report(
          'Feature API is reachable. ' +
            (address === pxBaseUrl ? 'Lookups are on.' : 'Use Save & enable to start lookups.'),
        );
      } catch {
        if (!check.signal.aborted)
          report(
            'No healthy Feature API responded. Check the base URL, proxy path and network permissions.',
            true,
          );
      } finally {
        if (probe === check) cancelProbe();
      }
    });
    function showLists() {
      const group = get('#sizes');
      group.replaceChildren();
      for (const [, key, set, label] of lists) {
        reloadSet(set, key);
        add(add(group, 'div', 'row'), 'b', 'space', label + ' · ' + set.size.toLocaleString());
      }
      get('#save').disabled = !lists.some(([, , set]) => set.size);
    }
    const loaded = (msg, bad = false) => {
      get('#loaded').textContent = msg;
      get('#loaded').classList.toggle('bad', bad);
    };
    on(get('#save'), () => {
      exportLists();
      loaded('Exported. Look in your browser’s downloads.');
    });
    on(get('#load'), () => get('#file').click());
    get('#file').onchange = async () => {
      const file = get('#file').files[0];
      if (!file) return;
      try {
        const { added, invalid } = importLists(await file.text());
        const count = (n, one, many) => n.toLocaleString() + ' ' + (n === 1 ? one : many);
        loaded(
          (added.some(Boolean)
            ? `Added ${count(added[0], 'favorite', 'favorites')}, ${count(added[1], 'dislike', 'dislikes')} and ` +
              `${count(added[2], 'hidden image', 'hidden images')}.`
            : 'Nothing new. Everything in this file is already in your lists.') +
            (invalid ? ` Skipped ${count(invalid, 'entry', 'entries')} without a valid image ID.` : ''),
        );
        showLists();
      } catch (error) {
        loaded(error.message, true);
      }
      // Let the same file be chosen again.
      get('#file').value = '';
    };
    let choice = -1;
    function showCounts(counts = viewRecords()) {
      const group = get('#counts');
      group.replaceChildren();
      for (const [i, name] of ['Seen thumbnails', 'Opened in Quickview', 'All viewed images'].entries()) {
        const row = add(group, 'div', 'row');
        add(row, 'b', 'space', name + ' · ' + counts[i].toLocaleString());
        const btn = add(row, 'button', 'danger', i === 2 ? 'Clear both' : 'Clear');
        btn.setAttribute('aria-label', 'Clear ' + name.toLowerCase());
        btn.disabled = !counts[i];
        on(btn, () => {
          choice = i;
          get('#cleared').textContent = '';
          get('#verify').hidden = false;
          const what = ['thumbnail sightings', 'Quickview opening times', 'both timestamps'][i];
          get('#verify b').textContent =
            'Clear ' +
            what +
            ' for ' +
            counts[i].toLocaleString() +
            (counts[i] === 1 ? ' image?' : ' images?');
          get('#cancel').focus();
        });
      }
    }
    on(get('#cancel'), () => {
      choice = -1;
      get('#verify').hidden = true;
    });
    on(get('#confirm'), () => {
      if (choice === -1) return;
      showCounts(viewRecords(choice));
      get('#verify').hidden = true;
      choice = -1;
      get('#cleared').textContent = 'Selected history cleared on both domains.';
    });
    function select(name) {
      for (const b of panel.querySelectorAll('[data-page]'))
        b.setAttribute('aria-pressed', String(name === b.dataset.page));
      for (const page of panel.querySelectorAll('article')) page.hidden = page.id !== name;
      get('#verify').hidden = true;
      choice = -1;
      if (name === 'history') showCounts();
      if (name === 'lists') showLists();
      loaded('');
      dialog.scrollTop = 0;
    }
    for (const b of panel.querySelectorAll('[data-page]')) on(b, () => select(b.dataset.page));
    select(tab);
    on(get('#done'), () => dialog.close());
    on(get('.x'), () => dialog.close());
    dialog.onclose = () => {
      cancelProbe();
      settingsRefresh = null;
      dialog.remove();
      if (current) viewer.focus({ preventScroll: true });
      else resumeGrid();
    };
    dialog.showModal();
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
    library(dislikes, 'Local dislikes', 'dislikes');
  });
  GM_registerMenuCommand('Quickview · Viewing history', historyDialog);
  GM_registerMenuCommand('Quickview · Settings', () => openSettings());
  for (const key of Object.keys(skipLabels)) publishSkip(key);
  GM_registerMenuCommand('Quickview · Clear generation cache on ' + location.hostname, async () => {
    resetMetadata();
    stopParallax(true);
    pxHashes.clear();
    pxResults.clear();
    infoVersion++;
    info.replaceChildren();
    info.hidden = true;
    try {
      for (let i = 0; i < 16; i++) {
        const bucket = legacyBucket(i);
        const rows = GM_getValue(bucket, []);
        const keep = rows.filter((r) => !r.key.startsWith(location.hostname + '/'));
        if (keep.length !== rows.length) GM_setValue(bucket, keep);
      }
      await transact('readwrite', (store) => store.clear());
      storageWarning = false;
      flash('Generation cache cleared on ' + location.hostname);
    } catch {
      flash('Couldn’t clear the disk cache. Check site storage permissions.');
    }
  });
})();
