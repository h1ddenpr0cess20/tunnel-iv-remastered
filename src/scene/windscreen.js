/**
 * The cab you look out of, and the glass in front of you: two canvases over the 3D view.
 *
 *  #cab    the window frame (the pillars, the roof edge and the dash with its dials), drawn once for each size of window;
 *  #glass  everything on the glass, every frame: frost creeping in from the edges, snow that lands and clings, the two wipers
 *          sweeping it clean, and the flash and fade when you crash.
 */
const TAU = Math.PI * 2;
const WIPE_SWEEP = 1.1;      // seconds the wipers take across and back; they rest the rest of the cycle

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Frost: ice growing in from the edges as feathered crystals, white and faintly blue, on a clear glass. */
function paintFrost(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const rnd = rng(7);
  // A haze, thick at the edges and clear in the middle.
  const haze = g.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.3, w / 2, h * 0.48, Math.hypot(w, h) * 0.55);
  haze.addColorStop(0, 'rgba(210,235,255,0)'); haze.addColorStop(0.6, 'rgba(210,235,255,0.03)'); haze.addColorStop(1, 'rgba(220,240,255,0.26)');
  g.fillStyle = haze; g.fillRect(0, 0, w, h);
  const n = Math.round((w + h) / 26);
  // Sparkle: tiny bright facets in the thick of it.
  for (let i = 0; i < n * 12; i++) {
    const x = rnd() * w, y = rnd() * h;
    const edge = Math.min(x, w - x, y, h - y) / (Math.min(w, h) * 0.3);
    if (rnd() > 0.6 - edge * 0.5) continue;
    g.fillStyle = `rgba(255,255,255,${0.2 + 0.4 * rnd()})`;
    g.fillRect(x, y, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
  }
  return c;
}

/** The window frame: roof edge, pillars either side, and the dash with its dials, in the dark. Transparent where the glass is. */
function paintCab(canvas, w, h) {
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  const ink = 'rgba(8,11,16,';
  // The roof edge (the header).
  const roof = g.createLinearGradient(0, 0, 0, h * 0.05);
  roof.addColorStop(0, ink + '0.97)'); roof.addColorStop(0.7, ink + '0.8)'); roof.addColorStop(1, ink + '0)');
  g.fillStyle = roof; g.fillRect(0, 0, w, h * 0.05);
  // The pillars: slanted in at the top, a highlight along the glass side.
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? 0 : w, dir = -side;
    const top = w * 0.04, bottom = w * 0.02, lean = w * 0.012;
    g.beginPath();
    g.moveTo(x0, 0); g.lineTo(x0 + dir * (top + lean), 0);
    g.lineTo(x0 + dir * bottom, h * 0.94); g.lineTo(x0, h * 0.94); g.closePath();
    const p = g.createLinearGradient(x0, 0, x0 + dir * (top + lean), 0);
    p.addColorStop(0, ink + '0.97)'); p.addColorStop(0.8, 'rgba(14,20,28,0.95)'); p.addColorStop(1, 'rgba(34,48,60,0.9)');
    g.fillStyle = p; g.fill();
    g.strokeStyle = 'rgba(120,170,190,0.18)'; g.lineWidth = Math.max(1, w * 0.0012);
    g.beginPath(); g.moveTo(x0 + dir * (top + lean), 0); g.lineTo(x0 + dir * bottom, h * 0.94); g.stroke();
  }
  // The dash, low, with its top edge curving up to the middle, and a soft glare where the glass reflects it.
  const dashTop = h * 0.965;
  g.beginPath();
  g.moveTo(0, h); g.lineTo(0, dashTop + h * 0.02);
  g.quadraticCurveTo(w / 2, dashTop - h * 0.035, w, dashTop + h * 0.02);
  g.lineTo(w, h); g.closePath();
  const dash = g.createLinearGradient(0, dashTop - h * 0.03, 0, h);
  dash.addColorStop(0, 'rgba(26,32,40,0.98)'); dash.addColorStop(0.25, 'rgba(10,13,18,0.99)'); dash.addColorStop(1, 'rgba(3,4,7,1)');
  g.fillStyle = dash; g.fill();
  g.strokeStyle = 'rgba(150,200,215,0.22)'; g.lineWidth = Math.max(1, h * 0.003);
  g.beginPath(); g.moveTo(0, dashTop + h * 0.02); g.quadraticCurveTo(w / 2, dashTop - h * 0.035, w, dashTop + h * 0.02); g.stroke();
  // Soft darkening round the whole view: the cab's own dark.
  const vig = g.createRadialGradient(w / 2, h * 0.5, Math.min(w, h) * 0.45, w / 2, h * 0.5, Math.hypot(w, h) * 0.62);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = vig; g.fillRect(0, 0, w, h);
}

/**
 * `windscreen(cabCanvas, glassCanvas)` then, every frame, `update(S, dt, t)` (S the game's state). `reduceMotion` keeps the
 * wipers and the snow gentler.
 */
