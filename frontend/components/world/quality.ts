"use client";

import { useEffect, useState } from "react";

const KEY = "ssrdt-3d-hd";

/** WebGL support and the 3D quality choice: high by default on real graphics hardware with a mouse. */
export function useWorldQuality() {
  const [webgl, setWebgl] = useState(true);
  const [hd, setHdState] = useState(false);
  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(KEY); } catch { /* storage unavailable */ }
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2");
      if (!gl) { setWebgl(false); return; }
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      setHdState(saved ? saved === "1" : !/swiftshader|llvmpipe|software|basic render/i.test(name) && !window.matchMedia("(pointer: coarse)").matches);
    } catch {
      setWebgl(false);
    }
  }, []);
  const setHd = (v: boolean) => {
    setHdState(v);
    try { window.localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* storage unavailable */ }
  };
  return { webgl, hd, setHd };
}
