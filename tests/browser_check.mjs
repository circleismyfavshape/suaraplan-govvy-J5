// Drive SuaraPlan in a real headless browser (Edge or Chrome) and record what it does.
// Uses Bun or Node 22+ and an installed browser.
//
//   bun tests/browser_check.mjs [site URL] [output folder] [--pdf]
//
// Works against the deployed site or the local Next.js server.
// Every /chat request gets the header "x-suaraplan-test: 1", so a run never adds to the
// council view's counts. Writes results.md and screenshots to the output folder.
// --pdf also opens the two official PDF links and screenshots where the viewer lands.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
const SITE = (args[0] || process.env.SUARAPLAN_SITE_URL || "https://d3b0vix8fuzkad.cloudfront.net/").replace(/\/*$/, "/");
const OUT = args[1] || join(ROOT, ".logs", "browser");
const PORT = 9333;
const BROWSERS = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
];
const PDF = "https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf";
const MAPS = {
  "B1.3": { caption: "Rajah B1.3| Cadangan Penambahbaikan Jalan dan Simpang dengan rizab 20 meter serta 30 meter di Seksyen 51A", label: "D-23", page: 68 },
  "B1.5": { caption: "Rajah B1.5| Cadangan Laluan Baru Di Seksyen 51A", label: "D-27", page: 72 },
  "C1.1": { caption: "Rajah C1.1| Pelan Cadangan Zon Guna Tanah serta Lokasi Perletakan Smart Street Poles (Wifi Awam) di Seksyen 19", label: "D-30", page: 76 },
  "E1.3": { caption: "Rajah E1.3| Cadangan penambahbaikan lot permainan Jalan 19/9", label: "D-66", page: 114 },
};
const AMBIGUOUS = "Saya dengar jalan dekat Seksyen 51A akan berubah.";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const notes = [];
const problems = [];
function record(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail === undefined || detail === null ? "" : String(detail) });
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      } else if (message.method) {
        this.listeners.forEach((fn) => fn(message));
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const result = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) {
      throw new Error("page error: " + (result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    }
    return result.result.value;
  }
}

async function connect() {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = targets.find((t) => t.type === "page");
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener("open", resolve);
          ws.addEventListener("error", reject);
        });
        return new Cdp(ws);
      }
    } catch (error) {
      // browser still starting
    }
    await sleep(250);
  }
  throw new Error("could not connect to the browser");
}

async function waitFor(cdp, expression, what, timeoutMs = 45000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await cdp.eval(expression)) return Date.now() - started;
    await sleep(200);
  }
  throw new Error("timed out waiting for " + what);
}

async function screenshot(cdp, name) {
  const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, name), Buffer.from(shot.data, "base64"));
}

async function show(cdp, selector, name) {
  await cdp.eval(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); if (n) n.scrollIntoView({ behavior: 'instant', block: 'start' }); })()`);
  await sleep(700);
  await screenshot(cdp, name);
}

const REPLIES = "#thread > .msg.bot:not(.waiting):not(.opening)";
const LAST_REPLY = `(() => {
  const all = document.querySelectorAll(${JSON.stringify(REPLIES)});
  const box = all[all.length - 1];
  if (!box) return null;
  const txt = (n) => (n ? n.textContent.replace(/\\s+/g, ' ').trim() : null);
  return {
    text: box.innerText,
    lang: box.lang || null,
    cards: [...box.querySelectorAll('.sheet')].map((card) => {
      const img = card.querySelector('[data-artifact-card] img');
      const link = card.querySelector('.sheet-actions a');
      return {
        summary: txt(card.querySelector('h3')), pageTab: txt(card.querySelector('.page-tab')),
        caption: txt(card.querySelector('.caption-line span')), fine: txt(card.querySelector('.fine')),
        link: link ? link.href : null, linkTarget: link ? link.target : null,
        why: [...card.querySelectorAll('.why')].map(txt), items: card.querySelectorAll('.items li').length,
        facts: [...card.querySelectorAll('.fact')].map(txt),
        imgSrc: img ? img.getAttribute('src') : null, imgLoaded: !!img && img.complete && img.naturalWidth > 0,
        hasConfirm: !!card.querySelector('.sheet-actions button'), next: [...card.querySelectorAll('.next button')].map(txt),
      };
    }),
    explain: box.querySelector('.explain') ? {
      answer: txt(box.querySelector('.explain .answer')), points: [...box.querySelectorAll('.explain li')].map(txt),
      source: txt(box.querySelector('.explain [data-artifact-card]')), note: txt(box.querySelector('.explain .fine')),
    } : null,
    question: txt(box.querySelector('.question')),
    options: [...box.querySelectorAll('.options button')].map((b) => ({ label: b.textContent, disabled: b.disabled, pressed: b.getAttribute('aria-pressed') })),
    foot: txt(box.querySelector('.reply-foot')),
    hasError: !!box.querySelector('.error'),
  };
})()`;

async function settle(cdp, before) {
  const ms = await waitFor(
    cdp,
    `document.querySelectorAll(${JSON.stringify(REPLIES)}).length > ${before} && !document.querySelector('#thread .waiting')`,
    "a reply"
  );
  await waitFor(cdp, "[...document.querySelectorAll('#thread img')].every((img) => img.complete)", "map images", 30000).catch(() => {});
  const last = await cdp.eval(LAST_REPLY);
  last.ms = ms;
  await sleep(1300); // stay under the API's 2 requests a second (each reply also reloads the counts)
  return last;
}

const countReplies = (cdp) => cdp.eval(`document.querySelectorAll(${JSON.stringify(REPLIES)}).length`);

async function say(cdp, text, { pressEnter = false } = {}) {
  const before = await countReplies(cdp);
  await cdp.eval("document.getElementById('input').focus()");
  await cdp.send("Input.insertText", { text });
  if (pressEnter) {
    // Switching views moves focus to the heading on the next frame, so give it back to the text box.
    await sleep(100);
    await cdp.eval("document.getElementById('input').focus()");
    const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: "\r" };
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...key });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  } else {
    await cdp.eval("document.getElementById('send').click()");
  }
  return settle(cdp, before);
}

async function click(cdp, expression) {
  const before = await countReplies(cdp);
  await cdp.eval(`(() => { const n = ${expression}; n.click(); })()`);
  return settle(cdp, before);
}

async function startOver(cdp) {
  await cdp.eval("document.getElementById('reset').click()");
  await cdp.eval(`[...document.querySelectorAll('[role=dialog] button')].find((button) => button.textContent === "Start new")?.click()`);
  await sleep(300);
}

async function navigate(cdp, label) {
  const drawer = "document.querySelector('button[aria-label=\"Open navigation\"]')";
  const scope = await cdp.eval(`${drawer}.getBoundingClientRect().width`) ? "[role=dialog]" : "aside";
  if (scope === "[role=dialog]") await cdp.eval(`${drawer}.click()`);
  const selector = `${scope} nav button[aria-label="${label}"]`;
  await cdp.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
}

function checkCard(name, card, id, { malay = false } = {}) {
  const expected = MAPS[id];
  const issues = [];
  if (!card) return record(name, false, "no map card shown");
  if (card.caption !== expected.caption) issues.push("caption: " + card.caption);
  if (!card.pageTab || !card.pageTab.includes(String(expected.page)) || !card.pageTab.includes("164")) issues.push("page tab: " + card.pageTab);
  if (!card.fine || !card.fine.includes(expected.label) || !card.fine.includes(String(expected.page))) issues.push("page line: " + card.fine);
  if (card.link !== `${PDF}#page=${expected.page}`) issues.push("link: " + card.link);
  if (card.linkTarget !== "_blank") issues.push("link does not open in a new tab");
  if (!card.imgLoaded) issues.push("map image did not load: " + card.imgSrc);
  if (malay && !/Halaman/.test(card.pageTab || "")) issues.push("page tab is not in Malay: " + card.pageTab);
  record(name, issues.length === 0, issues.join("; ") || `${card.pageTab}; ${card.fine}`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const exe = BROWSERS.find((path) => existsSync(path));
  if (!exe) throw new Error("no Edge or Chrome found");
  const profile = mkdtempSync(join(tmpdir(), "suaraplan-browser-"));
  const browser = spawn(exe, [
    "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--enable-unsafe-swiftshader", "--window-size=1280,900", "about:blank",
  ], { stdio: "ignore" });

  let cdp = null;
  try {
    cdp = await connect();
    const consoleErrors = [];
    const failedRequests = [];
    let chatCalls = 0;
    let taggedCalls = 0;
    cdp.listeners.push((message) => {
      const p = message.params;
      if (message.method === "Runtime.exceptionThrown") {
        consoleErrors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
      } else if (message.method === "Runtime.consoleAPICalled" && p.type === "error") {
        consoleErrors.push(p.args.map((a) => a.value || a.description).join(" "));
      } else if (message.method === "Log.entryAdded" && p.entry.level === "error") {
        consoleErrors.push(p.entry.text + " " + (p.entry.url || ""));
      } else if (message.method === "Network.loadingFailed" && !p.canceled) {
        failedRequests.push(p.errorText);
      } else if (message.method === "Network.responseReceived" && p.response.status >= 400) {
        failedRequests.push(p.response.status + " " + p.response.url.split("?")[0]);
      } else if (message.method === "Fetch.requestPaused") {
        // Mark test traffic so it is left out of the council view's counts.
        const headers = Object.entries(p.request.headers).map(([name, value]) => ({ name, value }));
        if (p.request.method === "POST") {
          chatCalls++;
          headers.push({ name: "x-suaraplan-test", value: "1" });
        }
        cdp.send("Fetch.continueRequest", { requestId: p.requestId, headers }).then(() => { if (p.request.method === "POST") taggedCalls++; }, () => {});
      }
    });
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Network.enable");
    await cdp.send("Page.enable");
    await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*/chat", requestStage: "Request" }] });
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await cdp.send("Browser.grantPermissions", { origin: new URL(SITE).origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] }).catch(() => {});
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `if (location.origin === ${JSON.stringify(new URL(SITE).origin)} && location.pathname === "/ask") {
        localStorage.setItem("suaraplan.resident.v1", JSON.stringify({
          firstName: "Test", section: "Seksyen 19", verifiedAt: Date.now(), practiced: true
        }));
      }`,
    });
    const matchedCount = () => cdp.eval(`(async () => {
      const config = window.APP_CONFIG;
      const base = config?.apiUrl.replace(/\\/+$/, "") || "";
      const headers = config?.apiKey ? { "x-api-key": config.apiKey } : {};
      const response = await fetch(base + "/pulse", { headers });
      if (!response.ok) throw new Error("Counts request returned HTTP " + response.status);
      const { matched } = await response.json();
      if (!Number.isInteger(matched)) throw new Error("Counts response is missing the matched total");
      return matched;
    })()`);

    // ---------------------------------------------------------------- page load
    await cdp.send("Page.navigate", { url: SITE + "ask" });
    // The resident workspace sits behind sign-in. A run uses the resident demo, which holds no account.
    await waitFor(cdp, "document.readyState === 'complete' && (!!document.querySelector('#wave') || [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Try the resident demo'))", "the workspace or the sign-in page");
    if (!(await cdp.eval("!!document.querySelector('#wave')"))) {
      // The button only works once the page has hydrated, so keep trying until the workspace opens.
      for (let attempt = 0; attempt < 20 && !(await cdp.eval("location.pathname === '/ask' && !!document.querySelector('#wave')")); attempt++) {
        await cdp.eval("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Try the resident demo')?.click()");
        await sleep(1000);
      }
      // The demo lands on its practice run; the checks start from the plain workspace.
      if (await cdp.eval("location.search.includes('welcome')")) await cdp.send("Page.navigate", { url: SITE + "ask" });
    }
    await waitFor(cdp, "document.readyState === 'complete' && document.querySelectorAll('#wave .pg').length > 0", "the page and plan data to load");
    const page = await cdp.eval(`({
      title: document.title,
      secure: location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1',
      closed: document.querySelector('.plan-context summary').textContent,
      closingDate: document.querySelector('.plan-context time[datetime="2025-10-27"]').textContent,
      opening: document.querySelector('#thread h2').innerText,
      configured: window.APP_CONFIG ? !!window.APP_CONFIG.apiUrl : !document.querySelector('script[src="/config.js"]'),
      bars: document.querySelectorAll('#wave .pg').length,
      mapBars: document.querySelectorAll('#wave .pg.map').length,
      footer: document.querySelector('footer').textContent,
      council: !!document.querySelector('#council, a[href="#council"]'),
    })`);
    record("Page loads, is served securely and has its API address", page.secure && page.configured, page.title);
    record("Historical-draft notice is on the first screen", /Historical draft/.test(page.closed) && /27 October 2025/.test(page.closingDate) && /closed/.test(page.closed), page.closed);
    record("Footer identifies the independent service and its sources", /independent service/.test(page.footer) && /checked records/.test(page.footer));
    record("Resident view excludes the council panel and its navigation link", !page.council);
    record("The conversation invites a first question", /What would you like to know/.test(page.opening), page.opening);
    record("Plan waveform: 164 pages, 18 of them maps", page.bars === 164 && page.mapBars === 18, `${page.bars} bars, ${page.mapBars} map bars`);
    for (const [width, sidebar] of [[1440, 232], [1280, 232], [1279, 64], [1024, 64], [1023, 0], [320, 0]]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 680, deviceScaleFactor: 1, mobile: width === 320 });
      await cdp.eval("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
      const fit = await cdp.eval(`({
        sidebar: document.querySelector('.resident-workspace > aside').getBoundingClientRect().width,
        composer: document.querySelector('.composer').getBoundingClientRect().right,
        ask: document.querySelector('[aria-current=page]').getAttribute('aria-label'),
      })`);
      record(`Ask workspace fits ${width} CSS px`, fit.sidebar === sidebar && fit.composer <= width && fit.ask === "Ask SuaraPlan", `sidebar ${fit.sidebar}px, composer ends at ${Math.round(fit.composer)}px`);
    }
    await cdp.send("Emulation.clearDeviceMetricsOverride");
    await screenshot(cdp, "01-home.png");

    const matchedBefore = await matchedCount();

    // ------------------------------------------------------------------ 3D map
    await navigate(cdp, "Explore the plan");
    await cdp.eval("document.getElementById('explore').scrollIntoView({ behavior: 'instant', block: 'start' })");
    const mapState = async () => cdp.eval(`({
      library: !!document.querySelector("#explore .maplibregl-map"), canvas: !!document.querySelector('#explore canvas'),
      fallback: !!document.querySelector('#explore [class*="fallback"]'),
      sections: document.querySelectorAll('#explore .sp-pin.section').length, pins: document.querySelectorAll('#explore .sp-pin').length,
      stop: document.querySelector('[aria-label="Plan tour"] [class*="cardTop"] span').textContent,
      title: document.querySelector('[aria-label="Plan tour"] h3').textContent,
      actions: [...document.querySelectorAll('[aria-label="Plan tour"] [class*="actions"] button')].map((b) => b.textContent),
    })`);
    await waitFor(cdp, `document.querySelectorAll('#explore .sp-pin.section').length === 3 || !!document.querySelector('#explore [class*="fallback"]')`, "the 3D map", 40000).catch(() => {});
    let m = await mapState();
    record("3D map loads with the three section labels", m.library && m.canvas && !m.fallback && m.sections === 3, `${m.pins} pins, fallback shown: ${m.fallback}`);
    record("Tour starts at stop 1 of 7", m.stop === "Stop 1 of 7", `${m.stop}: ${m.title}`);
    await sleep(2500);
    await show(cdp, "#explore", "02-3d-map.png");
    await cdp.eval(`[...document.querySelectorAll('#explore button')].find((button) => button.textContent === 'Next').click()`);
    await sleep(600);
    m = await mapState();
    record("Tour stop 2 offers the council's map and a question", m.stop === "Stop 2 of 7" && m.actions.length === 2, `${m.title}: ${m.actions.join(" | ")}`);
    await sleep(3200);
    await show(cdp, "#explore", "03-tour-stop-2.png");

    // ------------------------------------------------- A: clear match, typed in BM
    await navigate(cdp, "Ask SuaraPlan");
    let r = await say(cdp, "Saya nak tengok cadangan naik taraf simpang sedia ada di Seksyen 51A.", { pressEnter: true });
    record("A: one card, B1.3 only", r.cards.length === 1, `${r.cards.length} card(s), reply in ${r.ms} ms`);
    checkCard("A: B1.3 caption, D-23, page 68, link, map", r.cards[0], "B1.3", { malay: true });
    record("A: gives a reason, in Malay", r.cards[0] && r.cards[0].why.some((w) => /^Kenapa peta ini:/.test(w)), r.cards[0] ? r.cards[0].why.join(" / ") || "no reason line" : "");
    record("A: lists the 13 road and junction items, cost kept separate", r.cards[0] && r.cards[0].items === 13 && r.cards[0].facts.length === 1, r.cards[0] ? `${r.cards[0].items} items; ${r.cards[0].facts.join(" ")}` : "");
    record("A: historical note on the reply", /Contoh sejarah: konsultasi ditutup 27 Okt 2025/.test(r.foot || ""), r.foot);
    await show(cdp, "#thread .sheet", "04-case-A.png");

    // ----------------------------------------------- B: clear match in English
    await startOver(cdp);
    r = await say(cdp, "Are they proposing a completely new route in Section 51A?");
    record("B: one card, B1.5 only", r.cards.length === 1, `${r.cards.length} card(s)`);
    checkCard("B: B1.5 caption, D-27, page 72, link, map", r.cards[0], "B1.5");
    record("B: reply is in English", r.lang === "en" && /Historical example/.test(r.foot || ""), r.foot);

    // ----------------------------------- C: ambiguous, then a typed follow-up
    await startOver(cdp);
    r = await say(cdp, AMBIGUOUS);
    record("C1: one question, with B1.3 then B1.5 shown as candidates", !!r.question && r.cards.length === 2 && r.cards[0].caption === MAPS["B1.3"].caption && r.cards[1].caption === MAPS["B1.5"].caption, r.question);
    record("C1: each candidate says how it differs, and none is presented as the match", r.cards.length === 2 && r.cards.every((c) => c.why.some((w) => /^Bezanya:/.test(w)) && !c.why.some((w) => /^Kenapa peta ini:/.test(w))), r.cards.map((c) => c.why.join(" ")).join(" / "));
    record("C1: three choices, none preselected", r.options.length === 3 && r.options.every((o) => !o.disabled && o.pressed !== "true"), r.options.map((o) => o.label).join(" | "));
    await show(cdp, "#thread", "05-case-C-question.png");

    // Opening and switching candidate maps makes no request and leaves the choices to answer.
    const callsBeforeSwitch = chatCalls;
    await cdp.eval(`(() => { const all = document.querySelectorAll(${JSON.stringify(REPLIES)}); all[all.length - 1].querySelector('.sheet [data-artifact-card]').click(); })()`);
    const SELECTOR = "document.querySelector('[data-source-panel] select')";
    await waitFor(cdp, `!!${SELECTOR}`, "the artifact selector", 5000);
    const listed = await cdp.eval(`[...${SELECTOR}.options].map((o) => o.textContent)`);
    record("Artifact selector lists both candidate maps by type and name", listed.length === 2 && /^Peta · B1\.3 · /.test(listed[0]) && /^Peta · B1\.5 · /.test(listed[1]), listed.join(" | "));
    await cdp.eval(`(() => { const s = ${SELECTOR}; s.focus(); s.value = s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await waitFor(cdp, "/Rajah B1\\.5/.test(document.querySelector('[data-source-panel] [data-map-viewport] img')?.alt || '')", "the B1.5 artifact", 5000);
    const switched = await cdp.eval(`({ focused: document.activeElement === ${SELECTOR}, value: ${SELECTOR}.value, choices: [...document.querySelectorAll('#thread .options button')].every((b) => !b.disabled) })`);
    record("Switching to B1.5 keeps focus on the selector and the choices open", switched.focused && /B1\.5/.test(switched.value) && switched.choices, JSON.stringify(switched));
    await sleep(500);
    record("Opening and switching maps sends no chat request", chatCalls === callsBeforeSwitch, `${chatCalls - callsBeforeSwitch} extra`);
    await screenshot(cdp, "05b-case-C-switch.png");
    await cdp.eval("document.querySelector('[data-source-panel] button[aria-label=\"Tutup butiran sumber\"]').click()");
    r = await say(cdp, "Maksud saya jalan baru.");
    record("C2: resolves to B1.5 without retyping the location", r.cards.length === 1 && r.cards[0].caption === MAPS["B1.5"].caption, `${r.cards.length} card(s)`);
    checkCard("C2: B1.5 caption, D-27, page 72, link, map", r.cards[0], "B1.5", { malay: true });
    record("C2: the earlier choices are switched off", await cdp.eval("[...document.querySelectorAll('#thread .options button')].every((b) => b.disabled)"));

    // ------------------------------------------------------ G: feedback draft
    const draftBefore = await cdp.eval("!!document.getElementById('draft')");
    await cdp.eval("(() => { const cards = document.querySelectorAll('#thread .sheet'); cards[cards.length - 1].querySelector('.sheet-actions button').click(); })()");
    await waitFor(cdp, "!!document.getElementById('draft')", "the draft form", 5000);
    const readDraft = `(async () => ({
      rows: [...document.querySelectorAll('#draft dt')].map((dt) => dt.textContent + ' = ' + dt.nextElementSibling.textContent),
      statement: document.getElementById('draft-statement').value,
      sendLabel: document.querySelector('#draft button.primary')?.textContent ?? '',
      sendDisabled: document.querySelector('#draft button.primary')?.disabled ?? true,
      copyLabel: document.querySelector('#draft .draft-actions .link-button')?.textContent ?? '',
      copyDisabled: document.querySelector('#draft .draft-actions .link-button')?.disabled ?? true,
      sent: document.querySelector('#draft .sent')?.textContent ?? '',
      text: document.getElementById('draft').innerText,
      clipboard: await navigator.clipboard.readText().catch((e) => 'CLIPBOARD READ FAILED: ' + e.message),
    }))()`;
    let d = await cdp.eval(readDraft);
    record("G: draft opens only after confirming a map", !draftBefore && d.rows.length === 5, d.rows.join(" ; "));
    record("G: draft starts from the resident's own concern, not the clarification answer", d.statement === AMBIGUOUS, d.statement);
    record("G: draft says the consultation is closed", /ditutup pada 27 Okt 2025|closed on 27 Oct 2025/.test(d.text));
    record("G: the form sends to the council, and can still be copied", /^(Hantar kepada majlis|Send to the council)$/.test(d.sendLabel) && /^(Salin teks|Copy the text)$/.test(d.copyLabel), `${d.sendLabel} / ${d.copyLabel}`);
    record("G: it can't be sent before a stance is chosen", d.sendDisabled);
    record("G: the form says officers never see who sent it", /never see your name, MyKad|tidak sekali-kali melihat nama, MyKad/.test(d.text));
    const setStatement = (text) => `(() => { const box = document.getElementById('draft-statement'); box.value = ${JSON.stringify(text)}; box.dispatchEvent(new Event('input', { bubbles: true })); })()`;
    const question = "Where would pedestrians cross under these changes?";
    await cdp.eval(setStatement(question));
    const edited = question + " I walk there with my children every day.";
    await cdp.eval(setStatement(edited));
    await cdp.eval("document.querySelector('#draft .draft-actions .link-button').click()");
    await sleep(600);
    d = await cdp.eval(readDraft);
    record("G: copy reports success", /^(Disalin|Copied)$/.test(d.copyLabel), d.copyLabel);
    record("G: copied text keeps the verified reference", d.clipboard.includes(MAPS["B1.5"].caption) && d.clipboard.includes("D-27") && d.clipboard.includes(`${PDF}#page=72`) && d.clipboard.includes("Seksyen 51A"));
    record("G: copied text ends with the resident's final wording, unchanged", d.clipboard.trimEnd().endsWith(edited));
    writeFileSync(join(OUT, "copied-draft.txt"), d.clipboard);
    await cdp.eval("document.querySelector('#draft input[value=question]').click()");
    await cdp.eval(setStatement("   "));
    d = await cdp.eval(readDraft);
    record("G: an empty statement cannot be sent or copied", d.sendDisabled && d.copyDisabled);
    await cdp.eval(setStatement(edited));
    await cdp.eval("document.querySelector('#draft button.primary').click()");
    await waitFor(cdp, "!!document.querySelector('#draft .sent')", "the sent confirmation", 8000);
    d = await cdp.eval(readDraft);
    // This run's requests are marked as tests, so the form is answered but not saved.
    record("G: a test run's form is answered but not saved", /isn't saving|tidak menyimpan/.test(d.sent), d.sent);
    await show(cdp, "#draft", "06-case-G-draft.png");

    // ------------------------------------ D: ambiguous, then the Not sure choice
    await startOver(cdp);
    record("Start over clears the conversation and the draft", await cdp.eval(`!document.getElementById('draft') && document.querySelectorAll(${JSON.stringify(REPLIES)}).length === 0`));
    await say(cdp, AMBIGUOUS);
    r = await click(cdp, "[...document.querySelectorAll('#thread .options button')].pop()");
    const chosen = await cdp.eval("({ bubble: [...document.querySelectorAll('#thread .msg.user')].pop()?.textContent, pressed: [...document.querySelectorAll('#thread .options button')].map((b) => b.getAttribute('aria-pressed')) })");
    record("D: the resident's bubble shows the chosen label, which stays marked", chosen.bubble === "Tak pasti" && chosen.pressed.join() === "false,false,true", JSON.stringify(chosen));
    record("D: both maps, B1.3 first", r.cards.length === 2 && r.cards[0].caption === MAPS["B1.3"].caption && r.cards[1].caption === MAPS["B1.5"].caption, `${r.cards.length} card(s)`);
    checkCard("D: B1.3 card", r.cards[0], "B1.3", { malay: true });
    checkCard("D: B1.5 card", r.cards[1], "B1.5", { malay: true });
    record("D: each card says how it differs", r.cards.length === 2 && r.cards.every((c) => c.why.some((w) => /^Bezanya:/.test(w))), r.cards.map((c) => c.why.join(" ")).join(" / "));
    await show(cdp, "#thread .sheet", "07-case-D-both.png");

    // ------------------------------------------------------------- E and F
    await startOver(cdp);
    r = await say(cdp, "Bila lori sampah datang minggu ini?");
    record("E: outside the plan, no map", r.cards.length === 0 && /luar skop/.test(r.text), r.text.split("\n")[0]);
    await startOver(cdp);
    r = await say(cdp, "Will the pedestrian crossing outside my house be removed?");
    record("F: cannot establish, no yes or no, no map", r.cards.length === 0 && /cannot establish/.test(r.text) && !/\b(yes|no|likely|unlikely)\b/i.test(r.text), r.text.replace(/\n+/g, " ").slice(0, 260));
    record("F: asks where it is", !!r.question && /\?$/.test(r.question), r.question);
    notes.push("F reply in full: " + r.text.replace(/\n+/g, " / "));
    await show(cdp, "#thread", "08-case-F.png");

    // --------------------------------------------------- the other plan maps
    await startOver(cdp);
    r = await say(cdp, "Will there be free public wifi in Section 19?");
    record("Wifi in Section 19 goes to map C1.1", r.cards.length === 1 && r.cards[0].caption === MAPS["C1.1"].caption, r.cards.map((c) => c.caption).join(" / "));
    checkCard("C1.1 caption, D-30, page 76, link, map", r.cards[0], "C1.1");
    record("A single map offers follow-up questions", r.cards[0] && r.cards[0].next.length === 2, r.cards[0] ? r.cards[0].next.join(" | ") : "");
    r = await click(cdp, "document.querySelector('#thread .sheet .next button')");
    const explained = !!r.explain;
    record("Follow-up is answered from the same map (plain-words points, or the map again)", explained ? r.explain.points.length >= 1 && /76/.test(r.explain.source || "") : r.cards.length === 1 && r.cards[0].caption === MAPS["C1.1"].caption,
      explained ? `${r.explain.answer} | ${r.explain.points.join(" | ")}` : "fell back to the map card: " + r.text.split("\n")[0]);
    notes.push("Explain follow-up on C1.1: " + (explained ? r.explain.answer + " // " + r.explain.points.join(" // ") : "fallback, " + r.text.split("\n")[0]));
    await show(cdp, explained ? "#thread .explain" : "#thread .sheet", "09-follow-up.png");

    await startOver(cdp);
    r = await say(cdp, "Ada wifi awam percuma ke nanti?");
    record("Wifi with no section asks which map, showing each candidate, with a not-sure choice", r.cards.length === 3 && r.options.length === 4, r.options.map((o) => o.label).join(" | "));
    await startOver(cdp);
    r = await say(cdp, "Is the Smart Tunnel still in the plan?");
    record("Smart Tunnel: says only that the 2025 draft does not mention it", /The (?:September )?2025 draft(?: used in this demo)? does not mention a Smart Tunnel\./.test(r.text) && /does not tell us whether any project was cancelled/.test(r.text), r.text.slice(0, 500));

    // --------------------------------------- opening a map from the waveform
    await startOver(cdp);
    await navigate(cdp, "Explore the plan");
    await cdp.eval("document.querySelector('#wave .pg.map[data-page=\"114\"]').click()");
    await waitFor(cdp, "!!document.querySelector('#thread .msg.browse .sheet')", "the opened map", 8000);
    await waitFor(cdp, "[...document.querySelectorAll('#thread img')].every((img) => img.complete)", "map images", 30000).catch(() => {});
    r = await cdp.eval(LAST_REPLY);
    checkCard("Page 114 on the waveform opens map E1.3", r.cards[0], "E1.3");
    await cdp.eval("document.querySelector('#thread .sheet [data-artifact-card]').click()");
    const PANEL_IMG = "document.querySelector('[data-source-panel] [data-map-viewport] img')";
    await waitFor(cdp, `${PANEL_IMG} && ${PANEL_IMG}.complete && ${PANEL_IMG}.naturalWidth > 0`, "the full-size map", 30000).catch(() => {});
    const panel = await cdp.eval(`(() => {
      const panel = document.querySelector('[data-source-panel]');
      const img = panel && panel.querySelector('[data-map-viewport] img');
      const rect = img ? img.getBoundingClientRect() : null;
      return { open: !!panel, width: img ? img.naturalWidth : 0, panelWidth: panel ? Math.round(panel.getBoundingClientRect().width) : 0,
        ratio: rect ? +(rect.width / rect.height).toFixed(3) : 0, natural: img && img.naturalHeight ? +(img.naturalWidth / img.naturalHeight).toFixed(3) : 0,
        title: panel ? panel.querySelector('h2').textContent : "" };
    })()`);
    record("Map card opens the full-size council page in the artifact panel", panel.open && panel.width >= 1000, `${panel.width}px image in a ${panel.panelWidth}px panel: ${panel.title}`);
    record("Artifact map keeps the council page's proportions", panel.ratio > 0 && Math.abs(panel.ratio - panel.natural) < 0.02, `shown ${panel.ratio}, original ${panel.natural}`);
    await cdp.eval("document.querySelector('[data-source-panel] button[aria-label=\"Zoom in\"]').click()");
    await sleep(300);
    const zoomed = await cdp.eval("(() => { const v = document.querySelector('[data-source-panel] [data-map-viewport]'); return { level: document.querySelector('[data-source-panel] [aria-label=\"Zoom level\"]').textContent, scrolls: v.scrollWidth > v.clientWidth }; })()");
    record("Zooming in makes the artifact map pannable", zoomed.level === "150%" && zoomed.scrolls, `${zoomed.level}, pannable: ${zoomed.scrolls}`);
    await sleep(500);
    await screenshot(cdp, "10-map-viewer.png");
    await cdp.eval("document.querySelector('[data-source-panel] button[aria-label=\"Close source details\"]').click()");
    await cdp.eval("document.querySelector('#thread .sheet .sheet-actions button').click()");
    await waitFor(cdp, "!!document.getElementById('draft')", "the draft form", 5000);
    d = await cdp.eval(readDraft);
    record("Draft from a map the resident only opened is not prefilled with words they never wrote", d.statement === "" && d.sendDisabled, d.statement === "" ? "empty, waiting for the resident" : "prefilled with: " + d.statement);

    // ------------------- the draft follows the question that led to each map
    await startOver(cdp);
    await say(cdp, "Bila lori sampah datang minggu ini?");
    const playground = "Taman permainan di Jalan 19/9 akan dibaiki ke?";
    r = await say(cdp, playground);
    await click(cdp, "document.querySelector('#thread .sheet .next button')"); // a follow-up button, not the resident's words
    await cdp.eval("(() => { const cards = document.querySelectorAll('#thread .sheet'); cards[0].querySelector('.sheet-actions button').click(); })()");
    await waitFor(cdp, "!!document.getElementById('draft')", "the draft form", 5000);
    d = await cdp.eval(readDraft);
    record("Draft starts from the question that led to this map, not an earlier topic or a button's text", d.statement === playground, d.statement);

    // ------------------------------------------------------------ mobile width
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await startOver(cdp);
    await cdp.eval("window.scrollTo(0, 0)");
    await sleep(500);
    await screenshot(cdp, "11-mobile-home.png");
    r = await say(cdp, "Taman permainan di Jalan 19/9 akan dibaiki ke?");
    const fits = await cdp.eval("({ scroll: document.documentElement.scrollWidth, view: window.innerWidth, input: Math.round(document.getElementById('input').getBoundingClientRect().width) })");
    record("Mobile (390 px): no sideways scrolling", fits.scroll <= fits.view, `page ${fits.scroll}px, screen ${fits.view}px`);
    record("Mobile (390 px): the text box is wide enough to type in", fits.input >= 150, `text box ${fits.input}px wide`);
    checkCard("Mobile: playground question goes to map E1.3", r.cards[0], "E1.3", { malay: true });
    await show(cdp, "#thread .sheet", "12-mobile-card.png");
    await navigate(cdp, "Explore the plan");
    await show(cdp, "#explore", "13-mobile-map.png");
    await cdp.send("Emulation.clearDeviceMetricsOverride");

    // ------------------------------------------------------------ housekeeping
    await sleep(1500);
    const matchedAfter = await matchedCount();
    record("Every chat request was marked as test traffic", chatCalls > 0 && taggedCalls === chatCalls, `${taggedCalls} of ${chatCalls} requests tagged`);
    // The live total is shared with other visitors. The Lambda tests verify that tagged requests are excluded.
    if (matchedAfter !== matchedBefore) notes.push(`The shared matched count changed from ${matchedBefore} to ${matchedAfter} during this run.`);
    const realErrors = consoleErrors.filter((e) => !/tiles\.openfreemap\.org|WebGL|GPU stall|swiftshader/i.test(e));
    record("No JavaScript errors in the console", realErrors.length === 0, [...new Set(realErrors)].join(" | ").slice(0, 600));
    const realFailures = [...new Set(failedRequests)].filter((f) => !/ERR_ABORTED/.test(f));
    record("No failed network requests", realFailures.length === 0, realFailures.join(" | ").slice(0, 600));
    if (consoleErrors.length !== realErrors.length) notes.push("Ignored map-tile or WebGL console messages: " + (consoleErrors.length - realErrors.length));

    // -------------------------------------------- official PDF links (optional)
    if (flags.includes("--pdf")) {
      await cdp.send("Fetch.disable").catch(() => {});
      for (const pageNumber of [68, 72]) {
        await cdp.send("Page.navigate", { url: `${PDF}#page=${pageNumber}` });
        await sleep(75000); // the PDF is 38 MB
        await screenshot(cdp, `pdf-link-page-${pageNumber}.png`);
        await cdp.send("Page.navigate", { url: "about:blank" });
        await sleep(500);
      }
      notes.push("PDF link screenshots saved as pdf-link-page-68.png and pdf-link-page-72.png. Check them by eye.");
    }
    await cdp.send("Browser.close").catch(() => {});
  } catch (error) {
    problems.push(error.message);
    try {
      await screenshot(cdp, "failure.png");
      writeFileSync(join(OUT, "failure-page.txt"), await cdp.eval("location.href + '\\n' + document.title + '\\n' + document.getElementById('thread').innerText.slice(-3000)"));
    } catch (inner) { /* browser already gone */ }
  } finally {
    browser.kill();
    await sleep(500);
    try { rmSync(profile, { recursive: true, force: true }); } catch (error) { /* profile still locked */ }
  }

  const passed = results.filter((r) => r.ok).length;
  const lines = [
    "# Browser results", "",
    `Site: ${SITE}`,
    `Browser: headless ${/msedge/.test(BROWSERS.find((p) => existsSync(p))) ? "Microsoft Edge" : "Google Chrome"}`,
    `Run at: ${new Date().toString()}`, "",
    "| Check | Result | Detail |", "|---|---|---|",
    ...results.map((r) => `| ${r.name} | ${r.ok ? "Pass" : "FAIL"} | ${r.detail.replace(/\|/g, "\\|").replace(/\s+/g, " ")} |`),
    "", `Passed ${passed} of ${results.length}.`,
    ...(problems.length ? ["", "Run stopped early: " + problems.join("; ")] : []),
    ...(notes.length ? ["", "## Notes", "", ...notes.map((n) => "- " + n)] : []),
  ];
  writeFileSync(join(OUT, "results.md"), lines.join("\n") + "\n");
  process.exitCode = problems.length || passed !== results.length ? 1 : 0;
}

main().catch((error) => {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "results.md"), "Run failed: " + error.stack + "\n");
  process.exitCode = 1;
});
