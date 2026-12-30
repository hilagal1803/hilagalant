const OWNER = 'hilagal1803';
const REPO = 'hilagalant';
const BRANCH = 'main';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const TOKEN_KEY = 'hg_editor_token';
const PART_SIZE = 40 * 1024 * 1024;
const MAX_PHOTO = 90 * 1024 * 1024;
const LOAD_STAMP = Date.now();

const $ = (sel) => document.querySelector(sel);
const statusEl = $('#ed-status');
const progressEl = $('#ed-progress');
const saveBtn = $('#ed-save');
const videosEl = $('#ed-videos');
const stillsEl = $('#ed-stills');

let token = readToken();
let site = {};
let dirty = false;
let saving = false;
let categories = {};

// Photos: the main ("All") order, plus a separate order for any category arranged on its own
let stillAll = [];
let stillCatOrder = {};
let stillView = '';
let stillHistory = [];

function readToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function storeToken(value) {
  try { value ? localStorage.setItem(TOKEN_KEY, value) : localStorage.removeItem(TOKEN_KEY); } catch {}
}

function setStatus(text, progress) {
  statusEl.textContent = text || '';
  if (progress == null) {
    progressEl.hidden = true;
  } else {
    progressEl.hidden = false;
    progressEl.firstElementChild.style.width = `${Math.round(progress * 100)}%`;
  }
}

function markDirty() {
  if (saving) return;
  dirty = true;
  saveBtn.disabled = false;
  setStatus('Unsaved changes');
}

window.addEventListener('beforeunload', (e) => {
  if (dirty || saving) { e.preventDefault(); e.returnValue = ''; }
});

async function gh(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    const err = new Error(`GitHub ${res.status}`);
    err.status = res.status;
    err.detail = await res.text();
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

function encodePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

function decodeBase64Utf8(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

async function readRepoText(path) {
  try {
    const file = await gh(`/contents/${encodePath(path)}?ref=${BRANCH}`);
    return decodeBase64Utf8(file.content);
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

function slugify(s) {
  return s.trim().toLowerCase()
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function titleize(s) {
  return s.split(/[_\-\s]+/).filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function stem(filename) {
  return filename.replace(/\.[^.]+$/, '');
}

function ext(filename) {
  const m = filename.match(/\.([^.]+)$/);
  return m ? m[1].toLowerCase() : '';
}

function lines(text) {
  return (text || '').split('\n').map((l) => l.trim()).filter(Boolean);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function makeEditable(node, singleLine) {
  node.contentEditable = 'true';
  node.spellcheck = false;
  node.classList.add('ed-editable');
  node.addEventListener('input', markDirty);
  node.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, singleLine ? text.replace(/\s*\n\s*/g, ' ') : text);
  });
  if (singleLine) {
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); node.blur(); }
    });
  }
}

function removeButton(target, onToggle) {
  const btn = el('button', 'ed-remove', '✕');
  btn.type = 'button';
  btn.title = 'Remove';
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const removed = target.classList.toggle('ed-removed');
    btn.textContent = removed ? '↺' : '✕';
    btn.title = removed ? 'Bring back' : 'Remove';
    onToggle?.();
    markDirty();
  });
  return btn;
}

function videoEntry({ slug, mods, title, file }) {
  const entry = el('div', ['gallery-entry', 'ed-entry', ...mods].join(' '));
  entry._data = { slug, mods, file: file || null, coverTime: null };

  const titleEl = el('p', 'video-title', title);
  makeEditable(titleEl, true);

  const box = el('div', 'gallery-item');
  if (file) {
    const video = el('video', 'ed-preview');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = URL.createObjectURL(file);
    video.addEventListener('loadedmetadata', () => {
      if (video.videoHeight > video.videoWidth) box.classList.add('portrait');
    });
    box.append(video, el('span', 'ed-badge', 'New'));
  } else {
    const img = el('img', 'v-thumb');
    img.alt = '';
    img.addEventListener('load', () => {
      if (img.naturalHeight > img.naturalWidth) box.classList.add('portrait');
    });
    img.src = `/assets/gallery/${slug}.jpg?t=${LOAD_STAMP}`;
    const coverBtn = el('button', 'ed-cover-btn', 'Set cover');
    coverBtn.type = 'button';
    coverBtn.addEventListener('click', (e) => { e.stopPropagation(); openCoverPicker(entry, img); });
    box.append(img, coverBtn);
  }
  box.append(removeButton(entry));
  entry.append(titleEl, box);
  return entry;
}

