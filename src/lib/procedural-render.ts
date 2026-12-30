import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { z } from "zod";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { ffmpegExecutable } from "@/lib/ffmpeg-runtime";
import { spawn } from "node:child_process";

export {
  calculateFrameRanges,
  orderCompletedProceduralSegments,
} from "@/lib/procedural-ranges";

const require = createRequire(import.meta.url);
const MAX_PROCEDURAL_FRAME_EVALUATION_MS = 15_000;
const SCENE_READY_TIMEOUT_MS = 45_000;
const CHROMIUM_LAUNCH_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
];
const FORBIDDEN_SCENE_IDENTIFIERS = new Set([
  "globalThis", "window", "self", "top", "parent", "frames", "document", "navigator",
  "location", "process", "require", "module", "exports", "Deno", "Bun", "global",
  "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Worker", "SharedWorker",
  "ServiceWorker", "importScripts", "localStorage", "sessionStorage", "indexedDB",
  "caches", "eval", "Function", "AsyncFunction", "GeneratorFunction", "WebAssembly",
  "SharedArrayBuffer", "Atomics", "setTimeout", "setInterval", "setImmediate",
  "requestAnimationFrame", "queueMicrotask", "crypto", "performance", "Date",
  "Object", "Reflect", "console", "alert", "open", "close", "postMessage",
]);
const ALLOWED_BUILTIN_CONSTRUCTORS = new Set([
  "Array", "Object", "Map", "Set", "WeakMap", "WeakSet",
  "Float32Array", "Float64Array", "Int8Array", "Int16Array", "Int32Array",
  "Uint8Array", "Uint8ClampedArray", "Uint16Array", "Uint32Array",
  "ArrayBuffer", "DataView", "RegExp",
]);
const FORBIDDEN_SCENE_PROPERTIES = new Set([
  "constructor", "prototype", "__proto__", "__defineGetter__", "__defineSetter__",
  "__lookupGetter__", "__lookupSetter__",
]);

