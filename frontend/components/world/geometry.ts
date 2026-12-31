// Procedural geometry of the fictional school and its plants. Units: 1 ≈ 3.4 m (one storey).
import { BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Path, PlaneGeometry, Quaternion, Shape, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ZoneId } from "@/lib/zones";
import { noise, random } from "./textures";

export type V3 = [number, number, number];
export const RW = 1.2; // width of one window bay
export const D = 2.4; // wing depth (two bays)
export const FH = 1; // floor height
export const PITCH = 0.42; // roof slope
const ROOM = 1.55; // classroom depth, the rest is corridor

export interface Item { p: V3; r?: number; s?: V3; c?: string }
export interface Bay extends Item { zone: ZoneId; f: number }
export interface Seg { zone: ZoneId; f: number; p: V3; s: V3; roof?: boolean }

/** Bays, room volumes and interior fittings for the given number of floors and front bays. */
export function layout(floors: number, rooms: number) {
  const F = Math.max(2, Math.min(4, Math.round(floors)));
  const n = Math.max(6, Math.min(10, Math.round(rooms)));
  const Lf = n * RW, ns = Math.max(4, Math.ceil(n * 0.6)), Ls = ns * RW;
  const doorW = n % 2 ? RW : 2 * RW;
  const segs: Seg[] = [], bays: Bay[] = [], walls: (Item & { s: V3; f: number })[] = [], desks: (Item & { f: number })[] = [], shelves: (Item & { f: number })[] = [];
  const third = (i: number) => (i < n / 3 ? 0 : i < (2 * n) / 3 ? 1 : 2);
  const furnish = (zone: ZoneId, f: number, x: number, z: number, r: number) => {
    // two desks across, three deep, facing along the wing
    const c = Math.cos(r), s = Math.sin(r), put = (a: number, b: number): V3 => [x + a * c + b * s, f * FH + 0.05, z - a * s + b * c];
    if (zone === "library") for (const b of [-0.5, -1.0]) shelves.push({ f, p: put(0, b), r });
    else for (const a of [-0.28, 0.28]) for (const b of [-0.4, -0.75, -1.1]) desks.push({ f, p: put(a, b), r });
  };
  for (let f = 0; f < F; f++) {
    const y = f * FH;
    const frontZone = (i: number): ZoneId => (f === 0 ? (["admin", "commons", "support"] as const)[third(i)] : f === 1 && third(i) === 1 ? "library" : "classrooms");
    for (let i = 0; i < n; i++) {
      const x = -Lf / 2 + (i + 0.5) * RW, zone = frontZone(i);
      segs.push({ zone, f, p: [x, y + FH / 2, -D / 2], s: [RW, FH, D] });
      if (f > 0 || Math.abs(x) > doorW / 2) { bays.push({ zone, f, p: [x, y, 0], r: 0 }); furnish(zone, f, x, 0, 0); }
      if (Math.abs(x) < Lf / 2 - D) bays.push({ zone, f, p: [x, y, -D], r: Math.PI });
      if (i % 2 === 0 && i > 0) walls.push({ f, p: [x - RW / 2, y + 0.5, -ROOM / 2 - 0.06], s: [0.05, 0.92, ROOM - 0.12] });
    }
    walls.push({ f, p: [0, y + 0.5, -ROOM], s: [Lf - 0.24, 0.92, 0.05] });
    for (const sd of [-1, 1]) {
      const zone: ZoneId = sd === -1 && f === 0 ? "cafeteria" : "classrooms", xo = sd * (Lf / 2), r = (sd * Math.PI) / 2;
      for (const k of [0, 1]) {
        bays.push({ zone: frontZone(sd < 0 ? 0 : n - 1), f, p: [xo, y, -(k + 0.5) * RW], r }); // gable side of the front wing
        bays.push({ zone, f, p: [xo - sd * (k + 0.5) * RW, y, -D - Ls], r: Math.PI });
      }
      for (let j = 0; j < ns; j++) {
        const z = -D - (j + 0.5) * RW;
        segs.push({ zone, f, p: [xo - (sd * D) / 2, y + FH / 2, z], s: [D, FH, RW] });
        bays.push({ zone, f, p: [xo, y, z], r }, { zone, f, p: [xo - sd * D, y, z], r: -r });
        furnish(zone, f, xo, z, r);
        if (j % 2 === 0) walls.push({ f, p: [xo - sd * (ROOM / 2 + 0.06), y + 0.5, z + RW / 2], s: [ROOM - 0.12, 0.92, 0.05] });
      }
      walls.push({ f, p: [xo - sd * ROOM, y + 0.5, -D - Ls / 2], s: [0.05, 0.92, Ls - 0.24] });
    }
  }
  return { F, n, Lf, Ls, doorW, segs, bays, walls, desks, shelves };
}

