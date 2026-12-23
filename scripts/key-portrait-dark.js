// Cuts the studio photo out for the dark (black and maroon) home hero.
// Run:  node scripts/key-portrait-dark.js
//
// `key-portrait.js` only ever had to look right over orange, so it leaves the
// studio orange inside the glasses and the loops of hair. On a dark ground that
// orange glows. This one solves each pixel as a mix of a dark strand and the
// backdrop behind it, so those gaps open up and the orange cast goes with them.
//
// The polygons are drawn on this one photo: a new photo needs new ones.
const sharp = require("sharp");
const SRC = "./public/images/herosectionperson.png";
const OUT = "./public/images/hero-cutout.webp";

const HAIR = [30, 20, 17];

// Never transparent: skin is close enough to the backdrop to key itself out.
const SOLID = [
  // Face, ear and neck.
  [[205,350],[230,300],[300,150],[400,110],[560,110],[700,180],[765,260],[780,330],[850,420],[850,560],[800,650],[725,720],[688,770],[692,815],[740,835],[775,957],[372,957],[372,880],[380,855],[240,830],[195,790],[190,730],[205,690],[195,640],[200,585],[180,545],[180,520],[226,452],[238,425],[256,398],[228,372],[212,372]],
  // Brow, bridge of the nose and the far cheek, seen through the glasses.
  [[208,360],[262,360],[262,388],[228,390],[214,374]],
  [[232,392],[262,392],[262,440],[228,452]],
  [[197,393],[216,396],[216,440],[210,440]],
  // The rivet on the frame.
  [[114,421],[125,421],[125,431],[114,431]],
];
// Bare skin meeting the backdrop, where the edge is keyed on hue instead.
const SKIN_EDGE = [
  [[145,545],[155,490],[225,420],[260,480],[260,700],[170,700],[172,600]],
  [[345,845],[385,845],[385,957],[362,957],[358,900]],
];
// Skin tones to leave alone when the orange cast is taken off the hair.
const SKIN_TONE = [
  [[120,480],[230,440],[230,560],[200,640],[200,690],[172,690],[172,620],[150,560]],
];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function blur(src, w, h, sigma) {
  const r = Math.ceil(sigma * 3);
  const k = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) {
    k.push(Math.exp((-i * i) / (2 * sigma * sigma)));
    sum += k[k.length - 1];
  }
  const pass = (from, step, count, lines, lineStep) => {
    const to = new Float32Array(from.length);
    for (let l = 0; l < lines; l++)
      for (let p = 0; p < count; p++) {
        let v = 0;
        for (let i = -r; i <= r; i++)
          v += from[l * lineStep + clamp(p + i, 0, count - 1) * step] * k[i + r];
        to[l * lineStep + p * step] = v / sum;
      }
    return to;
  };
  return pass(pass(src, 1, w, h, w), w, h, w, 1);
}

async function mask(polygons, w, h, soft) {
  const shapes = polygons
    .map((p) => `<polygon points="${p.map((q) => q.join(",")).join(" ")}" fill="#fff"/>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%"/>${shapes}</svg>`;
  const raw = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = raw[i * 3] / 255;
  return blur(out, w, h, soft);
}

(async () => {
  const { width: w, height: h } = await sharp(SRC).metadata();
  const n = w * h;
  const rgb = await sharp(SRC).removeAlpha().raw().toBuffer();

  const solid = await mask(SOLID, w, h, 1.6);
  const skinEdge = await mask(SKIN_EDGE, w, h, 2.5);
  const skinTone = await mask(SKIN_TONE, w, h, 3);

  // The backdrop is lit unevenly, so it is measured around each pixel: tightly
  // where there is backdrop nearby, broadly in the middle of the head.
  const sure = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    sure[i] = r > 195 && g / r < 0.37 && b / r < 0.24 && solid[i] < 0.02 ? 1 : 0;
  }
  const near = blur(sure, w, h, 25), far = blur(sure, w, h, 120);
  const bg = [0, 1, 2].map((c) => {
    const lit = new Float32Array(n);
    for (let i = 0; i < n; i++) lit[i] = rgb[i * 3 + c] * sure[i];
    const a = blur(lit, w, h, 25), b = blur(lit, w, h, 120);
    for (let i = 0; i < n; i++)
      lit[i] = (a[i] + (b[i] / Math.max(far[i], 1e-6)) * 0.02) / (near[i] + 0.02);
    return lit;
  });

  const alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    let dot = 0, len = 0;
    for (let c = 0; c < 3; c++) {
      const d = bg[c][i] - HAIR[c];
      dot += (rgb[i * 3 + c] - HAIR[c]) * d;
      len += d * d;
    }
    const hair = ss(0.1, 0.8, 1 - dot / len);
    const skin = Math.max(
      ss(0.4, 0.55, g / Math.max(r, 1)),
      ss(0.26, 0.4, b / Math.max(r, 1)),
      ss(140, 90, r),
    );
    alpha[i] = Math.max(hair * (1 - skinEdge[i]) + skin * skinEdge[i], solid[i]);
  }

  // The wordmark ghosted into the backdrop leaves faint specks. A strand is
  // attached to the head and a speck is not, so keep what is attached.
  const kept = new Float32Array(n);
  const stack = [600 * w + 400];
  kept[stack[0]] = 1;
  while (stack.length) {
    const i = stack.pop();
    const x = i % w, y = (i / w) | 0;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++)
      for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
        const j = ny * w + nx;
        if (!kept[j] && alpha[j] > 0.3) { kept[j] = 1; stack.push(j); }
      }
  }
  const reach = blur(kept, w, h, 2.5);

  const out = Buffer.alloc(n * 4);
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < n; i++) {
    const a = alpha[i] * clamp(reach[i] * 6, 0, 1);
    // Take away what the backdrop contributed to a see-through pixel.
    const f = [0, 1, 2].map((c) =>
      clamp((rgb[i * 3 + c] - (1 - a) * bg[c][i]) / Math.max(a, 0.25), 0, 255),
    );
    // Hair and frames are near neutral, so any strong cast left is backdrop.
    const open = 1 - solid[i];
    if (a < 0.97) {
      f[1] += (Math.min(f[1], f[0] * 0.97 + 4) - f[1]) * open;
      f[2] += (Math.min(f[2], f[0] * 0.97 + 8) - f[2]) * open;
    }
    const cast = open * (1 - skinTone[i]);
    f[0] += (Math.min(f[0], Math.max(f[1], f[2]) * 1.45 + 6) - f[0]) * cast;

    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(f[c]);
    out[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.05) {
      const x = i % w, y = (i / w) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }

  const width = x1 - x0 + 1;
  const res = await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: x0, top: y0, width, height: y1 - y0 + 1 })
    .resize({ width: width * 2, kernel: "lanczos3" })
    .webp({ quality: 90, alphaQuality: 95, effort: 6 })
    .toFile(OUT);
  console.log(`wrote ${OUT} ${res.width}x${res.height} ${Math.round(res.size / 1024)}KB`);
})();