export async function validateProceduralSceneSource(source: string) {
  if (!source.trim()) return { valid: false as const, errors: ["Scene source is empty."] };
  if (Buffer.byteLength(source, "utf8") > 128 * 1024) {
    return { valid: false as const, errors: ["Scene source exceeds the 128 KiB limit."] };
  }

  const ts = await import("typescript");
  const file = ts.createSourceFile("scene.js", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  const diagnostics = ts.transpileModule(source, {
    fileName: "scene.js",
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    reportDiagnostics: true,
  }).diagnostics ?? [];
  const errors = diagnostics
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, " "));

  const locallyDeclared = new Set<string>();
  const collectBindingNames = (name: import("typescript").BindingName) => {
    if (ts.isIdentifier(name)) locallyDeclared.add(name.text);
    else for (const element of name.elements) {
      if (!ts.isOmittedExpression(element)) collectBindingNames(element.name);
    }
  };
  const collectDeclarations = (node: import("typescript").Node) => {
    if (ts.isVariableDeclaration(node) || ts.isParameter(node)) collectBindingNames(node.name);
    else if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node)) && node.name) {
      locallyDeclared.add(node.name.text);
    } else if (ts.isCatchClause(node) && node.variableDeclaration) collectBindingNames(node.variableDeclaration.name);
    if (ts.isBindingElement(node)) collectBindingNames(node.name);
    ts.forEachChild(node, collectDeclarations);
  };
  collectDeclarations(file);

  const isNonReferenceIdentifier = (node: import("typescript").Identifier) => {
    const parent = node.parent;
    if (!parent) return false;
    if (ts.isPropertyAccessExpression(parent) && parent.name === node) return true;
    if (ts.isPropertyAssignment(parent) && parent.name === node) return true;
    if (ts.isMethodDeclaration(parent) && parent.name === node) return true;
    if (ts.isVariableDeclaration(parent) && parent.name === node) return true;
    if (ts.isParameter(parent) && parent.name === node) return true;
    if (ts.isBindingElement(parent)) return true;
    if ((ts.isFunctionDeclaration(parent) || ts.isFunctionExpression(parent) || ts.isClassDeclaration(parent)) && parent.name === node) return true;
    if (ts.isLabeledStatement(parent) && parent.label === node) return true;
    if ((ts.isBreakStatement(parent) || ts.isContinueStatement(parent)) && parent.label === node) return true;
    return false;
  };
  const [entry] = file.statements;
  const hasExport = entry && ts.canHaveModifiers(entry)
    && ts.getModifiers(entry)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
  if (
    file.statements.length !== 1
    || !entry
    || !ts.isFunctionDeclaration(entry)
    || !hasExport
    || entry.name?.text !== "createProceduralScene"
    || !entry.body
    || entry.parameters.length !== 1
    || !ts.isObjectBindingPattern(entry.parameters[0]!.name)
  ) {
    errors.push("Scene source must export only createProceduralScene({ THREE, canvas, width, height, fps, seed }).");
  }

  try {
    const options: import("typescript").CompilerOptions = {
      allowJs: true,
      checkJs: true,
      noEmit: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      lib: ["lib.es2022.d.ts"],
      types: [],
      skipLibCheck: true,
    };
    const host = ts.createCompilerHost(options);
    const baseGetSourceFile = host.getSourceFile.bind(host);
    const baseFileExists = host.fileExists.bind(host);
    const baseReadFile = host.readFile.bind(host);
    host.getSourceFile = (fileName, languageVersion) => (
      fileName === "scene.js"
        ? ts.createSourceFile(fileName, source, languageVersion, true, ts.ScriptKind.JS)
        : baseGetSourceFile(fileName, languageVersion)
    );
    host.fileExists = (fileName) => fileName === "scene.js" || baseFileExists(fileName);
    host.readFile = (fileName) => (fileName === "scene.js" ? source : baseReadFile(fileName));
    const program = ts.createProgram(["scene.js"], options, host);
    for (const diagnostic of program.getSemanticDiagnostics()) {
      if (diagnostic.category !== ts.DiagnosticCategory.Error) continue;
      if (diagnostic.code !== 2304 && diagnostic.code !== 2552) continue;
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, " ");
      errors.push(`Scene source references an undefined name: ${message}`);
    }
  } catch {
    // Semantic checking is best effort; other checks still run.
  }

  const visit = (node: import("typescript").Node) => {
    if (
      ts.isImportDeclaration(node)
      || ts.isImportEqualsDeclaration(node)
      || ts.isExportDeclaration(node)
      || ts.isWithStatement(node)
    ) {
      errors.push("Imports, re-exports, and with statements are not allowed.");
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      errors.push("Dynamic imports are not allowed.");
    }
    if (
      ts.isIdentifier(node)
      && FORBIDDEN_SCENE_IDENTIFIERS.has(node.text)
      && !locallyDeclared.has(node.text)
      && !isNonReferenceIdentifier(node)
    ) {
      errors.push(`Scene source uses a restricted global: ${node.text}.`);
    }
    if (ts.isPropertyAccessExpression(node)) {
      if (FORBIDDEN_SCENE_PROPERTIES.has(node.name.text)) {
        errors.push(`Scene source uses a restricted property: ${node.name.text}.`);
      }
      if (ts.isIdentifier(node.expression) && node.expression.text === "Math" && node.name.text === "random") {
        errors.push("Use the provided deterministic seed instead of Math.random().");
      }
    }
    if (
      ts.isElementAccessExpression(node)
      && node.argumentExpression
      && ts.isStringLiteralLike(node.argumentExpression)
      && FORBIDDEN_SCENE_PROPERTIES.has(node.argumentExpression.text)
    ) {
      errors.push(`Scene source uses a restricted property: ${node.argumentExpression.text}.`);
    }
    if (ts.isNewExpression(node)) {
      let expression = node.expression;
      while (ts.isPropertyAccessExpression(expression)) expression = expression.expression;
      if (ts.isIdentifier(expression)) {
        const name = expression.text;
        const allowed = name === "THREE"
          || ALLOWED_BUILTIN_CONSTRUCTORS.has(name)
          || (locallyDeclared.has(name) && !FORBIDDEN_SCENE_IDENTIFIERS.has(name));
        if (!allowed) {
          errors.push("Constructors may only be created from the supplied Three.js runtime.");
        }
      } else {
        errors.push("Constructors may only be created from the supplied Three.js runtime.");
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);

  return errors.length > 0
    ? { valid: false as const, errors: [...new Set(errors)].slice(0, 20) }
    : { valid: true as const, errors: [] as string[] };
}

export const ProceduralPilotManifestSchema = z.object({
  schemaVersion: z.literal("1"),
  runtimeVersion: z.literal("1"),
  sceneId: z.string().min(1).max(160),
  title: z.string().min(1).max(160),
  fps: z.literal(24),
  durationFrames: z.number().int().min(24).max(1440),
  resolution: z.object({ width: z.number().int().min(320).max(3840), height: z.number().int().min(320).max(2160) }),
  entry: z.literal("scene.js"),
  deterministicSeed: z.number().int().min(0).max(2147483647),
  assets: z.array(z.object({ name: z.string(), kind: z.string(), provenance: z.string() })).max(50),
});

export type ProceduralPilotManifest = z.infer<typeof ProceduralPilotManifestSchema>;

export function buildProceduralPilotSceneSource() {
  return [
    "export function createProceduralScene({ THREE, canvas, width, height, fps, seed }) {",
    "  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });",
    "  renderer.setSize(width, height, false);",
    "  renderer.setPixelRatio(1);",
    "  renderer.outputColorSpace = THREE.SRGBColorSpace;",
    "  const scene = new THREE.Scene();",
    "  scene.background = new THREE.Color(0x090a12);",
    "  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);",
    "  camera.position.set(0, 1.2, 8);",
    "  const key = new THREE.DirectionalLight(0xffe7b5, 4);",
    "  key.position.set(4, 6, 5);",
    "  scene.add(key);",
    "  scene.add(new THREE.HemisphereLight(0x8ebcff, 0x17151c, 2));",
    "  const group = new THREE.Group();",
    "  scene.add(group);",
    "  const torus = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.36, 32, 96), new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.82, roughness: 0.24 }));",
    "  torus.rotation.x = 0.45;",
    "  group.add(torus);",
    "  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 3), new THREE.MeshStandardMaterial({ color: 0x35141b, metalness: 0.45, roughness: 0.32, emissive: 0x5a0a18, emissiveIntensity: 0.7 }));",
    "  group.add(core);",
    "  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xffd86a, transparent: true, opacity: 0.72 });",
    "  for (let i = 0; i < 18; i += 1) {",
    "    const particle = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), ringMaterial);",
    "    const angle = (i / 18) * Math.PI * 2;",
    "    particle.position.set(Math.cos(angle) * 3.15, Math.sin(angle) * 1.25, Math.sin(angle * 2) * 0.35);",
    "    group.add(particle);",
    "  }",
    "  return {",
    "    renderFrame(frame) {",
    "      const t = frame / (fps * 5);",
    "      group.rotation.y = t * Math.PI * 2;",
    "      group.rotation.x = 0.12 + Math.sin(t * Math.PI * 2) * 0.08;",
    "      core.rotation.y = -t * Math.PI * 1.4;",
    "      camera.position.x = Math.sin(t * Math.PI * 2) * 0.55;",
    "      camera.lookAt(0, 0, 0);",
    "      renderer.render(scene, camera);",
    "    },",
    "    dispose() { renderer.dispose(); scene.traverse((object) => { if (object.geometry) object.geometry.dispose(); if (object.material) { const materials = Array.isArray(object.material) ? object.material : [object.material]; for (const material of materials) material.dispose(); } }); }",
    "  };",
    "}",
  ].join("\n");
}

export function buildProceduralConcatList(segmentPaths: string[]) {
  if (segmentPaths.length === 0) {
    throw new Error("Cannot assemble a procedural preview without rendered segments.");
  }
  return segmentPaths
    .map((path) => `file '${path.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`)
    .join("\n");
}

export function hashSha256(value: Buffer | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeExecutablePath(value: string | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const unquoted = trimmed.replace(/^(['"])(.*)\1$/, "$2").trim();
  return unquoted || undefined;
}

export function findChromiumExecutable() {
  const configured = [
    normalizeExecutablePath(process.env.CHROMIUM_PATH),
    normalizeExecutablePath(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH),
  ].filter((candidate): candidate is string => Boolean(candidate));
  const configuredExisting = configured.find((candidate) => existsSync(candidate));
  if (configuredExisting) return configuredExisting;
  const fallbacks = process.platform === "linux"
    ? ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"]
    : [];
  return fallbacks.find((candidate) => existsSync(candidate)) ?? configured[0] ?? fallbacks[0];
}

async function servePilotHarness(workspace: string, port: number): Promise<Server> {
  const threePackageEntry = require.resolve("three");
  const threeBuildDir = dirname(threePackageEntry);
  const nonce = randomBytes(18).toString("base64");
  const contentSecurityPolicy = `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; media-src 'none'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'`;
  const metaContentSecurityPolicy = contentSecurityPolicy.replace(/;?\s*frame-ancestors 'none'/i, "");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${metaContentSecurityPolicy}"><style>html,body,canvas{margin:0;width:100%;height:100%;overflow:hidden;background:#090a12}canvas{display:block}</style></head><body><canvas id="scene"></canvas><script type="module" nonce="${nonce}">
import * as THREE from "/three.module.js";
const canvas=document.getElementById("scene");
const module=await import("/scene.js");
const manifest=await (await fetch("/manifest.json")).json();
const scene=module.createProceduralScene({THREE,canvas,width:manifest.resolution.width,height:manifest.resolution.height,fps:manifest.fps,seed:manifest.deterministicSeed});
window.__mzukaScene={renderFrame:(frame)=>scene.renderFrame(frame),dispose:()=>scene.dispose?.()};
</script></body></html>`;
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url || "/", `http://127.0.0.1:${port}`);
      if (request.method !== "GET") {
        response.writeHead(405);
        response.end("Method not allowed");
        return;
      }
      if (url.pathname === "/favicon.ico") {
        response.writeHead(204);
        response.end();
        return;
      }
      if (url.pathname === "/") {
        response.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": contentSecurityPolicy,
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
        });
        response.end(html);
        return;
      }
      if (/^\/[A-Za-z0-9._-]+\.js$/.test(url.pathname) && url.pathname !== "/scene.js") {
        const modulePath = join(threeBuildDir, url.pathname.slice(1));
        if (dirname(modulePath) !== threeBuildDir || !existsSync(modulePath)) {
          response.writeHead(404);
          response.end("Not found");
          return;
        }
        const body = await readFile(modulePath);
        response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        response.end(body);
        return;
      }
      if (url.pathname === "/scene.js") {
        const scenePath = join(workspace, "scene.js");
        if (!existsSync(scenePath)) {
          response.writeHead(404);
          response.end("Not found");
          return;
        }
        const body = await readFile(scenePath);
        response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        response.end(body);
        return;
      }
      if (url.pathname === "/manifest.json") {
        const body = await readFile(join(workspace, "manifest.json"));
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        response.end(body);
        return;
      }
      response.writeHead(404);
      response.end("Not found");
    } catch (error) {
      response.writeHead(500);
      response.end(error instanceof Error ? error.message : "Harness failed");
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return server;
}

export async function probeProceduralBrowser() {
  const executablePath = findChromiumExecutable();
  if (!executablePath) throw new Error("Chromium is unavailable. Set CHROMIUM_PATH on the worker.");
  let browser: Browser | null = null;
  try {
    browser = await chromium.launch({ executablePath, headless: true, args: CHROMIUM_LAUNCH_ARGS });
    const context = await browser.newContext({ viewport: { width: 320, height: 180 } });
    const page = await context.newPage();
    await page.setContent("<canvas id='c' width='320' height='180'></canvas><script>const c=document.querySelector('canvas');window.__webgl=c.getContext('webgl2')||c.getContext('webgl')</script>");
    const webgl = await page.evaluate(() => Boolean((window as unknown as { __webgl?: unknown }).__webgl));
    await context.close();
    return { executablePath, webgl, browserVersion: browser.version() };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

export async function smokeTestProceduralScene(input: {
  sceneSource: string;
  manifest: ProceduralPilotManifest;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const executablePath = findChromiumExecutable();
  if (!executablePath) return { ok: false, error: "Chromium is unavailable. Set CHROMIUM_PATH on the worker." };
  const workspace = await mkdtemp(join(tmpdir(), "mzuka-scene-smoke-"));
  const randomPort = 20000 + (await randomBytes(2).readUInt16BE(0) % 20000);
  let server: Server | null = null;
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  try {
    await writeFile(join(workspace, "scene.js"), input.sceneSource);
    await writeFile(join(workspace, "manifest.json"), JSON.stringify(input.manifest, null, 2));
    server = await servePilotHarness(workspace, randomPort);
    browser = await chromium.launch({ executablePath, headless: true, args: CHROMIUM_LAUNCH_ARGS });
    context = await browser.newContext({
      viewport: { width: input.manifest.resolution.width, height: input.manifest.resolution.height },
      deviceScaleFactor: 1,
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("console", (message) => { if (message.type() === "error") pageErrors.push(message.text().slice(0, 500)); });
    page.on("pageerror", (error) => pageErrors.push(error.message.slice(0, 500)));
    page.on("response", (response) => {
      if (response.status() >= 400) pageErrors.push(`HTTP ${response.status()}: ${response.url().slice(0, 200)}`);
    });
    await page.goto(`http://127.0.0.1:${randomPort}/`, { waitUntil: "networkidle", timeout: 30_000 });
    await page.waitForFunction(
      () => Boolean((window as unknown as { __mzukaScene?: unknown }).__mzukaScene),
      undefined,
      { timeout: SCENE_READY_TIMEOUT_MS }
    );
    const lastFrame = Math.max(0, input.manifest.durationFrames - 1);
    const sampleFrames = [...new Set([0, Math.floor(lastFrame / 4), Math.floor(lastFrame / 2), Math.floor((lastFrame * 3) / 4), lastFrame])];
    for (const frame of sampleFrames) {
      await evaluateProceduralFrame(page, frame);
    }
    if (pageErrors.length > 0) return { ok: false, error: pageErrors.join(" | ") };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 1000) : String(error).slice(0, 1000) };
  } finally {
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function renderProceduralFrameRange(input: {
  workspace: string;
  manifest: ProceduralPilotManifest;
  frameStart: number;
  frameEnd: number;
}) {
  const executablePath = findChromiumExecutable();
  if (!executablePath) throw new Error("Chromium is unavailable. Set CHROMIUM_PATH on the worker.");
  if (
    !Number.isInteger(input.frameStart)
    || !Number.isInteger(input.frameEnd)
    || input.frameStart < 0
    || input.frameEnd < input.frameStart
    || input.frameEnd >= input.manifest.durationFrames
    || input.frameEnd - input.frameStart >= 24
  ) {
    throw new Error("Procedural render frame range is outside the supported one-second chunk.");
  }
  const sceneSource = await readFile(join(input.workspace, "scene.js"), "utf8");
  const validation = await validateProceduralSceneSource(sceneSource);
  if (!validation.valid) {
    throw new Error(`Procedural scene source failed validation: ${validation.errors.join(" ")}`);
  }
  const randomPort = 20000 + (await randomBytes(2).readUInt16BE(0) % 20000);
  const server = await servePilotHarness(input.workspace, randomPort);
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  const frameDir = join(input.workspace, "frames");
  await mkdir(frameDir, { recursive: true });
  try {
    browser = await chromium.launch({ executablePath, headless: true, args: CHROMIUM_LAUNCH_ARGS });
    context = await browser.newContext({
      viewport: { width: input.manifest.resolution.width, height: input.manifest.resolution.height },
      deviceScaleFactor: 1,
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin === `http://127.0.0.1:${randomPort}`
        && route.request().method() === "GET"
      ) {
        void route.continue();
      } else {
        void route.abort("blockedbyclient");
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(MAX_PROCEDURAL_FRAME_EVALUATION_MS);
    const pageErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text().slice(0, 500);
      if (/^Failed to load resource/i.test(text)) return;
      pageErrors.push(text);
    });
    page.on("pageerror", (error) => pageErrors.push(error.message.slice(0, 500)));
    page.on("requestfailed", (request) => pageErrors.push(`request failed: ${request.url().slice(0, 200)}`));
    page.on("response", (response) => {
      if (response.status() >= 400) pageErrors.push(`HTTP ${response.status()}: ${response.url().slice(0, 200)}`);
    });
    await page.goto(`http://127.0.0.1:${randomPort}/`, { waitUntil: "networkidle", timeout: 30_000 });
    try {
      await page.waitForFunction(
        () => Boolean((window as unknown as { __mzukaScene?: unknown }).__mzukaScene),
        undefined,
        { timeout: SCENE_READY_TIMEOUT_MS }
      );
    } catch {
      throw new Error(`Procedural scene did not initialize in the browser${pageErrors.length > 0 ? `: ${pageErrors.join(" | ")}` : "."}`);
    }
    await evaluateProceduralFrame(page, 0);

    const hash = createHash("sha256");
    let frameCount = 0;
    for (let frame = input.frameStart; frame <= input.frameEnd; frame += 1) {
      await evaluateProceduralFrame(page, frame);
      const framePath = join(frameDir, `frame-${String(frame).padStart(6, "0")}.png`);
      const png = await page.screenshot({ path: framePath, type: "png", timeout: 30_000 });
      if (png.length < 1000) throw new Error(`Procedural frame ${frame} was too small or unreadable.`);
      hash.update(png);
      frameCount += 1;
    }
    if (pageErrors.length > 0) throw new Error(`Procedural browser errors: ${pageErrors.join(" | ")}`);
    return { frameCount, checksum: hash.digest("hex"), browserVersion: browser.version() };
  } finally {
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function evaluateProceduralFrame(page: Page, frame: number) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      page.evaluate((frameNumber) => {
        const host = window as unknown as { __mzukaScene: { renderFrame: (value: number) => void } };
        host.__mzukaScene.renderFrame(frameNumber);
      }, frame),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error(`Procedural frame ${frame} exceeded the render timeout.`)),
          MAX_PROCEDURAL_FRAME_EVALUATION_MS
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function encodeProceduralSegment(input: {
  workspace: string;
  frameStart: number;
  frameEnd: number;
  fps: number;
  outputPath: string;
}) {
  const frameDir = join(input.workspace, "frames");
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-framerate",
    String(input.fps),
    "-start_number",
    String(input.frameStart),
    "-i",
    join(frameDir, "frame-%06d.png"),
    "-frames:v",
    String(input.frameEnd - input.frameStart + 1),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "18",
    "-preset",
    "medium",
    "-movflags",
    "+faststart",
    input.outputPath,
  ];
  const child = spawn(ffmpegExecutable(), args, { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-6000); });
  const timeout = setTimeout(() => child.kill("SIGKILL"), 30 * 60_000);
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  clearTimeout(timeout);
  if (exitCode !== 0) throw new Error(stderr.trim() || `FFmpeg exited with code ${exitCode}.`);
}

export async function concatenateProceduralSegments(input: {
  segmentPaths: string[];
  outputPath: string;
}) {
  const concatPath = join(dirname(input.outputPath), "segments.txt");
  await writeFile(concatPath, buildProceduralConcatList(input.segmentPaths), { flag: "wx" });

  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    concatPath,
    "-c",
    "copy",
    "-movflags",
    "+faststart",
    input.outputPath,
  ];
  const child = spawn(ffmpegExecutable(), args, { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-6000); });
  const timeout = setTimeout(() => child.kill("SIGKILL"), 30 * 60_000);
  try {
    const exitCode = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    if (exitCode !== 0) throw new Error(stderr.trim() || `FFmpeg exited with code ${exitCode}.`);
  } finally {
    clearTimeout(timeout);
  }
}