/** Box whose UVs are in model units, so a texture keeps its real size on any box. */
export function uvBox([w, h, d]: V3): BufferGeometry {
  const g = new BoxGeometry(w, h, d), uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const [a, b] = dims[i >> 2]; uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b); }
  return g;
}

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new BoxGeometry(w, h, d).translate(x, y, z);
const rod = (r: number, h: number, x = 0, y = 0, z = 0, seg = 10) => new CylinderGeometry(r, r, h, seg).translate(x, y, z);
export const merge = (gs: BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!;

export const WIN = { w: 0.84, h: 0.56, y: 0.29 };

/** Wall bay with a real window opening; the outer face lies on z = 0. */
export function bayWall(): BufferGeometry {
  const s = new Shape([[-RW / 2, 0], [RW / 2, 0], [RW / 2, FH], [-RW / 2, FH]].map(([x, y]) => new Vector2(x, y)));
  const h = new Path(), { w, h: hh, y } = WIN;
  h.moveTo(-w / 2, y); h.lineTo(-w / 2, y + hh); h.lineTo(w / 2, y + hh); h.lineTo(w / 2, y); h.closePath();
  s.holes.push(h);
  return new ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.12);
}

export function windowFrame(): BufferGeometry {
  const { w, h, y } = WIN, t = 0.032, z = -0.07, cy = y + h / 2;
  return merge([
    box(w, t, 0.05, 0, y + t / 2, z), box(w, t, 0.05, 0, y + h - t / 2, z), box(t, h, 0.05, -w / 2 + t / 2, cy, z), box(t, h, 0.05, w / 2 - t / 2, cy, z),
    box(t, h, 0.045, 0, cy, z), box(w, t * 0.8, 0.045, 0, y + h * 0.7, z),
    box(w + 0.08, 0.028, 0.1, 0, y - 0.012, 0.0), // sill
  ]);
}

/** Hipped roof over a rectangle; eaves at y = 0. UVs run along the eaves and up the slope. */
export function hipRoof(x0: number, x1: number, z0: number, z1: number): BufferGeometry {
  const alongX = x1 - x0 >= z1 - z0, half = Math.min(x1 - x0, z1 - z0) / 2, h = half * PITCH, L = Math.hypot(half, h);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const a: V3 = alongX ? [x0 + half, h, mz] : [mx, h, z0 + half], b: V3 = alongX ? [x1 - half, h, mz] : [mx, h, z1 - half];
  const A: V3 = [x0, 0, z1], B: V3 = [x1, 0, z1], C: V3 = [x1, 0, z0], E: V3 = [x0, 0, z0];
  const faces: [V3[], 0 | 2][] = alongX
    ? [[[A, B, b, a], 0], [[C, E, a, b], 0], [[B, C, b], 2], [[E, A, a], 2]]
    : [[[B, C, a, b], 2], [[E, A, b, a], 2], [[A, B, b], 0], [[C, E, a], 0]];
  const pos: number[] = [], uv: number[] = [];
  for (const [f, axis] of faces) for (let i = 1; i < f.length - 1; i++) for (const p of [f[0], f[i], f[i + 1]]) { pos.push(...p); uv.push(p[axis], (p[1] / h) * L); }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Shallow barrel roof (a circle segment pulled along x), centred. */
export function barrelRoof(len: number, span: number, rise: number): BufferGeometry {
  const R = ((span / 2) ** 2 + rise ** 2) / (2 * rise), a = Math.asin(span / 2 / R), s = new Shape();
  s.absarc(0, rise - R, R, Math.PI / 2 - a, Math.PI / 2 + a, false);
  return new ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -len / 2).rotateY(Math.PI / 2);
}

export const desk = () => merge([
  box(0.26, 0.015, 0.15, 0, 0.2, 0), box(0.012, 0.2, 0.012, -0.12, 0.1, 0.06), box(0.012, 0.2, 0.012, 0.12, 0.1, 0.06), box(0.012, 0.2, 0.012, -0.12, 0.1, -0.06), box(0.012, 0.2, 0.012, 0.12, 0.1, -0.06),
  box(0.12, 0.012, 0.11, 0, 0.13, 0.15), box(0.12, 0.13, 0.012, 0, 0.19, 0.205),
]);

export const benchWood = () => merge([...[-0.06, 0, 0.06].map((z) => box(0.55, 0.015, 0.045, 0, 0.135, z)), ...[0.2, 0.255].map((y) => box(0.55, 0.04, 0.012, 0, y, 0.105))]);
export const benchMetal = () => merge([-0.22, 0.22].flatMap((x) => [box(0.02, 0.13, 0.02, x, 0.065, -0.06), box(0.02, 0.27, 0.02, x, 0.135, 0.09), box(0.02, 0.015, 0.17, x, 0.122, 0.01)]));
export const lamp = () => merge([rod(0.018, 1.7, 0, 0.85, 0), rod(0.035, 0.12, 0, 0.06, 0), box(0.02, 0.02, 0.4, 0, 1.69, 0.18), box(0.07, 0.03, 0.2, 0, 1.68, 0.4)]);

