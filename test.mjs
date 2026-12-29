import { chromium } from "playwright-core";
import { preview } from "vite";
import { PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  p.setDefaultTimeout(6000);
  p.on("console", (m) => console.log(m.text()));
  p.on("pageerror", console.error);
  p.on("dialog", (d) => {
    console.log(d.message());
    d.accept();
  });
  await p.goto(server.resolvedUrls.local[0]);
  await p.evaluate(() => document.fonts.ready);
  if (process.env.SHOT) await p.screenshot({ path: "../home.png" });
  await p.click("#sample");
  await p.click('#targets button[title="Project proposal"]');
  await p.fill("[type=text]", "Edited proposal");
  await p.click("form .primary");
  await p.click("#undo");
  await p.click("#redo");
  await p.waitForSelector('[title="Edited proposal"]');
  await p.click("[data-tool=highlight]");
  await p.mouse.move(320, 300);
  await p.mouse.down();
  await p.mouse.move(600, 330);
  await p.mouse.up();
  await p.click("#next");
  await p.waitForSelector('#page:text("2 / 2")');
  await p.click("#prev");
  await p.waitForSelector('#page:text("1 / 2")');
  const dl = p.waitForEvent("download");
  await p.click("#save");
  const buf = await readFile(await (await dl).path());
  assert.equal((await PDFDocument.load(buf)).getPageCount(), 2);
  const mobile = await browser.newPage({
    viewport: { width: 375, height: 760 },
  });
  await mobile.goto(server.resolvedUrls.local[0]);
  await mobile.setInputFiles("[type=file]", {
    name: "edited.pdf",
    mimeType: "application/pdf",
    buffer: buf,
  });
  await mobile.waitForSelector("#paper", { timeout: 7000 });
  assert(await mobile.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log("PDF round trip passed");
} finally {
  await browser.close();
  await server.close();
}
