"use client";

// Realistic procedural model of a FICTIONAL school, used by the simple screen and the 3D twin page.
// Everything (geometry, surface textures, sky) is generated in the browser. Rendered on demand:
// plain while the view moves, with ambient occlusion once it rests (`hd`).
// Zone colours come from engine outputs (`tints`): the panels under the windows carry them, walls
// are tinted by `tintMix`. Sky, light and plants follow the season; `haze` (0–1) thickens the air.
// No security features (cameras, locks, gates, access points, movement paths) are modelled.

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Environment, OrbitControls } from "@react-three/drei";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { ACESFilmicToneMapping, BoxGeometry, Color, CylinderGeometry, DoubleSide, HalfFloatType, Object3D, PerspectiveCamera, PlaneGeometry, SphereGeometry, Vector3, WebGLRenderTarget, type BufferGeometry, type InstancedMesh } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import type { Season } from "@/lib/simple";
import type { FloorId, ZoneId } from "@/lib/zones";
import { blockTexture, courtTexture, flagTexture, random, signTexture, solarTexture, surfaces, type Surface } from "./textures";
import {
  D, FH, PITCH, RW, WIN, barrelRoof, bayWall, benchMetal, benchWood, broadleaf, car, conifer, desk, flag, hedge, hipRoof, lamp, layout, merge, terrain, tuft, uvBox, windowFrame,
  type Item, type V3,
} from "./geometry";

const CREAM = "#ecd9ae", TRIM = "#f3efe6", STEEL = "#6d747b";

const SEASON = {
  winter: { sun: [-13, 10, 14], power: 4.2, light: "#ffe2bd", fog: "#ccd6df", clouds: 0.62, grass: "#f3f6f9", leaves: [] as string[], hedge: "#7d8f78", needle: "#a9bcae", beds: [] as string[] },
  spring: { sun: [-12, 17, 13], power: 5.6, light: "#ffedd0", fog: "#c3d6e6", clouds: 0.42, grass: "#8fae55", leaves: ["#8fb84a", "#a3c45c", "#ffb3c0", "#7fae48"], hedge: "#6f9a41", needle: "#5a7a3a", beds: ["#e8588d", "#f6d34a", "#ffffff", "#c86ad0"] },
  summer: { sun: [-10, 20, 12], power: 6.0, light: "#fff0d8", fog: "#bfd3e6", clouds: 0.3, grass: "#83a047", leaves: ["#5d8a35", "#6c9a3c", "#4f7d33", "#789f45"], hedge: "#547d33", needle: "#4f7034", beds: ["#e8433a", "#f7b731", "#ffffff", "#e8588d"] },
  autumn: { sun: [-13, 13, 14], power: 5.4, light: "#ffdcae", fog: "#cbd2d6", clouds: 0.48, grass: "#a3a052", leaves: ["#d98a2b", "#c4602a", "#d9b03a", "#9a9a3c"], hedge: "#77823c", needle: "#566f38", beds: ["#c9622f", "#e0a83a", "#8d3f5a", "#e9d9b0"] },
};

const mix = (a: string, b: string, t: number) => `#${new Color(a).lerp(new Color(b), t).getHexString()}`;
const tmpObj = new Object3D(), tmpCol = new Color();

/** Many copies of one geometry in a single draw call, each with its own place and colour. */
function Inst({ geo, items, children, cast = true, receive = true, visible = true, ...on }: {
  geo: BufferGeometry; items: Item[]; children: ReactNode; cast?: boolean; receive?: boolean; visible?: boolean;
  onClick?: (e: ThreeEvent<MouseEvent>) => void; onPointerMove?: (e: ThreeEvent<PointerEvent>) => void; onPointerOut?: () => void;
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => {
      tmpObj.position.set(...it.p); tmpObj.rotation.set(0, it.r ?? 0, 0); tmpObj.scale.set(...(it.s ?? [1, 1, 1]));
      tmpObj.updateMatrix();
      m.setMatrixAt(i, tmpObj.matrix);
      if (it.c) m.setColorAt(i, tmpCol.set(it.c));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items, geo]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[geo, undefined, items.length]} castShadow={cast} receiveShadow={receive} visible={visible} {...on}>{children}</instancedMesh>;
}

function Box({ p, s, c = "#ffffff", tex, cast = true, rough = 0.85, metal = 0, r = 0 }: { p: V3; s: V3; c?: string; tex?: Surface; cast?: boolean; rough?: number; metal?: number; r?: number }) {
  const geo = useMemo(() => uvBox([s[0], s[1], s[2]]), [s[0], s[1], s[2]]); // eslint-disable-line react-hooks/exhaustive-deps
  return <mesh geometry={geo} position={p} rotation={[0, r, 0]} castShadow={cast} receiveShadow><meshStandardMaterial key={tex ? 1 : 0} color={c} roughness={rough} metalness={metal} {...tex} /></mesh>;
}

const Glass = ({ winter }: { winter: boolean }) => <meshStandardMaterial color={winter ? "#c3d3de" : "#a9c0cc"} metalness={0.92} roughness={0.04} transparent opacity={0.52} envMapIntensity={1.25} />;

function SkyDome({ sun, clouds, haze, disc }: { sun: number[]; clouds: number; haze: number; disc: boolean }) {
  const sky = useMemo(() => { 
    const s = new Sky();
    s.scale.setScalar(450);
    // the visible dome is graded a little darker and bluer than the light it gives, like a photo exposed for the building
    if (disc) s.material.fragmentShader = s.material.fragmentShader.replace("vec4( texColor, 1.0 )", "vec4( texColor * mix( vec3( 0.26, 0.4, 0.62 ), vec3( 0.42, 0.52, 0.66 ), clamp( direction.y * 3.0, 0.0, 1.0 ) ), 1.0 )");
    return s;
  }, [disc]);
  const u = sky.material.uniforms;
  u.sunPosition.value.set(...(sun as V3));
  u.turbidity.value = 1.5 + haze * 14; u.rayleigh.value = (disc ? 2.2 : 1.2) - haze * 0.9; u.mieCoefficient.value = 0.002 + haze * 0.02; u.mieDirectionalG.value = 0.78;
  u.cloudCoverage.value = clouds; u.cloudDensity.value = 0.5; u.cloudElevation.value = 0.45; u.showSunDisc.value = disc ? 1 : 0; u.time.value = 40;
  return <primitive object={sky} />;
}