/** Car parts, 1.28 long along x, wheels on y = 0. */
export function car() {
  const side = (pts: [number, number][], w: number, bevel: number) => {
    const s = new Shape(); s.moveTo(...pts[0]); s.splineThru(pts.slice(1).map(([x, y]) => new Vector2(x, y))); s.closePath();
    return new ExtrudeGeometry(s, { depth: w - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 20 }).translate(0, 0, -w / 2 + bevel);
  };
  const wheel = (r: number, w: number) => merge([-0.4, 0.4].flatMap((x) => [-0.235, 0.235].map((z) => new CylinderGeometry(r, r, w, 20).rotateX(Math.PI / 2).translate(x, 0.1, z))));
  return {
    body: side([[-0.6, 0.08], [-0.62, 0.17], [-0.6, 0.245], [-0.38, 0.262], [0.24, 0.258], [0.5, 0.225], [0.61, 0.18], [0.62, 0.09], [0.55, 0.065], [0, 0.06], [-0.55, 0.06]], 0.52, 0.03),
    cabin: side([[-0.47, 0.25], [-0.33, 0.37], [-0.18, 0.405], [0.02, 0.4], [0.13, 0.365], [0.3, 0.25]], 0.44, 0.035),
    roof: box(0.3, 0.014, 0.36, -0.09, 0.437, 0),
    tyres: wheel(0.1, 0.075), rims: wheel(0.06, 0.082),
    lights: merge([box(0.03, 0.035, 0.1, 0.625, 0.185, 0.17), box(0.03, 0.035, 0.1, 0.625, 0.185, -0.17)]),
    tail: merge([box(0.03, 0.035, 0.1, -0.635, 0.2, 0.17), box(0.03, 0.035, 0.1, -0.635, 0.2, -0.17)]),
  };
}

export function flag(): BufferGeometry {
  const g = new PlaneGeometry(1.2, 0.8, 30, 12).translate(0.6, 0, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 6.5 + p.getY(i)) * 0.09 * x); p.setY(i, p.getY(i) - x * x * 0.1); }
  g.computeVertexNormals();
  return g;
}

/** Collects single leaves as small two-triangle blades with normals that point out of the crown. */
class Leaves {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
  constructor(private rnd: () => number) {}
  add(at: Vector3, centre: Vector3, len: number, wid: number, dir?: Vector3) {
    const r = this.rnd, rv = () => new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    const out = at.clone().sub(centre).normalize(), n = out.clone().multiplyScalar(1.1).add(rv()).normalize();
    const d = (dir?.clone() ?? rv()).addScaledVector(n, -(dir ?? n).dot(n) * (dir ? 1 : 0)).normalize();
    const s = new Vector3().crossVectors(n, d).normalize();
    const a = at, b = at.clone().addScaledVector(d, len * 0.5).addScaledVector(s, wid / 2), c = at.clone().addScaledVector(d, len), e = at.clone().addScaledVector(d, len * 0.5).addScaledVector(s, -wid / 2);
    const depth = 0.55 + 0.45 * Math.min(1, at.distanceTo(centre) / 0.6), v = depth * (0.75 + 0.45 * r()), soft = out.lerp(n, 0.45).normalize();
    for (const q of [a, e, c, a, c, b]) { this.pos.push(q.x, q.y, q.z); this.nor.push(soft.x, soft.y, soft.z); this.col.push(v * (0.95 + r() * 0.08), v, v * 0.95); }
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    return g;
  }
}

