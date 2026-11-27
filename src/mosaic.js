// Lógica del mosaico: tamaños de grilla, "huella" de color de cada foto y de
// cada celda, y el reparto de fotos en celdas.

// Cada foto y cada celda se describen con 9 zonas (3 x 3) de 3 números de color.
export const ZONES = 3;
export const F = ZONES * ZONES * 3;

// La claridad pesa un poco más que el tono, porque es lo que dibuja la cara.
const L_WEIGHT = 1.2;

// Tamaños de grilla por los que va pasando el mosaico a medida que crece.
export const LEVELS = [4, 6, 8, 10, 12, 15, 18, 22, 27, 33, 40, 48, 58, 70, 84].map((cols) => {
  const rows = Math.round(cols * 1.25);
  return { cols, rows, cells: cols * rows };
});

export const MAX_PHOTOS = LEVELS[LEVELS.length - 1].cells;

// La grilla más chica en la que entran `count` fotos.
export function levelIndexFor(count) {
  for (let i = 0; i < LEVELS.length; i++) if (LEVELS[i].cells >= count) return i;
  return LEVELS.length - 1;
}

const lin = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

// Convierte un color de pantalla a Oklab, un espacio donde la distancia entre
// dos colores se parece a la diferencia que percibe el ojo.
function writeOklab(r8, g8, b8, out, off) {
  const r = lin[r8 | 0], g = lin[g8 | 0], b = lin[b8 | 0];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  out[off] = (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s) * L_WEIGHT;
  out[off + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  out[off + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}

// Calcula la huella de un rectángulo de una imagen: el color promedio de cada
// una de sus 9 zonas. `data` son los píxeles (RGBA) y `w` el ancho de la imagen.
// Devuelve además el color promedio de todo el rectángulo.
export function features(data, w, x0, y0, rw, rh, out, off) {
  let tr = 0, tg = 0, tb = 0;
  for (let zy = 0; zy < ZONES; zy++) {
    const ya = Math.floor(y0 + (zy * rh) / ZONES);
    const yb = Math.max(ya + 1, Math.floor(y0 + ((zy + 1) * rh) / ZONES));
    for (let zx = 0; zx < ZONES; zx++) {
      const xa = Math.floor(x0 + (zx * rw) / ZONES);
      const xb = Math.max(xa + 1, Math.floor(x0 + ((zx + 1) * rw) / ZONES));
      let r = 0, g = 0, b = 0;
      for (let y = ya; y < yb; y++) {
        let i = (y * w + xa) * 4;
        for (let x = xa; x < xb; x++, i += 4) {
          r += data[i]; g += data[i + 1]; b += data[i + 2];
        }
      }
      const n = (xb - xa) * (yb - ya);
      r /= n; g /= n; b /= n;
      tr += r; tg += g; tb += b;
      writeOklab(r, g, b, out, off + (zy * ZONES + zx) * 3);
    }
  }
  const z = ZONES * ZONES;
  return [Math.round(tr / z), Math.round(tg / z), Math.round(tb / z)];
}

// Qué tan distinta es la foto `p` de la celda `c` (0 = idénticas).
function dist(pf, p, cf, c) {
  let d = 0;
  for (let k = 0, i = p * F, j = c * F; k < F; k++, i++, j++) {
    const e = pf[i] - cf[j];
    d += e * e;
  }
  return d;
}

function meanL(feat, i) {
  let s = 0;
  for (let k = 0; k < F; k += 3) s += feat[i * F + k];
  return s;
}

// La celda libre que mejor le queda a una foto nueva.
export function bestFreeCell(pf, p, cf, m, photoOfCell) {
  let best = -1, bestD = Infinity;
  for (let c = 0; c < m; c++) {
    if (photoOfCell[c] !== -1) continue;
    const d = dist(pf, p, cf, c);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

// Reparto completo: decide en qué celda va cada una de las `n` fotos dentro de
// una grilla de `m` celdas (m >= n) para que el conjunto se parezca lo más
// posible al retrato.
//
// Arranca emparejando fotos y celdas de claridad parecida y después prueba
// intercambios al azar, quedándose con cada uno que mejora el resultado,
// durante `budgetMs` milisegundos.
export function solve(pf, n, cf, m, budgetMs, rng) {
  const photoOfCell = new Int32Array(m).fill(-1);

  // Si sobran celdas, se eligen al azar cuáles arrancan ocupadas.
  const cells = Array.from({ length: m }, (_, i) => i);
  for (let i = m - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  const cellL = new Float32Array(m);
  for (let c = 0; c < m; c++) cellL[c] = meanL(cf, c);
  const photoL = new Float32Array(n);
  for (let p = 0; p < n; p++) photoL[p] = meanL(pf, p);

  const used = cells.slice(0, n).sort((a, b) => cellL[a] - cellL[b]);
  const photos = Array.from({ length: n }, (_, i) => i).sort((a, b) => photoL[a] - photoL[b]);
  for (let i = 0; i < n; i++) photoOfCell[used[i]] = photos[i];

  const end = performance.now() + budgetMs;
  while (m > 1) {
    for (let it = 0; it < 4000; it++) {
      const a = Math.floor(rng() * m);
      const b = Math.floor(rng() * m);
      const pa = photoOfCell[a], pb = photoOfCell[b];
      if (a === b || (pa === -1 && pb === -1)) continue;
      let cur = 0, neu = 0;
      if (pa !== -1) { cur += dist(pf, pa, cf, a); neu += dist(pf, pa, cf, b); }
      if (pb !== -1) { cur += dist(pf, pb, cf, b); neu += dist(pf, pb, cf, a); }
      if (neu < cur) { photoOfCell[a] = pb; photoOfCell[b] = pa; }
    }
    if (performance.now() >= end) break;
  }

  const cellOfPhoto = new Int32Array(n);
  for (let c = 0; c < m; c++) if (photoOfCell[c] !== -1) cellOfPhoto[photoOfCell[c]] = c;
  return { photoOfCell, cellOfPhoto };
}
