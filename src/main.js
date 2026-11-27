import { F, LEVELS, MAX_PHOTOS, levelIndexFor, features, bestFreeCell, solve } from './mosaic.js';
import { makeRng, drawSamplePhoto, drawSamplePortrait, PORTRAIT_W, PORTRAIT_H } from './samples.js';

const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const ctx = canvas.getContext('2d');
const fmt = new Intl.NumberFormat('es-AR');

// ---------- Retrato objetivo ----------

const portrait = document.createElement('canvas');
portrait.width = PORTRAIT_W;
portrait.height = PORTRAIT_H;
const portraitCtx = portrait.getContext('2d', { willReadFrequently: true });
let portraitPixels;

function setPortrait(draw) {
  portraitCtx.clearRect(0, 0, PORTRAIT_W, PORTRAIT_H);
  draw(portraitCtx);
  portraitPixels = portraitCtx.getImageData(0, 0, PORTRAIT_W, PORTRAIT_H).data;
}

// ---------- Miniaturas ----------
// Todas las fotos se guardan en chico, pegadas en unas pocas láminas grandes.
// Dibujar desde láminas es mucho más rápido que manejar miles de imágenes sueltas.

const TILE = 48;
const SHEET_COLS = 42;
const PER_SHEET = SHEET_COLS * SHEET_COLS;
const sheets = [];
const scratch = document.createElement('canvas');
scratch.width = scratch.height = TILE;
const scratchCtx = scratch.getContext('2d', { willReadFrequently: true });

// ---------- Estado ----------

let rng, n, level, photoOfCell, cellOfPhoto, cellFeat, cellColor, crop;
const photoFeat = new Float32Array(MAX_PHOTOS * F);
// Animación de cada foto: desde (f*) hasta (t*), posición y tamaño.
const fx = new Float32Array(MAX_PHOTOS), fy = new Float32Array(MAX_PHOTOS), fs = new Float32Array(MAX_PHOTOS);
const tx = new Float32Array(MAX_PHOTOS), ty = new Float32Array(MAX_PHOTOS), ts = new Float32Array(MAX_PHOTOS);
const t0 = new Float64Array(MAX_PHOTOS), dur = new Float32Array(MAX_PHOTOS);

let playing = false;
let busyUntil = 0;
let animUntil = 0;
let dirty = true;
let tint = 0.15;
let peek = false;
const view = { z: 1, px: 0, py: 0 };

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function reset() {
  rng = makeRng(20261127);
  n = 0;
  sheets.length = 0;
  setLevel(0);
  photoOfCell = new Int32Array(LEVELS[0].cells).fill(-1);
  cellOfPhoto = new Int32Array(MAX_PHOTOS).fill(-1);
  view.z = 1; view.px = 0; view.py = 0;
  setPlaying(false);
  $('hint').classList.remove('hidden');
  updateStats();
  dirty = true;
}

// Prepara una grilla: qué parte del retrato cubre y la huella de cada celda.
function setLevel(i) {
  level = i;
  const { cols, rows, cells } = LEVELS[i];
  const aspect = rows / cols;
  if (aspect >= PORTRAIT_H / PORTRAIT_W) {
    const w = PORTRAIT_H / aspect;
    crop = { x: (PORTRAIT_W - w) / 2, y: 0, w, h: PORTRAIT_H };
  } else {
    const h = PORTRAIT_W * aspect;
    crop = { x: 0, y: (PORTRAIT_H - h) / 2, w: PORTRAIT_W, h };
  }
  cellFeat = new Float32Array(cells * F);
  cellColor = new Array(cells);
  const cw = crop.w / cols, ch = crop.h / rows;
  for (let c = 0; c < cells; c++) {
    const x = crop.x + (c % cols) * cw, y = crop.y + Math.floor(c / cols) * ch;
    const [r, g, b] = features(portraitPixels, PORTRAIT_W, x, y, cw, ch, cellFeat, c * F);
    cellColor[c] = `rgb(${r},${g},${b})`;
  }
}

function pos(i, now) {
  const t = dur[i] > 0 ? Math.min(1, Math.max(0, (now - t0[i]) / dur[i])) : 1;
  const e = ease(t);
  return [fx[i] + (tx[i] - fx[i]) * e, fy[i] + (ty[i] - fy[i]) * e, fs[i] + (ts[i] - fs[i]) * e];
}

// Manda la foto `i` hacia su celda, saliendo de donde esté en este momento.
function moveToCell(i, now, delay, ms) {
  const { cols } = LEVELS[level];
  const c = cellOfPhoto[i];
  const [x, y, s] = pos(i, now);
  fx[i] = x; fy[i] = y; fs[i] = s;
  tx[i] = (c % cols) / cols; ty[i] = Math.floor(c / cols) / cols; ts[i] = 1 / cols;
  t0[i] = now + delay; dur[i] = ms;
  animUntil = Math.max(animUntil, now + delay + ms);
}

