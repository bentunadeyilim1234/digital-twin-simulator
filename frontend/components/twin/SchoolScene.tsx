"use client";

// The shared school model for the 3D twin page: colours are the data here, so walls are tinted
// strongly, and a storey can be opened from above. Colours come only from engine outputs (`tints`).
import { forwardRef, useImperativeHandle, useRef } from "react";
import SchoolWorld from "@/components/world/SchoolWorld";
import type { FloorId, ZoneId } from "@/lib/zones";

export interface SceneHandle { resetView: () => void }

const SchoolScene = forwardRef<SceneHandle, {
  tints: Record<ZoneId, string>; selected: ZoneId | null; onSelect: (z: ZoneId | null) => void; floor: FloorId | "all"; hd: boolean;
}>(function SchoolScene({ hd, ...props }, ref) {
  const controls = useRef<{ reset: () => void } | null>(null);
  useImperativeHandle(ref, () => ({ resetView: () => controls.current?.reset() }), []);
  return <SchoolWorld {...props} season="summer" tintMix={0.7} hd={hd} lift={7} controlsRef={controls} testid="twin-canvas" />;
});

export default SchoolScene;
