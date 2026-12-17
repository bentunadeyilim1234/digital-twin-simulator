"use client";

// Procedural 3D model of a FICTIONAL school for the simple screen. Rendered on demand only
// (frameloop="demand"). Building colours come from engine outputs (`tints` per zone); sky,
// light, trees and ground follow the simulated season; `haze` (0–1) thickens the air.
// No security features (cameras, locks, gates, access points, movement paths) are modelled.

import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { Instance, Instances, OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useState } from "react";
import { Color } from "three";
import type { Season } from "@/lib/simple";
import type { ZoneId } from "@/lib/zones";

const RW = 1.2; // classroom width
const D = 2.4; // wing depth
const FH = 1; // floor height
const CREAM = "#ece4d2";

const SEASON = {
  winter: { sky: "#c3d1df", ground: "#e9eef2", sun: 0.9, sunPos: [14, 9, 10], leaves: ["#e3e9ee"], beds: "#f2f5f7" },
  spring: { sky: "#9fd0f3", ground: "#86b86a", sun: 1.25, sunPos: [12, 18, 10], leaves: ["#8cc56b", "#a9d67f", "#f2a9c4"], beds: "#e86f9a" },
  summer: { sky: "#86c1ee", ground: "#6da650", sun: 1.45, sunPos: [8, 22, 8], leaves: ["#3f8f3a", "#4f9e45", "#357a33"], beds: "#f2c14e" },
  autumn: { sky: "#b5c7d8", ground: "#94a05e", sun: 1.05, sunPos: [14, 13, 10], leaves: ["#d9822b", "#c9a227", "#b2512d"], beds: "#a8643a" },
} as const;

function mix(a: string, b: string, t: number): string {
  return `#${new Color(a).lerp(new Color(b), t).getHexString()}`;
}

interface Seg { zone: ZoneId; pos: [number, number, number]; size: [number, number, number] }
interface Win { pos: [number, number, number]; rotY: number }

/** Building segments per zone and window positions, scaled by floors and classrooms per wing. */
function layout(floors: number, rooms: number) {
  const F = Math.max(2, Math.min(4, Math.round(floors)));
  const n = Math.max(4, Math.min(10, Math.round(rooms)));
  const Lf = n * RW;
  const ns = Math.max(3, Math.ceil(n * 0.6));
  const Ls = ns * RW;
  const segs: Seg[] = [];
  const wins: Win[] = [];
  const third = (i: number) => (i < n / 3 ? 0 : i < (2 * n) / 3 ? 1 : 2);
  // front wing: rooms along x, front facade at z = 0 facing the street
  for (let f = 0; f < F; f++) {
    for (let i = 0; i < n; i++) {
      const zone: ZoneId = f === 0 ? (["admin", "commons", "support"] as const)[third(i)] : f === 1 && third(i) === 1 ? "library" : "classrooms";
      const x = -Lf / 2 + (i + 0.5) * RW;
      segs.push({ zone, pos: [x, f * FH + FH / 2, -D / 2], size: [RW, FH, D] });
      const entrance = f === 0 && Math.abs(x) < RW;
      if (!entrance) wins.push({ pos: [x, f * FH + 0.55, 0.02], rotY: 0 });
      wins.push({ pos: [x, f * FH + 0.55, -D - 0.02], rotY: Math.PI });
    }
  }
  // side wings run back from both ends of the front wing around the courtyard
  for (const side of [-1, 1]) {
    const x = side * (Lf / 2 - D / 2);
    for (let f = 0; f < F; f++) {
      for (let j = 0; j < ns; j++) {
        const z = -D - (j + 0.5) * RW;
        const zone: ZoneId = side === -1 && f === 0 ? "cafeteria" : "classrooms";
        segs.push({ zone, pos: [x, f * FH + FH / 2, z], size: [D, FH, RW] });
        wins.push({ pos: [x + side * (D / 2 + 0.02), f * FH + 0.55, z], rotY: (side * Math.PI) / 2 });
        wins.push({ pos: [x - side * (D / 2 + 0.02), f * FH + 0.55, z], rotY: (-side * Math.PI) / 2 });
      }
    }
  }
  return { F, n, Lf, Ls, segs, wins };
}

