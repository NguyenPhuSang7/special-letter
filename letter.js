// Special Letter: browser port of letter.py.
// The sealed envelope waits until the visitor presses it, then burns away
// and its embers rebuild as a rose. Everything is drawn as coloured
// monospace characters on one <canvas>.
'use strict';
(() => {
  // The letter and rose live in a fixed square "core" scene. The character
  // grid around it grows to the screen's shape (taller on phones, wider on
  // desktops) so the stars and light rays reach every edge.
  const CW = 7;
  const CH = 13;
  const ROWS0 = 46;
  const COLS0 = Math.floor(ROWS0 * CH / CW);
  const MAX_STRETCH = 2.4;

  function gridFor(vw, vh) {
    const a = vw / vh;
    const core = (COLS0 * CW) / (ROWS0 * CH);
    if (a < core) {
      const rows = Math.round((COLS0 * CW) / a / CH);
      return { cols: COLS0, rows: Math.min(Math.max(rows, ROWS0), Math.round(ROWS0 * MAX_STRETCH)) };
    }
    const cols = Math.round((ROWS0 * CH) * a / CW);
    return { cols: Math.min(Math.max(cols, COLS0), Math.round(COLS0 * MAX_STRETCH)), rows: ROWS0 };
  }

  function boot(opts) {
  // ---------------------------------------------------------------- timing
  const FPS = 30;
  const STEP = 1 / FPS;
  const D2R = Math.PI / 180;

  const T_ENV_IN = 1.6;
  const T_CLICK = 4.55;
  const T_BURN = T_CLICK + 0.12;
  const T_SPREAD = 3.4;
  const T_R0 = T_BURN + 2.3;
  const T_FORM = 3.8;
  const T_GLOW = T_R0 + 1.8;
  const T_FIRE_END = T_BURN + T_SPREAD + 2.2;
  const T_DONE = T_GLOW + 3.6;

  // ------------------------------------------------------------- helpers
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32(21);
  const uni = (a, b) => a + (b - a) * rnd();
  const rint = (n) => Math.floor(rnd() * n);
  const fmod = (a, b) => ((a % b) + b) % b;
  const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
  const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const sc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const hypot = Math.hypot;
  const { sin, cos, exp, abs, floor, PI } = Math;

  // ---------------------------------------------------------------- grid
  const W0 = COLS0 * CW;
  const H0 = ROWS0 * CH;
  const { cols: COLS, rows: ROWS } = opts.grid;
  const N = ROWS * COLS;
  const W = COLS * CW;
  const H = ROWS * CH;
  const OX = floor((COLS - COLS0) / 2) * CW;
  const OY = floor((ROWS - ROWS0) / 2) * CH;
  const S = H0 / 640;
  const FONT_PX = 11.5;

  const BG = [0.010, 0.007, 0.012];

  const LV = 40;
  const HX = new Array(LV * LV * LV);
  function hexc(c) {
    const a = (clamp(c[0]) * (LV - 0.01)) | 0;
    const b = (clamp(c[1]) * (LV - 0.01)) | 0;
    const d = (clamp(c[2]) * (LV - 0.01)) | 0;
    const k = (a * LV + b) * LV + d;
    let s = HX[k];
    if (s === undefined) {
      const f = 255 / (LV - 1);
      s = 'rgb(' + ((a * f) | 0) + ',' + ((b * f) | 0) + ',' + ((d * f) | 0) + ')';
      HX[k] = s;
    }
    return s;
  }

  // value noise
  const P_ = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = rint(i + 1); const t = P_[i]; P_[i] = P_[j]; P_[j] = t; }
  const N_ = Array.from({ length: 256 }, () => uni(-1, 1));
  function vn(x, y) {
    let xi = floor(x), yi = floor(y);
    const xf = x - xi, yf = y - yi;
    xi &= 255; yi &= 255;
    const x1 = (xi + 1) & 255, y1 = (yi + 1) & 255;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = N_[P_[(P_[xi] + yi) & 255]];
    const b = N_[P_[(P_[x1] + yi) & 255]];
    const c = N_[P_[(P_[xi] + y1) & 255]];
    const d = N_[P_[(P_[x1] + y1) & 255]];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const nz = (t, a = 1) => (sin(t * 2.1 * a) + 0.7 * sin(t * 3.3 * a + 1.7) + 0.4 * sin(t * 5.7 * a + 0.6)) / 2.1;

  const HS = new Float64Array(N).map(() => rnd());
  const HS2 = new Float64Array(N).map(() => rnd());

  function rampLut(stops, n = 64) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const v = i / (n - 1);
      for (let k = 0; k < stops.length - 1; k++) {
        const [a, ca] = stops[k];
        const [b, cb] = stops[k + 1];
        if (v <= b) { out.push(mix(ca, cb, (v - a) / (b - a))); break; }
      }
    }
    return out;
  }

  const LUT = rampLut([
    [0.00, [0.30, 0.01, 0.00]],
    [0.18, [0.78, 0.05, 0.01]],
    [0.38, [1.00, 0.24, 0.02]],
    [0.60, [1.00, 0.52, 0.05]],
    [0.80, [1.00, 0.80, 0.26]],
    [1.00, [1.00, 0.98, 0.82]],
  ]);
  const RLUT = rampLut([
    [0.00, [0.10, 0.00, 0.02]],
    [0.22, [0.34, 0.01, 0.05]],
    [0.45, [0.66, 0.04, 0.09]],
    [0.68, [0.90, 0.09, 0.15]],
    [0.88, [1.00, 0.24, 0.26]],
    [1.00, [1.00, 0.55, 0.52]],
  ]);
  const RCH = '-=+*#%&@8';
  const SMOKE_C = [0.50, 0.44, 0.44];
  const BLUE = rampLut([
    [0.00, [0.01, 0.03, 0.16]],
    [0.25, [0.03, 0.14, 0.52]],
    [0.50, [0.10, 0.38, 0.95]],
    [0.75, [0.50, 0.78, 1.00]],
    [1.00, [1.00, 1.00, 1.00]],
  ]);

  // ------------------------------------------------------------ envelope
  const CX = OX + W0 / 2;
  const EW = 0.76 * W0;
  const EH = 0.74 * EW;
  const ECY = OY + 0.55 * H0;
  const EX0 = CX - EW / 2, EX1 = CX + EW / 2;
  const EY0 = ECY - EH / 2, EY1 = ECY + EH / 2;
  const FLAP_H = 0.50 * EH;
  const TIPY = EY0 + FLAP_H;
  const HR = 0.062 * H0;
  const HCY = TIPY - 0.25 * HR;
  const XPL = CX - 0.17 * EW, XPR = CX + 0.17 * EW;
  const YPL = EY0 + FLAP_H * (1 - 0.17 * EW / (EW / 2));
  const IGX = CX, IGY = HCY;

  const GLYPH = {
    F: ['###', '#..', '##.', '#..', '#..'],
    O: ['###', '#.#', '#.#', '#.#', '###'],
    R: ['##.', '#.#', '##.', '#.#', '#.#'],
    Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
    U: ['#.#', '#.#', '#.#', '#.#', '###'],
    ' ': ['...', '...', '...', '...', '...'],
  };
  const TEXT = 'FOR YOU';
  const TXT = ['', '', '', '', ''];
  [...TEXT].forEach((ch, i) => {
    for (let k = 0; k < 5; k++) TXT[k] += GLYPH[ch][k] + (i < TEXT.length - 1 ? '.' : '');
  });
  const TW = TXT[0].length;
  const TC0 = Math.trunc(CX / CW - TW);
  const TR0 = Math.trunc((HCY + 1.2 * HR) / CH) + 2;

  function ink(r, c) {
    const px = floor((c - TC0) / 2);
    const py = r - TR0;
    return c >= TC0 && px >= 0 && px < TW && py >= 0 && py < 5 && TXT[py][px] === '#';
  }

  const PAPER = '#%&@8';
  const FLAPC = [0.85, 0.67, 0.44];
  const SIDEC = [0.66, 0.48, 0.29];
  const BOTC = [0.78, 0.60, 0.38];
  const INK = [0.14, 0.08, 0.05];
  const INKT = [0.24, 0.12, 0.06];
  const STRIPE = [[0.74, 0.17, 0.15], [0.93, 0.88, 0.76], [0.17, 0.29, 0.64]];

  function heartF(hx, hy, s) {
    const X = hx / s;
    const Y = (hy - 0.25) / s + 0.25;
    const q = X * X + Y * Y - 1;
    return q * q * q - X * X * Y * Y * Y;
  }
  function inSeal(x, y) {
    const hx = (x - CX) / HR, hy = (HCY - y) / HR;
    return hx > -1.4 && hx < 1.4 && hy > -1.3 && hy < 1.6 && heartF(hx, hy, 1) <= 0;
  }

  function envStyle(r, c, x, y, hs, hs2) {
    if (x < EX0 || x > EX1 || y < EY0 || y > EY1) return null;
    const hx = (x - CX) / HR, hy = (HCY - y) / HR;
    if (hx > -1.4 && hx < 1.4 && hy > -1.3 && hy < 1.6 && heartF(hx, hy, 1) <= 0) {
      const k = clamp(0.5 - 0.30 * hx + 0.28 * hy);
      if (heartF(hx, hy, 0.90) > 0) return ['#', [0.50, 0.13, 0.28]];
      if (heartF(hx, hy, 0.70) > 0) return ['&%#'[floor(hs * 3) % 3], mix([0.86, 0.40, 0.58], [1.0, 0.74, 0.86], k)];
      if ((hx + 0.40) ** 2 + (hy - 0.60) ** 2 < 0.045) return ['*', [1.0, 0.93, 0.97]];
      return [hs2 > 0.82 ? '%' : '@', mix([0.74, 0.24, 0.44], [0.97, 0.60, 0.76], k)];
    }
    if (ink(r, c)) return ['@', INKT];
    if (ink(r - 1, c - 1)) return ['%', [0.45, 0.29, 0.15]];
    const fh = FLAP_H * (1 - abs(x - CX) / (EW / 2));
    const dfl = EY0 + fh - y;
    if (abs(dfl) < 0.45 * CH) return [x < CX ? '\\' : '/', INK];
    let side = false;
    if (dfl < 0) {
      if (x <= XPL) {
        const yl = EY1 + (YPL - EY1) * (x - EX0) / (XPL - EX0);
        if (abs(y - yl) < 0.45 * CH) return ['/', INK];
        side = y < yl;
      } else if (x >= XPR) {
        const yr = YPL + (EY1 - YPL) * (x - XPR) / (EX1 - XPR);
        if (abs(y - yr) < 0.45 * CH) return ['\\', INK];
        side = y < yr;
      }
    }
    if (x < EX0 + 1.3 * CW || x > EX1 - 1.3 * CW || y < EY0 + 0.9 * CH || y > EY1 - 0.9 * CH) {
      return ['/', STRIPE[floor(((c + r) % 6) / 2)]];
    }
    const base = dfl >= 0 ? FLAPC : (side ? SIDEC : BOTC);
    let k = (1.06 - 0.20 * (y - EY0) / EH) * (0.88 + 0.24 * hs2);
    if (dfl < 0 && dfl > -1.4 * CH) k *= 0.72 + 0.20 * (-dfl) / (1.4 * CH);
    else if (dfl > 0.45 * CH && dfl < 1.4 * CH) k *= 1.07;
    return [PAPER[floor(hs * PAPER.length) % PAPER.length], sc(base, k)];
  }

  const raw = [];
  const SHD = [];
  for (let r = 0; r < ROWS; r++) {
    const y = (r + 0.5) * CH;
    for (let c = 0; c < COLS; c++) {
      const x = (c + 0.5) * CW;
      const i = r * COLS + c;
      const s = envStyle(r, c, x, y, HS[i], HS2[i]);
      if (s) raw.push({ r, c, ch: s[0], col: s[1], x, y });
      else if (x >= EX0 + 0.9 * CW && x <= EX1 + 1.8 * CW && y >= EY0 + 0.8 * CH && y <= EY1 + 2.0 * CH) SHD.push({ r, c, x, y });
    }
  }
  let MAXD = 0;
  for (const e of raw) MAXD = Math.max(MAXD, hypot(e.x - IGX, e.y - IGY));
  const ENVC = [];
  const SEALC = [];
  for (const e of raw) {
    const d = hypot(e.x - IGX, e.y - IGY);
    const nzv = vn(e.x * 0.035 + 4, e.y * 0.035 + 9) * 0.5 + 0.5;
    const tb = T_SPREAD * (d / MAXD) ** 0.92 + 0.6 * nzv * Math.min(1, d / (0.12 * H0));
    const i = e.r * COLS + e.c;
    ENVC.push({ i, ch: e.ch, col: e.col, tb, hs: HS[i], hs2: HS2[i], x: e.x, y: e.y });
    if (inSeal(e.x, e.y)) SEALC.push(i);
  }
  const ENV_SORTED = [...ENVC].sort((a, b) => a.tb - b.tb);
  const TBS = ENV_SORTED.map((e) => e.tb);
  const SHDC = SHD.map(({ r, c, x, y }) => {
    const d = hypot(x - IGX, y - IGY);
    const tb = T_SPREAD * (d / MAXD) ** 0.92;
    const ex = Math.max(0, x - EX1, EX0 - x);
    const ey = Math.max(0, y - EY1, EY0 - y);
    const f = 1 - clamp(hypot(ex, ey) / (2 * CW));
    const i = r * COLS + c;
    return { i, ch: f > 0.45 ? ':' : '.', col: sc([0.12, 0.08, 0.06], 0.35 + 0.65 * f), tb, hs: HS[i] };
  });

  const BED = [];
  const RB0 = Math.trunc(EY1 / CH) + 1;
  for (const rr of [RB0, RB0 + 1]) {
    if (rr >= ROWS) continue;
    for (let c = 0; c < COLS; c++) {
      const x = (c + 0.5) * CW;
      const u = 1 - ((x - CX) / (EW * 0.5)) ** 2;
      if (u > 0.12) BED.push({ i: rr * COLS + c, x, y: (rr + 0.5) * CH, shp: Math.sqrt(u), hs: HS[rr * COLS + c], top: rr === RB0 });
    }
  }

  // ---------------------------------------------------------------- rose
  const RX = CX;
  const RR = 0.175 * H0;
  const RY = OY + 0.290 * H0;
  const STEM_Y1 = OY + 0.885 * H0;
  const HEAD_B = RY + 1.38 * RR;
  const TOP_Y = RY - 1.1 * RR;
  const STEM_HW = 0.80 * CW;

  const LAYERS = [
    [1.00, 5, 0.00, 0.17],
    [0.82, 5, 0.90, 0.16],
    [0.65, 4, 1.70, 0.15],
    [0.49, 3, 2.40, 0.13],
  ];
  const LBASE = [0.34, 0.40, 0.46, 0.52];
  const SPIR_R = 0.30;
  const SEPALS = [
    [-0.55, 1.00, 212, 1.00, 0.13, -0.10],
    [-0.22, 1.10, 245, 0.90, 0.11, -0.08],
    [0.55, 1.00, -32, 1.00, 0.13, 0.10],
    [0.22, 1.10, -65, 0.90, 0.11, 0.08],
    [0.00, 1.15, 270, 0.72, 0.10, 0.00],
  ];
  const LEAVES = [
    [2.10, 150, 1.55, 0.36, 0.16],
    [2.70, 28, 1.45, 0.33, -0.14],
    [3.10, 155, 1.10, 0.26, 0.12],
  ];
  const THORNS = [[OY + 0.60 * H0, 1], [OY + 0.69 * H0, -1], [OY + 0.77 * H0, 1]];
  const GREEN_D = [0.03, 0.14, 0.05];
  const GREEN_L = [0.14, 0.45, 0.18];

  const stemX = (y) => RX + 0.016 * H0 * sin((y - RY) / (0.17 * H0));

  function leafHit(x, y, ax, ay, ang, L, Wd, bend) {
    const ca = cos(ang * D2R), sa = sin(ang * D2R);
    const dx = x - ax, dy = y - ay;
    const s = (dx * ca - dy * sa) / L;
    if (s < 0 || s > 1) return null;
    const v = dx * sa + dy * ca - bend * L * s * s;
    const w = Wd * sin(PI * s ** 0.7) * (1 + 0.07 * sin(s * 38));
    if (w <= 0.3 || abs(v) > w) return null;
    return [s, v / w];
  }

  function layerB(k, th) {
    const [R, n, ph, amp] = LAYERS[k];
    const s = fmod((th + ph) * n / (2 * PI), 1);
    return [R * (1 - amp * (1 - s ** 0.55)), s];
  }

  function roseSample(x, y) {
    const dx = x - RX, dy = y - RY;
    for (const [ax, ay, ang, L, Wd, bend] of SEPALS) {
      const h = leafHit(x, y, RX + ax * RR, RY + ay * RR, ang, L * RR, Wd * RR, bend);
      if (h) return ['sepal', h[0], h[1]];
    }
    const ex = dx / RR, ey = dy / (RR * 0.84);
    const uu = hypot(ex, ey);
    if (uu <= 1.18) {
      const th = Math.atan2(ey, ex);
      const Rth = 1 + 0.045 * cos(5 * th + 0.7) + 0.03 * cos(8 * th + 2.1);
      const u = uu / Rth;
      if (u <= 1) {
        if (u < SPIR_R) return ['spiral', u / SPIR_R, th];
        for (let k = LAYERS.length - 1; k >= 0; k--) {
          if (u <= layerB(k, th)[0]) return ['petal', k, u, th];
        }
      }
    }
    const cx2 = dx / (RR * 0.78);
    const cy2 = (dy - RR * 0.70) / (RR * 0.74);
    if (cx2 * cx2 + cy2 * cy2 <= 1) return ['cup', cx2, cy2];
    const rx = dx / (RR * 0.20), ry = (dy - RR * 1.42) / (RR * 0.18);
    if (rx * rx + ry * ry <= 1) return ['recept', rx, ry];
    if (y >= HEAD_B - 0.1 * RR && y <= STEM_Y1) {
      const sxv = stemX(y);
      if (abs(x - sxv) <= STEM_HW) return ['stem', (x - sxv) / STEM_HW, y];
      for (const [ty, sg] of THORNS) {
        const f = (y - ty) / (0.028 * H0);
        if (f >= 0 && f <= 1) {
          const e = (x - sxv) * sg - STEM_HW;
          if (e >= 0 && e <= 2.6 * CW * f) return ['thorn', sg];
        }
      }
      for (const [ay, ang, L, Wd, bend] of LEAVES) {
        const ayy = RY + ay * RR;
        const h = leafHit(x, y, stemX(ayy), ayy, ang, L * RR, Wd * RR, bend);
        if (h) return ['leaf', h[0], h[1]];
      }
    }
    return null;
  }

  const rch = (I) => RCH[floor(clamp(0.20 + 0.80 * I) * (RCH.length - 0.01))];
  const contrast = (I) => clamp(0.52 + (I - 0.45) * 1.45);

  function roseStyle(smp, hs, hs2) {
    const kind = smp[0];
    if (kind === 'spiral') {
      const [, u, th] = smp;
      const p = u * 2.6 + th / (2 * PI);
      const f = p - floor(p);
      let I = 0.26 + 0.62 * f ** 1.3;
      if (f < 0.16) I *= 0.25 + f * 4.7;
      I *= 0.60 + 0.40 * u;
      I *= 0.74 + 0.52 * (0.5 + 0.5 * cos(th + 2.36));
      I = contrast(clamp(I * (0.94 + 0.12 * hs)));
      return [rch(I), RLUT[floor(I * 63)]];
    }
    if (kind === 'petal') {
      const [, k, u, th] = smp;
      const [b, s] = layerB(k, th);
      const w = u / b;
      let I = LBASE[k] + 0.30 * w ** 2;
      if (w > 0.88) I += 0.34 * (w - 0.88) / 0.12;
      const bn = k + 1 < LAYERS.length ? layerB(k + 1, th)[0] : SPIR_R;
      const g = u - bn;
      if (g < 0.10) I *= 0.25 + 7.5 * Math.max(0, g);
      if (s < 0.16) I *= 0.40 + 3.75 * s;
      else if (s > 0.92) I += 0.12;
      const lit = 0.5 + 0.5 * cos(th + 2.36);
      I *= 0.72 + 0.56 * lit;
      I = contrast(clamp(I * (0.94 + 0.12 * hs)));
      if (hs2 > 0.985 && w > 0.5) return ['*', [1.0, 0.72, 0.66]];
      return [rch(I), RLUT[floor(I * 63)]];
    }
    if (kind === 'cup') {
      const [, cx2, cy2] = smp;
      const seam = abs(sin((cx2 * 1.6 + cy2 * 0.4) * PI * 1.5));
      let I = 0.36 + 0.20 * (-cx2) + 0.08 * (-cy2);
      I *= 0.55 + 0.45 * seam ** 0.6;
      I *= 1 - 0.35 * (cx2 * cx2 + cy2 * cy2) * 0.8;
      I = contrast(clamp(I * (0.9 + 0.2 * hs)));
      return [rch(I), RLUT[floor(I * 63)]];
    }
    if (kind === 'recept') return ['@', mix([0.06, 0.20, 0.08], [0.14, 0.42, 0.17], clamp(0.5 - 0.5 * smp[1]))];
    if (kind === 'stem') return [hs < 0.85 ? '|' : ':', mix(GREEN_D, GREEN_L, clamp(0.5 - 0.5 * smp[1]))];
    if (kind === 'thorn') return [smp[1] > 0 ? '>' : '<', [0.62, 0.12, 0.08]];
    const s = smp[1], v = smp[2];
    if (abs(v) < 0.10) return [':', [0.22, 0.62, 0.28]];
    const vein = fmod(s * 7.0 - abs(v) * 1.5, 1);
    if (vein < 0.10 && kind === 'leaf') return [':', [0.17, 0.52, 0.22]];
    let t = clamp(1 - abs(v)) ** 1.2 * 0.8 + 0.2 * hs;
    t *= 0.8 + 0.4 * (0.5 + 0.5 * v);
    return ['#%&'[floor(hs * 3) % 3], mix(GREEN_D, GREEN_L, clamp(t))];
  }

  const RAWR = [];
  const ROSEMASK = new Uint8Array(N);
  for (let r = 0; r < ROWS; r++) {
    const y = (r + 0.5) * CH;
    for (let c = 0; c < COLS; c++) {
      const x = (c + 0.5) * CW;
      const smp = roseSample(x, y);
      if (smp) {
        const i = r * COLS + c;
        RAWR.push({ r, c, i, smp, hs: HS[i], hs2: HS2[i], x, y });
        ROSEMASK[i] = 1;
      }
    }
  }
  const inRose = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS && ROSEMASK[r * COLS + c] === 1;
  const EDGE = new Uint8Array(N);
  const HALO = new Uint8Array(N);
  for (const { r, c, i } of RAWR) {
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!inRose(r + dr, c + dc)) EDGE[i] = 1;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && !inRose(rr, cc)) HALO[rr * COLS + cc] = 1;
      }
    }
  }

  const ROSEC = RAWR.map(({ i, smp, hs, hs2, x, y }) => {
    const [ch, col] = roseStyle(smp, hs, hs2);
    const key = clamp((y - TOP_Y) / (STEM_Y1 - TOP_Y));
    const tk = T_R0 + 0.1 + key * T_FORM + rnd() * 0.40;
    return { tk, i, ch, col, x, y, ed: EDGE[i] === 1, hs };
  });

  function bisectRight(arr, v) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (v < arr[mid]) hi = mid; else lo = mid + 1; }
    return lo;
  }

  // every rose cell is flown in by one ember lifted off the burning paper
  const RP = ROSEC.map(({ tk, x, y }) => {
    const lim = tk - T_BURN - 0.85;
    const n = bisectRight(TBS, lim);
    const src = ENV_SORTED[rint(Math.max(1, n))];
    let ts = Math.max(T_BURN + src.tb + 0.1, tk - 2.2);
    ts = Math.min(ts, tk - 0.75);
    const dx = x - src.x, dy = y - src.y;
    const dd = hypot(dx, dy) + 1e-6;
    return { ts, tk, sx: src.x, sy: src.y, tx: x, ty: y, nx: -dy / dd, ny: dx / dd,
      amp: uni(-0.12, 0.12) * dd, lift: uni(0.05, 0.13) * H0, ph: uni(0, 6.28) };
  });

  function fpos(f, s) {
    const e = s * s * (3 - 2 * s);
    const sn = sin(PI * s);
    return [
      f.sx + (f.tx - f.sx) * e + f.nx * f.amp * sn + 3.0 * S * sin(s * 13 + f.ph) * (1 - s),
      f.sy + (f.ty - f.sy) * e + f.ny * f.amp * sn - f.lift * sn,
    ];
  }

  // ---------------------------------------------------------- background
  const LX = RX, LY = RY;
  const NB = 720;
  const BGE = [];
  for (let r = 0; r < ROWS; r++) {
    const y = (r + 0.5) * CH;
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (ROSEMASK[i]) continue;
      const x = (c + 0.5) * CW;
      const dx = x - LX, dy = y - LY;
      const a = Math.atan2(dy, dx);
      const dn = hypot(dx, dy) / (0.55 * H0);
      const ab = floor(((a + PI) / (2 * PI)) * NB) % NB;
      BGE.push({ i, ab, dn, halo: HALO[i] === 1 });
    }
  }
  const NCH = 3;
  const BGCH = Array.from({ length: NCH }, (_, k) => BGE.filter((_, j) => j % NCH === k));
  const bgCh = new Array(N).fill(null);
  const bgCol = new Array(N).fill(null);
  let bgCount = 0;
  const RAYF = new Float64Array(NB);
  const RAYM = new Float64Array(NB);
  const LIGHTC = [0.55, 0.75, 1.0];
  const WHITE = [0.95, 0.98, 1.0];
  const BGRAMP = '.:-=+*#';

  function bgTables(tt) {
    for (let i = 0; i < NB; i++) {
      const a = -PI + (i + 0.5) * (2 * PI / NB);
      const r1 = (0.5 + 0.5 * sin(a * 23 + 1.6 * sin(a * 3 + tt * 0.15) + tt * 0.10)) ** 6;
      const r2 = (0.5 + 0.5 * sin(a * 47 - tt * 0.12 + 1.5 * sin(a * 5 - tt * 0.10))) ** 9;
      const r3 = (0.5 + 0.5 * sin(a * 11 + tt * 0.08)) ** 4;
      RAYF[i] = 0.55 * r1 + 0.50 * r2 + 0.20 * r3;
      let mn = 0;
      for (let k = 0; k < 8; k++) {
        const d = abs(fmod(a - k * PI / 4 + PI, 2 * PI) - PI);
        if (d < 0.3) mn += (k % 2 === 0 ? 1.0 : 0.65) * exp(-((d / 0.045) ** 2)) * (0.88 + 0.12 * sin(tt * 0.9 + k * 1.3));
      }
      RAYM[i] = mn;
    }
  }

  const MOTES = Array.from({ length: 46 }, () => [uni(0, W), uni(0, H), uni(0.01, 0.04) * H0, uni(0, 6.28), uni(0.5, 1.0)]);
  const STARS = [];
  for (let k = 0; k < 60; k++) {
    const rr = rint(ROWS), cc = rint(COLS);
    if (!ROSEMASK[rr * COLS + cc]) STARS.push([rr * COLS + cc, uni(0, 6.28), uni(0.6, 2.2)]);
  }

  // the click lands on the seal
  const TGX = CX - 0.004 * W0, TGY = HCY - 0.015 * H0;

  // ------------------------------------------------------------- per-frame
  const CHS = new Array(N).fill(null);
  const COL = new Array(N).fill(null);
  const put = (i, ch, col) => { CHS[i] = ch; COL[i] = col; };
  const cellAt = (x, y) => {
    const rr = floor(y / CH), cc = floor(x / CW);
    return rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS ? rr * COLS + cc : -1;
  };

  const sparks = [];
  const smoke = [];
  const bits = [];
  const st = { burst: false, click: false, hot: false };
  const HEAT = new Float64Array((ROWS + 2) * COLS);
  const FSET = [null, ".'", ':.', "^'", '^*', '*(', '(+)', '%&', '#%', '#@', '@'];
  let fr = 0;

  function bedK(t) {
    const a = clamp((t - (T_BURN + 0.25)) / 1.2);
    const b = clamp((t - (T_BURN + T_SPREAD + 0.6)) / 1.6);
    return ease(a) * (1 - ease(b));
  }

  function fireStep(src) {
    if (src.size === 0 && !st.hot) return;
    const last = COLS - 1;
    for (let r = 0; r < ROWS; r++) {
      const row = r * COLS, b1 = (r + 1) * COLS, b2 = (r + 2) * COLS;
      for (let c = 0; c < COLS; c++) {
        const q = rnd();
        let w = q < 0.27 ? c - 1 : q > 0.73 ? c + 1 : c;
        if (w < 0) w = 0; else if (w > last) w = last;
        const cl = c > 0 ? c - 1 : 0;
        const cr = c < last ? c + 1 : last;
        const v = (HEAT[b1 + w] * 2 + HEAT[b1 + cl] + HEAT[b1 + cr] + HEAT[b2 + c]) * 0.2 - (0.030 + 0.062 * ((q * 7) % 1));
        HEAT[row + c] = v > 0 ? v : 0;
      }
    }
    for (const [i, v] of src) if (v > HEAT[i]) HEAT[i] = v;
    let anyhot = false;
    for (let i = 0; i < N; i++) {
      const v = HEAT[i];
      if (v > 0.10) {
        anyhot = true;
        const s = FSET[Math.min(10, floor(v * 10.5))];
        const r = floor(i / COLS), c = i - r * COLS;
        put(i, s[(c * 3 + r * 7 + fr) % s.length], LUT[floor(clamp(v) * 63)]);
      } else if (v > 0.01) anyhot = true;
    }
    st.hot = anyhot;
  }

  function drawAmbient(t, at, dt, gt) {
    const base = 0.20 + 0.80 * gt;
    for (const [i, ph, sp] of STARS) {
      const v = 0.5 + 0.5 * sin(at * sp + ph);
      if (v > 0.35) {
        const a = base * (v - 0.35) / 0.65;
        put(i, v > 0.9 ? '*' : v > 0.7 ? '+' : '.', sc(mix([0.70, 0.85, 1.0], WHITE, v), 0.25 + 0.75 * a));
      }
    }
    if (gt < 0.02) return;
    for (const p of MOTES) {
      p[1] -= p[2] * dt;
      p[0] += 6 * S * sin(t * 0.8 + p[3]) * dt;
      if (p[1] < -4) { p[1] = H + 4; p[0] = uni(0, W); }
      const i = cellAt(p[0], p[1]);
      if (i >= 0 && !ROSEMASK[i]) {
        const v = gt * p[4] * (0.5 + 0.5 * sin(t * 1.7 + p[3]));
        if (v > 0.12) put(i, v < 0.5 ? '.' : ':', sc(mix(LIGHTC, WHITE, p[4]), 0.4 + 0.6 * v));
      }
    }
  }

  function ringCells(cx, cy, pad, fn) {
    const r0 = Math.max(0, floor((cy - pad) / CH)), r1 = Math.min(ROWS, floor((cy + pad) / CH) + 1);
    const c0 = Math.max(0, floor((cx - pad) / CW)), c1 = Math.min(COLS, floor((cx + pad) / CW) + 1);
    for (let rr = r0; rr < r1; rr++) {
      const y = (rr + 0.5) * CH;
      for (let cc = c0; cc < c1; cc++) fn(rr * COLS + cc, (cc + 0.5) * CW, y);
    }
  }

  const RINGS = [
    [0.0, [0.65, 0.30, 1.0], [1.0, 0.55, 0.9]],
    [0.13, [0.55, 0.25, 0.95], [1.0, 0.65, 0.95]],
    [0.26, [0.50, 0.30, 1.0], [1.0, 0.85, 1.0]],
  ];

  function drawClick(t, dt) {
    const a = t - T_CLICK;
    if (!st.click && a >= 0) {
      st.click = true;
      for (let k = 0; k < 52; k++) {
        const ang = uni(0, 2 * PI), sp = uni(120, 560) * S;
        bits.push([TGX, TGY, cos(ang) * sp, sin(ang) * sp, 0, uni(0.5, 1.1)]);
      }
    }
    if (a < 0 || a > 1.2) return;
    if (a < 0.25) {
      const k = a / 0.25;
      const rad = 0.03 * H0 + 0.05 * H0 * k;
      const col = mix([1.0, 0.9, 1.0], [0.85, 0.5, 1.0], k);
      ringCells(TGX, TGY, rad + CW, (i, x, y) => {
        const d = hypot(x - TGX, y - TGY);
        if (d < rad) {
          const v = (1 - k) * (1 - d / rad * 0.5);
          put(i, v > 0.5 ? '@' : '#', CHS[i] !== null ? mix(COL[i], col, clamp(v * 1.3)) : sc(col, v));
        }
      });
    }
    for (const [d0, c0, c1] of RINGS) {
      const aa = a - d0;
      if (aa < 0 || aa > 0.9) continue;
      const k = aa / 0.9;
      const rad = 0.02 * H0 + 0.26 * H0 * (1 - (1 - k) ** 2.2);
      const th = (1.7 - 1.0 * k) * CW;
      const al = (1 - k) ** 1.2;
      const col = mix(c0, c1, k);
      ringCells(TGX, TGY, rad + th, (i, x, y) => {
        const q = abs(hypot(x - TGX, y - TGY) - rad) / th;
        if (q >= 1) return;
        const v = (1 - q) * al * 1.5;
        const c2 = CHS[i] !== null ? mix(COL[i], col, clamp(v * 0.85)) : sc(col, clamp(v));
        put(i, q < 0.35 ? 'O' : q < 0.65 ? 'o' : '.', c2);
      });
    }
    if (a < 0.55) {
      const k = a / 0.55;
      const l0 = 0.03 * H0 + 0.05 * H0 * k;
      const l1 = 0.06 * H0 + 0.24 * H0 * (1 - (1 - k) ** 2);
      const steps = Math.trunc((l1 - l0) / (CW * 0.9)) + 1;
      for (let n = 0; n < 14; n++) {
        const ang = n * 2 * PI / 14 + 0.2;
        const ca = cos(ang), sa = sin(ang);
        const chr = abs(ca) > 0.92 ? '-' : abs(sa) > 0.92 ? '|' : (ca * sa > 0 ? '\\' : '/');
        for (let s = 0; s < steps; s++) {
          const f = s / steps;
          const dist = l0 + (l1 - l0) * f;
          const i = cellAt(TGX + ca * dist, TGY + sa * dist);
          if (i >= 0) {
            const v = (1 - k) * (1 - 0.6 * f);
            put(i, chr, sc(mix([1.0, 0.9, 1.0], [0.7, 0.35, 1.0], f), clamp(v * 1.3)));
          }
        }
      }
    }
    let w = 0;
    for (const b of bits) {
      b[4] += dt;
      if (b[4] >= b[5]) continue;
      b[2] *= 1 - 2.0 * dt;
      b[3] = b[3] * (1 - 2.0 * dt) + 60 * S * dt;
      b[0] += b[2] * dt;
      b[1] += b[3] * dt;
      const k = b[4] / b[5];
      const i = cellAt(b[0], b[1]);
      if (i >= 0) put(i, k < 0.4 ? '*' : k < 0.7 ? '+' : '.', sc(mix([1.0, 0.92, 1.0], [0.62, 0.28, 0.95], k), 1 - 0.5 * k));
      bits[w++] = b;
    }
    bits.length = w;
  }

  // seal glow while waiting: a slow breath, brighter under the pointer
  let hover = false;
  function sealGlow(at, pin, t) {
    if (phase === 'sealed') {
      const breath = 0.5 + 0.5 * sin(at * 2.2);
      const k = (hover ? 0.28 * (0.8 + 0.2 * sin(at * 9)) : 0.05 + 0.12 * breath) * ease((pin - 0.7) / 0.3);
      if (k <= 0.001) return;
      for (const i of SEALC) if (CHS[i] !== null) COL[i] = mix(COL[i], [1.0, 0.85, 1.0], k);
    } else if (t >= T_CLICK && t < T_BURN + 0.02) {
      for (const i of SEALC) if (CHS[i] !== null) COL[i] = sc(COL[i], 0.62);
    }
  }

  function render(t, dt, at) {
    fr++;
    CHS.fill(null);
    const gt = ease((t - T_GLOW) / 3.6);

    if (gt > 0.003) {
      if (fr % NCH === 0 || bgCount === 0) bgTables(t);
      for (const e of BGCH[fr % NCH]) {
        const core = exp(-e.dn * 2.8);
        const glow = exp(-e.dn * 1.3);
        let I = (0.95 * core + 0.16 * glow + 0.62 * RAYF[e.ab] * exp(-e.dn * 1.9) + 0.85 * RAYM[e.ab] * exp(-e.dn * 1.05)) * gt;
        if (e.halo) I *= 0.22;
        if (I < 0.05) {
          if (bgCh[e.i] !== null) { bgCh[e.i] = null; bgCount--; }
          continue;
        }
        I = Math.min(I, 1.3);
        if (bgCh[e.i] === null) bgCount++;
        bgCh[e.i] = BGRAMP[Math.min(BGRAMP.length - 1, floor(I * BGRAMP.length * 0.8))];
        bgCol[e.i] = BLUE[floor(clamp(I) * 63)];
      }
      for (let i = 0; i < N; i++) if (bgCh[i] !== null) put(i, bgCh[i], bgCol[i]);
    }
    drawAmbient(t, at, dt, gt);

    const tbn = t - T_BURN;
    const pin = clamp(t / T_ENV_IN);

    for (const e of SHDC) {
      if (tbn - e.tb >= 0) continue;
      const vis = pin * 1.3 - e.hs * 0.5;
      if (vis > 0) put(e.i, e.ch, sc(e.col, Math.min(1, vis * 1.6)));
    }

    const front = [];
    const src = new Map();
    for (const e of ENVC) {
      const tau = tbn - e.tb;
      if (tau >= 1.35) continue;
      if (tau < 0) {
        const vis = pin * 1.3 - e.hs * 0.5;
        if (vis <= 0) continue;
        const k = Math.min(1, vis * 1.6);
        let col = e.col;
        if (tbn > 0 && tau > -0.5) {
          const w = (tau + 0.5) * 2;
          col = mix(col, [0.30, 0.10, 0.03], w * 0.75);
          if (w > 0.6) col = mix(col, [1.0, 0.38, 0.05], (w - 0.6) * 1.3);
        }
        put(e.i, e.ch, sc(col, k));
        continue;
      }
      if (tau < 0.50) src.set(e.i, 0.72 + 0.28 * rnd());
      else if (tau < 0.95) src.set(e.i, (0.45 + 0.15 * rnd()) * (1 - (tau - 0.50) / 0.45));
      if (tau < 0.38) {
        const q = tau / 0.38;
        const T = clamp(0.98 - 0.62 * q + 0.14 * nz(t * 9 + e.hs * 20));
        put(e.i, (q < 0.6 ? '@#&%' : '#%=+')[floor(e.hs2 * 4) % 4], LUT[floor(T * 63)]);
        front.push([e.x, e.y]);
      } else {
        const a = 1 - (tau - 0.38) / 0.97;
        if (e.hs2 > a ** 0.7) continue;
        if (((e.hs * 37 + t * 1.6) % 1) > 0.84 - 0.08 * a) put(e.i, '*', LUT[floor(clamp(0.28 + 0.5 * a) * 63)]);
        else { const kk = 0.45 + 0.9 * a; put(e.i, '%#='[floor(e.hs * 3) % 3], [0.13 * kk, 0.07 * kk, 0.05 * kk]); }
      }
    }

    sealGlow(at, pin, t);

    const bk = bedK(t);
    if (bk > 0.01) {
      for (const b of BED) {
        const fl = 0.5 + 0.5 * sin(t * 6 + b.hs * 40);
        const T = clamp(bk * b.shp * (0.25 + 0.45 * fl + 0.2 * b.hs));
        if (T > 0.08) put(b.i, '=%#@'[floor(b.hs * 4) % 4], LUT[floor(T * 63)]);
        if (b.top) src.set(b.i, bk * b.shp * (0.50 + 0.38 * rnd()));
      }
      for (const b of BED) if (b.top && rnd() < 0.5 * dt * 10 * bk * b.shp) front.push([b.x, b.y]);
    }

    fireStep(src);

    const rim = 0.65 * gt;
    for (const e of ROSEC) {
      if (t < e.tk) continue;
      let { ch, col } = e;
      const heat = 1.0 - (t - e.tk);
      if (heat > 0) {
        const hh = heat ** 1.4;
        col = mix(col, LUT[floor(clamp(0.35 + 0.65 * hh) * 63)], clamp(hh * 1.15));
        if (hh > 0.5) ch = '@';
      } else if (e.ed && rim > 0.01) {
        col = mix(col, [0.72, 0.88, 1.0], rim);
        if (e.hs > 0.9 && sin(t * 3 + e.hs * 40) > 0.85) { ch = '*'; col = [0.88, 0.96, 1.0]; }
      }
      put(e.i, ch, col);
    }

    for (const f of RP) {
      if (t < f.ts || t >= f.tk) continue;
      const s = (t - f.ts) / (f.tk - f.ts);
      for (const [lag, chh, dim] of [[0.0, '*', 1.0], [0.06, '+', 0.8], [0.12, '.', 0.6]]) {
        const ss = s - lag;
        if (ss < 0) break;
        const [x, y] = fpos(f, ss);
        const i = cellAt(x, y);
        if (i >= 0) put(i, chh, LUT[floor(clamp((0.45 + 0.55 * s) * dim) * 63)]);
      }
    }

    if (t >= T_BURN && !st.burst) {
      st.burst = true;
      for (let k = 0; k < 150; k++) {
        const a = uni(-170, -10) * D2R, sp = uni(100, 560) * S;
        sparks.push([IGX, IGY, cos(a) * sp, sin(a) * sp, 0, uni(0.6, 1.6), -uni(20, 120) * S]);
      }
    }
    if (front.length && t < T_FIRE_END) {
      const n = Math.trunc(380 * dt * Math.min(1, front.length / 50) + rnd());
      for (let k = 0; k < n; k++) {
        const [x, y] = front[rint(front.length)];
        const a = uni(-125, -55) * D2R, sp = uni(60, 360) * S;
        sparks.push([x, y, cos(a) * sp, sin(a) * sp, 0, uni(0.7, 1.9), -uni(25, 140) * S]);
      }
      if (rnd() < 22 * dt) {
        const [x, y] = front[rint(front.length)];
        smoke.push([x, y - 0.05 * H0, uni(-6, 6) * S, -uni(25, 55) * S, 0, uni(1.8, 3.2), uni(0, 6.28)]);
      }
    }
    if (t > T_R0 + T_FORM && gt > 0.2) {
      const n = Math.trunc(6 * dt + rnd());
      for (let k = 0; k < n; k++) {
        sparks.push([RX + uni(-0.9, 0.9) * RR, RY + uni(-0.6, 0.9) * RR, uni(-12, 12) * S, -uni(25, 70) * S, 0, uni(1.2, 2.4), -8 * S]);
      }
    }
    if (sparks.length > 1600) sparks.splice(0, sparks.length - 1600);

    let w = 0;
    for (const s of sparks) {
      s[4] += dt;
      if (s[4] >= s[5]) continue;
      s[2] = s[2] * (1 - 1.3 * dt) + 55 * S * sin(s[4] * 7 + s[5] * 20) * dt;
      s[3] += s[6] * dt;
      s[0] += s[2] * dt;
      s[1] += s[3] * dt;
      const k = 1 - s[4] / s[5];
      const i = cellAt(s[0], s[1]);
      if (i >= 0) put(i, k > 0.55 ? '*' : k > 0.30 ? '+' : '.', LUT[floor(clamp(0.15 + 0.85 * k) * 63)]);
      sparks[w++] = s;
    }
    sparks.length = w;

    w = 0;
    for (const s of smoke) {
      s[4] += dt;
      if (s[4] >= s[5]) continue;
      const k = s[4] / s[5];
      s[0] += (s[2] + 14 * S * sin(s[4] * 2.2 + s[6])) * dt;
      s[1] += s[3] * dt;
      const al = sin(PI * k) * 0.5;
      const i = cellAt(s[0], s[1]);
      if (al > 0.10 && i >= 0) put(i, '.:;+'[Math.min(3, Math.trunc(al * 7))], mix(CHS[i] !== null ? COL[i] : BG, SMOKE_C, al));
      smoke[w++] = s;
    }
    smoke.length = w;

    drawClick(t, dt);
  }

  // ------------------------------------------------------------- drawing
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d', { alpha: false });
  const sealBtn = document.getElementById('seal');
  const hint = document.getElementById('hint');
  const again = document.getElementById('again');
  const FONT = `bold ${FONT_PX}px "Cascadia Mono", Consolas, "DejaVu Sans Mono", Menlo, ui-monospace, monospace`;
  let scale = 1, dpr = 1;

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    stage.style.width = `${W * scale}px`;
    stage.style.height = `${H * scale}px`;
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    draw();
  }

  // the press target covers the envelope
  Object.assign(sealBtn.style, {
    left: `${(EX0 / W) * 100}%`,
    top: `${(EY0 / H) * 100}%`,
    width: `${(EW / W) * 100}%`,
    height: `${(EH / H) * 100}%`,
  });
  hint.style.top = `${((EY1 + 2.6 * CH) / H) * 100}%`;

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = hexc(BG);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let last = '';
    for (let i = 0; i < N; i++) {
      const ch = CHS[i];
      if (ch === null || ch === ' ') continue;
      const fill = hexc(COL[i]);
      if (fill !== last) { ctx.fillStyle = fill; last = fill; }
      const r = floor(i / COLS);
      ctx.fillText(ch, (i - r * COLS + 0.5) * CW, (r + 0.5) * CH);
    }
  }

  // ---------------------------------------------------------------- state
  let phase = 'sealed'; // 'sealed' -> 'opening'
  let queued = false;
  let t = opts.skipIntro ? T_ENV_IN : 0; // story clock: holds at the sealed letter until pressed
  let at = 0;  // ambient clock: keeps running so the stars twinkle
  let lastNow = null;
  let againShown = false;
  let raf = 0;
  const events = new AbortController();
  const on = { signal: events.signal };

  function open() {
    if (phase !== 'sealed') return;
    if (t < T_ENV_IN) { queued = true; return; }
    phase = 'opening';
    queued = false;
    t = T_CLICK;
    sealBtn.disabled = true;
    hint.classList.remove('is-visible');
  }

  function reset() {
    phase = 'sealed';
    queued = false;
    t = 0;
    st.burst = st.click = st.hot = false;
    sparks.length = smoke.length = bits.length = 0;
    bgCh.fill(null);
    bgCount = 0;
    HEAT.fill(0);
    for (const p of MOTES) p[1] = uni(0, H);
    sealBtn.disabled = false;
    hover = false;
    hint.classList.remove('is-visible');
    again.classList.remove('is-visible');
    again.tabIndex = -1;
    againShown = false;
  }

  sealBtn.addEventListener('click', open, on);
  sealBtn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hover = true; }, on);
  sealBtn.addEventListener('pointerleave', () => { hover = false; }, on);
  sealBtn.addEventListener('focus', () => { if (sealBtn.matches(':focus-visible')) hover = true; }, on);
  sealBtn.addEventListener('blur', () => { hover = false; }, on);
  again.addEventListener('click', () => { reset(); sealBtn.focus({ preventScroll: true }); }, on);
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) reset();
  }, on);

  function tick(ms) {
    raf = requestAnimationFrame(tick);
    const now = ms / 1000;
    if (lastNow === null) { lastNow = now; return; }
    if (now - lastNow < STEP - 0.002) return;
    // a hidden tab pauses the story instead of skipping it
    const dt = Math.min(0.1, now - lastNow);
    lastNow = now;

    at += dt;
    if (phase === 'sealed') {
      t = Math.min(t + dt, T_ENV_IN);
      if (queued && t >= T_ENV_IN) open();
      if (phase === 'sealed' && t >= T_ENV_IN && !hint.classList.contains('is-visible')) {
        hint.classList.add('is-visible');
      }
    } else {
      t += dt;
      if (!againShown && t > T_DONE) {
        againShown = true;
        again.tabIndex = 0;
        again.classList.add('is-visible');
      }
    }
    render(t, dt, at);
    draw();
  }

  reset();
  t = opts.skipIntro ? T_ENV_IN : 0;
  layout();
  raf = requestAnimationFrame(tick);

  return {
    grid: opts.grid,
    layout,
    sealed: () => phase === 'sealed',
    introDone: () => t >= T_ENV_IN,
    destroy() { cancelAnimationFrame(raf); events.abort(); },
  };
  } // boot

  // Rotating the phone (or a big window resize) while the letter is still
  // sealed rebuilds the grid for the new shape. Smaller changes, such as a
  // mobile address bar sliding away, only rescale. Once the letter is open
  // the animation is never interrupted; it just rescales to fit.
  let scene = boot({ grid: gridFor(window.innerWidth, window.innerHeight), skipIntro: false });
  let pending = 0;
  window.addEventListener('resize', () => {
    scene.layout();
    clearTimeout(pending);
    pending = setTimeout(() => {
      const next = gridFor(window.innerWidth, window.innerHeight);
      const cur = scene.grid;
      const shift = Math.max(abs1(next.cols, cur.cols), abs1(next.rows, cur.rows));
      if (scene.sealed() && shift > 0.15) {
        const skipIntro = scene.introDone();
        scene.destroy();
        scene = boot({ grid: next, skipIntro });
      }
    }, 200);
  });
  function abs1(a, b) { return Math.abs(a - b) / b; }
})();