function categorySelect(value) {
  const select = el('select', 'ed-category');
  select.setAttribute('aria-label', 'Category');
  Object.entries({ '': 'No category', ...categories }).forEach(([key, label]) => {
    const opt = el('option', null, label);
    opt.value = key;
    select.append(opt);
  });
  select.value = categories[value] ? value : '';
  return select;
}

function stillEntry({ name, file, category }) {
  const wrap = el('div', 'ed-still');
  wrap._data = { name, file: file || null };
  const img = el('img', 'still');
  img.alt = '';
  img.src = file ? URL.createObjectURL(file) : `/assets/stills/${name}`;
  img.style.objectPosition = (site.stillFocus || {})[name] || '';
  img.draggable = false;
  wrap.append(img);
  if (file) wrap.append(el('span', 'ed-badge', 'New'));
  const select = categorySelect(category);
  select.addEventListener('change', () => { markDirty(); renderStills(); });
  const pos = el('input', 'ed-pos');
  pos.type = 'text';
  pos.inputMode = 'numeric';
  pos.title = 'Type a number to move this photo there';
  pos.setAttribute('aria-label', 'Photo position');
  pos.addEventListener('focus', () => pos.select());
  pos.addEventListener('keydown', (e) => { if (e.key === 'Enter') pos.blur(); });
  pos.addEventListener('change', () => moveStillTo(wrap, parseInt(pos.value, 10)));
  wrap.append(pos, select, removeButton(wrap, numberStills));
  return wrap;
}

const isRemoved = (wrap) => wrap.classList.contains('ed-removed');
const stillCategory = (wrap) => wrap.querySelector('.ed-category').value;

function stillsIn(key) {
  if (!key) return [...stillAll];
  const members = stillAll.filter((w) => stillCategory(w) === key);
  const own = (stillCatOrder[key] || []).filter((w) => members.includes(w));
  return [...own, ...members.filter((w) => !own.includes(w))];
}

function numberStills() {
  let n = 0;
  [...stillsEl.children].forEach((wrap) => {
    const pos = wrap.querySelector('.ed-pos');
    pos.value = isRemoved(wrap) ? '' : ++n;
    pos.disabled = isRemoved(wrap);
  });
}

function renderStills() {
  const list = stillsIn(stillView);
  // Only touch the page when something moved, so the scroll position stays put
  if (list.length !== stillsEl.children.length || list.some((w, i) => stillsEl.children[i] !== w)) {
    stillsEl.replaceChildren(...list);
  }
  numberStills();

  $('#ed-tabs').replaceChildren(...Object.entries({ '': 'All', ...categories }).map(([key, label]) => {
    const tab = el('button', 'ed-tab', `${label} (${stillsIn(key).length})`);
    tab.type = 'button';
    tab.setAttribute('aria-pressed', String(key === stillView));
    tab.addEventListener('click', () => {
      showStills(key);
      // From deep in a long list, go back to the first photo of the new one
      if ($('#stills').getBoundingClientRect().top < 0) $('#stills').scrollIntoView();
    });
    return tab;
  }));
  const ownOrder = Boolean(stillView && stillCatOrder[stillView]);
  $('#ed-arrange-note').textContent = !stillView
    ? 'This is the order visitors see first.'
    : ownOrder
      ? `${categories[stillView]} has its own order. Moving photos here doesn't change All.`
      : `Same order as All for now. Move a photo here and ${categories[stillView]} gets its own order.`;
  $('#ed-follow-all').hidden = !ownOrder;
  $('#ed-undo').disabled = !stillHistory.length;
}

function showStills(key) {
  stillView = key;
  $('#ed-new-category').value = key;
  renderStills();
}

function rememberStills() {
  stillHistory.push({ all: [...stillAll], cats: { ...stillCatOrder }, view: stillView });
}

