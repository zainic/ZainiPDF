import { chromium } from "playwright-core";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve, extname } from "node:path";
import assert from "node:assert/strict";

// Serve only published assets under a GitHub Pages-style repository prefix.
// No bundler or node_modules resolution is available to the browser.
const dir = resolve(process.env.SITE_DIR || "dist");
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".webp": "image/webp",
};
let simulatedVersion = null;
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    if (!path.startsWith("/ZainiPDF/")) throw Error("not found");
    const name = path.slice("/ZainiPDF/".length) || "index.html";
    if (
      !["index.html", "sw.js", "manifest.webmanifest"].includes(name) &&
      !/^(assets|pdfjs|icons)\//.test(name)
    )
      throw Error("not found");
    const file = resolve(dir, name);
    if (!file.startsWith(dir + "/")) throw Error("not found");
    res.setHeader(
      "Content-Type",
      types[extname(file)] || "application/octet-stream",
    );
    const bytes = await readFile(file);
    if (name === "sw.js" && simulatedVersion) {
      res.end(
        bytes
          .toString()
          .replace(
            /const VERSION = "[^"]+";/,
            'const VERSION = "' + simulatedVersion + '";',
          ),
      );
    } else {
      res.end(bytes);
    }
  } catch {
    res.statusCode = 404;
    res.end("Not found");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = "http://127.0.0.1:" + server.address().port + "/ZainiPDF/";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const errors = [];
function monitor(p) {
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url() + " " + r.status());
  });
}
const original = await PDFDocument.create();
const testPage = original.addPage([612, 792]);
const bold = await original.embedFont(StandardFonts.HelveticaBold);
const italic = await original.embedFont(StandardFonts.TimesRomanBoldItalic);
const regular = await original.embedFont(StandardFonts.Courier);
testPage.drawText("Uploaded document", {
  x: 50,
  y: 700,
  size: 22,
  font: bold,
  color: rgb(0, 0, 0),
});
testPage.drawRectangle({
  x: 46,
  y: 626,
  width: 360,
  height: 38,
  color: rgb(0.9, 0.95, 1),
});
testPage.drawText("Colored italic text", {
  x: 50,
  y: 639,
  size: 23,
  font: italic,
  color: rgb(0.14, 0.32, 0.68),
});
testPage.drawText("Regular mono", { x: 50, y: 585, size: 18, font: regular });
original.addPage([612, 792]);
const file = {
  name: "user-document.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from(await original.save()),
};
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  monitor(p);
  // A browser denying local storage must still initialize.
  await p.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });
  await p.goto(url);
  await p.waitForSelector("#startup", { state: "hidden" });
  assert(
    await p.locator("body").evaluate((e) => e.classList.contains("dark")),
    "cyberpunk dark theme is the default",
  );
  await p.click("#theme");
  assert(
    await p.locator("body").evaluate((e) => !e.classList.contains("dark")),
    "light theme toggle works",
  );
  await p.click("#theme");
  // Choose a real file using the browser's file picker.
  const chooser = p.waitForEvent("filechooser");
  await p.click("#choose");
  await (await chooser).setFiles(file);
  await p.waitForSelector("#paper");
  await p.click('#targets button[title="Uploaded document"]');
  assert.equal(
    await p.getAttribute("#text-bold", "aria-pressed"),
    "true",
    "bold detected",
  );
  assert.equal(await p.getAttribute("#text-italic", "aria-pressed"), "false");
  assert.equal(await p.locator("#text-color").inputValue(), "#000000");
  assert.match(
    await p.locator("#text-family option:checked").innerText(),
    /Arial/,
  );
  assert.equal(await p.locator("[type=number]").inputValue(), "22");
  await p.fill("[type=text]", "Edited document");
  assert.equal(
    await p
      .locator("[type=text]")
      .evaluate((e) => getComputedStyle(e).fontWeight),
    "700",
  );
  await p.click("form .primary");
  assert.equal(
    await p.getAttribute('[title="Edited document"]', "data-weight"),
    "700",
  );
  await p.click("#undo");
  await p.click("#redo");
  await p.waitForSelector('[title="Edited document"]');
  await p.click("#next");
  await p.waitForSelector('#page:text("2 / 2")');
  await p.click("#prev");
  await p.waitForSelector('#page:text("1 / 2")');
  assert.equal(
    await p.locator('[title="Uploaded document"]').count(),
    0,
    "old text target stays replaced after navigation",
  );
  assert.equal(
    await p.getAttribute('[title="Edited document"]', "data-weight"),
    "700",
  );
  await p.click('[title="Colored italic text"]');
  assert.equal(await p.getAttribute("#text-bold", "aria-pressed"), "true");
  assert.equal(await p.getAttribute("#text-italic", "aria-pressed"), "true");
  assert.match(
    await p.locator("#text-family option:checked").innerText(),
    /Times New Roman/,
  );
  const tint = await p.locator("#text-color").inputValue();
  const rgb = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16));
  assert(
    rgb[2] > rgb[1] && rgb[1] > rgb[0] && Math.abs(rgb[2] - 173) < 20,
    "blue ink preserved: " + tint,
  );
  assert.match(
    await p.locator("[type=text]").evaluate((e) => e.style.background),
    /rgb/,
  );
  await p.fill("[type=text]", "Changed italic text");
  if (process.env.STYLE_SHOT)
    await p.screenshot({ path: "../ZainiPDF-Typography.png" });
  await p.click("form .primary");
  assert.equal(
    await p.getAttribute('[title="Changed italic text"]', "data-italic"),
    "true",
  );
  await p.click('[title="Regular mono"]');
  assert.equal(await p.getAttribute("#text-bold", "aria-pressed"), "false");
  assert.match(
    await p.locator("#text-family option:checked").innerText(),
    /Courier New/,
  );
  await p.click("#entry-cancel");
  // Check actual painted bold weight, not only the input control.
  const countInk = () =>
    p.locator("#paper canvas").evaluate((canvas) => {
      const scale = canvas.width / 612;
      const data = canvas
        .getContext("2d")
        .getImageData(
          Math.floor(48 * scale),
          Math.floor(65 * scale),
          Math.ceil(230 * scale),
          Math.ceil(34 * scale),
        ).data;
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 96 && data[i + 1] < 96 && data[i + 2] < 96) ink++;
      }
      return ink;
    });
  const boldInk = await countInk();
  await p.click('[title="Edited document"]');
  await p.click("#text-bold");
  await p.click("form .primary");
  const regularInk = await countInk();
  assert(
    boldInk > regularInk * 1.15,
    `bold pixels ${boldInk}, regular pixels ${regularInk}`,
  );
  await p.click("#undo");
  assert.equal(await countInk(), boldInk);
  const dl = p.waitForEvent("download");
  await p.click("#save");
  const exported = await readFile(await (await dl).path());
  assert.equal((await PDFDocument.load(exported)).getPageCount(), 2);
  // Test invalid selection, then recovery and a second real-file upload on mobile.
  const mobile = await browser.newPage({
    viewport: { width: 375, height: 760 },
    isMobile: true,
    hasTouch: true,
  });
  monitor(mobile);
  await mobile.goto(url);
  await mobile.waitForSelector("#startup", { state: "hidden" });
  await mobile.evaluate(() => document.fonts.ready);
  assert(
    await mobile.evaluate(() => document.body.scrollWidth <= innerWidth),
    "mobile homepage fits the viewport",
  );
  await mobile.setInputFiles("[type=file]", {
    name: "empty.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(0),
  });
  await mobile.waitForSelector('output.error:text("empty")');
  await mobile.setInputFiles("[type=file]", {
    name: "edited.pdf",
    mimeType: "application/pdf",
    buffer: exported,
  });
  await mobile.waitForSelector("#paper");
  assert(await mobile.evaluate(() => document.body.scrollWidth <= innerWidth));
  assert(await mobile.locator('[data-tool="cover"]').isVisible());
  const exportedInk = await mobile
    .locator("#paper canvas")
    .evaluate((canvas) => {
      const scale = canvas.width / 612;
      const data = canvas
        .getContext("2d")
        .getImageData(
          Math.floor(48 * scale),
          Math.floor(65 * scale),
          Math.ceil(230 * scale),
          Math.ceil(34 * scale),
        ).data;
      let ink = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i] < 96 && data[i + 1] < 96 && data[i + 2] < 96) ink++;
      return ink;
    });
  assert(
    Math.abs(exportedInk - boldInk) / boldInk < 0.05,
    "exported bold appearance matches the editor",
  );
  // Drag and drop a real PDF and ensure the sample also opens.
  const drop = await browser.newPage();
  monitor(drop);
  await drop.goto(url);
  await drop.waitForSelector("#startup", { state: "hidden" });
  await drop.evaluate(
    ({ bytes, name }) => {
      const dt = new DataTransfer();
      dt.items.add(
        new File([new Uint8Array(bytes)], name, { type: "application/pdf" }),
      );
      document.querySelector("#drop").dispatchEvent(
        new DragEvent("drop", {
          dataTransfer: dt,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    { bytes: Array.from(file.buffer), name: file.name },
  );
  await drop.waitForSelector("#paper");
  await drop.click("#home");
  await drop.click("#sample");
  await drop.waitForSelector('[title="Project proposal"]');
  // The installable app must work with the network fully disabled, including
  // lazy-loaded PDF engines, fonts, the worker, and local PDF export.
  const offlineContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const offline = await offlineContext.newPage();
  monitor(offline);
  await offline.goto(url);
  await offline.waitForSelector("#offline-status.ready", { timeout: 45000 });
  const installation = await offline.evaluate(async () => {
    const manifest = await fetch("./manifest.webmanifest").then((r) =>
      r.json(),
    );
    const cacheName = (await caches.keys()).find((k) =>
      k.startsWith("zainipdf:"),
    );
    const keys = (await (await caches.open(cacheName)).keys()).map(
      (r) => r.url,
    );
    const icon = await fetch(manifest.icons[0].src);
    return {
      manifest,
      keys,
      iconOk: icon.ok,
      controlled: !!navigator.serviceWorker.controller,
    };
  });
  assert.equal(installation.manifest.display, "standalone");
  assert.equal(installation.manifest.scope, "./");
  assert(installation.controlled && installation.iconOk);
  assert(
    installation.keys.some((k) => k.includes("pdf.worker.min")) &&
      installation.keys.length > 100,
  );
  await offlineContext.setOffline(true);
  await offline.reload();
  await offline.waitForSelector("#startup", { state: "hidden" });
  await offline.waitForSelector(
    "#offline-status.ready:text('Working offline')",
  );
  await offline.setInputFiles("[type=file]", file);
  await offline.waitForSelector('[title="Uploaded document"]');
  // Mobile tool dock must sit below the document.
  const dock = await offline.locator("#editor nav").boundingBox();
  const view = await offline.locator("#view").boundingBox();
  assert(dock.y >= view.y + view.height - 1);
  await offline.tap('[title="Uploaded document"]');
  assert.equal(
    await offline.getAttribute("#text-bold", "aria-pressed"),
    "true",
  );
  await offline.fill("[type=text]", "Offline edit");
  await offline.tap("form .primary");
  await offline.waitForSelector('[title="Offline edit"]');
  await offline.tap('[data-tool="pan"]');
  assert.equal(
    await offline.getAttribute('[data-tool="pan"]', "aria-pressed"),
    "true",
  );
  await offline.tap("#save");
  await offline.waitForSelector("#export-info");
  const offlineDownload = offline.waitForEvent("download");
  await offline.tap("#export-download");
  const offlinePdf = await readFile(await (await offlineDownload).path());
  assert.equal((await PDFDocument.load(offlinePdf)).getPageCount(), 2);
  const cachedUserFiles = await offline.evaluate(async () => {
    const entries = await Promise.all(
      (await caches.keys()).map(async (key) =>
        (await (await caches.open(key)).keys()).map((request) => request.url),
      ),
    );
    return entries
      .flat()
      .filter(
        (url) =>
          url.includes("user-document.pdf") ||
          url.includes("edited.pdf") ||
          url.startsWith("blob:"),
      );
  });
  assert.deepEqual(cachedUserFiles, []);
  await offlineContext.close();

  // A new release waits until the user chooses Update from the homepage.
  await drop.click("#home");
  await drop.waitForSelector("#offline-status.ready", { timeout: 45000 });
  const oldCache = await drop.evaluate(async () =>
    (await caches.keys()).find((key) => key.startsWith("zainipdf:")),
  );
  assert(oldCache);
  simulatedVersion = "test-next-release";
  await drop.evaluate(async () =>
    (await navigator.serviceWorker.getRegistration()).update(),
  );
  await drop.waitForSelector("#app-update", { timeout: 45000 });
  await drop.click("#app-update");
  await drop.waitForFunction(
    async () => {
      const keys = await caches.keys();
      const reg = await navigator.serviceWorker.getRegistration();
      return (
        keys.some((key) => key.endsWith(":test-next-release")) &&
        !!navigator.serviceWorker.controller &&
        !reg.waiting &&
        document.querySelector("#app-update").hidden
      );
    },
    undefined,
    { timeout: 45000 },
  );
  await drop.waitForSelector("#offline-status.ready", { timeout: 45000 });
  assert(
    await drop.evaluate(
      async (key) => (await caches.keys()).includes(key),
      oldCache,
    ),
    "previous build cache retained for open tabs",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Passed: hosted under /ZainiPDF/, real file chooser, drag and drop, mobile upload, empty-file recovery, sample, bold/italic/font family/colour preservation, undo/redo, navigation, PDF export, mobile PWA installation, offline upload/edit/export, and safe app update.",
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