// Suma fotos al mosaico. Cada elemento de `draws` dibuja una foto en una
// miniatura de TILE x TILE.
function addPhotos(draws) {
  const room = MAX_PHOTOS - n;
  if (draws.length > room) draws = draws.slice(0, room);
  if (!draws.length) return;
  const now = performance.now();
  const first = n;
  const H = LEVELS[level].rows / LEVELS[level].cols;

  for (const draw of draws) {
    const i = n++;
    scratchCtx.clearRect(0, 0, TILE, TILE);
    draw(scratchCtx, TILE);
    features(scratchCtx.getImageData(0, 0, TILE, TILE).data, TILE, 0, 0, TILE, TILE, photoFeat, i * F);
    const sheetIndex = Math.floor(i / PER_SHEET);
    if (!sheets[sheetIndex]) {
      const sheet = document.createElement('canvas');
      sheet.width = sheet.height = SHEET_COLS * TILE;
      sheets[sheetIndex] = sheet;
    }
    const k = i % PER_SHEET;
    sheets[sheetIndex].getContext('2d')
      .drawImage(scratch, (k % SHEET_COLS) * TILE, Math.floor(k / SHEET_COLS) * TILE);
    // Las fotos nuevas entran desde abajo del mosaico.
    fx[i] = tx[i] = 0.5 - 0.06; fy[i] = ty[i] = H + 0.04; fs[i] = ts[i] = 0.12; dur[i] = 0;
  }

  const stagger = Math.min(40, 900 / draws.length);
  if (n > LEVELS[level].cells) {
    // No entran: la grilla crece y se reparte todo de nuevo.
    setLevel(levelIndexFor(n));
    const m = LEVELS[level].cells;
    const result = solve(photoFeat, n, cellFeat, m, Math.min(1200, 120 + m * 0.15), rng);
    photoOfCell = result.photoOfCell;
    cellOfPhoto.set(result.cellOfPhoto);
    for (let i = 0; i < first; i++) moveToCell(i, now, rng() * 500, 1500);
    for (let i = first; i < n; i++) moveToCell(i, now, 300 + (i - first) * stagger, 1100);
    busyUntil = animUntil + 500;
  } else {
    // Entran: cada una va a la celda libre que mejor le queda.
    for (let i = first; i < n; i++) {
      const c = bestFreeCell(photoFeat, i, cellFeat, LEVELS[level].cells, photoOfCell);
      photoOfCell[c] = i;
      cellOfPhoto[i] = c;
      moveToCell(i, now, (i - first) * stagger, 900);
    }
  }
  $('hint').classList.add('hidden');
  updateStats();
  dirty = true;
}

const samplePhotos = (count) =>
  Array.from({ length: count }, () => (c, size) => drawSamplePhoto(c, size, rng));

function updateStats() {
  const { cols, rows, cells } = LEVELS[level];
  const full = n >= MAX_PHOTOS;
  $('stats').textContent = n === 0
    ? 'Sin fotos todavía'
    : `${fmt.format(n)} fotos · grilla ${cols} × ${rows} · ` +
      (full ? 'máximo de la prueba' : `${fmt.format(cells - n)} lugares libres`);
  document.querySelectorAll('[data-add]').forEach((b) => { b.disabled = full; });
  $('play').disabled = full;
  if (full) setPlaying(false);
}

// ---------- Dibujo ----------

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(r.width * dpr));
  canvas.height = Math.max(1, Math.round(r.height * dpr));
  dirty = true;
}

// Cómo pasar de coordenadas del mosaico (ancho = 1) a píxeles de pantalla.
function transform() {
  const { cols, rows } = LEVELS[level];
  const H = rows / cols;
  const pad = 20 * (window.devicePixelRatio || 1);
  const fit = Math.min(canvas.width - pad * 2, (canvas.height - pad * 2) / H);
  const k = Math.max(1, fit) * view.z;
  return { k, ox: canvas.width / 2 + view.px - k / 2, oy: canvas.height / 2 + view.py - (k * H) / 2, H };
}

function render(now) {
  const { k, ox, oy, H } = transform();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#15151a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#23232b';
  ctx.fillRect(Math.round(ox), Math.round(oy), Math.round(k), Math.round(k * H));

  if (peek) {
    ctx.drawImage(portrait, crop.x, crop.y, crop.w, crop.h, ox, oy, k, k * H);
    return;
  }

  ctx.imageSmoothingQuality = 'medium';
  const rects = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [x, y, s] = pos(i, now);
    const x0 = Math.round(ox + x * k), y0 = Math.round(oy + y * k);
    const size = Math.max(1, Math.round(ox + (x + s) * k) - x0);
    rects[i * 3] = x0; rects[i * 3 + 1] = y0; rects[i * 3 + 2] = size;
    if (x0 > canvas.width || y0 > canvas.height || x0 + size < 0 || y0 + size < 0) continue;
    const j = i % PER_SHEET;
    ctx.drawImage(sheets[Math.floor(i / PER_SHEET)],
      // Medio píxel hacia adentro para que no se cuele el borde de la miniatura vecina.
      (j % SHEET_COLS) * TILE + 0.5, Math.floor(j / SHEET_COLS) * TILE + 0.5, TILE - 1, TILE - 1,
      x0, y0, size, size);
  }
  if (tint > 0) {
    ctx.globalAlpha = tint;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = cellColor[cellOfPhoto[i]];
      ctx.fillRect(rects[i * 3], rects[i * 3 + 1], rects[i * 3 + 2], rects[i * 3 + 2]);
    }
    ctx.globalAlpha = 1;
  }
}