/** Draws the frame; the shadow map is redrawn only when `sceneKey` changes, not on every orbit step. */
function Renderer({ hd, moving, sceneKey }: { hd: boolean; moving: RefObject<boolean>; sceneKey: string }) {
  const { gl, scene, camera, size, viewport, invalidate } = useThree();
  const post = useMemo(() => {
    if (!hd) return null;
    const c = new EffectComposer(gl, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 }));
    const ao = new GTAOPass(scene, camera, 4, 4);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 0.6, scale: 1.25, samples: 16 });
    ao.blendIntensity = 0.9;
    c.addPass(new RenderPass(scene, camera)); c.addPass(ao); c.addPass(new OutputPass());
    return c;
  }, [hd, gl, scene, camera]);
  useEffect(() => { post?.setPixelRatio(viewport.dpr); post?.setSize(size.width, size.height); invalidate(); }, [post, size, viewport.dpr, invalidate]);
  useLayoutEffect(() => { // narrow (phone) views widen the lens so the whole front stays in frame
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.fov = Math.min(62, (Math.atan(Math.tan(Math.PI / 10) * Math.max(1, (1.5 * size.height) / size.width)) * 360) / Math.PI);
    camera.updateProjectionMatrix();
  }, [camera, size]);
  useEffect(() => () => { post?.passes.forEach((p) => p.dispose()); post?.dispose(); }, [post]);
  useEffect(() => { gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true; invalidate(); }, [gl, hd, sceneKey, invalidate]);
  useFrame(() => { if (post && !moving.current) post.render(); else gl.render(scene, camera); }, 1);
  return null;
}

