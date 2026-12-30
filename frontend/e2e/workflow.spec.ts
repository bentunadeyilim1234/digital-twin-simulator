import { expect, test, type Page } from "@playwright/test";

// Complete research workflow (MASTER PROMPT §20, steps 1-14) in one browser session.
// Navigation uses the in-app sidebar so client state behaves exactly as for a user.

async function nav(page: Page, key: string) {
  await page.click(`[data-testid=nav-${key}]`);
}

async function setNumber(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press("Enter");
}

test("complete simulation workflow with persistence", async ({ page }) => {
  // 1. Open the application (advanced overview)
  await page.goto("/overview");
  await expect(page.getByTestId("synthetic-banner")).toContainText("SENTETİK");
  await expect(page.getByTestId("domain-ENV")).toBeVisible();
  await expect(page.getByTestId("domain-TOTAL")).toContainText("0.628");

  // 2. Load synthetic data (generate a new reproducible dataset)
  await nav(page, "data");
  await expect(page.getByTestId("dataset-list").locator("li").first()).toBeVisible(); // count() does not wait for the list to load
  const before = await page.getByTestId("dataset-list").locator("li").count();
  await page.getByTestId("gen-seed").fill("123");
  await page.getByTestId("gen-months").fill("30");
  await page.getByTestId("generate-synthetic").click();
  await expect(page.getByTestId("dataset-list").locator("li")).toHaveCount(before + 1);
  await expect(page.getByTestId("quality-table")).toBeVisible();

  // 3-6. Change environmental, social, organisational and support variables (baseline scenario)
  await nav(page, "variables");
  await setNumber(page, "E value", "0.800");
  await setNumber(page, "T value", "0.600");
  await setNumber(page, "K value", "0.700");
  await setNumber(page, "S value", "0.650");
  await expect(page.getByTestId("raw-S")).toContainText("208.00"); // 0.65 x 320 h computed by the engine
  await page.getByTestId("save-variables").click();
  await expect(page.getByTestId("save-variables")).toBeDisabled();

  // 7. Modify a causal coefficient (H7: staff training -> preparedness)
  await nav(page, "causal");
  await page.getByTestId("edge-H7").dispatchEvent("click");
  await expect(page.getByTestId("edge-editor")).toContainText("H7");
  await setNumber(page, "coefficient value", "0.300");
  await page.getByTestId("save-edge").click();
  await expect(page.getByTestId("edge-editor")).toContainText(/Özgün değerden değiştirildi|Modified from original/);

  // 8. Create a new scenario from a template (inherits the edited baseline conditions)
  await nav(page, "scenarios");
  await page.getByTestId("template-select").selectOption("S2");
  const rowsBefore = await page.getByTestId("scenario-table").locator("tbody tr").count();
  await page.getByTestId("new-from-template").click();
  await expect(page.getByTestId("scenario-table").locator("tbody tr")).toHaveCount(rowsBefore + 1);

  // 9. Run a 12-month simulation of the new scenario
  await nav(page, "lab");
  await expect(page.getByTestId("lab-scenario").locator("option:checked")).toContainText(/kopya|copy/);
  await page.getByTestId("run-simulation").click();

  // 10. Compare against baseline
  const delta = page.getByTestId("delta-table");
  await expect(delta).toBeVisible();
  await expect(delta.locator("tbody tr")).toHaveCount(6); // baseline + S1-S4 + new scenario
  await expect(page.getByTestId("comparability")).toContainText(/Koşullar aynı|Identical conditions/);

  // 11. Inspect charts (rendered SVG lines with data)
  await expect(page.getByTestId("chart-main").locator("path.recharts-curve").first()).toBeVisible();
  await expect(page.getByTestId("stockflow")).toBeVisible();

  // 13. Export results (CSV produced by the engine)
  const dl = page.waitForEvent("download");
  await page.getByTestId("export-csv").click();
  const file = await dl;
  const text = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
  expect(text).toContain("index_TOTAL");
  expect(text).toContain("SYNTHETIC");

  // 12. Inspect the 3D school (lazy-loaded WebGL scene + linked indicators)
  await nav(page, "twin");
  await expect(page.locator("[data-testid=twin-viewport] canvas")).toBeVisible();
  await page.getByTestId("zone-support").click();
  await expect(page.getByTestId("twin-selected")).toHaveAttribute("data-zone", "support");
  await expect(page.getByTestId("twin-indicators")).toContainText("A");
  await page.getByTestId("floor-1").click();
  await page.getByTestId("zone-library").click();
  await expect(page.getByTestId("twin-label")).toContainText(/Kütüphane|Library/);

  // 14. Reload the project and verify persistence (same browser workspace)
  await page.reload();
  await nav(page, "scenarios");
  await expect(page.getByTestId("scenario-table").locator("tbody tr")).toHaveCount(rowsBefore + 1);
  const persisted = await page.evaluate(async () => {
    const ws = localStorage.getItem("ssrdt-workspace") || "default";
    const m = await (await fetch("/api/model", { headers: { "X-Workspace-Id": ws } })).json();
    const s = await (await fetch("/api/scenarios", { headers: { "X-Workspace-Id": ws } })).json();
    return { h7: m.config.edges.find((e: { id: string }) => e.id === "H7").coefficient, E: s.find((x: { is_baseline: boolean }) => x.is_baseline).initial_state.E };
  });
  expect(persisted.h7).toBeCloseTo(0.3);
  expect(persisted.E).toBeCloseTo(0.8);
});

