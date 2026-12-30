// Surface textures painted in the browser (colour + matching normal map). No downloads, no
// third-party images. Every texture tiles; UVs of the model are in model units (1 ≈ 3.4 m).
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

export function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const hash = (x: number, y: number, k = 0) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 2147483629);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Value noise with period `p` cells, so textures tile. u, v in 0–1. */
export function noise(u: number, v: number, p: number, k = 0): number {
  const x = u * p, y = v * p, x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const w = (n: number) => ((n % p) + p) % p;
  const a = hash(w(x0), w(y0), k), b = hash(w(x0 + 1), w(y0), k), c = hash(w(x0), w(y0 + 1), k), d = hash(w(x0 + 1), w(y0 + 1), k);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export interface Surface { map: Texture; normalMap: Texture }

function finish(c: HTMLCanvasElement, srgb: boolean, repeat: number): Texture {
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
}

/** `fn` returns [r, g, b, height] with all values 0–1. */
function surface(size: number, repeat: number, bump: number, fn: (u: number, v: number) => [number, number, number, number]): Surface {
  const mk = () => { const c = document.createElement("canvas"); c.width = c.height = size; return c; };
  const col = mk(), nor = mk();
  const cx = col.getContext("2d")!, nx = nor.getContext("2d")!;
  const ci = cx.createImageData(size, size), ni = nx.createImageData(size, size);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, [r, g, b, a] = fn(x / size, 1 - (y + 1) / size);
    h[i] = a;
    ci.data.set([r * 255, g * 255, b * 255, 255], i * 4);
  }
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * bump, dy = (at(x, y + 1) - at(x, y - 1)) * bump, l = Math.hypot(dx, dy, 1);
    ni.data.set([(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
  }
  cx.putImageData(ci, 0, 0);
  nx.putImageData(ni, 0, 0);
  return { map: finish(col, true, repeat), normalMap: finish(nor, false, repeat) };
}

const grey = (g: number, h: number, r = 1, b = 1): [number, number, number, number] => [g * r, g, g * b, h];

function build() {
  return {
    /** Near-white, multiplied by the wall colour: fine render grain and faint weathering. */
    plaster: surface(512, 0.5, 1.6, (u, v) => {
      const grain = noise(u, v, 256, 1) * 0.6 + noise(u, v, 128, 2) * 0.4;
      return grey(0.9 + 0.07 * noise(u, v, 6, 3) * noise(u, v, 24, 4) + 0.03 * grain, grain);
    }),
    /** Clay roof tiles: rounded columns, stepped rows, each tile its own shade. */
    tiles: surface(512, 1 / 1.2, 5, (u, v) => {
      const cu = u * 10, rv = v * 8, c = cu % 1, r = rv % 1;
      const k = hash(Math.floor(cu), Math.floor(rv), 5), round = Math.sqrt(Math.max(0, 1 - (2 * c - 1) ** 2));
      const shade = (0.62 + 0.3 * k + 0.12 * noise(u, v, 40, 6)) * (0.55 + 0.45 * Math.min(1, round * 1.3)) * (r > 0.93 ? 0.6 : 1);
      return [0.78 * shade, 0.36 * shade, 0.24 * shade, round * 0.7 + (1 - r) * 0.5];
    }),
    pavers: surface(512, 0.9, 2.5, (u, v) => {
      const row = Math.floor(v * 12), x = u * 6 + (row % 2) * 0.5, fx = x % 1, fy = (v * 12) % 1;
      const joint = fx < 0.04 || fy < 0.08, k = hash(Math.floor(x) % 6, row, 7);
      const g = joint ? 0.36 : 0.58 + 0.16 * k + 0.08 * noise(u, v, 90, 8);
      return [g, g * 0.95, g * 0.87, joint ? 0 : 0.8 + 0.2 * noise(u, v, 90, 8)];
    }),
    asphalt: surface(512, 0.6, 2.2, (u, v) => {
      const s = noise(u, v, 256, 9), g = 0.2 + 0.12 * s * s + 0.07 * noise(u, v, 5, 10);
      return grey(g, s, 1, 1.03);
    }),
    concrete: surface(256, 0.7, 1, (u, v) => {
      const s = noise(u, v, 128, 11);
      return grey(0.7 + 0.1 * noise(u, v, 7, 12) + 0.06 * s, s, 1, 0.96);
    }),
    /** Grey-scale so the season colour can be multiplied in. */
    grass: surface(512, 0.35, 3, (u, v) => {
      const blade = noise(u, v, 256, 13) * 0.5 + noise(u, v, 128, 14) * 0.5;
      const g = 0.42 + 0.42 * blade + 0.16 * noise(u, v, 9, 15);
      return [g * (0.95 + 0.1 * noise(u, v, 20, 16)), g, g * 0.85, blade];
    }),
    snow: surface(256, 0.25, 1.2, (u, v) => {
      const s = noise(u, v, 12, 17) * 0.7 + noise(u, v, 60, 18) * 0.3;
      return [0.93 + 0.05 * s, 0.95 + 0.04 * s, 0.98, s];
    }),
    metal: surface(256, 0.8, 4, (u, v) => {
      const s = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 10), g = 0.6 + 0.1 * noise(u, v, 8, 19);
      return [g * 0.94, g * 0.98, g, s];
    }),
    wood: surface(256, 2, 1.5, (u, v) => {
      const s = noise(u, v * 0.0625, 64, 20) * 0.6 + noise(u, v, 32, 21) * 0.4, g = 0.42 + 0.3 * s;
      return [g, g * 0.68, g * 0.43, s];
    }),
  };
}

let cache: ReturnType<typeof build> | null = null;
export const surfaces = () => (cache ??= build());

function painted(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  paint(c.getContext("2d")!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Turkish flag with the statutory proportions (unit G = height). */
export const flagTexture = () => painted(768, 512, (g) => {
  const G = 512, disc = (x: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, G / 2, r, 0, 7); g.fill(); };
  g.fillStyle = "#e30a17"; g.fillRect(0, 0, 768, 512);
  disc(G * 0.5, G * 0.25, "#fff");
  disc(G * 0.5625, G * 0.2, "#e30a17");
  const cx = G * (0.5625 - 0.2 + 1 / 3 + 0.125), r = G * 0.125;
  g.fillStyle = "#fff"; g.beginPath();
  for (let i = 0; i < 5; i++) { const a = Math.PI + (i * 4 * Math.PI) / 5; g.lineTo(cx + r * Math.cos(a), G / 2 + r * Math.sin(a)); }
  g.fill();
});

export const signTexture = (text: string) => painted(1024, 160, (g) => {
  g.fillStyle = "#17365d"; g.fillRect(0, 0, 1024, 160);
  g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
  let px = 96;
  do { g.font = `600 ${px}px system-ui, sans-serif`; px -= 4; } while (g.measureText(text).width > 960 && px > 28);
  g.fillText(text, 512, 84, 980);
});

export const courtTexture = () => painted(1400, 750, (g) => {
  const rnd = random(5);
  g.fillStyle = "#3b6785"; g.fillRect(0, 0, 1400, 750);
  g.fillStyle = "#b0603c"; g.fillRect(50, 50, 1300, 650);
  g.fillStyle = "#3b6785"; g.fillRect(50, 272, 270, 206); g.fillRect(1080, 272, 270, 206);
  g.strokeStyle = "#eee9df"; g.lineWidth = 7;
  g.strokeRect(50, 50, 1300, 650); g.strokeRect(50, 272, 270, 206); g.strokeRect(1080, 272, 270, 206);
  g.beginPath(); g.moveTo(700, 50); g.lineTo(700, 700); g.stroke();
  for (const [x, r, a, b] of [[700, 84, 0, 7], [320, 84, -Math.PI / 2, Math.PI / 2], [1080, 84, Math.PI / 2, Math.PI * 1.5], [120, 300, -1.3, 1.3], [1280, 300, Math.PI - 1.3, Math.PI + 1.3]]) {
    g.beginPath(); g.arc(x, 375, r, a, b); g.stroke();
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() > 0.5 ? "255,255,255" : "0,0,0"},${rnd() * 0.09})`; g.fillRect(rnd() * 1400, rnd() * 750, 1 + rnd() * 5, 1 + rnd() * 5); }
});

export const solarTexture = () => painted(256, 384, (g) => {
  g.fillStyle = "#c9ced3"; g.fillRect(0, 0, 256, 384);
  for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) { g.fillStyle = (x + y) % 2 ? "#14233f" : "#172a4b"; g.fillRect(9 + x * 40, 9 + y * 41, 37, 38); }
});

/** Neighbourhood apartment front: storeys of windows and balconies. */
export const blockTexture = () => painted(512, 512, (g) => {
  const rnd = random(23);
  g.fillStyle = "#fff"; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    const px = 14 + x * 102, py = 18 + y * 102;
    g.fillStyle = ["#39474f", "#46565e", "#2e3a42", "#6d7a80"][Math.floor(rnd() * 4)]; g.fillRect(px + 8, py, 66, 56);
    g.fillStyle = "#dfe3e4"; g.fillRect(px + 39, py, 4, 56);
    if (x % 2) { g.fillStyle = "#b8b4ab"; g.fillRect(px, py + 46, 82, 30); g.fillStyle = "#8d8a83"; g.fillRect(px, py + 72, 82, 5); }
  }
});
