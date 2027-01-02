// PDF.js font records describe the face used for the text run. Embedded
// subset fonts can use glyph codes that don't match Unicode, so prefer an
// equivalent installed family when drawing new text.
export const fontChoices = [
  {
    label: "Arial",
    family: '"Arial", "Helvetica", "Liberation Sans", sans-serif',
  },
  {
    label: "Times New Roman",
    family: '"Times New Roman", "Times", "Liberation Serif", serif',
  },
  {
    label: "Courier New",
    family: '"Courier New", "Courier", "Liberation Mono", monospace',
  },
  { label: "Calibri", family: '"Calibri", "Carlito", Arial, sans-serif' },
  { label: "Verdana", family: '"Verdana", Arial, sans-serif' },
];

function familyFor(name, fallback) {
  const base = name.replace(/^[A-Z]{6}\+/, "").replaceAll(",", "-");
  const normalized = base.toLowerCase().replace(/[^a-z]/g, "");
  const matched = [
    [/^(arial|helvetica|liberationsans|nimbussans)/, 0],
    [/^(times|liberationserif|nimbusroman)/, 1],
    [/^(courier|liberationmono|nimbusmono)/, 2],
    [/^(calibri|carlito)/, 3],
    [/^verdana/, 4],
  ].find(([pattern]) => pattern.test(normalized));
  if (matched) return fontChoices[matched[1]];
  const generic = /monospace/i.test(fallback)
    ? fontChoices[2]
    : /(^|,\s*)serif$/i.test(fallback)
      ? fontChoices[1]
      : fontChoices[0];
  const family = base
    .replace(
      /(?:[-_ ]?(?:ExtraBold|UltraBold|SemiBold|DemiBold|Bold|Black|Heavy|Medium|Regular|Roman|Light|Italic|Oblique|Condensed|PSMT|MT))+$/i,
      "",
    )
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .trim();
  if (!family || /^g_.*_f\d+/i.test(family)) return generic;
  return {
    label: family,
    family: JSON.stringify(family) + ", " + generic.family,
  };
}

export function detectTypography(font, textStyle) {
  const name = font?.name || "";
  const fallback = font?.fallbackName || textStyle?.fontFamily || "sans-serif";
  const { label, family } = familyFor(name, fallback);
  const cssWeight = Number(font?.cssFontInfo?.fontWeight);
  const weight =
    cssWeight >= 100 && cssWeight <= 900
      ? cssWeight
      : font?.black || /black|heavy/i.test(name)
        ? 900
        : /extra[-_ ]?bold|ultra[-_ ]?bold/i.test(name)
          ? 800
          : /semi[-_ ]?bold|demi[-_ ]?bold/i.test(name)
            ? 600
            : font?.bold || /bold/i.test(name)
              ? 700
              : /medium/i.test(name)
                ? 500
                : /light/i.test(name)
                  ? 300
                  : 400;
  return {
    family,
    familyLabel: label,
    weight,
    italic: Boolean(
      font?.italic ||
      /italic|oblique/i.test(name) ||
      Number(font?.cssFontInfo?.italicAngle),
    ),
    ascent: Math.min(1.35, Math.max(0.55, textStyle?.ascent || 0.9)),
    descent: Math.min(
      0.45,
      Math.max(0.08, Math.abs(textStyle?.descent || -0.23)),
    ),
  };
}

export function fontCSS(style, fontSize) {
  return `${style.italic ? "italic" : "normal"} ${style.weight || 400} ${fontSize}px ${style.family || fontChoices[0].family}`;
}

const toHex = (rgb) =>
  "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// PDF.js text items omit the fill colour. Infer ink and the local solid
// background from the already-rendered original text's pixels. This also
// works for coloured text drawn by a custom PDF colour space.
export function sampleAppearance(canvas, scale, line) {
  const fallback = { color: "#000000", background: "#ffffff" };
  const left = Math.max(0, Math.floor((line.x - 0.6) * scale));
  const right = Math.min(
    canvas.width,
    Math.ceil((line.x + line.w + 0.6) * scale),
  );
  const top = Math.max(
    0,
    Math.floor((line.y - line.font * line.ascent - 0.7) * scale),
  );
  const bottom = Math.min(
    canvas.height,
    Math.ceil((line.y + line.font * line.descent + 0.7) * scale),
  );
  const width = right - left,
    height = bottom - top;
  if (width < 2 || height < 2) return fallback;
  const pixels = canvas
    .getContext("2d")
    .getImageData(left, top, width, height).data;
  const rgbAt = (x, y) => {
    const i = (y * width + x) * 4;
    const opacity = pixels[i + 3] / 255;
    return [0, 1, 2].map((k) =>
      Math.round(255 + (pixels[i + k] - 255) * opacity),
    );
  };
  const histogram = new Map();
  const edges = new Map();
  function tally(map, rgb) {
    const key = ((rgb[0] >> 3) << 10) | ((rgb[1] >> 3) << 5) | (rgb[2] >> 3);
    let bucket = map.get(key);
    if (!bucket) map.set(key, (bucket = { count: 0, sum: [0, 0, 0] }));
    bucket.count++;
    rgb.forEach((v, i) => (bucket.sum[i] += v));
  }
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 100000)));
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const rgb = rgbAt(x, y);
      tally(histogram, rgb);
      if (y === 0 || y >= height - step || x === 0 || x >= width - step)
        tally(edges, rgb);
    }
  }
  const average = ({ sum, count }) => sum.map((x) => x / count);
  const bg = average(
    [...edges.values()].sort((a, b) => b.count - a.count)[0] ||
      [...histogram.values()].sort((a, b) => b.count - a.count)[0],
  );
  const minCount = Math.max(2, ((width * height) / (step * step)) * 0.001);
  const colors = [...histogram.values()]
    .filter((b) => b.count >= minCount)
    .map((b) => ({ rgb: average(b), count: b.count }));
  // Solid ink pixels are generally the high-contrast end of the antialias ramp.
  const ink = colors
    .filter((c) => distance(c.rgb, bg) > 14)
    .sort((a, b) => distance(b.rgb, bg) - distance(a.rgb, bg))[0]?.rgb;
  if (!ink) return { ...fallback, background: toHex(bg) };
  return { color: toHex(ink), background: toHex(bg) };
}
