"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { Scenario } from "./types";

export interface SchoolValue { value: number; raw?: number | null; unit?: string; source: string; confidence?: string; note?: string; updated_at?: string }
export interface Weather {
  temperature: number | null; humidity: number | null; precipitation: number | null; cloud_cover: number | null;
  precip_kind: "rain" | "snow" | null; pm2_5: number | null; pm10: number | null; time: string | null; e_proxy: number | null;
}
export interface Completeness { total: number; real: number; estimated: number; default: number; confidence: "düşük" | "orta" | "yüksek"; rule: string }
export interface School {
  id: string; name: string; code: string; il: string; ilce: string; kind: string | null; website: string | null;
  lat?: number; lon?: number; location_source?: string; students?: number; teachers?: number; classrooms?: number;
  weather?: Weather; collected_at?: string; collect_steps?: { step: string; status: "ok" | "skipped" | "failed"; detail: string }[];
  values: Record<string, SchoolValue>; completeness: Completeness;
}
export interface CatalogItem { code: string; name: string; il: string; ilce: string; kind: string; website: string | null }

export const PROVINCES = [
  "Adana", "Adıyaman", "Afyonkarahisar", "Ağrı", "Amasya", "Ankara", "Antalya", "Artvin", "Aydın", "Balıkesir", "Bilecik", "Bingöl",
  "Bitlis", "Bolu", "Burdur", "Bursa", "Çanakkale", "Çankırı", "Çorum", "Denizli", "Diyarbakır", "Edirne", "Elazığ", "Erzincan",
  "Erzurum", "Eskişehir", "Gaziantep", "Giresun", "Gümüşhane", "Hakkari", "Hatay", "Isparta", "Mersin", "İstanbul", "İzmir", "Kars",
  "Kastamonu", "Kayseri", "Kırklareli", "Kırşehir", "Kocaeli", "Konya", "Kütahya", "Malatya", "Manisa", "Kahramanmaraş", "Mardin",
  "Muğla", "Muş", "Nevşehir", "Niğde", "Ordu", "Rize", "Sakarya", "Samsun", "Siirt", "Sinop", "Sivas", "Tekirdağ", "Tokat", "Trabzon",
  "Tunceli", "Şanlıurfa", "Uşak", "Van", "Yozgat", "Zonguldak", "Aksaray", "Bayburt", "Karaman", "Kırıkkale", "Batman", "Şırnak",
  "Bartın", "Ardahan", "Iğdır", "Yalova", "Karabük", "Kilis", "Osmaniye", "Düzce",
]; // index + 1 = plate code used by the MEB list

const KEY = "ssrdt-school";

export function isRealSource(source: string | undefined): boolean {
  return ["otomatik", "belge", "elle"].includes((source ?? "").split(":")[0]);
}

/** PM2.5 (µg/m³) → scene haze 0–1 (0 at ≤10, full at ≥60). */
export function hazeFromPm(pm: number | null | undefined): number {
  return pm === null || pm === undefined ? 0 : Math.max(0, Math.min(1, (pm - 10) / 50));
}

/** Classrooms per wing for the 3D model from a known classroom count (3 floors, about 4 rooms-rows of wings). */
export function roomsPerWing(classrooms: number | undefined): number {
  // shortcut: rough fit of the procedural U-shaped building; exact floor plans are not collected.
  return classrooms ? Math.max(4, Math.min(10, Math.round(classrooms / 4))) : 8;
}

/** The active school of this browser and its derived simulation scenario. */
export function useActiveSchool() {
  const [id, setIdState] = useState<string | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [scenario, setScenario] = useState<{ scenario: Scenario; sources: Record<string, string> } | null>(null);

  useEffect(() => {
    try { setIdState(window.localStorage.getItem(KEY)); } catch { /* ignore */ }
  }, []);

  const reload = useCallback(async (sid: string | null) => {
    if (!sid) { setSchool(null); setScenario(null); return; }
    try {
      const [s, sc] = await Promise.all([api.get<School>(`/schools/${sid}`), api.get<{ scenario: Scenario; sources: Record<string, string> }>(`/schools/${sid}/scenario`)]);
      setSchool(s);
      setScenario(sc);
    } catch {
      setIdState(null);  // deleted or from another workspace
      setSchool(null);
      setScenario(null);
    }
  }, []);

  useEffect(() => { void reload(id); }, [id, reload]);

  const setId = (sid: string | null) => {
    try { if (sid) window.localStorage.setItem(KEY, sid); else window.localStorage.removeItem(KEY); } catch { /* ignore */ }
    setIdState(sid);
  };
  return { id, school, scenario, setId, reload: () => reload(id) };
}
