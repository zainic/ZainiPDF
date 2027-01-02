import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/oxanium";
import {
  createIcons,
  CircleHelp,
  Moon,
  Sun,
  Upload,
  FileText,
  ArrowRight,
  LockKeyhole,
  Download,
  TextCursorInput,
  Type,
  Highlighter,
  Pencil,
  Signature,
  Eraser,
  Undo2,
  Redo2,
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Share2,
  RefreshCw,
  Hand,
} from "lucide";
import { initPwa } from "./pwa.js";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import {
  detectTypography,
  fontCSS,
  fontChoices,
  sampleAppearance,
} from "./typography.js";

const $ = (s) => document.querySelector(s);
const icons = {
  CircleHelp,
  Moon,
  Sun,
  Upload,
  FileText,
  ArrowRight,
  LockKeyhole,
  Download,
  TextCursorInput,
  Type,
  Highlighter,
  Pencil,
  Signature,
  Eraser,
  Undo2,
  Redo2,
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Share2,
  RefreshCw,
  Hand,
};
function theme(dark) {
  document.body.classList.toggle("dark", dark);
  $("#theme").innerHTML = dark
    ? '<i data-lucide="sun"></i>'
    : '<i data-lucide="moon"></i>';
  $("#theme").setAttribute(
    "aria-label",
    dark ? "Switch to light theme" : "Switch to dark theme",
  );
  $("#theme").title = dark ? "Switch to light theme" : "Switch to dark theme";
  document.querySelector('meta[name="theme-color"]').content = dark
    ? "#090b11"
    : "#ecf0ec";
  createIcons({ icons });
}
// Private browsing and embedded browsers may deny storage access.
try {
  theme(localStorage.getItem("zaini-cyberpunk-theme") !== "light");
} catch {
  theme(true);
}
$("#theme").onclick = () => {
  const dark = !document.body.classList.contains("dark");
  theme(dark);
  try {
    localStorage.setItem("zaini-cyberpunk-theme", dark ? "dark" : "light");
  } catch {
    // Theme still works if this browser does not allow local storage.
  }
};
$("#help").onclick = () => $("#info").showModal();
$("#info button").onclick = () => $("#info").close();
let pdf,
  bytes,
  lib,
  reader,
  page = 1,
  zoom = 1,
  autoFit = true,
  tool = "edit",
  actions = [],
  future = [],
  base,
  lines = [],
  stroke,
  busy = false;
const paper = $("#paper"),
  canvas = $("canvas"),
  targets = $("#targets"),
  ink = $("[type=color]"),
  entry = $("#entry"),
  field = $("[type=text]"),
  size = $("[type=number]"),
  familySelect = $("#text-family"),
  boldButton = $("#text-bold"),
  italicButton = $("#text-italic"),
  textColor = $("#text-color");