function setStillOrder(list) {
  rememberStills();
  if (stillView) stillCatOrder[stillView] = list;
  else stillAll = list;
  markDirty();
  renderStills();
}

function moveStillTo(wrap, target) {
  const rest = stillsIn(stillView).filter((w) => w !== wrap);
  const visible = rest.filter((w) => !isRemoved(w));
  if (!Number.isFinite(target)) { numberStills(); return; }
  const index = Math.min(Math.max(target, 1), visible.length + 1) - 1;
  const before = visible[index];
  rest.splice(before ? rest.indexOf(before) : rest.length, 0, wrap);
  if (rest.some((w, i) => stillsEl.children[i] !== w)) setStillOrder(rest);
  else numberStills();
  wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
  wrap.classList.add('ed-moved');
  setTimeout(() => wrap.classList.remove('ed-moved'), 1600);
}

$('#ed-undo').addEventListener('click', () => {
  const last = stillHistory.pop();
  if (!last) return;
  // Photos added since that move stay, at the end
  stillAll = [...last.all, ...stillAll.filter((w) => !last.all.includes(w))];
  stillCatOrder = last.cats;
  stillView = last.view;
  markDirty();
  showStills(stillView);
});

$('#ed-follow-all').addEventListener('click', () => {
  rememberStills();
  delete stillCatOrder[stillView];
  markDirty();
  renderStills();
});

$('#ed-size').addEventListener('click', (e) => {
  const small = stillsEl.classList.toggle('ed-compact');
  e.target.textContent = small ? 'Bigger photos' : 'Smaller photos';
});

function renderText() {
  const rolesEl = $('#ed-roles');
  rolesEl.innerHTML = '';
  (site.roles || []).forEach((role) => {
    const p = el('p', 'role', role);
    makeEditable(p, true);
    rolesEl.append(p);
  });

  const tagline = $('#ed-tagline');
  tagline.textContent = site.tagline || '';
  makeEditable(tagline, true);

  const about = $('#ed-about');
  about.innerText = (site.about || []).join('\n');
  makeEditable(about, false);
}

function renderMedia(videoLines, stillLines) {
  videosEl.querySelectorAll('.ed-entry').forEach((n) => n.remove());
  const titles = site.titles || {};

  videoLines.forEach((line) => {
    const [slug, ...mods] = line.split(',').map((p) => p.trim());
    videosEl.append(videoEntry({ slug, mods: mods.filter(Boolean), title: titles[slug] || titleize(slug) }));
  });
  const cats = site.stillCategories || {};
  stillAll = stillLines.map((name) => stillEntry({ name, category: cats[name] }));
  const byName = new Map(stillAll.map((w) => [w._data.name, w]));
  stillCatOrder = Object.fromEntries(Object.entries(site.stillCategoryOrder || {})
    .filter(([key]) => categories[key])
    .map(([key, names]) => [key, names.map((n) => byName.get(n)).filter(Boolean)]));
  $('#ed-new-category').replaceChildren(...categorySelect('').children);
  showStills('');

  const sortOpts = {
    animation: 180,
    filter: '.ed-editable, .ed-remove, .ed-cover-btn, .ed-category, .ed-pos',
    preventOnFilter: false,
    onEnd: markDirty,
  };
  Sortable.create(videosEl, { ...sortOpts, draggable: '.ed-entry' });
  Sortable.create(stillsEl, {
    ...sortOpts,
    draggable: '.ed-still',
    forceFallback: true,
    fallbackOnBody: true,
    fallbackTolerance: 4,
    // On a phone: hold a photo for a moment to pick it up, so scrolling still works
    delay: 200,
    delayOnTouchOnly: true,
    touchStartThreshold: 5,
    scrollSensitivity: 110,
    scrollSpeed: 18,
    onEnd: (e) => { if (e.oldIndex !== e.newIndex) setStillOrder([...stillsEl.children]); },
  });
}

function usedVideoSlugs() {
  return new Set([...videosEl.querySelectorAll('.ed-entry')].map((n) => n._data.slug));
}