test("scenario duplication, rename and deletion", async ({ page }) => {
  await page.goto("/scenarios");
  const rows = page.getByTestId("scenario-table").locator("tbody tr");
  await expect(rows).toHaveCount(5); // seeded S0-S4 in this fresh browser workspace
  const n = await rows.count();
  await page.locator("[data-testid^=dup-]").nth(1).click();
  await expect(rows).toHaveCount(n + 1);
  await rows.nth(n).getByRole("button", { name: /Yeniden adlandır|Rename/ }).click();
  await page.getByTestId("rename-input").fill("E2E renamed scenario");
  await page.getByTestId("confirm-rename").click();
  await expect(page.getByTestId("scenario-table")).toContainText("E2E renamed scenario");
  await rows.nth(n).getByRole("button", { name: /^(Sil|Delete) / }).click();
  await page.getByTestId("confirm-delete").click();
  await expect(rows).toHaveCount(n);
});

test("localisation switches between Turkish (default) and English", async ({ page }) => {
  await page.goto("/overview");
  await expect(page.getByTestId("nav-lab")).toHaveText("Simülasyon Laboratuvarı");
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  await page.getByTestId("lang-en").click();
  await expect(page.getByTestId("nav-lab")).toHaveText("Simulation Lab");
  await expect(page.getByTestId("synthetic-banner")).toContainText("SYNTHETIC DEMONSTRATION DATA");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.reload();
  await expect(page.getByTestId("nav-lab")).toHaveText("Simulation Lab"); // persisted preference
});

