// Orrery : vidéos de démonstration (image par image, donc fluides même sans carte graphique) et captures nettes.
// Usage (sur GitHub Actions) : node record.js <url> <dossier de sortie>
// La page est ouverte avec ?capture : son animation n'avance que quand on appelle orreryStep(dt).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const FPS = 30, DT = 1 / FPS;
const ease = t => t * t * (3 - 2 * t);

async function run(name, viewport, mobile, url, out) {
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", e => errs.push(e.message)); page.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await page.goto(url + "?capture", { waitUntil: "load" });
  await page.waitForFunction(() => typeof window.orreryStep === "function", null, { timeout: 30000 });
  // image de la rubrique Work chargée d'avance
  await page.evaluate(() => new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = "media/rive_atlas.jpg"; }));
  const H = viewport.height;
  const pos = await page.evaluate(([mobile, H]) => {
    const q = s => document.querySelector(s);
    const top = el => { let y = 0; for (let e = el; e; e = e.offsetParent) y += e.offsetTop; return y; };
    const at = s => { const el = q(s); return mobile ? top(el) - 0.04 * H : top(el) + el.offsetHeight / 2 - H / 2; };
    const r = { hero: 0 };
    for (let i = 0; i < 6; i++) r["svc" + i] = at(`[data-state="svc-${i}"]`);
    r.work = at('[data-state="work"]');
    for (let i = 0; i < 4; i++) r["step" + i] = at(`[data-state="step-${i}"]`);
    r.plans = mobile ? top(q(".plan-grid")) - 0.62 * H : top(q(".plan-grid")) - 0.55 * H;
    r.contact = at('[data-state="contact"]');
    r.end = document.documentElement.scrollHeight - H;
    return r;
  }, [mobile, H]);
  // plan : [cible, durée du trajet, durée de pause, capture éventuelle]
  const plan = [["hero", 0, 2.6, "1_accueil"]];
  for (let i = 0; i < 6; i++) plan.push(["svc" + i, 1.0, 1.5, i === 3 ? "2_service" : null]);
  plan.push(["work", 1.1, 2.4, "3_travaux"]);
  for (let i = 0; i < 4; i++) plan.push(["step" + i, 0.9, 1.3, i === 3 ? "4_processus" : null]);
  plan.push(["plans", 1.2, 2.8, "5_formules"], ["contact", 1.2, 2.4, "6_contact"], ["end", 1.4, 1.6, null]);

  const dir = path.join(out, "img_" + name); fs.mkdirSync(dir, { recursive: true });
  let n = 0, y = 0;
  const step = async yy => {
    await page.evaluate(([yy, dt]) => { scrollTo({ top: yy, behavior: "instant" }); window.orreryStep(dt); }, [yy, DT]);
    await page.screenshot({ path: path.join(dir, String(n++).padStart(5, "0") + ".jpg"), type: "jpeg", quality: 90 });
  };
  // mise en place sans enregistrer
  for (let i = 0; i < 45; i++) await page.evaluate(dt => window.orreryStep(dt), DT);
  for (const [key, move, hold, shot] of plan) {
    const y0 = y, y1 = Math.max(0, pos[key]);
    const mf = Math.round(move * FPS), hf = Math.round(hold * FPS);
    for (let i = 1; i <= mf; i++) await step(y0 + (y1 - y0) * ease(i / mf));
    y = y1;
    for (let i = 0; i < hf; i++) {
      await step(y);
      if (shot && i === hf - 2) await page.screenshot({ path: path.join(out, `${name}_${shot}.png`) });
    }
  }
  fs.appendFileSync(path.join(out, "timing.txt"), `${name} images=${n} duree=${(n / FPS).toFixed(1)} erreurs=${JSON.stringify(errs)}\n`);
  await browser.close();
}

async function og(url, out) {
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage();
  await page.goto(url + "?capture", { waitUntil: "load" });
  await page.waitForFunction(() => typeof window.orreryStep === "function", null, { timeout: 30000 });
  for (let i = 0; i < 120; i++) await page.evaluate(() => window.orreryStep(1 / 30));
  await page.evaluate(() => { document.querySelector(".tag").style.display = "none"; });
  await page.screenshot({ path: path.join(out, "og.jpg"), type: "jpeg", quality: 86 });
  await browser.close();
}

(async () => {
  const [url, out] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  await og(url, out);
  await run("ordinateur", { width: 1280, height: 720 }, false, url, out);
  await run("telephone", { width: 390, height: 844 }, true, url, out);
  console.log(fs.readFileSync(path.join(out, "timing.txt"), "utf8"));
})().catch(e => { console.error(e); process.exit(1); });