$('#ed-add-video').addEventListener('change', (e) => {
  const taken = usedVideoSlugs();
  for (const file of e.target.files) {
    const base = slugify(stem(file.name)) || `video-${Date.now()}`;
    let slug = base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    taken.add(slug);
    const entry = videoEntry({ slug, mods: [], title: titleize(stem(file.name)) || 'New Video', file });
    videosEl.append(entry);
  }
  e.target.value = '';
  markDirty();
  videosEl.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

$('#ed-add-photo').addEventListener('change', (e) => {
  let i = 0;
  for (const file of e.target.files) {
    const name = `photo-${Date.now()}-${i++}.jpg`;
    stillAll.push(stillEntry({ name, file, category: $('#ed-new-category').value }));
  }
  // Show the new photos even if they went to a category other than the open one
  if ($('#ed-new-category').value !== stillView) stillView = '';
  renderStills();
  e.target.value = '';
  markDirty();
  stillsEl.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

const coverModal = $('#ed-cover');
const coverVideo = $('#ed-cover-video');
const coverHint = $('#ed-cover-hint');
let coverTarget = null;

function openCoverPicker(entry, img) {
  coverTarget = { entry, img };
  coverHint.textContent = 'Play or drag to the moment you want, then press "Use this frame".';
  $('#ed-cover-use').disabled = false;
  coverVideo.src = `/assets/gallery/${entry._data.slug}.mp4`;
  coverModal.hidden = false;
}

function closeCoverPicker() {
  coverModal.hidden = true;
  coverVideo.pause();
  coverVideo.removeAttribute('src');
  coverVideo.load();
  coverTarget = null;
}

coverVideo.addEventListener('error', () => {
  if (!coverTarget) return;
  coverHint.textContent = 'This video is still being processed. Try again in a few minutes.';
  $('#ed-cover-use').disabled = true;
});

$('#ed-cover-cancel').addEventListener('click', closeCoverPicker);
coverModal.addEventListener('click', (e) => { if (e.target === coverModal) closeCoverPicker(); });

$('#ed-cover-use').addEventListener('click', () => {
  if (!coverTarget || !coverVideo.duration) return;
  coverVideo.pause();
  const { entry, img } = coverTarget;
  const seconds = Math.round(coverVideo.currentTime * 100) / 100;
  entry._data.coverTime = seconds;

  const preview = el('video', 'ed-preview');
  preview.muted = true;
  preview.playsInline = true;
  preview.preload = 'metadata';
  preview.src = `/assets/gallery/${entry._data.slug}.mp4#t=${seconds}`;
  const box = img.parentElement;
  box.querySelector('.ed-preview')?.remove();
  img.hidden = true;
  box.prepend(preview);
  box.querySelector('.ed-badge')?.remove();
  box.append(el('span', 'ed-badge', 'New cover'));

  markDirty();
  closeCoverPicker();
});

let styleCfg = { fonts: {}, targets: {} };
let styles = {};
let styleTarget = null;
const liveStyles = document.createElement('style');
document.head.append(liveStyles);
const panel = $('#ed-panel');

function stylesCss(map) {
  return Object.entries(map).map(([key, s]) => {
    const t = styleCfg.targets[key];
    if (!t) return '';
    const d = [];
    if (s.font && styleCfg.fonts[s.font]) d.push(`font-family: '${s.font}', sans-serif`);
    if (s.size) d.push(t.maxVw ? `font-size: min(${s.size}px, ${t.maxVw}vw)` : `font-size: ${s.size}px`);
    if (s.color) d.push(`color: ${s.color}`);
    return d.length ? `#ed-page ${t.selector} { ${d.join('; ')}; }` : '';
  }).join('\n');
}

function applyStyles() {
  liveStyles.textContent = stylesCss(styles);
}

function rgbToHex(rgb) {
  const m = rgb.match(/\d+/g);
  if (!m) return '#000000';
  return '#' + m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

function syncPanel() {
  const key = styleTarget;
  const t = styleCfg.targets[key];
  if (!t) return;
  $('#ed-st-target').value = key;
  document.querySelectorAll('.ed-picked').forEach((n) => n.classList.remove('ed-picked'));
  const sample = document.querySelector(`#ed-page ${t.selector}`);
  if (sample) sample.classList.add('ed-picked');
  const s = styles[key] || {};
  $('#ed-st-font').value = s.font || '';
  const computed = sample ? getComputedStyle(sample) : null;
  const size = s.size || (computed ? Math.round(parseFloat(computed.fontSize)) : 16);
  $('#ed-st-size').value = size;
  $('#ed-st-size-val').textContent = `${size}px`;
  $('#ed-st-color').value = s.color || (computed ? rgbToHex(computed.color) : '#000000');
}

function updateStyle(change) {
  const next = { ...(styles[styleTarget] || {}), ...change };
  Object.keys(next).forEach((k) => { if (!next[k]) delete next[k]; });
  if (Object.keys(next).length) styles[styleTarget] = next; else delete styles[styleTarget];
  applyStyles();
  markDirty();
}

function targetForElement(node) {
  for (const [key, t] of Object.entries(styleCfg.targets)) {
    const match = node.closest(t.selector);
    if (match && match.closest('#ed-page')) return key;
  }
  return null;
}

async function initStylePanel() {
  styleCfg = await (await fetch('/edit/styles.json', { cache: 'no-store' })).json();
  const families = Object.entries(styleCfg.fonts)
    .map(([name, weights]) => `family=${name.replace(/ /g, '+')}:wght@${weights}`).join('&');
  const link = el('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${families}&display=swap`;
  document.head.append(link);

  const targetSel = $('#ed-st-target');
  Object.entries(styleCfg.targets).forEach(([key, t]) => {
    const opt = el('option', null, t.label);
    opt.value = key;
    targetSel.append(opt);
  });
  const fontSel = $('#ed-st-font');
  Object.keys(styleCfg.fonts).forEach((name) => {
    const opt = el('option', null, name);
    opt.value = name;
    opt.style.fontFamily = `'${name}'`;
    fontSel.append(opt);
  });
  styleTarget = Object.keys(styleCfg.targets)[0];
}

$('#ed-style-toggle').addEventListener('click', () => {
  panel.hidden = !panel.hidden;
  document.body.classList.toggle('ed-styling', !panel.hidden);
  if (!panel.hidden) syncPanel();
  else document.querySelectorAll('.ed-picked').forEach((n) => n.classList.remove('ed-picked'));
});
$('#ed-panel-close').addEventListener('click', () => $('#ed-style-toggle').click());
$('#ed-st-target').addEventListener('change', (e) => { styleTarget = e.target.value; syncPanel(); });
$('#ed-st-font').addEventListener('change', (e) => updateStyle({ font: e.target.value }));
$('#ed-st-size').addEventListener('input', (e) => {
  $('#ed-st-size-val').textContent = `${e.target.value}px`;
  updateStyle({ size: Number(e.target.value) });
});
$('#ed-st-color').addEventListener('input', (e) => updateStyle({ color: e.target.value }));
$('#ed-st-reset').addEventListener('click', () => {
  delete styles[styleTarget];
  applyStyles();
  syncPanel();
  markDirty();
});

document.addEventListener('click', (e) => {
  if (panel.hidden || panel.contains(e.target)) return;
  const key = targetForElement(e.target);
  if (key) { styleTarget = key; syncPanel(); }
}, true);

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function uploadBlob(blob) {
  const content = await blobToBase64(blob);
  const res = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content, encoding: 'base64' }) });
  return res.sha;
}

async function commitChanges(textFiles, blobEntries, deletePaths, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = await gh(`/git/ref/heads/${BRANCH}`);
    const head = await gh(`/git/commits/${ref.object.sha}`);
    const current = await gh(`/git/trees/${head.tree.sha}?recursive=1`);
    const existing = new Set(current.tree.map((t) => t.path));

    const tree = [
      ...Object.entries(textFiles).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })),
      ...blobEntries.map(({ path, sha }) => ({ path, mode: '100644', type: 'blob', sha })),
      ...deletePaths.filter((p) => existing.has(p)).map((path) => ({ path, mode: '100644', type: 'blob', sha: null })),
    ];

    const newTree = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha, tree }) });
    const commit = await gh('/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message, tree: newTree.sha, parents: [head.sha] }),
    });
    try {
      await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
      return;
    } catch (e) {
      if (e.status !== 422 || attempt === 2) throw e;
    }
  }
}