test("responsive layout at phone and tablet width", async ({ page }) => {
  for (const [w, h] of [[390, 844], [820, 1180]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const p of ["/", "/kilavuz", "/overview", "/lab", "/twin", "/variables"]) {
      await page.goto(p);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${p} at ${w}px`).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/overview");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByTestId("nav-causal").click();
  await expect(page).toHaveURL(/\/causal/);
});

test("sensitivity analysis and variables filters", async ({ page }) => {
  await page.goto("/analytics");
  await page.getByRole("tab", { name: /Duyarlılık|Sensitivity/ }).click();
  await page.getByTestId("sa-method").selectOption("morris");
  await page.getByTestId("sa-n").fill("4");
  await page.getByTestId("run-sa").click();
  await expect(page.getByTestId("sa-ranking").locator("li").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("sa-heatmap")).toBeVisible();
  await page.goto("/variables");
  await page.getByTestId("filter-domain").selectOption("SUP");
  await expect(page.locator("[data-testid^=var-]").filter({ has: page.locator("input") })).toHaveCount(4);
});

test("simple mode: actions change the score, playback advances, advanced mode round trip", async ({ page }) => {
  await page.goto("/");
  const score = page.getByTestId("simple-score");
  await expect(score).toHaveText(/^\d+$/);
  await expect(page.getByTestId("synthetic-banner")).toBeVisible();
  await expect(page.getByTestId("simple-delta")).toContainText("± 0");
  await page.getByTestId("action-U_coordination-3").click();
  await page.getByTestId("action-U_capacity-3").click();
  await page.locator('input[type=range]').fill("12");
  await expect(page.getByTestId("simple-delta")).toContainText("▲");
  await expect(page.getByTestId("simple-recs").locator("ol > li")).toHaveCount(3);

  // the score opens up: area → indicator → cause, the reasons for a change, and the worked calculation
  await page.getByTestId("simple-domain-ORG").getByRole("button").first().click();
  await page.getByTestId("indicator-K").click();
  await expect(page.getByTestId("simple-domain-ORG")).toContainText("Personel eğitimi"); // a cause of teamwork
  await page.getByTestId("why-none").click();
  await expect(page.getByTestId("score-changes")).toContainText("Toplam");
  await page.getByTestId("how-open").click();
  const total = Number((await page.getByTestId("how-total").innerText()).replace(",", "."));
  expect(Math.abs(total - Number(await score.innerText()))).toBeLessThanOrEqual(0.5);
  await page.keyboard.press("Escape");
  await page.getByTestId("pin-gym").click();
  await expect(page.getByTestId("zone-card")).toContainText("Spor salonu");
  await page.getByTestId("horizon-6").click();
  await expect(page.getByTestId("simple-month")).toContainText("/ 6");
  await page.getByTestId("simple-play").click();
  await expect(page.getByTestId("simple-month")).toContainText(/Ay [1-6] \/ 6/);
  const presets = await page.locator("[data-testid^=preset-]").count();
  await page.getByTestId("simple-save").click();
  await expect(page.getByRole("status")).toContainText(/kaydedildi|Saved/);
  await expect(page.locator("[data-testid^=preset-]")).toHaveCount(presets);
  await expect(page.getByTestId("horizon-6")).toHaveAttribute("aria-checked", "true"); // controls survive the list refresh
  await page.getByTestId("to-advanced").click();
  await expect(page).toHaveURL(/\/overview/);
  await expect(page.getByTestId("domain-TOTAL")).toBeVisible();
  await page.getByTestId("to-simple").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(score).toHaveText(/^\d+$/);
});

test("school data: pick a school, collect public data, enter values, read a document", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("simple-score")).toHaveText(/^\d+$/);
  await page.getByTestId("school-picker").click();
  await page.getByTestId("school-q").fill("çınar ilk");
  await page.getByTestId("school-search").click();
  await page.getByTestId("school-results").getByRole("button").first().click();
  await expect(page.getByTestId("collect-progress")).toContainText("Okul web sitesi");
  await page.getByTestId("collect-done").click();
  await expect(page.getByTestId("school-picker")).toContainText("Örnek Çınar İlkokulu");
  await expect(page.getByTestId("data-badge")).toContainText("0/16");
  await expect(page.getByTestId("weather")).toContainText("35");

  const before = await page.getByTestId("simple-score").innerText();
  await page.getByTestId("data-badge").click();
  await page.getByTestId("edit-T").click();
  await page.getByTestId("raw-T").fill("1.2");
  await page.getByTestId("save-T").click();
  await expect(page.getByTestId("data-summary")).toContainText("1/16");

  await page.getByTestId("doc-file").setInputFiles({ name: "anket.csv", mimeType: "text/csv", buffer: Buffer.from("period,C,H\n2026-05,0.7,0.66\n") });
  await expect(page.getByTestId("doc-read")).toBeDisabled(); // consent first
  await page.getByTestId("doc-consent").check();
  await page.getByTestId("doc-read").click();
  await expect(page.getByTestId("doc-proposals")).toContainText("70");
  await page.getByTestId("doc-confirm").click();
  await expect(page.getByTestId("data-summary")).toContainText("3/16");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("data-badge")).toContainText("3/16");
  await expect(page.getByTestId("simple-score")).not.toHaveText(before); // lower starting trust shows in the score

  await page.getByTestId("kvkk-link").click();
  await expect(page.getByTestId("kvkk")).toContainText("bellekte");
});

test("adverse conditions: stacking, impact map, interaction and saving", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("simple-score")).toHaveText(/^\d+$/);
  await page.getByTestId("preset-S3").click();
  await page.getByTestId("adverse-turnover").click();
  await page.locator("input[type=range]").first().fill("12");
  await expect(page.getByTestId("effect-turnover")).toHaveText("0,8");
  await expect(page.getByTestId("simple-calm")).toContainText("▼");

  // the map switches events too, and the second load turns two small losses into a large one
  await page.getByTestId("view-map").click();
  await page.getByTestId("map-event-exam_load").click();
  await expect(page.getByTestId("adverse-exam_load")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("effect-both")).toHaveText("5,5");
  await expect(page.getByTestId("adverse-verdict")).toHaveAttribute("data-verdict", "worse");
  await expect(page.getByTestId("map-node-Q")).toHaveAttribute("data-hit", "true");
  await expect(page.getByTestId("map-node-F")).toHaveAttribute("data-hit", "false");
  await expect(page.getByTestId("link-Q-T")).toHaveAttribute("data-on", "true");
  await expect(page.getByTestId("map-summary")).toContainText("Bekleyen işler");

  // events stay on for another scenario, are saved with it, and reset clears them
  await page.getByTestId("preset-S0").click();
  await expect(page.getByTestId("effect-both")).toHaveText("4,6");
  await expect(page.getByTestId("adverse-verdict")).toHaveAttribute("data-verdict", "milder");
  await page.getByTestId("simple-save").click();
  await expect(page.getByRole("status")).toContainText(/kaydedildi/);
  const saved = await page.evaluate(async () => {
    const r = await fetch("/api/scenarios", { headers: { "X-Workspace-Id": localStorage.getItem("ssrdt-workspace") || "default" } });
    return ((await r.json()) as { adverse_events: string[] }[]).filter((s) => s.adverse_events.length).map((s) => s.adverse_events);
  });
  expect(saved).toEqual([["turnover", "exam_load"]]);
  await page.getByTestId("simple-reset").click();
  await expect(page.getByTestId("adverse-effects")).toHaveCount(0);
});

test("guided tour, guide page and PDF", async ({ page, request }) => {
  await page.goto("/");
  await page.getByTestId("tour-invite").getByRole("button", { name: "Turu başlat" }).click();
  for (let i = 0; i < 9; i++) await page.getByTestId("tour-next").click();
  await expect(page.getByTestId("tour")).toContainText("10 / 10");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tour")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("simple-score")).toHaveText(/^\d+$/);
  await expect(page.getByTestId("tour-invite")).toHaveCount(0); // asked once
  await page.getByTestId("guide-link").click();
  await expect(page.getByTestId("guide")).toContainText("Olumsuz durumlar");
  for (const img of await page.getByTestId("guide").locator("img").all()) {
    expect(await img.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBeGreaterThan(0);
  }
  for (const lang of ["tr", "en"]) {
    await page.getByTestId(`lang-${lang}`).click();
    const pdf = await request.get((await page.getByTestId("guide-pdf").getAttribute("href"))!);
    expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  }
});