function Invalidator({ deps }: { deps: unknown[] }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); }, [invalidate, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Box({ p, s, c, cast = true, rough = 0.85 }: { p: [number, number, number]; s: [number, number, number]; c: string; cast?: boolean; rough?: number }) {
  return (
    <mesh position={p} castShadow={cast} receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={rough} />
    </mesh>
  );
}

function Tree({ x, z, color, conifer, winter, s = 1 }: { x: number; z: number; color: string; conifer: boolean; winter: boolean; s?: number }) {
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position={[0, 0.35, 0]} castShadow><cylinderGeometry args={[0.07, 0.1, 0.7, 6]} /><meshStandardMaterial color="#5a4636" /></mesh>
      {conifer ? (
        <>
          <mesh position={[0, 1.0, 0]} castShadow><coneGeometry args={[0.55, 1.1, 8]} /><meshStandardMaterial color="#2f6b45" flatShading /></mesh>
          <mesh position={[0, 1.55, 0]} castShadow><coneGeometry args={[0.38, 0.8, 8]} /><meshStandardMaterial color={winter ? "#e8eef2" : "#34754b"} flatShading /></mesh>
        </>
      ) : (
        <mesh position={[0, 1.15, 0]} castShadow>
          <icosahedronGeometry args={[winter ? 0.42 : 0.62, 1]} />
          <meshStandardMaterial color={color} flatShading transparent={winter} opacity={winter ? 0.55 : 1} />
        </mesh>
      )}
    </group>
  );
}

function Court({ x, z }: { x: number; z: number }) {
  const W = 5.6, H = 3.0, line = "#f4f1ea", t = 0.05;
  return (
    <group position={[x, 0, z]}>
      <Box p={[0, 0.02, 0]} s={[W + 0.6, 0.04, H + 0.6]} c="#3f6e8c" cast={false} />
      <Box p={[0, 0.045, 0]} s={[W, 0.01, H]} c="#c8693f" cast={false} />
      {[[0, -H / 2, W, t], [0, H / 2, W, t]].map(([cx, cz, w, d], i) => <Box key={`h${i}`} p={[cx, 0.055, cz]} s={[w, 0.005, d]} c={line} cast={false} />)}
      {[-W / 2, 0, W / 2].map((cx, i) => <Box key={`v${i}`} p={[cx, 0.055, 0]} s={[t, 0.005, H]} c={line} cast={false} />)}
      <mesh position={[0, 0.056, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.45, 0.5, 32]} /><meshStandardMaterial color={line} /></mesh>
      {[-1, 1].map((sd) => (
        <group key={sd} position={[sd * (W / 2 + 0.15), 0, 0]}>
          <mesh position={[0, 0.6, 0]} castShadow><cylinderGeometry args={[0.04, 0.04, 1.2, 6]} /><meshStandardMaterial color="#555b63" /></mesh>
          <Box p={[-sd * 0.12, 1.2, 0]} s={[0.04, 0.4, 0.6]} c="#f7f7f7" />
          <mesh position={[-sd * 0.3, 1.08, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.12, 0.015, 6, 16]} /><meshStandardMaterial color="#e05a2a" /></mesh>
        </group>
      ))}
    </group>
  );
}

function Car({ x, z, c }: { x: number; z: number; c: string }) {
  return (
    <group position={[x, 0, z]}>
      <Box p={[0, 0.18, 0]} s={[0.55, 0.22, 1.0]} c={c} rough={0.4} />
      <Box p={[0, 0.36, -0.05]} s={[0.48, 0.16, 0.55]} c="#26313d" rough={0.2} />
    </group>
  );
}

function Precip({ kind }: { kind: "rain" | "snow" }) {
  const pos = useMemo(() => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    return Float32Array.from({ length: 2400 * 3 }, (_, i) => (i % 3 === 1 ? rnd() * 14 : (rnd() - 0.5) * 40));
  }, []);
  return (
    <points>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[pos, 3]} /></bufferGeometry>
      <pointsMaterial color={kind === "snow" ? "#ffffff" : "#a9c6e8"} size={kind === "snow" ? 0.12 : 0.06} transparent opacity={0.85} depthWrite={false} />
    </points>
  );
}

