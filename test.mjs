import { chromium } from "playwright-core";
import { PDFDocument } from "pdf-lib";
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
};
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    if (!path.startsWith("/ZainiPDF/")) throw Error("not found");
    const name = path.slice("/ZainiPDF/".length) || "index.html";
    if (name !== "index.html" && !/^(assets|pdfjs)\//.test(name))
      throw Error("not found");
    const file = resolve(dir, name);
    if (!file.startsWith(dir + "/")) throw Error("not found");
    res.setHeader(
      "Content-Type",
      types[extname(file)] || "application/octet-stream",
    );
    res.end(await readFile(file));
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
original
  .addPage([612, 792])
  .drawText("Uploaded document", { x: 50, y: 700, size: 22 });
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
  // Choose a real file using the browser's file picker.
  const chooser = p.waitForEvent("filechooser");
  await p.click("#choose");
  await (await chooser).setFiles(file);
  await p.waitForSelector("#paper");
  await p.click('#targets button[title="Uploaded document"]');
  await p.fill("[type=text]", "Edited document");
  await p.click("form .primary");
  await p.click("#undo");
  await p.click("#redo");
  await p.waitForSelector('[title="Edited document"]');
  await p.click("#next");
  await p.waitForSelector('#page:text("2 / 2")');
  await p.click("#prev");
  await p.waitForSelector('#page:text("1 / 2")');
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
      document
        .querySelector("#drop")
        .dispatchEvent(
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
  assert.deepEqual(errors, []);
  console.log(
    "Passed: hosted under /ZainiPDF/, real file chooser, drag and drop, mobile upload, empty-file recovery, sample, text editing, undo/redo, navigation, PDF export.",
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