function collect() {
  const videoOrder = [];
  const titles = {};
  const uploads = [];
  const deletions = [];
  const covers = {};

  videosEl.querySelectorAll('.ed-entry').forEach((entry) => {
    const { slug, mods, file, coverTime } = entry._data;
    if (entry.classList.contains('ed-removed')) {
      if (!file) deletions.push(`assets/gallery/${slug}.mp4`, `assets/gallery/${slug}.jpg`);
      return;
    }
    videoOrder.push([slug, ...mods].join(','));
    titles[slug] = entry.querySelector('.video-title').textContent.trim() || titleize(slug);
    if (file) uploads.push({ kind: 'video', slug, file });
    const time = coverTime ?? (site.covers || {})[slug];
    if (time != null) covers[slug] = time;
  });

  const stillOrder = [];
  const stillCategories = {};
  stillAll.forEach((wrap) => {
    const { name, file } = wrap._data;
    if (wrap.classList.contains('ed-removed')) {
      if (!file) deletions.push(`assets/stills/${name}`);
      return;
    }
    stillOrder.push(name);
    const category = wrap.querySelector('.ed-category').value;
    if (category) stillCategories[name] = category;
    if (file) uploads.push({ kind: 'photo', name, file });
  });

  const stillCategoryOrder = Object.fromEntries(Object.keys(stillCatOrder)
    .map((key) => [key, stillsIn(key).filter((w) => !isRemoved(w)).map((w) => w._data.name)])
    .filter(([, names]) => names.length));

  const roles = [...document.querySelectorAll('#ed-roles .role')].map((p) => p.textContent.trim()).filter(Boolean);
  const newSite = {
    ...site,
    roles,
    tagline: $('#ed-tagline').textContent.trim(),
    about: lines($('#ed-about').innerText),
    titles,
    covers,
    stillCategories,
    stillCategoryOrder,
    styles: JSON.parse(JSON.stringify(styles)),
  };

  return { videoOrder, stillOrder, newSite, uploads, deletions };
}