export default function SchoolWorld({ tints, season, haze = 0, precip = null, floors = 3, classroomsPerWing = 8, selected, onSelect }: {
  tints: Record<ZoneId, string>; season: Season; haze?: number; precip?: "rain" | "snow" | null; floors?: number; classroomsPerWing?: number;
  selected: ZoneId | null; onSelect: (z: ZoneId | null) => void;
}) {
  const [hovered, setHovered] = useState<ZoneId | null>(null);
  const L = useMemo(() => layout(floors, classroomsPerWing), [floors, classroomsPerWing]);
  const S = SEASON[season];
  const winter = season === "winter";
  const sky = mix(S.sky, "#b9b3a6", Math.min(1, haze) * 0.6);
  const H = L.F * FH;
  const tintKey = JSON.stringify(tints);

  const trees = useMemo(() => {
    const out: { x: number; z: number; conifer: boolean; k: number; s: number }[] = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const spots: [number, number][] = [];
    for (let x = -L.Lf / 2 - 6; x <= L.Lf / 2 + 9; x += 1.9) spots.push([x, 5.8]);
    for (let z = -L.Ls - D - 3; z <= 3; z += 2.2) { spots.push([-L.Lf / 2 - 8.3, z]); spots.push([L.Lf / 2 + 9.3, z]); }
    for (let x = -L.Lf / 2 - 7; x <= L.Lf / 2 + 8; x += 2.3) spots.push([x, -L.Ls - D - 3]);
    spots.forEach(([x, z], i) => out.push({ x: x + (rnd() - 0.5) * 0.6, z: z + (rnd() - 0.5) * 0.6, conifer: i % 4 === 0, k: i % 3, s: 0.8 + rnd() * 0.45 }));
    return out;
  }, [L]);

  const pick = (z: ZoneId) => ({
    onClick: (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onSelect(z); },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHovered(z); document.body.style.cursor = "pointer"; },
    onPointerOut: () => { setHovered(null); document.body.style.cursor = ""; },
  });
  const glow = (z: ZoneId) => (selected === z ? { emissive: "#f0c070", emissiveIntensity: 0.4 } : hovered === z ? { emissive: "#5598e7", emissiveIntensity: 0.25 } : {});

  const gymX = L.Lf / 2 + 3.6, gymZ = -D - 2.2;
  const centerZ = -(D + L.Ls) / 2 + 1.5;

  return (
    <Canvas
      frameloop="demand"
      shadows
      dpr={[1, 2]}
      camera={{ position: [L.Lf * 0.75 + 6, 9 + L.F, 15], fov: 38, near: 0.1, far: 300 }}
      gl={{ antialias: true, powerPreference: "low-power" }}
      onPointerMissed={() => onSelect(null)}
      data-testid="world-canvas"
    >
      <color attach="background" args={[sky]} />
      <fog attach="fog" args={[sky, 30 - haze * 12, 110 - haze * 70]} />
      <hemisphereLight args={[S.sky, S.ground, 0.75]} />
      <directionalLight
        position={S.sunPos as unknown as [number, number, number]} intensity={S.sun * (1 - haze * 0.35)} castShadow
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-22} shadow-camera-right={22} shadow-camera-top={18} shadow-camera-bottom={-18} shadow-bias={-0.0005}
      />

      {/* ground, street and paths */}
      <Box p={[1, -0.05, -2]} s={[260, 0.1, 260]} c={S.ground} cast={false} rough={1} />
      <Box p={[1, 0.005, 8.2]} s={[260, 0.02, 2.2]} c="#4a4f57" cast={false} />
      <Box p={[1, 0.02, 6.7]} s={[260, 0.04, 0.8]} c="#c9c4b8" cast={false} />
      <Box p={[0, 0.015, 3.3]} s={[2.2, 0.03, 6.4]} c="#d8d1c1" cast={false} />
      <Box p={[0, 0.012, centerZ - 0.2]} s={[L.Lf - 2 * D, 0.02, L.Ls]} c="#cfc6b3" cast={false} />

      {/* building segments, tinted by zone */}
      {L.segs.map((s, i) => (
        <mesh key={i} position={s.pos} castShadow receiveShadow {...pick(s.zone)}>
          <boxGeometry args={[s.size[0] - 0.02, s.size[1] - 0.02, s.size[2] - 0.02]} />
          <meshStandardMaterial color={mix(CREAM, tints[s.zone], 0.55)} roughness={0.9} {...glow(s.zone)} />
        </mesh>
      ))}
      {/* floor bands and roofs */}
      {Array.from({ length: L.F }, (_, f) => (
        <group key={f}>
          <Box p={[0, (f + 1) * FH - 0.03, -D / 2]} s={[L.Lf + 0.08, 0.07, D + 0.08]} c="#f6f2e8" />
          {[-1, 1].map((sd) => <Box key={sd} p={[sd * (L.Lf / 2 - D / 2), (f + 1) * FH - 0.03, -D - L.Ls / 2]} s={[D + 0.08, 0.07, L.Ls + 0.08]} c="#f6f2e8" />)}
        </group>
      ))}
      <Box p={[0, H + 0.06, -D / 2]} s={[L.Lf + 0.3, 0.12, D + 0.3]} c="#5f646b" />
      {[-1, 1].map((sd) => <Box key={sd} p={[sd * (L.Lf / 2 - D / 2), H + 0.06, -D - L.Ls / 2]} s={[D + 0.3, 0.12, L.Ls + 0.3]} c="#5f646b" />)}
      {Array.from({ length: Math.max(2, L.n - 3) }, (_, i) => (
        <mesh key={i} position={[-L.Lf / 2 + 1.4 + i * 0.95, H + 0.24, -D / 2]} rotation={[-0.35, 0, 0]} castShadow>
          <boxGeometry args={[0.8, 0.03, 1.1]} /><meshStandardMaterial color="#1f3a63" roughness={0.3} metalness={0.4} />
        </mesh>
      ))}

      {/* windows (instanced) */}
      <Instances limit={L.wins.length} castShadow={false}>
        <boxGeometry args={[0.78, 0.5, 0.03]} />
        <meshStandardMaterial color="#f7f4ec" roughness={0.6} />
        {L.wins.map((w, i) => <Instance key={i} position={w.pos} rotation={[0, w.rotY, 0]} />)}
      </Instances>
      <Instances limit={L.wins.length} castShadow={false}>
        <boxGeometry args={[0.68, 0.4, 0.05]} />
        <meshStandardMaterial color={winter ? "#c7dcee" : "#8fb8de"} roughness={0.15} metalness={0.3} emissive="#1b3350" emissiveIntensity={0.25} />
        {L.wins.map((w, i) => <Instance key={i} position={w.pos} rotation={[0, w.rotY, 0]} />)}
      </Instances>

      {/* entrance: glass doors, canopy on pillars, steps */}
      <Box p={[0, 0.42, 0.03]} s={[1.6, 0.8, 0.05]} c="#6f9cc6" rough={0.15} />
      <Box p={[0, 1.02, 0.75]} s={[3.0, 0.08, 1.5]} c="#f6f2e8" />
      {[-1.4, 1.4].map((x) => <mesh key={x} position={[x, 0.5, 1.4]} castShadow><cylinderGeometry args={[0.06, 0.06, 1.0, 10]} /><meshStandardMaterial color="#f6f2e8" /></mesh>)}
      <Box p={[0, 0.04, 0.45]} s={[2.4, 0.08, 0.9]} c="#d9d3c6" />
      <Box p={[0, 0.02, 1.05]} s={[2.4, 0.04, 0.3]} c="#d9d3c6" />

      {/* stair tower */}
      <Box p={[-L.Lf / 2 - 0.6, (H + 0.5) / 2, -D / 2]} s={[1.2, H + 0.5, 1.6]} c="#d7cfbd" />
      <Box p={[-L.Lf / 2 - 0.6, (H + 0.5) / 2, -D / 2 + 0.81]} s={[0.35, H - 0.2, 0.02]} c="#8fb8de" rough={0.15} />
      <Box p={[-L.Lf / 2 - 0.6, H + 0.55, -D / 2]} s={[1.35, 0.1, 1.75]} c="#5f646b" />

      {/* gymnasium with barrel roof */}
      <group position={[gymX, 0, gymZ]} {...pick("gym")}>
        <mesh position={[0, 0.9, 0]} castShadow receiveShadow><boxGeometry args={[4.6, 1.8, 4.2]} /><meshStandardMaterial color={mix(CREAM, tints.gym, 0.55)} {...glow("gym")} /></mesh>
        <mesh position={[0, 1.8, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[2.1, 2.1, 4.6, 24, 1, false, 0, Math.PI]} />
          <meshStandardMaterial color="#7d8790" roughness={0.5} metalness={0.3} />
        </mesh>
        {[-1.4, 0, 1.4].map((z) => <Box key={z} p={[-2.31, 1.15, z]} s={[0.03, 0.5, 0.9]} c="#8fb8de" rough={0.15} />)}
      </group>
      <Box p={[L.Lf / 2 + 0.65, 0.5, gymZ + 0.6]} s={[1.3, 1.0, 1.2]} c="#e3dccb" />

      {/* courtyard (clickable) */}
      <mesh position={[0, 0.03, centerZ - 0.2]} {...pick("courtyard")} receiveShadow>
        <boxGeometry args={[L.Lf - 2 * D - 0.4, 0.03, L.Ls - 0.4]} />
        <meshStandardMaterial color={mix("#d8cfbb", tints.courtyard, 0.45)} {...glow("courtyard")} />
      </mesh>

      {/* garden in front (green zone) with beds and benches */}
      <group {...pick("green")}>
        <mesh position={[-L.Lf / 4 - 1, 0.02, 3.2]} receiveShadow>
          <boxGeometry args={[L.Lf / 2 - 1.2, 0.04, 3.6]} />
          <meshStandardMaterial color={mix(S.ground, tints.green, 0.35)} {...glow("green")} />
        </mesh>
        {[-1, 0, 1].map((k) => <Box key={k} p={[-L.Lf / 4 - 1 + k * 1.6, 0.1, 2.4]} s={[1.1, 0.16, 0.5]} c={S.beds} />)}
        {[-1, 1].map((k) => <Box key={k} p={[-L.Lf / 4 - 1 + k * 1.2, 0.12, 4.2]} s={[0.8, 0.08, 0.25]} c="#8a6a4a" />)}
      </group>

      {/* flagpole */}
      <mesh position={[2.3, 2.0, 1.9]} castShadow><cylinderGeometry args={[0.03, 0.04, 4, 8]} /><meshStandardMaterial color="#d8dde2" metalness={0.6} roughness={0.3} /></mesh>
      <Box p={[2.75, 3.7, 1.9]} s={[0.9, 0.55, 0.02]} c="#d6262b" cast={false} />

      <Court x={L.Lf / 2 + 4.2} z={2.8} />

      {/* car park */}
      <Box p={[-L.Lf / 2 - 4.8, 0.012, -1.5]} s={[4.6, 0.02, 7]} c="#55595f" cast={false} />
      {Array.from({ length: 6 }, (_, i) => <Box key={i} p={[-L.Lf / 2 - 4.8, 0.03, -4.4 + i * 1.15]} s={[4.0, 0.005, 0.04]} c="#e9e9e9" cast={false} />)}
      {[["#b8c2cc", 0], ["#5b7fa6", 2], ["#a14b45", 3]].map(([c, i]) => <Car key={String(i)} x={-L.Lf / 2 - 3.6} z={-3.85 + Number(i) * 1.15} c={String(c)} />)}

      {trees.map((t, i) => <Tree key={i} x={t.x} z={t.z} s={t.s} conifer={t.conifer} winter={winter} color={S.leaves[t.k % S.leaves.length]} />)}

      {precip && <Precip kind={precip} />}

      <OrbitControls makeDefault target={[0, 0.8, -D - 1]} enableDamping={false} minDistance={10} maxDistance={60} maxPolarAngle={Math.PI / 2.2} />
      <Invalidator deps={[tintKey, season, haze, precip, selected, hovered, floors, classroomsPerWing]} />
    </Canvas>
  );
}
