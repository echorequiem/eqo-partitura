// ambientFx.js — "atmosphere" over the background: a very light drifting haze, soft glitter rising (named
// "embers" in the code and in saved projects, shown as "Glitter" since 1.1.3) and sharp sparks that burst and fly. Purely a function of time t, so the preview and the rendered video show
// exactly the same thing, frame for frame. Intensity 0…1 (default 0.35 = subtle, just enough to feel alive).

export const DEFAULT_FX_INTENSITY = 0.35;

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_EMBERS = 160;
const EMBERS = (() => {
  const rnd = mulberry32(20261118);
  const list = [];
  for (let i = 0; i < MAX_EMBERS; i++) {
    list.push({
      x: rnd(), // start x (fraction of width)
      phase: rnd(), // where in its rise it starts
      speed: 0.035 + rnd() * 0.075, // heights per second
      sway: 0.006 + rnd() * 0.022, // horizontal wobble (fraction of width)
      swayFreq: 0.25 + rnd() * 0.6,
      swayPh: rnd() * Math.PI * 2,
      drift: (rnd() - 0.5) * 0.04, // slow sideways drift over its life
      size: 0.55 + rnd() * 1.5, // px at 1080p
      flicker: 3 + rnd() * 7,
      flickerPh: rnd() * Math.PI * 2,
      hue: rnd() // 0 = deep orange … 1 = pale yellow
    });
  }
  return list;
})();

const FOG = [
  { k: 0.0, sx: 0.031, sy: 0.019, r: 0.75, a: 1.0 },
  { k: 1.7, sx: 0.022, sy: 0.027, r: 0.6, a: 0.8 },
  { k: 3.1, sx: 0.017, sy: 0.023, r: 0.9, a: 0.7 },
  { k: 4.6, sx: 0.026, sy: 0.015, r: 0.55, a: 0.9 }
];

