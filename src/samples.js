// Material de prueba: fotos y retrato inventados, dibujados por la propia
// página. Sirven para probar el mosaico sin depender de fotos reales.

// Generador de números al azar repetible: la misma semilla da siempre la
// misma secuencia, así la prueba se ve igual cada vez.
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hsl = (h, s, l, a = 1) =>
  `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(Math.max(2, Math.min(97, l)))}% / ${a})`;

// Dibuja una "foto" inventada de tamaño `size` en `ctx`. Imita la variedad de
// un álbum real: blanco y negro, sepia, pieles, cielos, verdes y colores vivos,
// con zonas claras y oscuras adentro.
export function drawSamplePhoto(ctx, size, rng) {
  const kind = rng();
  let h, s;
  if (kind < 0.14) { h = 0; s = 0; }
  else if (kind < 0.28) { h = 28 + rng() * 10; s = 20 + rng() * 22; }
  else if (kind < 0.5) { h = 12 + rng() * 30; s = 30 + rng() * 35; }
  else if (kind < 0.64) { h = 195 + rng() * 30; s = 35 + rng() * 35; }
  else if (kind < 0.78) { h = 80 + rng() * 60; s = 25 + rng() * 35; }
  else { h = rng() * 360; s = 30 + rng() * 50; }
  const l = 6 + rng() * 86;

  const ang = rng() * Math.PI * 2;
  const dx = (Math.cos(ang) * size) / 2, dy = (Math.sin(ang) * size) / 2;
  const d = 6 + rng() * 20;
  const bg = ctx.createLinearGradient(size / 2 - dx, size / 2 - dy, size / 2 + dx, size / 2 + dy);
  bg.addColorStop(0, hsl(h, s, l + d));
  bg.addColorStop(1, hsl(h + (rng() - 0.5) * 30, s, l - d));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const blobs = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < blobs; i++) {
    const x = rng() * size, y = rng() * size, r = size * (0.25 + rng() * 0.45);
    const bh = h + (rng() - 0.5) * 60, bl = l + (rng() - 0.5) * 50;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hsl(bh, s, bl, 0.85));
    g.addColorStop(1, hsl(bh, s, bl, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Cuatro de cada diez llevan una silueta, como una foto de una persona.
  if (rng() < 0.4) {
    const cx = size * (0.35 + rng() * 0.3);
    const skin = s === 0 ? hsl(0, 0, l + 22) : hsl(24, 42, Math.max(35, Math.min(80, l + 20)));
    ctx.fillStyle = hsl(h + 180, s * 0.6, l - 22);
    ctx.beginPath();
    ctx.ellipse(cx, size * 1.02, size * 0.3, size * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(cx, size * 0.44, size * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const PORTRAIT_W = 840;
export const PORTRAIT_H = 1050;

// Dibuja un retrato inventado, de frente, para usar como imagen objetivo.
export function drawSamplePortrait(ctx) {
  const W = PORTRAIT_W, H = PORTRAIT_H;
  const ell = (x, y, rx, ry, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#7f98b0');
  bg.addColorStop(1, '#d3bfa4');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(300, 380, 0, 300, 380, 520);
  glow.addColorStop(0, 'rgba(255,246,225,0.75)');
  glow.addColorStop(1, 'rgba(255,246,225,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Hombros, cuello y camisa
  ell(420, 1110, 420, 290, '#27303d');
  ctx.fillStyle = '#b98360';
  ctx.fillRect(345, 640, 150, 210);
  ctx.fillStyle = '#ebe6dc';
  ctx.beginPath();
  ctx.moveTo(320, 850); ctx.lineTo(420, 960); ctx.lineTo(520, 850);
  ctx.lineTo(495, 820); ctx.lineTo(345, 820);
  ctx.closePath();
  ctx.fill();

  // Pelo por detrás, cara, flequillo
  ell(420, 410, 215, 255, '#2b1e18');
  const skin = ctx.createRadialGradient(350, 420, 30, 420, 490, 300);
  skin.addColorStop(0, '#f6d3b2');
  skin.addColorStop(0.6, '#dba77f');
  skin.addColorStop(1, '#a66f4b');
  ell(420, 495, 180, 232, skin);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(420, 495, 180, 232, 0, 0, Math.PI * 2);
  ctx.clip();
  ell(400, 250, 230, 115, '#2b1e18');
  const shade = ctx.createLinearGradient(420, 0, 620, 0);
  shade.addColorStop(0, 'rgba(90,45,25,0)');
  shade.addColorStop(1, 'rgba(90,45,25,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(420, 250, 200, 500);
  ctx.restore();

  // Cejas, ojos, nariz y boca
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2b1e18';
  ctx.lineWidth = 13;
  for (const x of [345, 495]) {
    ctx.beginPath();
    ctx.moveTo(x - 42, 428); ctx.quadraticCurveTo(x, 410, x + 42, 428);
    ctx.stroke();
    ell(x, 470, 36, 17, '#f4efe8');
    ell(x, 470, 16, 16, '#35241b');
  }
  ctx.strokeStyle = 'rgba(120,65,40,0.6)';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(424, 485); ctx.lineTo(404, 572); ctx.lineTo(444, 584);
  ctx.stroke();
  ctx.strokeStyle = '#8a3c38';
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.arc(420, 610, 78, Math.PI * 0.22, Math.PI * 0.78);
  ctx.stroke();
}
