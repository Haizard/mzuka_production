// Generates the small built-in .cube LUT files and assets/luts/manifest.json.
// These are compact approximations for the built-in camera profiles. A studio
// can replace a LUT file and update the manifest sha256.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SIZE = 9;
const OUT_DIR = join(process.cwd(), "assets", "luts");

const CURVES = {
  slog3: [[0, 0], [0.1, 0.02], [0.2, 0.1], [0.3, 0.22], [0.4, 0.37], [0.5, 0.52], [0.6, 0.65], [0.7, 0.77], [0.8, 0.87], [0.9, 0.95], [1, 1]],
  hlg: [[0, 0], [0.1, 0.05], [0.2, 0.13], [0.3, 0.24], [0.4, 0.36], [0.5, 0.48], [0.6, 0.6], [0.7, 0.71], [0.8, 0.82], [0.9, 0.92], [1, 1]],
  vlog: [[0, 0.02], [0.1, 0.05], [0.2, 0.12], [0.3, 0.24], [0.4, 0.38], [0.5, 0.53], [0.6, 0.66], [0.7, 0.77], [0.8, 0.87], [0.9, 0.95], [1, 1]],
  clog3: [[0, 0], [0.1, 0.03], [0.2, 0.11], [0.3, 0.23], [0.4, 0.37], [0.5, 0.52], [0.6, 0.65], [0.7, 0.77], [0.8, 0.87], [0.9, 0.95], [1, 1]],
  flog2: [[0, 0], [0.1, 0.02], [0.2, 0.1], [0.3, 0.21], [0.4, 0.36], [0.5, 0.52], [0.6, 0.66], [0.7, 0.78], [0.8, 0.88], [0.9, 0.95], [1, 1]],
  dlog: [[0, 0], [0.1, 0.03], [0.2, 0.11], [0.3, 0.24], [0.4, 0.38], [0.5, 0.53], [0.6, 0.66], [0.7, 0.78], [0.8, 0.87], [0.9, 0.95], [1, 1]],
};

function sampleCurve(points, x) {
  for (let index = 1; index < points.length; index += 1) {
    const [x0, y0] = points[index - 1];
    const [x1, y1] = points[index];
    if (x <= x1) {
      const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
      return y0 + (y1 - y0) * t;
    }
  }
  return 1;
}

const clamp = (value) => Math.max(0, Math.min(1, value));

function buildCube({ title, transform }) {
  const lines = [
    `TITLE "${title}"`,
    `LUT_3D_SIZE ${SIZE}`,
    "DOMAIN_MIN 0.0 0.0 0.0",
    "DOMAIN_MAX 1.0 1.0 1.0",
  ];
  const step = 1 / (SIZE - 1);
  for (let b = 0; b < SIZE; b += 1) {
    for (let g = 0; g < SIZE; g += 1) {
      for (let r = 0; r < SIZE; r += 1) {
        const out = transform(r * step, g * step, b * step);
        lines.push(`${clamp(out[0]).toFixed(6)} ${clamp(out[1]).toFixed(6)} ${clamp(out[2]).toFixed(6)}`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

const logTransform = (points) => (r, g, b) => [
  sampleCurve(points, r),
  sampleCurve(points, g),
  sampleCurve(points, b),
];

const naturalLook = (r, g, b) => {
  const curve = (v) => sampleCurve([[0, 0], [0.25, 0.235], [0.75, 0.765], [1, 1]], v);
  return [curve(r), curve(g), curve(b)];
};

const definitions = [
  { id: "sony-slog3-to-rec709", title: "Sony S-Log3 to Rec.709 (built-in approximation)", camera: "Sony FX3", logMode: "slog3", gamut: "rec709", kind: "log_conversion", file: "sony-slog3-to-rec709.cube", transform: logTransform(CURVES.slog3) },
  { id: "dji-hlg-to-rec709", title: "DJI HLG to Rec.709 (built-in approximation)", camera: "DJI drone", logMode: "hlg", gamut: "rec709", kind: "log_conversion", file: "dji-hlg-to-rec709.cube", transform: logTransform(CURVES.hlg) },
  { id: "panasonic-vlog-to-rec709", title: "Panasonic V-Log to Rec.709 (built-in approximation)", camera: "Panasonic", logMode: "vlog", gamut: "rec709", kind: "log_conversion", file: "panasonic-vlog-to-rec709.cube", transform: logTransform(CURVES.vlog) },
  { id: "canon-clog3-to-rec709", title: "Canon C-Log3 to Rec.709 (built-in approximation)", camera: "Canon", logMode: "clog3", gamut: "rec709", kind: "log_conversion", file: "canon-clog3-to-rec709.cube", transform: logTransform(CURVES.clog3) },
  { id: "fujifilm-flog2-to-rec709", title: "Fujifilm F-Log2 to Rec.709 (built-in approximation)", camera: "Fujifilm", logMode: "flog2", gamut: "rec709", kind: "log_conversion", file: "fujifilm-flog2-to-rec709.cube", transform: logTransform(CURVES.flog2) },
  { id: "dji-dlog-to-rec709", title: "DJI D-Log to Rec.709 (built-in approximation)", camera: "DJI", logMode: "dlog", gamut: "rec709", kind: "log_conversion", file: "dji-dlog-to-rec709.cube", transform: logTransform(CURVES.dlog) },
  { id: "phone-natural-look", title: "Phone natural contrast look (built-in approximation)", camera: "Phone", logMode: "rec709", gamut: "rec709", kind: "look", file: "phone-natural-look.cube", transform: naturalLook },
];

mkdirSync(OUT_DIR, { recursive: true });
const entries = [];
for (const definition of definitions) {
  const contents = buildCube(definition);
  const path = join(OUT_DIR, definition.file);
  writeFileSync(path, contents);
  entries.push({
    id: definition.id,
    title: definition.title,
    camera: definition.camera,
    logMode: definition.logMode,
    gamut: definition.gamut,
    kind: definition.kind,
    file: definition.file,
    sha256: createHash("sha256").update(contents).digest("hex"),
    license: "Project-generated approximation; replace with a licensed LUT for production colour accuracy.",
  });
}
const manifest = {
  schemaVersion: 1,
  generatedBy: "scripts/generate-camera-luts.mjs",
  luts: entries,
};
writeFileSync(join(OUT_DIR, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${entries.length} LUT files and manifest to ${OUT_DIR}`);