export function createWindscreen(cabCanvas, glassCanvas, { reduceMotion = false } = {}) {
  const g = glassCanvas.getContext('2d');
  let w = 0, h = 0, dpr = 1;
  let frost = null;
  const wet = document.createElement('canvas');
  const wg = wet.getContext('2d');
  const rnd = rng(99);
  let lastPhase = 0, splatDebt = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const nw = Math.max(1, Math.round(glassCanvas.clientWidth * dpr)), nh = Math.max(1, Math.round(glassCanvas.clientHeight * dpr));
    if (nw === w && nh === h) return;
    w = nw; h = nh;
    glassCanvas.width = w; glassCanvas.height = h;
    wet.width = w; wet.height = h;
    frost = paintFrost(w, h);
    paintCab(cabCanvas, w, h);
  }

  // The wipers: two arms from pivots low on the dash, swept through an arc; at rest they lie flat to the left.
  const PARK = -1.53, TOP = 0.62;
  const angleAt = (phase) => {
    if (phase >= WIPE_SWEEP) return PARK;
    const u = phase / WIPE_SWEEP;
    return PARK + (TOP - PARK) * Math.sin(Math.PI * u);
  };
  const pivots = () => [[w * 0.34, h * 1.01, h * 0.8], [w * 0.62, h * 1.01, h * 0.7]];

  function splat() {
    // A flake lands: a soft white blot, some big and wet, most small.
    const x = w * (0.05 + 0.9 * rnd()), y = h * (0.1 + 0.85 * Math.pow(rnd(), 0.8));
    const r = (0.8 + 7 * Math.pow(rnd(), 3)) * dpr;
    const a = 0.25 + 0.5 * rnd();
    const grad = wg.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(235,246,255,${a})`); grad.addColorStop(0.6, `rgba(215,235,252,${a * 0.6})`); grad.addColorStop(1, 'rgba(210,230,250,0)');
    wg.fillStyle = grad;
    wg.beginPath(); wg.ellipse(x, y, r, r * (0.8 + 0.3 * rnd()), rnd() * TAU, 0, TAU); wg.fill();
  }

  return {
    resize,
    update(S, dt, t) {
      resize();
      g.clearRect(0, 0, w, h);
      if (!S) return;
      const running = S.mode === 'run' || S.mode === 'dying' || S.mode === 'title';
      // Snow lands on the glass, faster the faster you go, and slowly melts.
      if (!S.paused && running) {
        splatDebt += dt * (reduceMotion ? 5 : 16 + S.speed * 1.4);
        while (splatDebt >= 1) { splat(); splatDebt -= 1; }
        wg.globalCompositeOperation = 'destination-out';
        wg.fillStyle = `rgba(0,0,0,${Math.min(1, dt * 0.05)})`;
        wg.fillRect(0, 0, w, h);
      }
      // The wipers clear the sector they sweep through.
      const phase = S.wiper ?? 0;
      const now = angleAt(phase), was = angleAt(lastPhase);
      lastPhase = phase;
      wg.globalCompositeOperation = 'destination-out';
      wg.fillStyle = 'rgba(0,0,0,1)';
      if (Math.abs(now - was) > 1e-4 && Math.abs(now - was) < 1.2) {
        for (const [px, py, L] of pivots()) {
          wg.beginPath(); wg.moveTo(px, py);
          for (let i = 0; i <= 6; i++) { const a = was + (now - was) * (i / 6); wg.lineTo(px + Math.sin(a) * L * 1.06, py - Math.cos(a) * L * 1.06); }
          wg.closePath(); wg.fill();
        }
      }
      wg.globalCompositeOperation = 'source-over';

      // Frost round the edges, a little thicker as the night goes on, then the snow on the glass.
      g.globalAlpha = Math.min(0.9, 0.5 + t * 0.0006);
      g.drawImage(frost, 0, 0);
      g.globalAlpha = 1;
      g.drawImage(wet, 0, 0);

      // The wipers themselves: a thin arm and a blade along its outer part.
            for (const [px, py, L] of pivots()) {
        const sx = Math.sin(now), sy = -Math.cos(now);
        g.strokeStyle = 'rgba(8,10,14,0.96)';
        g.lineWidth = Math.max(2, w * 0.0035);
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + sx * L, py + sy * L); g.stroke();
        g.lineWidth = Math.max(3, w * 0.0055);
        g.beginPath(); g.moveTo(px + sx * L * 0.3, py + sy * L * 0.3); g.lineTo(px + sx * L, py + sy * L); g.stroke();
        g.strokeStyle = 'rgba(120,170,190,0.25)';
        g.lineWidth = Math.max(1, w * 0.0012);
        g.beginPath(); g.moveTo(px + sx * L * 0.3, py + sy * L * 0.3 - 1); g.lineTo(px + sx * L, py + sy * L - 1); g.stroke();
      }

      // A crash: the white flash, then the dark closing in.
      if (S.flash > 0.01) { g.fillStyle = `rgba(235,248,255,${Math.min(0.92, S.flash * 0.9)})`; g.fillRect(0, 0, w, h); }
      if (S.fade > 0.01) { g.fillStyle = `rgba(3,6,12,${Math.min(0.94, S.fade)})`; g.fillRect(0, 0, w, h); }
    },
  };
}