function Hoop({ side }: { side: number }) {
  return (
    <group position={[side * 3.0, 0, 0]} rotation={[0, side > 0 ? Math.PI : 0, 0]}>
      <mesh position={[0, 0.5, 0]} castShadow><cylinderGeometry args={[0.035, 0.04, 1.0, 10]} /><meshStandardMaterial color="#39424b" metalness={0.6} roughness={0.4} /></mesh>
      <Box p={[0.14, 0.98, 0]} s={[0.3, 0.03, 0.03]} c="#39424b" />
      <mesh position={[0.3, 1.03, 0]} castShadow><boxGeometry args={[0.012, 0.32, 0.53]} /><meshStandardMaterial color="#eef4f7" transparent opacity={0.75} roughness={0.1} /></mesh>
      <mesh position={[0.38, 0.92, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[0.07, 0.007, 8, 24]} /><meshStandardMaterial color="#d8481f" roughness={0.4} /></mesh>
      <mesh position={[0.38, 0.86, 0]}><cylinderGeometry args={[0.07, 0.042, 0.12, 12, 3, true]} /><meshStandardMaterial color="#ffffff" wireframe /></mesh>
    </group>
  );
}

function Precip({ kind }: { kind: "rain" | "snow" }) {
  const pos = useMemo(() => {
    const rnd = random(11), out: number[] = [];
    for (let i = 0; i < 3500; i++) {
      const x = (rnd() - 0.5) * 44, y = rnd() * 16, z = (rnd() - 0.5) * 44;
      out.push(x, y, z);
      if (kind === "rain") out.push(x + 0.03, y + 0.38, z);
    }
    return new Float32Array(out);
  }, [kind]);
  const attr = <bufferGeometry><bufferAttribute attach="attributes-position" args={[pos, 3]} /></bufferGeometry>;
  return kind === "rain"
    ? <lineSegments key="r">{attr}<lineBasicMaterial color="#d5e2ee" transparent opacity={0.38} depthWrite={false} /></lineSegments>
    : <points key="s">{attr}<pointsMaterial color="#ffffff" size={0.085} transparent opacity={0.9} depthWrite={false} /></points>;
}

const tmpVec = new Vector3();
/** Keeps the HTML labels over their place in the scene. */
function PinPlacer({ layer, pos }: { layer: RefObject<HTMLDivElement | null>; pos: Record<ZoneId, V3> }) {
  useFrame(({ camera, size }) => {
    for (const el of Array.from(layer.current?.children ?? []) as HTMLElement[]) {
      tmpVec.set(...pos[el.dataset.zone as ZoneId]).project(camera);
      el.style.visibility = tmpVec.z < 1 ? "visible" : "hidden";
      el.style.transform = `translate(${((tmpVec.x + 1) / 2) * size.width}px, ${((1 - tmpVec.y) / 2) * size.height}px) translate(-50%, -50%)`;
    }
  });
  return null;
}

export interface Pin { label: string; score: number | null }

export default function SchoolWorld({
  tints, season, haze = 0, precip = null, floors = 3, classroomsPerWing = 8, selected, onSelect, sign = "OKUL",
  floor = "all", tintMix = 0.1, hd = true, pins, controlsRef, testid = "world-canvas", lift = 0,
}: {
  tints: Record<ZoneId, string>; season: Season; haze?: number; precip?: "rain" | "snow" | null; floors?: number; classroomsPerWing?: number;
  selected: ZoneId | null; onSelect: (z: ZoneId | null) => void; sign?: string;
  /** A storey number removes the roof and the storeys above, so the rooms can be seen from above. */
  floor?: FloorId | "all"; tintMix?: number; hd?: boolean; pins?: Record<ZoneId, Pin>; controlsRef?: Ref<unknown>; testid?: string;
  /** Extra height of the starting camera, to look into the rooms. */
  lift?: number;
}) {
  const [hovered, setHovered] = useState<ZoneId | null>(null);
  const moving = useRef(false);
  const pinLayer = useRef<HTMLDivElement>(null);
  const L = useMemo(() => layout(floors, classroomsPerWing), [floors, classroomsPerWing]);
  const T = useMemo(surfaces, []);
  const paint = useMemo(() => ({ flag: flagTexture(), court: courtTexture(), solar: solarTexture(), block: blockTexture() }), []);
  const signTex = useMemo(() => signTexture(sign), [sign]);
  const G = useMemo(() => ({
    wall: bayWall(), frame: windowFrame(), glass: new PlaneGeometry(WIN.w, WIN.h).translate(0, WIN.y + WIN.h / 2, -0.075), panel: uvBox([WIN.w, 0.17, 0.025]).translate(0, 0.165, 0.008) as BufferGeometry,
    unit: new BoxGeometry(1, 1, 1), desk: desk(), shelf: merge([new BoxGeometry(0.85, 0.5, 0.12).translate(0, 0.25, 0)]), blind: new PlaneGeometry(WIN.w / 2 - 0.05, 1).translate(0, -0.5, 0),
    benchWood: benchWood(), benchMetal: benchMetal(), lamp: lamp(), car: car(), flag: flag(), hedge: hedge(), terrain: terrain(),
    grass: tuft(7, 0.075, 0.006, 0.13), flower: new SphereGeometry(0.024, 6, 5), pipe: new CylinderGeometry(0.022, 0.022, 1, 8),
    farTree: broadleaf(13, 650, 0.24, 3), farPine: conifer(9, 2.2),
  }), []);
  // fewer, larger leaves in the fast mode (phones, older school computers)
  const V = useMemo(() => {
    const [n, size] = hd ? [6600, 0.062] : [1900, 0.112];
    return { trees: [3, 8, 21].map((seed) => broadleaf(seed, n, size)), pine: conifer(5, hd ? 1 : 1.9) };
  }, [hd]);

  const S = SEASON[season], winter = season === "winter";
  const cut = typeof floor === "number" ? Math.min(floor, L.F - 1) : null;
  const top = cut ?? L.F - 1, H = (top + 1) * FH;
  const clouds = precip ? 0.85 : S.clouds;
  const sunPower = S.power * (1 - haze * 0.45) * (precip ? 0.35 : 1);
  const fog = mix(S.fog, "#b3aa98", Math.min(1, haze) * 0.7);
  const tintKey = JSON.stringify(tints);
  const { Lf, Ls } = L;
  const gymX = Lf / 2 + 3.7, gymZ = -D - 2.2, courtX = Lf / 2 + 4.4, yardW = Lf - 2 * D, parkX = -Lf / 2 - 4.3;
  const gardenX = -(Lf / 4 + 0.8), gardenW = Lf / 2 - 0.9;

  const zones = useMemo(() => {
    const wall = (z: ZoneId, f: number) => mix(f === 0 ? "#d3b283" : CREAM, tints[z], tintMix);
    const bays = L.bays.filter((b) => b.f <= top);
    return {
      walls: bays.map((b) => ({ ...b, c: wall(b.zone, b.f) })),
      panels: bays.map((b) => ({ ...b, c: tints[b.zone] })),
      floors: L.segs.filter((s) => s.f <= top).map((s) => ({ p: [s.p[0], s.f * FH + 0.045, s.p[2]] as V3, s: [s.s[0], 0.012, s.s[2]] as V3, c: mix("#b79f7c", tints[s.zone], cut === null ? 0 : Math.max(0.35, tintMix)) })),
    };
  }, [L, top, cut, tintKey, tintMix]); // eslint-disable-line react-hooks/exhaustive-deps -- tintKey stands for tints

  const inside = useMemo(() => {
    const rnd = random(17), bays = L.bays.filter((b) => b.f <= top);
    return {
      walls: L.walls.filter((w) => w.f <= top), desks: L.desks.filter((d) => d.f <= top), shelves: L.shelves.filter((d) => d.f <= top),
      lights: L.segs.filter((s) => s.f <= top && s.f !== cut).map((s) => ({ p: [s.p[0], (s.f + 1) * FH - 0.09, s.p[2] + 0.2] as V3, s: [0.5, 0.02, 0.12] as V3 })),
      blinds: bays.flatMap((b) => [-1, 1].filter(() => rnd() < 0.34).map((sd) => {
        const a = (sd * WIN.w) / 4, r = b.r ?? 0;
        return { p: [b.p[0] + Math.cos(r) * a - Math.sin(r) * 0.1, b.p[1] + WIN.y + WIN.h - 0.03, b.p[2] - Math.sin(r) * a - Math.cos(r) * 0.1] as V3, r, s: [1, 0.12 + rnd() * 0.36, 1] as V3 };
      })),
    };
  }, [L, top, cut]);

  // clickable volumes of all zones; also drawn as a soft highlight
  const volumes = useMemo(() => {
    const v: { zone: ZoneId; p: V3; s: V3; roof?: boolean }[] = L.segs.filter((s) => s.f <= top).map((s) => ({ zone: s.zone, p: s.p, s: [s.s[0] + 0.03, s.s[1], s.s[2] + 0.03] }));
    if (cut === null) {
      v.push({ zone: "classrooms", p: [0, H + 0.25, -D / 2], s: [Lf, 0.5, D], roof: true });
      for (const sd of [-1, 1]) v.push({ zone: "classrooms", p: [sd * (Lf / 2 - D / 2), H + 0.25, -D - Ls / 2], s: [D, 0.5, Ls], roof: true });
    }
    v.push({ zone: "gym", p: [gymX, 1.2, gymZ], s: [4.9, 2.4, 4.4] }, { zone: "courtyard", p: [0, 0.06, -D - Ls / 2], s: [yardW, 0.12, Ls] }, { zone: "green", p: [gardenX, 0.1, 3.1], s: [gardenW, 0.2, 4.0] });
    return v;
  }, [L, top, cut, H, Lf, Ls, gymX, gymZ, yardW, gardenX, gardenW]);
  const lit = (z: ZoneId | null) => (z ? volumes.filter((v) => v.zone === z && !v.roof) : []);

  const roofs = useMemo(() => {
    const e = 0.17, parts = [hipRoof(-Lf / 2 - e, Lf / 2 + e, -D - e, e)];
    for (const sd of [-1, 1]) { const x = sd * (Lf / 2 - D / 2); parts.push(hipRoof(x - D / 2 - e, x + D / 2 + e, -D - Ls - e, e)); }
    return merge(parts);
  }, [Lf, Ls]);
  const gymRoof = useMemo(() => barrelRoof(5.0, 4.6, 0.62), []);

  const plants = useMemo(() => {
    const rnd = random(7), near: (Item & { k: number })[] = [], far: (Item & { k: number })[] = [], hedges: Item[] = [], grass: Item[] = [], flowers: Item[] = [], stems: Item[] = [];
    const tree = (x: number, z: number, k: number, s = 0.85 + rnd() * 0.4) => near.push({ p: [x + (rnd() - 0.5) * 0.7, 0, z + (rnd() - 0.5) * 0.5], r: rnd() * 7, s: [s, s * (0.92 + rnd() * 0.2), s], k });
    for (let x = -Lf / 2 - 7; x < Lf / 2 + 9; x += 2.6) if (Math.abs(x) > 1.9) tree(x, 5.7, Math.floor(rnd() * 3), 0.8 + rnd() * 0.3);
    for (let z = -Ls - D - 3; z < 3; z += 2.4) { tree(parkX - 3.6, z, z % 3 > -1 ? 3 : 1); tree(Lf / 2 + 8.4, z, Math.floor(rnd() * 4)); }
    for (let x = -Lf / 2 - 6; x < Lf / 2 + 8; x += 2.1) tree(x, -Ls - D - 3.6, Math.floor(rnd() * 4));
    tree(gardenX - gardenW / 2 + 1, 3.6, 0, 1.05); tree(gardenX + 0.9, 4.0, 2, 0.95);
    for (const sx of [-1, 1]) for (const k of [0.28, 0.72]) near.push({ p: [sx * (yardW / 2 - 1.0), 0.16, -D - Ls * k], r: rnd() * 7, s: [0.62, 0.62, 0.62], k: sx > 0 ? 0 : 1 });
    for (let i = 0; i < 230; i++) {
      const a = rnd() * 7, d = 19 + rnd() * rnd() * 90, x = Math.cos(a) * d * 1.15, z = Math.sin(a) * d - 3, s = 1 + rnd() * 0.7;
      if (Math.abs(z - 8.2) > 3 && !(z > 8 && z < 34 && x > 0)) far.push({ p: [x, d > 85 ? 1 : 0, z], r: a * 9, s: [s, s, s], k: rnd() < 0.3 ? 3 : 0 });
    }
    for (let x = -Lf / 2 - 7; x < Lf / 2 + 8; x += 0.98) if (Math.abs(x) > 1.9) hedges.push({ p: [x, 0, 6.15], s: [1, 1 + rnd() * 0.12, 1] });
    for (let i = 0; i < 9000; i++) {
      const x = (rnd() - 0.5) * (Lf + 15) + 0.5, z = rnd() < 0.55 ? 0.3 + rnd() * 5.6 : -Ls - D - 3 + rnd() * (Ls + D + 3);
      const paved = (Math.abs(x) < 1.35 && z > 0) || (Math.abs(x) < Lf / 2 + 0.25 && z < 0.45) || (x > Lf / 2 && z > -D - 4.7 && z < 5) || (x < -Lf / 2 && z > -5.4 && z < 3.5) || (x < -Lf / 2 && x > -Lf / 2 - 1.3 && z < 0);
      if (!paved) grass.push({ p: [x, 0, z], r: rnd() * 7, s: [1, 0.6 + rnd() * 0.7, 1], c: mix(S.grass, rnd() > 0.5 ? "#5d7a30" : "#b7b865", rnd() * 0.5) });
    }
    for (const b of [-1, 0, 1]) for (let i = 0; i < 110 && S.beds.length; i++) {
      const x = gardenX + b * 1.55 + (rnd() - 0.5) * 1.05, z = 1.75 + (rnd() - 0.5) * 0.4, y = 0.15 + rnd() * 0.06;
      flowers.push({ p: [x, y, z], c: S.beds[Math.floor(rnd() * S.beds.length)] }); stems.push({ p: [x, 0.08, z], r: rnd() * 7, s: [0.6, 1.3, 0.6], c: "#5f8a3a" });
    }
    const kinds = [0, 1, 2, 3].map((k) => near.filter((t) => t.k === k));
    const leaf = (it: Item, i: number): Item => ({ ...it, c: S.leaves[(i * 7 + Math.abs(Math.round(it.p[0]))) % Math.max(1, S.leaves.length)] ?? "#ffffff" });
    return {
      wood: kinds, leaves: kinds.slice(0, 3).map((k) => k.map(leaf)), farWood: far.filter((t) => !t.k), farLeaves: far.filter((t) => !t.k).map(leaf), farPine: far.filter((t) => t.k), hedges, grass, flowers, stems,
    };
  }, [Lf, Ls, S, gardenX, gardenW, yardW, parkX]);

  const town = useMemo(() => {
    const rnd = random(29), walls = ["#e4d8c0", "#d9c2a4", "#cfd3d0", "#e6cfc0", "#dcdcd2", "#c9bba6"];
    return Array.from({ length: 34 }, (_, i) => {
      const a = (i / 34) * Math.PI * 2 + rnd() * 0.12, d = 48 + rnd() * 34, z = Math.sin(a) * d;
      return { x: Math.cos(a) * d * 1.2, z: Math.abs(z - 8) < 8 ? z + 16 : z, r: Math.round(rnd() * 3) * 0.4, w: 5 + rnd() * 3, h: 4 + Math.floor(rnd() * 3), c: walls[i % walls.length] };
    });
  }, []);
  const townItems = useMemo(() => town.map((b): Item => ({ p: [b.x, b.h / 2, b.z], r: b.r, s: [b.w, b.h, 4.4], c: b.c })), [town]);
  const townRoofs = useMemo(() => town.map((b): Item => ({ p: [b.x, b.h, b.z], r: b.r, s: [b.w / 6, 1.3, 1] })), [town]);
  const townRoof = useMemo(() => hipRoof(-3.15, 3.15, -2.35, 2.35), []);

  const benches: Item[] = useMemo(() => [
    ...[-0.8, 0.9].map((k): Item => ({ p: [gardenX + k * 1.6, 0, 3.0], r: Math.PI })),
    ...[-1, 1].flatMap((sx) => [0.28, 0.72].map((k): Item => ({ p: [sx * (yardW / 2 - 1.75), 0.03, -D - Ls * k], r: (-sx * Math.PI) / 2 }))),
  ], [gardenX, yardW, Ls]);
  const lamps: Item[] = useMemo(() => [-Lf / 2 - 4, -3.2, 3.2, Lf / 2 + 6].map((x) => ({ p: [x, 0, 6.75] })), [Lf]);
  const pipes: Item[] = useMemo(() => [[-Lf / 2 + 0.14, 0.03], [Lf / 2 - 0.14, 0.03], [-Lf / 6, 0.03], [Lf / 6, 0.03], [-yardW / 2 + 0.03, -D - 0.12], [yardW / 2 - 0.03, -D - 0.12], [Lf / 2 + 0.03, -D - Ls + 0.14], [-Lf / 2 - 0.03, -D - Ls + 0.14]].map(([x, z]) => ({ p: [x, H / 2, z], s: [1, H, 1] })), [Lf, Ls, yardW, H]);
  const cars: { x: number; z: number; c: string; r: number }[] = [
    { x: parkX - 0.9, z: -3.9, c: "#b9c0c6", r: 0 }, { x: parkX - 0.9, z: -2.3, c: "#1f3f6b", r: Math.PI }, { x: parkX - 0.9, z: -1.5, c: "#f2f2f0", r: 0 }, { x: parkX - 0.9, z: 0.9, c: "#8e1f1f", r: 0 }, { x: parkX - 0.9, z: 1.7, c: "#3a3d40", r: Math.PI },
  ];
  const slope = Math.atan(PITCH), solarY = H + 0.04 + 0.68 * PITCH, solarZ = 0.17 - 0.68;
  const roofMat = winter ? <meshStandardMaterial color="#f4f7fa" normalMap={T.tiles.normalMap} normalScale={[0.35, 0.35]} roughness={0.8} /> : <meshStandardMaterial {...T.tiles} color="#ffffff" roughness={0.82} />;
  const snowCap = winter ? "#eef2f5" : TRIM;

  const pinPos: Record<ZoneId, V3> = {
    admin: [-Lf / 2.6, 0.75, 0.2], commons: [0.2, 0.5, 1.8], support: [Lf / 2.6, 0.55, 0.35], cafeteria: [-Lf / 2 + D / 2, cut === null ? H + 0.75 : 0.9, -D - Ls * 0.7], library: [0, 1.75, 0.2],
    classrooms: [Lf / 2, H - 0.3, -D / 2], gym: [gymX, 2.75, gymZ], courtyard: [1.6, cut === null ? H + 0.9 : 0.5, -D - Ls * 0.6], green: [gardenX, 0.75, 3.2],
  };

  return (
    <div className="relative h-full w-full overflow-hidden">
    <Canvas
      frameloop="demand" shadows="percentage" dpr={[1, 2]}
      camera={{ position: [Lf * 0.55 + 4.2, 3.4 + L.F * 0.7 + lift, 16.5], fov: 36, near: 0.5, far: 700 }}
      gl={{ antialias: true, powerPreference: "high-performance", toneMapping: ACESFilmicToneMapping, toneMappingExposure: 0.62 }}
      onPointerMissed={() => onSelect(null)}
      data-testid={testid}
    >
      <fog attach="fog" args={[fog, 45 - haze * 33, 260 - haze * 200]} />
      <SkyDome sun={S.sun} clouds={clouds} haze={haze} disc />
      <Environment key={`${season}|${clouds}|${haze}`} frames={1} resolution={256} environmentIntensity={winter ? 0.5 : 0.48}>
        <SkyDome sun={S.sun} clouds={clouds} haze={haze} disc={false} />
        <mesh position={[0, -6, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[400, 24]} /><meshBasicMaterial color={winter ? "#cfd6dc" : "#77755a"} /></mesh>
      </Environment>
      <directionalLight
        key={hd ? "hd" : "sd"} position={S.sun as V3} color={S.light} intensity={sunPower} castShadow shadow-mapSize={hd ? [4096, 4096] : [2048, 2048]}
        shadow-camera-left={-20} shadow-camera-right={20} shadow-camera-top={16} shadow-camera-bottom={-16} shadow-camera-near={1} shadow-camera-far={60} shadow-bias={-0.0004} shadow-normalBias={0.025}
      />

      {/* land, street, pavements */}
      <mesh geometry={G.terrain} position={[0, -0.015, 0]} receiveShadow><meshStandardMaterial key={winter ? "w" : "g"} {...(winter ? T.snow : T.grass)} color={S.grass} vertexColors roughness={1} envMapIntensity={0.6} /></mesh>
      <Box p={[0, -0.02, 8.4]} s={[420, 0.06, 2.3]} tex={T.asphalt} cast={false} rough={0.95} />
      <Inst geo={G.unit} cast={false} items={useMemo(() => Array.from({ length: 90 }, (_, i): Item => ({ p: [-90 + i * 2, 0.013, 8.4], s: [0.9, 0.004, 0.045] })), [])}><meshStandardMaterial color="#e6e4dc" roughness={0.9} /></Inst>
      {[6.85, 9.95].map((z) => <Fragment key={z}><Box p={[0, 0.01, z]} s={[420, 0.07, 0.75]} tex={T.pavers} cast={false} rough={0.95} /><Box p={[0, 0.012, z + (z < 8 ? 0.4 : -0.4)]} s={[420, 0.08, 0.06]} tex={T.concrete} cast={false} /></Fragment>)}
      <Box p={[0, 0, 3.6]} s={[2.5, 0.05, 5.8]} tex={T.pavers} cast={false} rough={0.95} />
      <Box p={[0, 0, 0.3]} s={[Lf + 0.7, 0.04, 0.65]} tex={T.concrete} cast={false} />
      <Box p={[parkX, 0, -0.9]} s={[4.7, 0.04, 8.2]} tex={T.asphalt} cast={false} rough={0.95} />
      <Box p={[parkX, 0, 4.9]} s={[1.8, 0.04, 3.4]} tex={T.asphalt} cast={false} rough={0.95} />
      {Array.from({ length: 9 }, (_, i) => <Box key={i} p={[parkX - 1.3, 0.022, -4.3 + i * 0.8]} s={[1.7, 0.004, 0.035]} c="#e8e6de" cast={false} />)}

      {/* building shell */}
      <Inst geo={G.wall} items={zones.walls}><meshStandardMaterial {...T.plaster} normalScale={[0.5, 0.5]} roughness={0.93} /></Inst>
      <Inst geo={G.panel} items={zones.panels}><meshStandardMaterial roughness={0.45} /></Inst>
      <Inst geo={G.frame} items={zones.panels.map(({ p, r }) => ({ p, r }))}><meshStandardMaterial color="#f7f7f4" roughness={0.35} /></Inst>
      <Inst geo={G.glass} items={zones.panels.map(({ p, r }) => ({ p, r }))} cast={false} receive={false}><Glass winter={winter} /></Inst>
      {Array.from({ length: top + (cut === null ? 2 : 1) }, (_, f) => (
        <group key={f}>
          <Box p={[0, f * FH - (f ? 0 : 0.0), -D / 2]} s={[Lf + 0.07, 0.085, D + 0.07]} c={f ? TRIM : "#ffffff"} tex={f ? T.plaster : T.concrete} />
          {[-1, 1].map((sd) => <Box key={sd} p={[sd * (Lf / 2 - D / 2), f * FH, -D - Ls / 2]} s={[D + 0.07, 0.085, Ls + 0.07]} c={f ? TRIM : "#ffffff"} tex={f ? T.plaster : T.concrete} />)}
        </group>
      ))}
      {[[-Lf / 2, 0], [Lf / 2, 0], [-Lf / 2, -D - Ls], [Lf / 2, -D - Ls], [-yardW / 2, -D - Ls], [yardW / 2, -D - Ls]].map(([x, z], i) => <Box key={i} p={[x, H / 2, z]} s={[0.27, H, 0.27]} c={TRIM} tex={T.plaster} />)}
      <Inst geo={G.pipe} items={pipes}><meshStandardMaterial color="#d8d4c9" roughness={0.5} /></Inst>

      {/* rooms, visible through the glass and when the roof is off */}
      <Inst geo={G.unit} items={zones.floors} cast={false}><meshStandardMaterial roughness={0.6} /></Inst>
      <Inst geo={G.unit} items={inside.walls}><meshStandardMaterial color="#e9e4d8" roughness={0.95} /></Inst>
      <Inst geo={G.desk} items={inside.desks} cast={cut !== null}><meshStandardMaterial color="#b88a58" roughness={0.6} /></Inst>
      <Inst geo={G.shelf} items={inside.shelves} cast={cut !== null}><meshStandardMaterial color="#7a5638" roughness={0.7} /></Inst>
      <Inst geo={G.unit} items={inside.lights} cast={false}><meshStandardMaterial color="#ffffff" emissive="#fff1d6" emissiveIntensity={2.2} /></Inst>
      <Inst geo={G.blind} items={inside.blinds} cast={false}><meshStandardMaterial color="#efe9dc" roughness={0.9} side={DoubleSide} /></Inst>

      {/* clay-tile roofs, gutters, chimneys, solar panels */}
      {cut === null && (
        <>
          <mesh geometry={roofs} position={[0, H + 0.04, 0]} castShadow receiveShadow>{roofMat}</mesh>
          <Box p={[0, H + 0.02, -D / 2]} s={[Lf + 0.36, 0.05, D + 0.36]} c={snowCap} />
          {[-1, 1].map((sd) => <Box key={sd} p={[sd * (Lf / 2 - D / 2), H + 0.02, -D / 2 - Ls / 2]} s={[D + 0.36, 0.05, D + Ls + 0.36]} c={snowCap} />)}
          {[-Lf / 5, Lf / 4].map((x) => <Fragment key={x}><Box p={[x, H + 0.62, -D / 2 - 0.35]} s={[0.3, 0.6, 0.22]} c="#c98f6c" tex={T.pavers} /><Box p={[x, H + 0.94, -D / 2 - 0.35]} s={[0.38, 0.05, 0.3]} tex={T.concrete} /></Fragment>)}
          {Array.from({ length: Math.floor((Lf - 3.4) / 0.62) }, (_, i) => (
            <mesh key={i} position={[-Lf / 2 + 2.0 + i * 0.62, solarY + 0.05, solarZ]} rotation={[slope - Math.PI / 2, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.58, 0.88, 0.02]} /><meshStandardMaterial map={paint.solar} roughness={0.12} metalness={0.35} />
            </mesh>
          ))}
        </>
      )}

      {/* main entrance: glazed front, canopy, steps, ramp */}
      <Inst geo={G.unit} cast={false} items={[{ p: [0, 0.5, -0.09], s: [L.doorW - 0.1, 0.9, 0.012] }]}><Glass winter={winter} /></Inst>
      {Array.from({ length: 7 }, (_, i) => <Box key={i} p={[(i / 6 - 0.5) * (L.doorW - 0.05), 0.5, -0.07]} s={[i === 3 ? 0.05 : 0.03, 0.92, 0.05]} c="#3b4249" rough={0.4} metal={0.5} />)}
      <Box p={[0, 0.76, -0.07]} s={[L.doorW - 0.05, 0.035, 0.05]} c="#3b4249" rough={0.4} metal={0.5} />
      {[-0.07, 0.07].map((x) => <Box key={x} p={[x, 0.42, -0.02]} s={[0.012, 0.22, 0.02]} c="#d5dade" rough={0.2} metal={0.9} />)}
      <Box p={[0, 1.0, 0.72]} s={[3.1, 0.09, 1.6]} c={snowCap} tex={T.plaster} />
      <Box p={[0, 0.945, 0.72]} s={[2.95, 0.02, 1.45]} c="#9a7650" tex={T.wood} />
      <mesh position={[0, 1.19, 1.44]} castShadow><boxGeometry args={[2.3, 0.3, 0.04]} /><meshStandardMaterial map={signTex} roughness={0.5} /></mesh>
      {[-1.38, 1.38].map((x) => <mesh key={x} position={[x, 0.47, 1.36]} castShadow receiveShadow><cylinderGeometry args={[0.065, 0.065, 0.95, 20]} /><meshStandardMaterial {...T.concrete} roughness={0.8} /></mesh>)}
      {[0, 1, 2].map((i) => <Box key={i} p={[0, 0.02 + i * 0.03, 0.85 - i * 0.14]} s={[2.5, 0.03, 1.5 - i * 0.28]} tex={T.concrete} />)}
      {[-1.7, 1.7].map((x) => <Fragment key={x}><Box p={[x, 0.13, 1.5]} s={[0.36, 0.26, 0.36]} c="#8f8a80" tex={T.concrete} /></Fragment>)}
      <Inst geo={V.trees[1].leaves} items={winter ? [] : [-1.7, 1.7].map((x): Item => ({ p: [x, 0.05, 1.5], s: [0.32, 0.32, 0.32], c: S.hedge }))}><meshStandardMaterial vertexColors roughness={0.8} side={DoubleSide} /></Inst>

      {/* glazed stair tower */}
      <group position={[-Lf / 2 - 0.55, 0, -D / 2]}>
        <Box p={[0, (H + 0.45) / 2, 0]} s={[1.1, H + 0.45, 1.5]} c="#c9b48c" tex={T.plaster} />
        <Box p={[0, H + 0.48, 0]} s={[1.24, 0.07, 1.64]} c={snowCap} tex={T.concrete} />
        <Box p={[0, H / 2 + 0.12, 0.735]} s={[0.66, H - 0.1, 0.04]} c="#22303a" />
        <mesh position={[0, H / 2 + 0.12, 0.765]}><planeGeometry args={[0.64, H - 0.12]} /><meshStandardMaterial color="#9db6c4" metalness={0.95} roughness={0.05} /></mesh>
        {Array.from({ length: Math.round(H * 3) + 1 }, (_, i) => <Box key={i} p={[0, 0.17 + (i / Math.round(H * 3)) * (H - 0.12), 0.775]} s={[0.68, 0.025, 0.02]} c="#e9e9e6" />)}
        {[-0.33, 0, 0.33].map((x) => <Box key={x} p={[x, H / 2 + 0.12, 0.775]} s={[0.025, H - 0.1, 0.02]} c="#e9e9e6" />)}
      </group>

      {/* sports hall */}
      <group position={[gymX, 0, gymZ]}>
        <Box p={[0, 0.88, 0]} s={[4.7, 1.76, 4.2]} c={mix("#d9cbb0", tints.gym, tintMix)} tex={T.plaster} />
        <Box p={[0, 0.17, 0]} s={[4.76, 0.34, 4.26]} c="#b39b86" tex={T.pavers} />
        <Box p={[0, 1.05, 0]} s={[4.735, 0.16, 4.235]} c={tints.gym} rough={0.5} />
        <mesh geometry={gymRoof} position={[0, 1.76, 0]} castShadow receiveShadow><meshStandardMaterial {...T.metal} color={winter ? "#ffffff" : "#aebfca"} roughness={0.42} metalness={winter ? 0 : 0.55} /></mesh>
        {[-1.65, -0.55, 0.55, 1.65].map((x) => <Fragment key={x}><Box p={[x, 1.42, 2.1]} s={[0.96, 0.42, 0.05]} c="#f4f4f0" rough={0.4} /><mesh position={[x, 1.42, 2.128]}><planeGeometry args={[0.88, 0.34]} /><meshStandardMaterial color="#8fa8b5" metalness={0.95} roughness={0.05} /></mesh><Box p={[x, 1.42, 2.132]} s={[0.025, 0.36, 0.012]} c="#f4f4f0" /></Fragment>)}
        <Box p={[-1.5, 0.45, 2.13]} s={[0.8, 0.8, 0.05]} c="#4c5a64" rough={0.4} metal={0.4} /><Box p={[-1.5, 0.45, 2.16]} s={[0.012, 0.8, 0.01]} c="#cfd4d8" />
      </group>
      <Box p={[Lf / 2 + 0.7, 0.48, gymZ + 0.6]} s={[1.35, 0.96, 1.1]} c="#dccdb0" tex={T.plaster} /><Box p={[Lf / 2 + 0.7, 0.98, gymZ + 0.6]} s={[1.4, 0.06, 1.2]} c={snowCap} />
      <mesh position={[Lf / 2 + 0.7, 0.52, gymZ + 1.156]}><planeGeometry args={[1.0, 0.6]} /><meshStandardMaterial color="#8fa8b5" metalness={0.95} roughness={0.05} /></mesh>

      {/* courtyard */}
      <Box p={[0, 0, -D - Ls / 2]} s={[yardW - 0.05, 0.05, Ls + 0.05]} c={mix("#ffffff", tints.courtyard, Math.min(0.75, tintMix * 2.2))} tex={T.pavers} cast={false} rough={0.95} />
      {[-1, 1].flatMap((sx) => [0.28, 0.72].map((k) => <Fragment key={`${sx}${k}`}><Box p={[sx * (yardW / 2 - 1.0), 0.1, -D - Ls * k]} s={[0.95, 0.2, 0.95]} tex={T.concrete} /><Box p={[sx * (yardW / 2 - 1.0), 0.195, -D - Ls * k]} s={[0.8, 0.02, 0.8]} c={winter ? "#eef2f5" : "#5a4632"} rough={1} /></Fragment>))}
      <mesh position={[0, 0.03, -D - Ls / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><ringGeometry args={[0.95, 1.05, 48]} /><meshStandardMaterial color={mix("#f2ede2", tints.courtyard, 0.5)} roughness={0.9} /></mesh>

      {/* garden */}
      <mesh position={[gardenX, 0.022, 3.1]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[gardenW, 4.0]} /><meshStandardMaterial color={tints.green} transparent opacity={Math.min(0.8, tintMix * 1.3)} roughness={1} /></mesh>
      {[-1, 0, 1].map((b) => <Fragment key={b}><Box p={[gardenX + b * 1.55, 0.035, 1.75]} s={[1.25, 0.09, 0.56]} tex={T.concrete} /><Box p={[gardenX + b * 1.55, 0.05, 1.75]} s={[1.15, 0.08, 0.47]} c={winter ? "#eef2f5" : "#4b3a2a"} rough={1} /></Fragment>)}
      <Inst geo={G.grass} items={winter ? [] : plants.grass} cast={false}><meshStandardMaterial roughness={1} side={DoubleSide} envMapIntensity={0.6} /></Inst>
      <Inst geo={G.grass} items={plants.stems} cast={false}><meshStandardMaterial roughness={1} side={DoubleSide} /></Inst>
      <Inst geo={G.flower} items={plants.flowers}><meshStandardMaterial roughness={0.7} /></Inst>
      <Inst geo={G.hedge} items={plants.hedges}><meshStandardMaterial color={S.hedge} vertexColors roughness={0.85} side={DoubleSide} /></Inst>
      <Inst geo={G.unit} items={plants.hedges.map((h): Item => ({ p: [h.p[0], 0.14, h.p[2]], s: [1, 0.27, 0.2] }))}><meshStandardMaterial color="#26331c" roughness={1} /></Inst>
      <Inst geo={G.benchWood} items={benches}><meshStandardMaterial {...T.wood} roughness={0.7} /></Inst>
      <Inst geo={G.benchMetal} items={benches}><meshStandardMaterial color="#2c3136" metalness={0.6} roughness={0.5} /></Inst>
      <Inst geo={G.lamp} items={lamps}><meshStandardMaterial color="#3f464d" metalness={0.6} roughness={0.45} /></Inst>

      {/* flag */}
      <group position={[2.3, 0, 1.9]}>
        <mesh position={[0, 1.95, 0]} castShadow><cylinderGeometry args={[0.02, 0.034, 3.9, 14]} /><meshStandardMaterial color="#e3e6e8" metalness={0.7} roughness={0.3} /></mesh>
        <mesh position={[0, 3.93, 0]}><sphereGeometry args={[0.05, 16, 12]} /><meshStandardMaterial color="#d9ab3a" metalness={0.9} roughness={0.25} /></mesh>
        <Box p={[0, 0.07, 0]} s={[0.5, 0.14, 0.5]} tex={T.concrete} />
        <mesh geometry={G.flag} position={[0.02, 3.42, 0]} rotation={[0, 0.2, 0]} castShadow><meshStandardMaterial map={paint.flag} side={DoubleSide} roughness={0.75} /></mesh>
      </group>

      {/* basketball court */}
      <group position={[courtX, 0, 2.5]}>
        <Box p={[0, 0, 0]} s={[6.7, 0.045, 3.75]} tex={T.concrete} cast={false} />
        <mesh position={[0, 0.026, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[6.5, 3.5]} /><meshStandardMaterial map={paint.court} normalMap={T.plaster.normalMap} normalScale={[0.2, 0.2]} roughness={0.75} /></mesh>
        <Hoop side={-1} /><Hoop side={1} />
      </group>

      {/* parked cars */}
      {cars.map((c, i) => (
        <group key={i} position={[c.x, 0.02, c.z]} rotation={[0, c.r, 0]}>
          <mesh geometry={G.car.body} castShadow receiveShadow><meshPhysicalMaterial color={c.c} metalness={0.35} roughness={0.35} clearcoat={1} clearcoatRoughness={0.05} /></mesh>
          <mesh geometry={G.car.cabin} castShadow><meshStandardMaterial color="#1a2127" metalness={0.6} roughness={0.06} /></mesh>
          <mesh geometry={G.car.roof}><meshPhysicalMaterial color={winter ? "#f2f5f7" : c.c} metalness={0.35} roughness={0.35} clearcoat={1} /></mesh>
          <mesh geometry={G.car.tyres} castShadow><meshStandardMaterial color="#17181a" roughness={0.9} /></mesh>
          <mesh geometry={G.car.rims}><meshStandardMaterial color="#b9bec3" metalness={0.9} roughness={0.3} /></mesh>
          <mesh geometry={G.car.lights}><meshStandardMaterial color="#f5f7f8" roughness={0.1} metalness={0.4} /></mesh>
          <mesh geometry={G.car.tail}><meshStandardMaterial color="#9b1414" roughness={0.2} /></mesh>
        </group>
      ))}

      {/* trees and neighbourhood */}
      {[...V.trees, V.pine].map((g, k) => <Inst key={k} geo={g.wood} items={plants.wood[k]}><meshStandardMaterial {...T.wood} color="#8d7a68" roughness={1} /></Inst>)}
      {!winter && plants.leaves.map((items, k) => <Inst key={k} geo={V.trees[k].leaves} items={items}><meshStandardMaterial vertexColors roughness={0.72} side={DoubleSide} envMapIntensity={0.7} /></Inst>)}
      <Inst geo={V.pine.leaves} items={plants.wood[3]}><meshStandardMaterial color={S.needle} vertexColors roughness={0.85} side={DoubleSide} envMapIntensity={0.7} /></Inst>
      <Inst geo={G.farTree.wood} items={plants.farWood} cast={false}><meshStandardMaterial color="#5b4d40" roughness={1} /></Inst>
      {!winter && <Inst geo={G.farTree.leaves} items={plants.farLeaves} cast={false}><meshStandardMaterial vertexColors roughness={0.8} side={DoubleSide} envMapIntensity={0.7} /></Inst>}
      <Inst geo={G.farPine.leaves} items={plants.farPine} cast={false}><meshStandardMaterial color={S.needle} vertexColors roughness={0.9} side={DoubleSide} envMapIntensity={0.7} /></Inst>
      <Inst geo={G.unit} items={townItems} cast={false}><meshStandardMaterial map={paint.block} roughness={0.9} /></Inst>
      <Inst geo={townRoof} items={townRoofs} cast={false}>{roofMat}</Inst>

      {precip && <Precip kind={precip} />}

      {/* zone picking, highlight and labels */}
      <Inst geo={G.unit} items={volumes} visible={false} cast={false}
        onClick={(e) => { e.stopPropagation(); if (e.delta < 5) onSelect(volumes[e.instanceId ?? 0].zone); }}
        onPointerMove={(e) => { e.stopPropagation(); setHovered(volumes[e.instanceId ?? 0].zone); document.body.style.cursor = "pointer"; }}
        onPointerOut={() => { setHovered(null); document.body.style.cursor = ""; }}><meshBasicMaterial /></Inst>
      {([[selected, "#ffc24a", 0.3], [hovered === selected ? null : hovered, "#7db7ff", 0.2]] as const).map(([z, c, o], i) => (
        <Inst key={i} geo={G.unit} items={lit(z)} cast={false} receive={false}><meshBasicMaterial color={c} transparent opacity={o} depthWrite={false} toneMapped={false} /></Inst>
      ))}
      {pins && <PinPlacer layer={pinLayer} pos={pinPos} />}

      <OrbitControls ref={controlsRef as never} makeDefault target={[0.9, 1.25, -1]} enableDamping={false} minDistance={6} maxDistance={40} maxPolarAngle={Math.PI / 2.08}
        onStart={() => { moving.current = true; }} onEnd={() => { moving.current = false; }} />
      <Renderer hd={hd} moving={moving} sceneKey={[tintKey, season, haze, precip, floor, Lf, L.F, sign, tintMix].join("|")} />
      <Invalidator deps={[selected, hovered, pins]} />
    </Canvas>
    {pins && (
      <div ref={pinLayer} className="pointer-events-none absolute inset-0 overflow-hidden">
        {(Object.keys(pinPos) as ZoneId[]).map((z) => (
          <button key={z} data-zone={z} onClick={() => onSelect(z)} data-testid={`pin-${z}`} aria-pressed={selected === z} aria-label={`${pins[z].label}: ${pins[z].score ?? "–"} / 100`}
            className={`pointer-events-auto absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-[#10151b]/90 p-1 text-[13px] font-medium text-white shadow-lg sm:pr-2.5 ${selected === z ? "border-[#ffc24a]" : "border-white/25 hover:border-white"}`}>
            <span className="grid h-6 min-w-6 place-items-center rounded-full px-1 font-bold tabular-nums text-[#10151b]" style={{ background: tints[z] }}>{pins[z].score ?? "–"}</span>
            <span className="hidden sm:inline">{pins[z].label}</span>
          </button>
        ))}
      </div>
    )}
    </div>
  );
}

function Invalidator({ deps }: { deps: unknown[] }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); }, [invalidate, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