const out = $("output");
function setStatus(message, error = false) {
  out.textContent = message;
  out.hidden = !message;
  out.classList.toggle("error", error);
}
function errorMessage(err) {
  const message = String(err?.message || err);
  if (err?.name === "PasswordException")
    return "This PDF is password-protected. Save an unlocked copy and try again.";
  if (
    err?.name === "InvalidPDFException" ||
    /invalid pdf|empty pdf/i.test(message)
  )
    return "This file could not be read as a PDF. Try opening it in another PDF viewer first.";
  if (/fetch|import|module|worker|network/i.test(message))
    return "The PDF editor could not load. Check your connection and refresh the website.";
  return "Could not process the PDF. " + message;
}
async function run(task, message = "Working…") {
  if (busy) return;
  busy = true;
  setStatus(message);
  $("main").inert = $("#editor").inert = true;
  $("#save").disabled = true;
  try {
    await task();
    setStatus("");
  } catch (err) {
    console.error(err);
    setStatus(errorMessage(err), true);
  } finally {
    $("main").inert = $("#editor").inert = false;
    $("#save").disabled = false;
    busy = false;
  }
}
async function sample() {
  const doc = await lib.PDFDocument.create();
  for (const title of ["Project proposal", "Next steps"]) {
    const p = doc.addPage([612, 792]);
    const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
    const write = (text, y, size, color = lib.rgb(0.12, 0.11, 0.22), font) =>
      p.drawText(text, { x: 58, y, size, color, font });
    write("STUDIO   /   NORTH", 720, 15, lib.rgb(0.4, 0.22, 0.9));
    write(title, 630, 38, lib.rgb(0.12, 0.11, 0.22), bold);
    write("Prepared for ZainiPDF", 586, 19);
    write("Our goal is to make everyday documents easy to edit.", 504, 16);
    write("Select this line to replace it with your own words.", 476, 16);
    write("Highlight a sentence or add your signature below.", 448, 16);
    write("Approved by", 300, 15);
    p.drawLine({
      start: { x: 58, y: 215 },
      end: { x: 310, y: 215 },
      thickness: 1,
    });
  }
  return doc.save();
}
const pdfAssets = new URL("./pdfjs/", document.baseURI);
function openFile(file) {
  if (busy) return;
  if (file && !(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) {
    setStatus("Choose a PDF file (.pdf).", true);
    return;
  }
  if (file && !file.size) {
    setStatus("This PDF is empty. Choose another file.", true);
    return;
  }
  run(
    async () => {
      [reader, lib] = await Promise.all([
        import("pdfjs-dist/legacy/build/pdf.mjs"),
        import("pdf-lib"),
      ]);
      reader.GlobalWorkerOptions.workerSrc = worker;
      bytes = file ? new Uint8Array(await file.arrayBuffer()) : await sample();
      pdf = await reader.getDocument({
        data: bytes.slice(),
        isEvalSupported: false,
        cMapUrl: new URL("cmaps/", pdfAssets).href,
        cMapPacked: true,
        standardFontDataUrl: new URL("standard_fonts/", pdfAssets).href,
        wasmUrl: new URL("wasm/", pdfAssets).href,
        iccUrl: new URL("iccs/", pdfAssets).href,
      }).promise;
      await load(1);
      $("#filename").textContent = file?.name || "Sample.pdf";
      $("main").hidden = true;
      $("#editor").hidden = $("#save").hidden = false;
      fit();
    },
    file ? "Opening " + file.name + "…" : "Opening sample PDF…",
  );
}
$("#sample").onclick = () => openFile();
const picker = $("[type=file]");
$("#choose").onclick = () => picker.click();
picker.onchange = () => {
  const file = picker.files[0];
  picker.value = "";
  if (file) openFile(file);
};
const drop = $("#drop");
document.ondragover = (e) => {
  e.preventDefault();
  drop.classList.add("over");
};
document.ondragleave = () => drop.classList.remove("over");
document.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  if (!$("main").hidden && e.dataTransfer.files.length)
    openFile(e.dataTransfer.files[0]);
};
$("#home").onclick = () => {
  if (busy) return;
  if (
    !actions.length ||
    confirm("Leave the editor and discard your changes?")
  ) {
    actions = [];
    location.reload();
  }
};
window.onbeforeunload = (e) => {
  if (actions.length) {
    e.preventDefault();
    e.returnValue = true;
  }
};

