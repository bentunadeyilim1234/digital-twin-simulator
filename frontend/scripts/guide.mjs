// Retakes the guide screenshots and prints /kilavuz to public/kilavuz-{tr,en}.pdf.
// Needs the app on :3000 and the engine on :8000:  node scripts/guide.mjs
import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3000", out = "public/guide";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

async function make(lang) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 });
  await ctx.addInitScript((l) => { localStorage.setItem("ssrdt-lang", l); localStorage.setItem("ssrdt-tour", "1"); }, lang);
  const page = await ctx.newPage();
  await page.goto(base);
  await page.waitForFunction(() => /^\d+$/.test(document.querySelector("[data-testid=simple-score]")?.textContent ?? ""));
  const settle = async () => { await page.waitForLoadState("networkidle"); await page.waitForTimeout(700); };
  const month = async () => { await page.locator("input[type=range]").first().fill("12"); await settle(); };
  await page.getByTestId("preset-S4").click();
  await month();
  await page.evaluate(() => { for (const el of document.querySelectorAll("*")) el.scrollTop = 0; });
  await page.locator("canvas").waitFor();
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/${lang}-ekran.jpg`, type: "jpeg", quality: 85 });
  await page.setViewportSize({ width: 1280, height: 1300 }); // the whole window fits
  await page.getByTestId("how-open").click();
  await page.waitForTimeout(400);
  await page.locator("[role=dialog]").screenshot({ path: `${out}/${lang}-hesap.jpg`, type: "jpeg", quality: 85 });
  await page.keyboard.press("Escape");
  await page.getByTestId("preset-S3").click();
  await page.getByTestId("adverse-set-O1").click();
  await page.getByTestId("open-map").click();
  await month();
  await page.getByTestId("impact-map").screenshot({ path: `${out}/${lang}-harita.jpg`, type: "jpeg", quality: 85 });
  await page.getByTestId("adverse-effects").screenshot({ path: `${out}/${lang}-etki.jpg`, type: "jpeg", quality: 85 });
  await page.goto(`${base}/kilavuz`);
  await page.waitForLoadState("networkidle");
  await page.pdf({
    path: `public/kilavuz-${lang}.pdf`, format: "A4", printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>",
    footerTemplate: '<div style="width:100%;text-align:center;font-size:9px;color:#5c6672"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    margin: { top: "18mm", bottom: "18mm", left: "18mm", right: "18mm" },
  });
  await ctx.close();
}
await Promise.all(["tr", "en"].map(make));
await browser.close();