let sprites = null;
function getSprites() {
  if (sprites) return sprites;
  sprites = ["255,140,40", "255,180,70", "255,225,150"].map((rgb) => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, `rgba(255,250,235,1)`);
    grad.addColorStop(0.18, `rgba(${rgb},0.95)`);
    grad.addColorStop(0.45, `rgba(${rgb},0.28)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return c;
  });
  return sprites;
}

/** Normalises settings: a number (haze and glitter, as before 1.1.3) or { fog, embers, sparks } with 0…1 each (0 = off). */
export function fxLevels(opts) {
  if (typeof opts === "number") return { fog: opts, embers: opts, sparks: 0 };
  const c = (v) => Math.max(0, Math.min(1, Number(v) || 0));
  return { fog: c(opts && opts.fog), embers: c(opts && opts.embers), sparks: c(opts && opts.sparks) };
}

/** Any effect on? */
export function fxAny(opts) {
  const l = fxLevels(opts);
  return l.fog > 0 || l.embers > 0 || l.sparks > 0;
}

// sparks: now and then a burst from somewhere low in the picture; each spark is a thin hot streak along its path
// (thrown up, pulled down), white at the head, orange to red along the tail, a short star glint as it is born.
// Every burst is seeded by its number, so any time t gives the same picture (preview = video).
const SPARK_LIFE = 1.5; // s, the longest a burst lasts
function drawSparks(ctx, W, H, t, k) {
  const px = Math.max(H / 1080, 0.8); // small previews: no thinner than a pixel
  const period = 1.9 - 1.45 * k; // s between bursts
  const first = Math.max(0, Math.floor((t - SPARK_LIFE) / period));
  const last = Math.floor(t / period);
  const g = 1.1 * H; // gravity, px/s²
  ctx.lineCap = "round";
  for (let b = first; b <= last; b++) {
    const rnd = mulberry32(b * 7919 + 101);
    const t0 = b * period + rnd() * period * 0.8;
    const age = t - t0;
    if (age < 0 || age > SPARK_LIFE) continue;
    const ox = (0.08 + rnd() * 0.84) * W;
    const oy = (0.7 + rnd() * 0.32) * H;
    const n = 9 + Math.round(rnd() * (8 + 22 * k));
    const lean = (rnd() - 0.5) * 0.6; // the burst leans a little left or right
    // birth flash: a sharp four-pointed star, very short
    if (age < 0.12) {
      const f = 1 - age / 0.12;
      const r = (10 + 16 * k) * px * (0.6 + 0.4 * f);
      ctx.globalAlpha = 0.85 * f;
      ctx.strokeStyle = "rgba(255,244,214,1)";
      ctx.lineWidth = 1.8 * px;
      ctx.beginPath();
      ctx.moveTo(ox - r, oy); ctx.lineTo(ox + r, oy);
      ctx.moveTo(ox, oy - r * 1.4); ctx.lineTo(ox, oy + r * 0.6);
      ctx.stroke();
    }
    for (let i = 0; i < n; i++) {
      const life = 0.45 + rnd() * (SPARK_LIFE - 0.45);
      const ang = -Math.PI / 2 + lean + (rnd() - 0.5) * 1.9; // mostly upwards
      const sp = (0.4 + rnd() * 0.75) * H; // px/s
      const vx = Math.cos(ang) * sp;
      const vy = Math.sin(ang) * sp;
      const hot = rnd();
      if (age > life) continue;
      const a = age / life;
      const pos = (s) => [ox + vx * s, oy + vy * s + 0.5 * g * s * s];
      const tail = Math.min(age, 0.07 + 0.05 * hot);
      const [x1, y1] = pos(age);
      const [x0, y0] = pos(age - tail);
      const alpha = Math.pow(1 - a, 1.4) * (0.65 + 0.35 * Math.sin(t * 40 + i * 2.3) ** 2);
      if (alpha < 0.02) continue;
      // tail: orange → transparent; head: almost white
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, "rgba(255,90,20,0)");
      grad.addColorStop(0.55, `rgba(255,${150 + Math.round(60 * hot)},60,0.9)`);
      grad.addColorStop(1, "rgba(255,250,230,1)");
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.strokeStyle = grad;
      ctx.lineWidth = (1.6 + 1.8 * hot) * px * (1 - 0.45 * a);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      // the white-hot head
      ctx.fillStyle = "rgba(255,252,240,1)";
      ctx.beginPath();
      ctx.arc(x1, y1, (1.1 + 1.2 * hot) * px * (1 - 0.4 * a), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Draws the effect for time t (seconds) over the whole canvas W×H. `opts`: see fxLevels(). */
export function drawAmbientFx(ctx, W, H, t, opts = DEFAULT_FX_INTENSITY) {
  const { fog, embers, sparks } = fxLevels(opts);
  if ((fog <= 0 && embers <= 0 && sparks <= 0) || !(W > 0) || !(H > 0)) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = "none";

  // haze: a few huge, very faint warm-white clouds drifting slowly
  const big = Math.max(W, H);
  for (const f of fog > 0 ? FOG : []) {
    const cx = (0.5 + 0.38 * Math.sin(t * f.sx + f.k)) * W;
    const cy = (0.62 + 0.22 * Math.cos(t * f.sy + f.k * 1.3)) * H;
    const r = f.r * big;
    const a = 0.055 * fog * f.a * (0.75 + 0.25 * Math.sin(t * 0.11 + f.k));
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,236,215,${a})`);
    g.addColorStop(1, "rgba(255,236,215,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // embers: rise from below, sway, flicker, fade in and out
  const k = embers;
  const spr = getSprites();
  const count = Math.round(MAX_EMBERS * k * Math.min(1.6, (W * H) / (1920 * 1080) + 0.4));
  const px = H / 1080;
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < count; i++) {
    const e = EMBERS[i];
    const life = (t * e.speed + e.phase) % 1.15; // 0 … 1.15 of the height
    const y = H * (1.05 - life);
    const x = (e.x + Math.sin(t * e.swayFreq + e.swayPh) * e.sway + e.drift * life) * W;
    const fadeIn = Math.min(1, life / 0.15);
    const fadeOut = Math.min(1, (1.15 - life) / 0.35);
    const flick = 0.6 + 0.4 * Math.sin(t * e.flicker + e.flickerPh);
    const alpha = fadeIn * fadeOut * flick * (0.45 + 0.55 * k);
    if (alpha <= 0.01) continue;
    const s = e.size * px * 9 * (0.75 + 0.25 * flick);
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(spr[Math.min(2, Math.floor(e.hue * 3))], x - s / 2, y - s / 2, s, s);
  }
  if (sparks > 0) drawSparks(ctx, W, H, t, sparks);
  ctx.restore();
}

/** Runs the effect on a canvas that overlays an element (preview). */
export class AmbientFxOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.enabled = false;
    this.intensity = DEFAULT_FX_INTENSITY;
    this.raf = null;
    this.t0 = performance.now();
  }

  /** levels: { fog, embers, sparks } (0 = off). */
  set(levels) {
    this.intensity = fxLevels(levels);
    this.enabled = fxAny(this.intensity);
    this.canvas.style.display = this.enabled ? "block" : "none";
    if (this.enabled && !this.raf) this._loop();
  }

  _loop() {
    if (!this.enabled) { this.raf = null; return; }
    const c = this.canvas;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (w > 0 && h > 0) { // hidden pages: nothing to draw
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      this.ctx.clearRect(0, 0, c.width, c.height);
      drawAmbientFx(this.ctx, c.width, c.height, (performance.now() - this.t0) / 1000, this.intensity);
    }
    this.raf = requestAnimationFrame(() => this._loop());
  }
}