async function render(n) {
  const p = await pdf.getPage(n);
  const v = p.getViewport({ scale: 1 });
  const scale = Math.min(2.5, 4000 / Math.max(v.width, v.height));
  const c = document.createElement("canvas");
  c.width = Math.ceil(v.width * scale);
  c.height = Math.ceil(v.height * scale);
  await p.render({
    canvasContext: c.getContext("2d"),
    viewport: p.getViewport({ scale }),
  }).promise;
  return { p, v, c, scale };
}
async function load(n) {
  const result = await render(n);
  const { p, v, c } = result;
  let text;
  try {
    text = await p.getTextContent();
  } catch (err) {
    console.warn(
      "Text extraction unavailable; visual editing remains available.",
      err,
    );
    text = { items: [] };
  }
  lines = [];
  for (const item of text.items) {
    if (!item.str?.trim()) continue;
    const [a, b, , , x, y] = reader.Util.transform(v.transform, item.transform);
    if (a <= 0 || Math.abs(b) > 0.01) continue;
    const font = Math.hypot(a, b);
    const face = p.commonObjs.has(item.fontName)
      ? p.commonObjs.get(item.fontName)
      : null;
    const typography = detectTypography(face, text.styles?.[item.fontName]);
    const fontHeight =
      Math.hypot(
        reader.Util.transform(v.transform, item.transform)[2],
        reader.Util.transform(v.transform, item.transform)[3],
      ) || font;
    lines.push({
      id: "line-" + lines.length,
      x,
      y,
      w: item.width,
      font: fontHeight,
      text: item.str,
      ...typography,
    });
  }
  base = result;
  page = n;
  canvas.width = c.width;
  canvas.height = c.height;
  $("#page").textContent = n + " / " + pdf.numPages;
  $("#prev").disabled = n === 1;
  $("#next").disabled = n === pdf.numPages;
  $("#view").scrollTop = 0;
  resize();
  refresh();
}
function resize() {
  paper.style.width = base.v.width * zoom + "px";
  $("#zoom").textContent = Math.round(zoom * 100) + "%";
}
function fit() {
  autoFit = true;
  zoom = Math.min(820, $("#view").clientWidth - 30) / base.v.width;
  resize();
}
$("#zoom").onclick = fit;
window.addEventListener("resize", () => {
  if (autoFit && base && !$("#editor").hidden && !busy) fit();
});
$("#minus").onclick = () => {
  autoFit = false;
  zoom = Math.max(0.15, zoom / 1.2);
  resize();
};
$("#plus").onclick = () => {
  autoFit = false;
  zoom = Math.min(6, zoom * 1.2);
  resize();
};
$("#prev").onclick = () => run(() => load(page - 1));
$("#next").onclick = () => run(() => load(page + 1));
const hints = {
  pan: "Swipe to move around the page. Use + and − to zoom.",
  edit: "Click a line to replace its text.",
  text: "Click anywhere to add text.",
  highlight: "Drag across text to highlight it.",
  draw: "Drag to draw on the page.",
  sign: "Draw your signature with your mouse or finger.",
  cover: "Drag to cover an area in white.",
};
for (const b of document.querySelectorAll("[data-tool]"))
  b.onclick = () => {
    tool = b.dataset.tool;
    refresh();
  };