function frame(now) {
  if (dirty || now < animUntil + 50) {
    dirty = false;
    render(now);
  }
  requestAnimationFrame(frame);
}

// ---------- Controles ----------

function setPlaying(on) {
  playing = on;
  $('play').textContent = on ? '⏸ Pausar' : '▶ Reproducir';
}

// Reproducción automática: suma fotos cada vez más rápido y espera mientras
// el mosaico se está reacomodando.
setInterval(() => {
  if (!playing || performance.now() < busyUntil) return;
  addPhotos(samplePhotos(Math.max(1, Math.round(n / 80))));
}, 110);

$('play').addEventListener('click', () => setPlaying(!playing));
$('reset').addEventListener('click', reset);
$('fit').addEventListener('click', () => { view.z = 1; view.px = 0; view.py = 0; dirty = true; });
document.querySelectorAll('[data-add]').forEach((b) =>
  b.addEventListener('click', () => addPhotos(samplePhotos(Number(b.dataset.add)))));

$('tint').addEventListener('input', (e) => {
  tint = Number(e.target.value) / 100;
  $('tintOut').textContent = `${e.target.value}%`;
  dirty = true;
});

const setPeek = (on) => { peek = on; dirty = true; };
$('peek').addEventListener('pointerdown', () => setPeek(true));
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('peek').addEventListener(ev, () => setPeek(false));
$('peek').addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') setPeek(true); });
$('peek').addEventListener('keyup', () => setPeek(false));

// Dibuja una imagen recortada al centro para que llene el destino sin deformarse.
function drawCover(c, img, w, h) {
  const s = Math.max(w / img.width, h / img.height);
  c.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
}

$('portraitFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const img = await createImageBitmap(file);
  setPortrait((c) => drawCover(c, img, PORTRAIT_W, PORTRAIT_H));
  img.close();
  // Con el retrato nuevo se reparten otra vez las fotos que ya estaban.
  setLevel(level);
  const m = LEVELS[level].cells;
  const result = solve(photoFeat, n, cellFeat, m, Math.min(1200, 120 + m * 0.15), rng);
  photoOfCell = result.photoOfCell;
  cellOfPhoto.set(result.cellOfPhoto);
  const now = performance.now();
  for (let i = 0; i < n; i++) moveToCell(i, now, rng() * 500, 1500);
  dirty = true;
});

$('photoFiles').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  for (let i = 0; i < files.length; i += 20) {
    const loaded = await Promise.all(files.slice(i, i + 20).map((f) => createImageBitmap(f).catch(() => null)));
    const imgs = loaded.filter(Boolean);
    addPhotos(imgs.map((img) => (c, size) => drawCover(c, img, size, size)));
    imgs.forEach((img) => img.close());
  }
});

// Acercar y mover: rueda del mouse, arrastrar, o pellizcar con dos dedos.
function zoomAt(mx, my, factor) {
  const z = Math.min(60, Math.max(0.5, view.z * factor));
  const cx = canvas.width / 2, cy = canvas.height / 2;
  view.px = mx - cx - ((mx - cx - view.px) * z) / view.z;
  view.py = my - cy - ((my - cy - view.py) * z) / view.z;
  view.z = z;
  dirty = true;
}

const toCanvas = (e) => {
  const r = canvas.getBoundingClientRect();
  const dpr = canvas.width / r.width;
  return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr];
};

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const [mx, my] = toCanvas(e);
  zoomAt(mx, my, Math.exp(-e.deltaY * 0.0015));
}, { passive: false });

const pointers = new Map();
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, toCanvas(e));
  canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  const cur = toCanvas(e);
  if (pointers.size === 1) {
    view.px += cur[0] - prev[0];
    view.py += cur[1] - prev[1];
    dirty = true;
  } else if (pointers.size === 2) {
    const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)[1];
    const before = Math.hypot(prev[0] - other[0], prev[1] - other[1]);
    const after = Math.hypot(cur[0] - other[0], cur[1] - other[1]);
    if (before > 0) zoomAt((cur[0] + other[0]) / 2, (cur[1] + other[1]) / 2, after / before);
  }
  pointers.set(e.pointerId, cur);
});
for (const ev of ['pointerup', 'pointercancel']) {
  canvas.addEventListener(ev, (e) => {
    pointers.delete(e.pointerId);
    if (!pointers.size) canvas.classList.remove('dragging');
  });
}

// ---------- Arranque ----------

setPortrait(drawSamplePortrait);
reset();
new ResizeObserver(resize).observe(canvas);
resize();
requestAnimationFrame(frame);
