// Generates the built-in approximation .cube LUT files and assets/luts/manifest.json.
// Licensed files that this script never overwrites:
//   - sony-slog3-to-rec709.cube: MIT, cgardev/cameraluts
//   - dji-hlg-to-rec709.cube: Apache-2.0, BBC R&D HLG LUT 8a
//   - panasonic-vlog-to-rec709.cube: official Panasonic LUT, hosted by cubelut.com (CC BY 4.0)
//   - canon-clog3-to-rec709.cube: CC BY 4.0, FestivalLUTs (@leo)
//   - fujifilm-flog2-to-rec709.cube: free for commercial work, Luttie (65-point)
//   - dji-dlog-to-rec709.cube: free for commercial work, Luttie (65-point)
//   - phone-natural-look.cube: CC0 1.0, DAEDAL (Natural Vivid, 33-point)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SIZE = 33;
const OUT_DIR = join(process.cwd(), "assets", "luts");

const CURVES = {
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

const licensed = [
  {
    id: "sony-slog3-to-rec709",
    title: "Sony S-Log3 / S-Gamut3.Cine to Rec.709 Standard",
    camera: "Sony FX3",
    logMode: "slog3",
    gamut: "rec709",
    kind: "log_conversion",
    file: "sony-slog3-to-rec709.cube",
    license: "MIT (cgardev/cameraluts); see assets/luts/licenses/cgardev-cameraluts-LICENSE.txt",
    source: "https://github.com/cgardev/cameraluts/blob/main/luts/sony/fx_series_a7v/Sony_FX_A7V_SLog3_SGamut3Cine_Standard.cube",
  },
  {
    id: "dji-hlg-to-rec709",
    title: "HLG (BT.2100) to Rec.709 — BBC LUT 8a",
    camera: "DJI drone / HLG",
    logMode: "hlg",
    gamut: "rec709",
    kind: "log_conversion",
    file: "dji-hlg-to-rec709.cube",
    license: "Apache-2.0 (BBC R&D bbc_hdr_television_production_luts, LUT 8a); see assets/luts/licenses/BBC-LUT-LICENSE.txt",
    source: "https://github.com/bbc/bbc_hdr_television_production_luts",
  },
  {
    id: "panasonic-vlog-to-rec709",
    title: "Panasonic V-Log / V-Gamut to Rec.709 (official Panasonic conversion)",
    camera: "Panasonic",
    logMode: "vlog",
    gamut: "rec709",
    kind: "log_conversion",
    file: "panasonic-vlog-to-rec709.cube",
    license: "Official Panasonic LUT VLog_to_V709_forV35_ver100, hosted by cubelut.com under CC BY 4.0; original file by Panasonic.",
    source: "https://cubelut.com/restore-luts/panasonic-vlog-rec709",
  },
  {
    id: "canon-clog3-to-rec709",
    title: "Canon C-Log3 / Cinema Gamut to Rec.709",
    camera: "Canon",
    logMode: "clog3",
    gamut: "rec709",
    kind: "log_conversion",
    file: "canon-clog3-to-rec709.cube",
    license: "CC BY 4.0 (FestivalLUTs, @leo); free for commercial use.",
    source: "https://festivalluts.com/lut/vvb2zvv/canon-c-log3-rec709",
  },
  {
    id: "fujifilm-flog2-to-rec709",
    title: "Fujifilm F-Log2 / F-Gamut to Rec.709",
    camera: "Fujifilm",
    logMode: "flog2",
    gamut: "rec709",
    kind: "log_conversion",
    file: "fujifilm-flog2-to-rec709.cube",
    license: "Free for commercial work (Luttie, 65-point).",
    source: "https://luttie.app/luts/fujifilm-flog2-to-rec709",
  },
  {
    id: "dji-dlog-to-rec709",
    title: "DJI D-Log / D-Gamut to Rec.709",
    camera: "DJI",
    logMode: "dlog",
    gamut: "rec709",
    kind: "log_conversion",
    file: "dji-dlog-to-rec709.cube",
    license: "Free for commercial work (Luttie, 65-point).",
    source: "https://luttie.app/luts/dji-dlog-to-rec709",
  },
  {
    id: "phone-natural-look",
    title: "Phone natural look (DAEDAL Natural Vivid, CC0)",
    camera: "Phone",
    logMode: "rec709",
    gamut: "rec709",
    kind: "look",
    file: "phone-natural-look.cube",
    license: "CC0 1.0 (DAEDAL, Natural Vivid). Free for any use, no credit required.",
    source: "https://daedal.art/resources/travel-and-documentary-pack/",
  },
];

const definitions = [];

mkdirSync(OUT_DIR, { recursive: true });
const entries = [];
for (const entry of licensed) {
  const path = join(OUT_DIR, entry.file);
  if (!existsSync(path)) {
    throw new Error(`Licensed LUT file is missing: ${entry.file}. Restore it from the source URL before regenerating the manifest.`);
  }
  const contents = readFileSync(path);
  entries.push({
    ...entry,
    sha256: createHash("sha256").update(contents).digest("hex"),
  });
}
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
    license: "Project-generated 33x33x33 approximation; no permissively licensed camera LUT was available for this conversion.",
  });
}
const manifest = {
  schemaVersion: 1,
  generatedBy: "scripts/generate-camera-luts.mjs",
  luts: entries,
};
writeFileSync(join(OUT_DIR, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${definitions.length} approximation LUT files, kept ${licensed.length} licensed LUT files, and wrote the manifest to ${OUT_DIR}`);