function refresh() {
  $("#undo").disabled = !actions.length;
  $("#redo").disabled = !future.length;
  for (const b of document.querySelectorAll("[data-tool]")) {
    b.classList.toggle("active", tool === b.dataset.tool);
    b.setAttribute("aria-pressed", String(tool === b.dataset.tool));
  }
  $("#hint").textContent =
    tool === "edit" && !lines.length
      ? "No horizontal text detected. Use Whiteout and Add text."
      : hints[tool];
  ink.hidden = ["cover", "highlight", "pan"].includes(tool);
  targets.replaceChildren();
  if (tool === "edit") {
    const current = new Map(lines.map((l) => [l.id, l]));
    for (const a of actions)
      if (a.page === page && a.text) current.set(a.id, a);
    for (const [key, l] of current) {
      const b = document.createElement("button");
      b.title = l.text;
      b.setAttribute("aria-label", "Edit text: " + l.text);
      b.dataset.weight = l.weight || 400;
      b.dataset.italic = !!l.italic;
      const { width, height } = base.v;
      Object.assign(b.style, {
        left: (l.x / width) * 100 + "%",
        top: ((l.y - l.font * (l.ascent || 0.9)) / height) * 100 + "%",
        width: (l.w / width) * 100 + "%",
        height:
          ((l.font * ((l.ascent || 0.9) + (l.descent || 0.23))) / height) *
            100 +
          "%",
      });
      b.onclick = () => input(l, key);
      targets.append(b);
    }
  }
  paint();
}
function add(a) {
  actions.push(a);
  future = [];
  refresh();
}
$("#undo").onclick = () => {
  future.push(actions.pop());
  refresh();
};
$("#redo").onclick = () => {
  actions.push(future.pop());
  refresh();
};
let nextTextId = 0;
function input(l, key) {
  $("#entry h2").textContent = key ? "Edit text" : "Add text";
  field.value = l.text || "";
  size.value = Math.round((l.font || 18) * 100) / 100;
  const appearance = l.color
    ? l
    : key
      ? sampleAppearance(base.c, base.scale, l)
      : { color: ink.value, background: "#ffffff" };
  const originalStyle = l.family
    ? { family: l.family, label: l.familyLabel }
    : fontChoices[0];
  const choices = [
    originalStyle,
    ...fontChoices.filter((choice) => choice.family !== originalStyle.family),
  ];
  familySelect.replaceChildren(
    ...choices.map(
      (choice, i) =>
        new Option(
          choice.label + (i === 0 && key ? " (original)" : ""),
          String(i),
        ),
    ),
  );
  familySelect.value = "0";
  boldButton.setAttribute("aria-pressed", String((l.weight || 400) >= 600));
  italicButton.setAttribute("aria-pressed", String(!!l.italic));
  textColor.value = appearance.color;
  const pressed = (button) => button.getAttribute("aria-pressed") === "true";
  function selectedStyle() {
    const choice = choices[Number(familySelect.value)] || choices[0];
    const bold = pressed(boldButton);
    const originalBold = (l.weight || 400) >= 600;
    return {
      family: choice.family,
      familyLabel: choice.label,
      weight: bold === originalBold ? l.weight || 400 : bold ? 700 : 400,
      italic: pressed(italicButton),
      color: textColor.value,
      background: appearance.background,
      ascent: l.ascent || 0.9,
      descent: l.descent || 0.23,
    };
  }
  function previewStyle() {
    const style = selectedStyle();
    field.style.fontFamily = style.family;
    field.style.fontWeight = String(style.weight);
    field.style.fontStyle = style.italic ? "italic" : "normal";
    field.style.color = style.color;
    field.style.background = style.background;
  }
  for (const button of [boldButton, italicButton]) {
    button.onclick = () => {
      button.setAttribute("aria-pressed", String(!pressed(button)));
      previewStyle();
    };
  }
  familySelect.onchange = textColor.oninput = previewStyle;
  previewStyle();
  entry.showModal();
  field.select();
  $("#entry form").onsubmit = (e) => {
    e.preventDefault();
    const font = +size.value,
      ctx = canvas.getContext("2d"),
      style = selectedStyle();
    // Match the original text's horizontal metrics where possible, since a
    // substitute font may otherwise make dense invoice and report text wider.
    ctx.save();
    const unchangedFace =
      style.family === l.family &&
      style.weight === l.weight &&
      style.italic === l.italic;
    let widthFactor = 1;
    if (key && unchangedFace) {
      ctx.font = fontCSS(l, l.font);
      const naturalWidth = ctx.measureText(l.text).width;
      widthFactor =
        l.widthFactor ||
        (naturalWidth > 0 ? Math.min(2, Math.max(0.5, l.w / naturalWidth)) : 1);
    }
    ctx.font = fontCSS(style, font);
    const w = ctx.measureText(field.value).width * widthFactor;
    ctx.restore();
    add({
      id: key || "added-" + nextTextId++,
      page,
      tool,
      x: l.x,
      y: l.y,
      font,
      text: field.value,
      w,
      widthFactor,
      ...style,
      prev: key
        ? {
            x: l.x,
            y: l.y,
            font: l.font,
            w: l.w,
            ascent: l.ascent,
            descent: l.descent,
            background: appearance.background,
          }
        : null,
    });
    entry.close();
  };
}
$("#entry-cancel").onclick = () => entry.close();
function point(e) {
  const r = paper.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) * base.v.width) / r.width,
    y: ((e.clientY - r.top) * base.v.height) / r.height,
  };
}
let textTap = null;
paper.onpointerdown = (e) => {
  if (
    tool === "edit" ||
    tool === "pan" ||
    e.button !== 0 ||
    stroke ||
    !e.isPrimary
  )
    return;
  const pos = point(e);
  if (tool === "text") {
    textTap = { id: e.pointerId, x: e.clientX, y: e.clientY, pos };
    return;
  }
  paper.setPointerCapture(e.pointerId);
  stroke = { page, tool, color: ink.value, points: [pos], id: e.pointerId };
};
paper.onpointermove = (e) => {
  if (stroke?.id !== e.pointerId) return;
  stroke.points.push(point(e));
  paint();
};
paper.onpointerup = (e) => {
  if (textTap?.id === e.pointerId) {
    const tap = textTap;
    textTap = null;
    if (
      tool === "text" &&
      Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10
    )
      input(tap.pos);
    return;
  }
  if (stroke?.id !== e.pointerId) return;
  const a = stroke;
  stroke = null;
  a.points.push(point(e));
  add(a);
};
paper.onpointercancel = () => {
  textTap = null;
  if (stroke) {
    stroke = null;
    paint();
  }
};
function draw(ctx, a) {
  ctx.save();
  if (a.text) {
    const l = a.prev;
    if (l) {
      ctx.fillStyle = l.background || "#ffffff";
      ctx.fillRect(
        l.x - 0.6,
        l.y - l.font * (l.ascent || 0.9) - 0.6,
        l.w + 1.2,
        l.font * ((l.ascent || 0.9) + (l.descent || 0.23)) + 1.2,
      );
    }
    ctx.font = fontCSS(a, a.font);
    ctx.fillStyle = a.color;
    ctx.translate(a.x, a.y);
    ctx.scale(a.widthFactor || 1, 1);
    ctx.fillText(a.text, 0, 0);
  } else {
    const start = a.points[0],
      end = a.points.at(-1);
    if (["cover", "highlight"].includes(a.tool)) {
      ctx.fillStyle = a.tool === "cover" ? "white" : "#ffe83288";
      if (a.tool === "highlight") ctx.globalCompositeOperation = "multiply";
      ctx.fillRect(start.x, start.y, end.x - start.x, end.y - start.y);
    } else {
      ctx.lineWidth = a.tool === "sign" ? 1.6 : 2.6;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.strokeStyle = a.color;
      ctx.beginPath();
      for (const p of a.points) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}
function paint() {
  const ctx = canvas.getContext("2d");
  ctx.resetTransform();
  ctx.drawImage(base.c, 0, 0);
  ctx.scale(base.scale, base.scale);
  for (const a of actions) if (a.page === page) draw(ctx, a);
  if (stroke) draw(ctx, stroke);
}
let preparedFile = null;
function downloadFile(file) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
const exportInfo = $("#export-info");
$("#export-download").onclick = () => {
  if (preparedFile) downloadFile(preparedFile);
};
$("#export-share").onclick = async () => {
  if (!preparedFile) return;
  try {
    await navigator.share({ files: [preparedFile], title: preparedFile.name });
  } catch (error) {
    if (error.name !== "AbortError") {
      $("#export-error").textContent = "Sharing failed. Use Save PDF instead.";
      $("#export-error").hidden = false;
    }
  }
};
$("#export-close").onclick = () => exportInfo.close();
exportInfo.addEventListener("close", () => {
  preparedFile = null;
});
$("#save").onclick = () =>
  run(async () => {
    const doc = await lib.PDFDocument.load(bytes);
    for (const n of new Set(actions.map((a) => a.page))) {
      const { v, c, scale } = await render(n);
      const ctx = c.getContext("2d");
      ctx.scale(scale, scale);
      for (const a of actions) if (a.page === n) draw(ctx, a);
      const png = await new Promise((resolve) =>
        c.toBlob(resolve, "image/png"),
      );
      if (!png) throw new Error("Could not create the edited page image.");
      const img = await doc.embedPng(await png.arrayBuffer());
      doc.removePage(n - 1);
      doc
        .insertPage(n - 1, [v.width, v.height])
        .drawImage(img, { x: 0, y: 0, width: v.width, height: v.height });
    }
    const file = new File(
      [await doc.save()],
      $("#filename").textContent.replace(/\.pdf$/i, "") + "-edited.pdf",
      { type: "application/pdf" },
    );
    if (
      matchMedia("(max-width: 850px)").matches ||
      document.body.classList.contains("installed-app")
    ) {
      preparedFile = file;
      $("#export-name").textContent = file.name;
      $("#export-error").hidden = true;
      let shareable = false;
      try {
        shareable = !!navigator.canShare?.({ files: [file] });
      } catch {}
      $("#export-share").hidden = !shareable;
      exportInfo.showModal();
    } else {
      downloadFile(file);
    }
  }, "Preparing your PDF…");

$("#choose").disabled = $("#sample").disabled = false;
$("#startup").hidden = true;
initPwa();