// Pieces go to a throwaway upload-* branch so raw files never enter main's history.
async function uploadVideos(videos, totalBytes) {
  const parts = [];
  let sent = 0;
  for (let v = 0; v < videos.length; v++) {
    const { slug, file } = videos[v];
    const dir = `uploads/${slug}.${ext(file.name) || 'mp4'}`;
    const count = Math.ceil(file.size / PART_SIZE);
    for (let p = 0; p < count; p++) {
      const chunk = file.slice(p * PART_SIZE, (p + 1) * PART_SIZE);
      setStatus(`Uploading video ${v + 1} of ${videos.length}…`, sent / totalBytes);
      parts.push({ path: `${dir}/part-${String(p).padStart(3, '0')}`, sha: await uploadBlob(chunk) });
      sent += chunk.size;
    }
  }
  setStatus('Sending videos for processing…', 1);
  const ref = await gh(`/git/ref/heads/${BRANCH}`);
  const head = await gh(`/git/commits/${ref.object.sha}`);
  // Built on main's tree: GitHub only runs workflows present in the pushed branch itself.
  const tree = await gh('/git/trees', {
    method: 'POST',
    body: JSON.stringify({
      base_tree: head.tree.sha,
      tree: parts.map(({ path, sha }) => ({ path, mode: '100644', type: 'blob', sha })),
    }),
  });
  const commit = await gh('/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message: 'Video upload from editor', tree: tree.sha, parents: [ref.object.sha] }),
  });
  await gh('/git/refs', {
    method: 'POST',
    body: JSON.stringify({ ref: `refs/heads/upload-${Date.now()}`, sha: commit.sha }),
  });
}

async function uploadPhotos(photos) {
  const entries = [];
  for (let i = 0; i < photos.length; i++) {
    const { name, file } = photos[i];
    if (file.size > MAX_PHOTO) throw new Error(`"${file.name}" is too large for a photo (over 90MB).`);
    setStatus(`Uploading photo ${i + 1} of ${photos.length}…`, i / photos.length);
    const base = name.replace(/\.jpg$/, '');
    entries.push({ path: `assets/incoming/stills/${base}.${ext(file.name) || 'jpg'}`, sha: await uploadBlob(file) });
  }
  return entries;
}