const UP = new Vector3(0, 1, 0);
function limb(a: Vector3, b: Vector3, r0: number, r1: number): BufferGeometry {
  const d = b.clone().sub(a), g = new CylinderGeometry(r1, r0, d.length(), r0 > 0.03 ? 8 : 3, 1, true);
  return g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, d.clone().normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** Broad-leaved tree about 2.2 units high: branching wood plus `count` leaves around the twigs. */
export function broadleaf(seed: number, count: number, size: number, depth = 5) {
  const rnd = random(seed), wood: BufferGeometry[] = [], tips: Vector3[] = [], leaves = new Leaves(rnd), centre = new Vector3(0, 1.4, 0);
  const grow = (a: Vector3, dir: Vector3, len: number, r: number, depth: number) => {
    const b = a.clone().addScaledVector(dir, len);
    wood.push(limb(a, b, r, r * 0.68));
    if (depth <= 1) tips.push(b, a.clone().lerp(b, 0.5));
    if (depth === 0) return;
    const k = depth > 3 ? 4 : 3, spin = rnd() * 7;
    for (let i = 0; i < k; i++) {
      const t = spin + (i * 2 * Math.PI) / k + rnd() * 0.6, tilt = 0.45 + rnd() * 0.4;
      const side = new Vector3(Math.cos(t), 0, Math.sin(t));
      grow(b, dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)).add(new Vector3(0, 0.12, 0)).normalize(), len * (0.68 + rnd() * 0.16), r * 0.56, depth - 1);
    }
  };
  grow(new Vector3(), new Vector3((rnd() - 0.5) * 0.1, 1, (rnd() - 0.5) * 0.1).normalize(), 0.56 + (5 - depth) * 0.09, 0.08, depth);
  for (let i = 0; i < count; i++) {
    const t = tips[Math.floor(rnd() * tips.length)];
    leaves.add(t.clone().add(new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(depth > 4 ? 0.3 : 0.7)), centre, size * (0.8 + rnd() * 0.5), size * 0.62);
  }
  return { wood: merge(wood), leaves: leaves.geometry() };
}

export function conifer(seed: number, size = 1) {
  const rnd = random(seed), H = 2.7, leaves = new Leaves(rnd), levels = Math.round(20 / size);
  for (let l = 0; l < levels; l++) {
    const y = 0.35 + (l / levels) * (H - 0.4), R = 0.72 * (1 - (y - 0.3) / H) ** 0.9 + 0.03, k = Math.round((7 + R * 14) / size);
    for (let i = 0; i < k; i++) {
      const t = rnd() * 7, dir = new Vector3(Math.cos(t), -0.28, Math.sin(t)).normalize(), rr = R * (0.8 + rnd() * 0.3);
      for (let q = 0.15; q < 1; q += 0.075 * size) {
        const at = new Vector3(0, y, 0).addScaledVector(dir, rr * q);
        for (const sd of [-1, 1]) leaves.add(at, new Vector3(0, y - 0.25, 0), 0.17 * size * (1.15 - q * 0.6), 0.024 * size, dir.clone().applyAxisAngle(UP, sd * 0.6));
      }
    }
  }
  return { wood: limb(new Vector3(), new Vector3(0, H * 0.96, 0), 0.07, 0.012), leaves: leaves.geometry() };
}

/** One clipped hedge unit, 1 long along x. */
export function hedge(): BufferGeometry {
  const rnd = random(31), leaves = new Leaves(rnd), c = new Vector3(0, 0.12, 0);
  for (let i = 0; i < 900; i++) {
    const p = new Vector3(rnd() - 0.5, rnd() * 0.32, (rnd() - 0.5) * 0.26), k = Math.floor(rnd() * 3);
    if (k === 0) p.y = 0.3 + rnd() * 0.03; else p.z = (k === 1 ? 1 : -1) * (0.12 + rnd() * 0.02);
    leaves.add(p, new Vector3(p.x, c.y, 0), 0.06, 0.036);
  }
  return leaves.geometry();
}

/** Small flower or grass tuft. */
export function tuft(blades: number, h: number, w: number, spread: number): BufferGeometry {
  const rnd = random(41), pos: number[] = [], nor: number[] = [];
  for (let i = 0; i < blades; i++) {
    const t = rnd() * 7, x = (rnd() - 0.5) * spread, z = (rnd() - 0.5) * spread, hh = h * (0.6 + rnd() * 0.7), lx = (rnd() - 0.5) * h * 0.8, lz = (rnd() - 0.5) * h * 0.8;
    pos.push(x - Math.cos(t) * w, 0, z - Math.sin(t) * w, x + Math.cos(t) * w, 0, z + Math.sin(t) * w, x + lx, hh, z + lz);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  return g;
}

/** Large lawn: flat around the school, rolling hills far out, with natural colour patches. */
export function terrain(): BufferGeometry {
  const S = 420, g = new PlaneGeometry(S, S, 150, 150).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv, col: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), u = x / S + 0.5, v = z / S + 0.5, far = Math.max(0, Math.min(1, (Math.hypot(x, z) - 85) / 110));
    p.setY(i, far * far * (4 + 26 * noise(u, v, 9, 3)) * Math.min(1, Math.abs(z - 8) / 40));
    uv.setXY(i, x, z);
    const woods = 1 - 0.55 * Math.min(1, far * 2.5) * (0.55 + 0.45 * noise(u, v, 90, 6)); // distant slopes read as woodland
    const c = woods * (0.78 + 0.34 * noise(u, v, 60, 1) * noise(u, v, 23, 2) + 0.1 * noise(u, v, 120, 4));
    col.push(c * (0.96 + 0.12 * noise(u, v, 31, 5)), c, c * 0.92);
  }
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