saveBtn.addEventListener('click', async () => {
  if (saving) return;
  saving = true;
  saveBtn.disabled = true;
  document.body.classList.add('ed-saving');
  try {
    const { videoOrder, stillOrder, newSite, uploads, deletions } = collect();
    const videos = uploads.filter((u) => u.kind === 'video');
    const photos = uploads.filter((u) => u.kind === 'photo');

    if (videos.length) await uploadVideos(videos, videos.reduce((n, v) => n + v.file.size, 0));
    const blobEntries = await uploadPhotos(photos);

    setStatus('Saving…', null);
    const textFiles = {
      'order/videos.txt': videoOrder.join('\n') + '\n',
      'order/stills.txt': stillOrder.join('\n') + '\n',
      'content/site.json': JSON.stringify(newSite, null, 2) + '\n',
    };
    await commitChanges(textFiles, blobEntries, deletions, 'Update site from editor');

    site = newSite;
    videosEl.querySelectorAll('.ed-entry.ed-removed').forEach((n) => n.remove());
    stillAll = stillAll.filter((w) => !isRemoved(w));
    stillHistory = [];
    renderStills();
    [...videosEl.querySelectorAll('.ed-entry'), ...stillAll].forEach((n) => {
      n._data.file = null;
      n._data.coverTime = null;
      n.querySelectorAll('.ed-badge').forEach((b) => b.remove());
    });

    dirty = false;
    setStatus(uploads.length
      ? 'Saved ✓ New videos/photos will appear on the site in a few minutes (you can close this page)'
      : 'Saved ✓ The site will update in about a minute');
  } catch (err) {
    console.error(err);
    if (err.status === 401 || err.status === 403) {
      setStatus('Your access key was rejected. Reload the page to enter it again.');
      storeToken('');
    } else {
      setStatus(`Couldn't save: ${err.message}. Nothing was changed — try again.`);
    }
    saveBtn.disabled = false;
  } finally {
    saving = false;
    document.body.classList.remove('ed-saving');
  }
});

async function verifyToken(candidate) {
  const prev = token;
  token = candidate;
  try {
    const repo = await gh('');
    if (!repo.permissions || !repo.permissions.push) throw new Error('This key can view but not edit the site.');
    return true;
  } catch (e) {
    token = prev;
    throw e.status === 401 || e.status === 404 ? new Error("That access key didn't work.") : e;
  }
}

async function start() {
  setStatus('Loading…');
  try {
    const [videosTxt, stillsTxt, siteTxt] = await Promise.all([
      readRepoText('order/videos.txt'),
      readRepoText('order/stills.txt'),
      readRepoText('content/site.json'),
    ]);
    site = siteTxt ? JSON.parse(siteTxt) : { roles: [], tagline: '', about: [], titles: {} };
    categories = await (await fetch('/edit/categories.json', { cache: 'no-store' })).json();
    await initStylePanel();
    styles = JSON.parse(JSON.stringify(site.styles || {}));
    applyStyles();
    renderText();
    renderMedia(lines(videosTxt), lines(stillsTxt));
    $('#ed-page').hidden = false;
    setStatus('');
  } catch (err) {
    console.error(err);
    if (err.status === 401) {
      storeToken('');
      showLogin("Your access key has expired. Please enter a new one.");
    } else {
      setStatus(`Couldn't load the site: ${err.message}`);
    }
  }
}

function showLogin(message) {
  $('#ed-login').hidden = false;
  $('#ed-login-error').textContent = message || '';
  $('#ed-token').focus();
}

$('#ed-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = $('#ed-token').value.trim();
  $('#ed-login-error').textContent = '';
  try {
    await verifyToken(value);
    storeToken(value);
    $('#ed-login').hidden = true;
    start();
  } catch (err) {
    $('#ed-login-error').textContent = err.message;
  }
});

if (token) start(); else showLogin();
