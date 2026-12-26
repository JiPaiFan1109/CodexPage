import fs from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readImageMetadata } from "./image-metadata.mjs";
import { compileSafeCss, decodeAndValidateSafeCss } from "../assets/safe-css-validator.mjs";

const scriptPath = fileURLToPath(import.meta.url);
const here = path.dirname(scriptPath);
const root = path.resolve(here, "..");
const SELECTOR_CONTRACT = JSON.parse(await fs.readFile(
  path.join(root, "assets", "selectors.json"), "utf8",
));
if (SELECTOR_CONTRACT.schema !== "codex-dream-skin-selectors/1" ||
  !Array.isArray(SELECTOR_CONTRACT.selectors)) {
  throw new Error("assets/selectors.json has an unsupported schema");
}
const SELECTOR_MAP = new Map();
for (const entry of SELECTOR_CONTRACT.selectors) {
  if (!entry?.key || !entry.selector || SELECTOR_MAP.has(entry.key)) {
    throw new Error(`assets/selectors.json has an invalid selector key: ${entry?.key || "<missing>"}`);
  }
  SELECTOR_MAP.set(entry.key, entry.selector);
}
const selectorFor = (key) => {
  const selector = SELECTOR_MAP.get(key);
  if (!selector) throw new Error(`Selector contract is missing ${key}`);
  return selector;
};
const selectorLiteral = (key) => JSON.stringify(selectorFor(key));
const stableTestidLiteral = (testid) => {
  if (!SELECTOR_CONTRACT.stableTestids?.includes(testid)) {
    throw new Error(`Selector contract is missing stable testid ${testid}`);
  }
  return JSON.stringify(`[data-testid="${testid}"]`);
};
const SKIN_VERSION = "1.5.18";
// Retain the inherited engine protocol version for saved-session compatibility.
export { SKIN_VERSION };
const MAX_ART_BYTES = 10 * 1024 * 1024;
const MAX_SAFE_CSS_BYTES = 256 * 1024;
const STRONG_THEME_AUDIT_MS = 30000;
const MIN_RENDERER_VIEWPORT_WIDTH = 320;
const MIN_RENDERER_VIEWPORT_HEIGHT = 240;
const VISIBLE_WINDOW_STATES = new Set(["normal", "maximized", "fullscreen"]);
const LOOPBACK_HOSTS = new Set(["127.0.0.1"]);
const BROWSER_ID_PATTERN = /^[A-Za-z0-9._-]{1,200}$/;
const OPERATION_UI_HOST_ID = "chatgpt-dream-skin-operation";
const OPERATION_UI_REGISTRY_KEY = "__CHATGPT_DREAM_SKIN_OPERATION_UI__";
// Progress for explicit one-shot apply/remove actions; automatic retries stay silent.
const OPERATION_UI_CSS = `
  :host {
    all: initial;
    position: fixed;
    top: var(--dream-skin-operation-top, 0px);
    left: var(--dream-skin-operation-left, 0px);
    width: var(--dream-skin-operation-width, 100vw);
    height: var(--dream-skin-operation-height, 100vh);
    z-index: 2147483647;
    pointer-events: none;
    opacity: 0;
    display: grid;
    place-items: center;
    transition: opacity 180ms cubic-bezier(0.16, 1, 0.3, 1);
    font-family: "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
  }
  :host([data-visible="true"]) { opacity: 1; }
  .status {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: min(220px, calc(100% - 32px));
    min-height: 112px;
    padding: 18px 20px;
    border: 1px solid rgba(238, 239, 244, 0.16);
    border-radius: 18px;
    background: rgba(26, 39, 58, 0.97);
    color: #e7eef9;
    box-shadow: 0 8px 24px rgba(12, 14, 19, 0.22);
    font-size: 13px;
    font-weight: 550;
    line-height: 1.35;
    text-align: center;
    transform: translateY(-4px) scale(0.98);
    transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  :host([data-visible="true"]) .status { transform: translateY(0) scale(1); }
  :host([data-tone="light"]) .status {
    border-color: #d9dbe3;
    background: rgba(255, 255, 255, 0.97);
    color: #16243c;
    box-shadow: 0 8px 24px rgba(31, 35, 48, 0.14);
  }
  .indicator {
    display: none;
    box-sizing: border-box;
    flex: 0 0 22px;
    width: 22px;
    height: 22px;
  }
  :host([data-state="error"]) .cp-icon-progress,
  :host([data-state="cancelled"]) .cp-icon-progress { display: none !important; }
  :host([data-state="error"]) .indicator,
  :host([data-state="cancelled"]) .indicator {
    display: grid;
    place-items: center;
    border-radius: 50%;
    font-size: 16px;
    font-weight: 750;
  }
  :host([data-state="error"]) .indicator { color: #e26d7e; }
  :host([data-state="error"]) .indicator::before { content: "!"; }
  :host([data-state="cancelled"]) .indicator { color: #a5a7b0; }
  :host([data-state="cancelled"]) .indicator::before { content: "×"; }
  .message { min-width: 0; overflow-wrap: anywhere; }
  @media (prefers-reduced-motion: reduce) {
    :host, .status { transition: none; }
  }
`;
let operationSequence = 0;

class CdpIdentityMismatchError extends Error {}

export function parseArgs(argv) {
  const options = {
    port: 9335,
    mode: "watch",
    timeoutMs: 30000,
    screenshot: null,
    reload: false,
    browserId: null,
    themeDir: path.join(root, "assets"),
    pauseFile: null,
    silentUi: false,
    videoState: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--port") options.port = Number(argv[++i]);
    else if (arg === "--once") options.mode = "once";
    else if (arg === "--watch") options.mode = "watch";
    else if (arg === "--verify") options.mode = "verify";
    else if (arg === "--probe-shell") options.mode = "probe-shell";
    else if (arg === "--remove") options.mode = "remove";
    else if (arg === "--timeout-ms") options.timeoutMs = Number(argv[++i]);
    else if (arg === "--poll-ms") options.pollIntervalMs = Number(argv[++i]);
    else if (arg === "--browser-id") options.browserId = argv[++i];
    else if (arg === "--theme-dir") options.themeDir = path.resolve(argv[++i]);
    else if (arg === "--pause-file") options.pauseFile = path.resolve(argv[++i]);
    else if (arg === "--screenshot") options.screenshot = path.resolve(argv[++i]);
    else if (arg === "--silent-ui") options.silentUi = true;
    else if (arg === "--video-state") options.videoState = path.resolve(argv[++i]);
    else if (arg === "--reload") options.reload = true;
    else if (arg === "--self-test") options.mode = "self-test";
    else if (arg === "--check-payload") options.mode = "check-payload";
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) {
    throw new Error(`Invalid port: ${options.port}`);
  }
  if (options.mode === 'verify' && options.reload) throw new Error('--reload cannot be used with --verify');
  if (argv.includes('--probe-shell') && (options.mode !== 'probe-shell' || options.reload || options.screenshot ||
      !options.browserId || !argv.includes('--port'))) {
    throw new Error('--probe-shell requires an explicit port and browser ID, and cannot modify or capture the page');
  }
  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 250 || options.timeoutMs > 120000) {
    throw new Error(`Invalid timeout: ${options.timeoutMs}`);
  }
  if (options.pollIntervalMs !== undefined &&
      (!Number.isInteger(options.pollIntervalMs) || options.pollIntervalMs < 50 || options.pollIntervalMs > 1000)) {
    throw new Error(`Invalid poll interval: ${options.pollIntervalMs}`);
  }
  if (options.browserId !== null && !BROWSER_ID_PATTERN.test(options.browserId)) {
    throw new Error(`Invalid browser ID: ${options.browserId}`);
  }
  if (["watch", "once", "verify", "remove"].includes(options.mode) && !options.browserId) {
    throw new Error(`--browser-id is required in ${options.mode} mode`);
  }
  return options;
}

function validatedDebuggerUrl(target, port) {
  const url = new URL(target.webSocketDebuggerUrl);
  const pathIsValid = /^\/devtools\/(?:page|browser)\/[A-Za-z0-9._-]{1,200}$/.test(url.pathname);
  if (url.protocol !== "ws:" || !LOOPBACK_HOSTS.has(url.hostname) || Number(url.port) !== port ||
      url.username || url.password || url.search || url.hash || !pathIsValid) {
    throw new Error("Rejected a CDP WebSocket URL outside the allowed loopback endpoint shape");
  }
  return url.href;
}

function parseCdpMessage(data) {
  try {
    const message = JSON.parse(String(data));
    return message && typeof message === "object" ? message : null;
  } catch {
    return null;
  }
}

function browserIdFromVersion(version, port) {
  const url = validatedDebuggerUrl(version, port);
  const parsed = new URL(url);
  const match = parsed.pathname.match(/^\/devtools\/browser\/([A-Za-z0-9._-]{1,200})$/);
  if (!match || parsed.search || parsed.hash || !BROWSER_ID_PATTERN.test(match[1])) {
    throw new Error("Rejected an invalid CDP browser identity URL");
  }
  return match[1];
}

function isValidCdpPageTarget(item, port) {
  if (item?.type !== "page" || !item.url?.startsWith("app://") || typeof item.id !== "string" ||
      !BROWSER_ID_PATTERN.test(item.id) || !item.webSocketDebuggerUrl) return false;
  try {
    const debuggerUrl = new URL(validatedDebuggerUrl(item, port));
    return debuggerUrl.pathname === `/devtools/page/${item.id}`;
  } catch {
    return false;
  }
}

export class CdpSession {
  constructor(target, port) {
    this.target = target;
    this.ws = new WebSocket(validatedDebuggerUrl(target, port));
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }

  async open() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        try { this.ws.close(); } catch {}
        reject(new Error("CDP WebSocket open timed out"));
      }, 5000);
      this.ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      this.ws.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("CDP WebSocket open failed")); }, { once: true });
    });
    this.ws.addEventListener("message", (event) => this.onMessage(event));
    this.ws.addEventListener("error", () => this.close());
    this.ws.addEventListener("close", () => this.close());
    // Runtime events stay off: with them every console message of Codex is copied
    // to this process for as long as it runs. Works turn them on for themselves.
    await this.send("Page.enable");
    return this;
  }

  onMessage(event) {
    const message = parseCdpMessage(event.data);
    if (!message) {
      this.close();
      return;
    }
    if (message.id) {
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      clearTimeout(waiter.timeout);
      this.pending.delete(message.id);
      if (message.error) {
        // Keep the numeric CDP code on the rejection: classifyNativeWindowError
        // reads it directly instead of re-parsing the human-readable message,
        // which Codex builds are free to reword at any time.
        const error = new Error(`${message.error.message} (${message.error.code})`);
        error.cdpCode = message.error.code;
        waiter.reject(error);
      } else waiter.resolve(message.result);
      return;
    }
    for (const listener of [...(this.listeners.get(message.method) ?? [])]) listener(message.params ?? {});
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) ?? [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
    return () => this.off(method, listener);
  }

  off(method, listener) {
    const listeners = this.listeners.get(method);
    if (!listeners) return;
    const index = listeners.indexOf(listener);
    if (index >= 0) listeners.splice(index, 1);
    if (!listeners.length) this.listeners.delete(method);
  }

  send(method, params = {}, timeoutMs = 10000) {
    if (this.closed) return Promise.reject(new Error("CDP session is closed"));
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timeout });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timeout);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  // A remote document handle is tied to one execution context. A navigation
  // invalidates it instead of redirecting a later call (including video bytes)
  // to the page that happened to replace the one we checked.
  async pinDocument(isCurrent) {
    const { result } = await this.send("Runtime.evaluate", { expression: "document" });
    const objectId = result?.objectId;
    if (!objectId) throw new Error("Missing renderer document");
    return {
      evaluate: async (expression, timeoutMs) => {
        if (!isCurrent()) throw new Error("Renderer update superseded");
        const reply = await this.send("Runtime.callFunctionOn", {
          objectId,
          functionDeclaration: `function() {
            if (this !== document) throw Error("Renderer document changed");
            return (
${expression}
);
          }`,
          awaitPromise: true, returnByValue: true, userGesture: false,
        }, timeoutMs);
        if (reply.exceptionDetails) throw new Error("Renderer evaluation failed on the verified document");
        return reply.result?.value;
      },
      // Hands one local file to the verified document, as if it had been chosen in
      // a file dialog. The page can read that file and learns nothing about its path.
      withFile: async (filePath, apply, ...values) => {
        const call = async (target, functionDeclaration, options = {}, timeoutMs) => {
          if (!isCurrent()) throw new Error("Renderer update superseded");
          const reply = await this.send("Runtime.callFunctionOn", { objectId: target, functionDeclaration, userGesture: false, ...options }, timeoutMs);
          if (reply.exceptionDetails) throw new Error("Local file was not accepted by the renderer");
          return reply.result;
        };
        const { objectId: input } = await call(objectId, `function() {
          if (this !== document) throw Error("Renderer document changed");
          const input = this.createElement("input");
          input.type = "file";
          return input;
        }`);
        if (!input) throw new Error("Missing renderer file input");
        try {
          await this.send("DOM.setFileInputFiles", { files: [filePath], objectId: input });
          return (await call(input, apply.toString(), {
            arguments: values.map((value) => ({ value })), awaitPromise: true, returnByValue: true,
          }, 30000))?.value;
        } finally { void this.send("Runtime.releaseObject", { objectId: input }).catch(() => {}); }
      },
      release: () => this.send("Runtime.releaseObject", { objectId }).catch(() => {}),
    };
  }

  async evaluate(expression, timeoutMs = 10000) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: false,
    }, timeoutMs);
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
      throw new Error(`Renderer evaluation failed: ${detail}`);
    }
    return result.result?.value;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timeout);
      waiter.reject(new Error("CDP session closed"));
    }
    this.pending.clear();
    const disconnected = this.listeners.get("Disconnected") ?? [];
    this.listeners.clear();
    try { this.ws.close(); } catch {}
    for (const listener of disconnected) listener();
  }
}

export async function reloadAndWaitForPage(session, timeoutMs = 1600) {
  let timer;
  let unsubscribe;
  const loaded = new Promise(resolve => {
    unsubscribe = session.on("Page.loadEventFired", () => resolve("event"));
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  try {
    await session.send("Page.reload", { ignoreCache: true });
    return await loaded;
  } finally {
    clearTimeout(timer);
    unsubscribe();
  }
}

class BrowserIdentityAnchor {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.closed = false;
    // Codex reports the pages it has, and from then on every change.
    this.reportsPages = false;
    this.pagesChanged = true;
    this.ws.addEventListener("message", ({ data }) => {
      const { method, params } = parseCdpMessage(data) ?? {};
      const page = params?.targetInfo?.type === "page";
      if (page) this.reportsPages = true;
      if (page || method === "Target.targetDestroyed" || method === "Target.targetCrashed") this.pagesChanged = true;
    });
    this.ws.addEventListener("close", () => { this.closed = true; });
    this.ws.addEventListener("error", () => {
      this.closed = true;
      try { this.ws.close(); } catch {}
    });
  }

  async open() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.close();
        reject(new Error("CDP browser identity WebSocket open timed out"));
      }, 5000);
      this.ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      this.ws.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("CDP browser identity WebSocket open failed"));
      }, { once: true });
      this.ws.addEventListener("close", () => {
        clearTimeout(timeout);
        reject(new Error("CDP browser identity WebSocket closed during startup"));
      }, { once: true });
    });
    if (this.closed) throw new Error("CDP browser identity WebSocket is already closed");
    this.ws.send(JSON.stringify({ id: 1, method: "Target.setDiscoverTargets", params: { discover: true } }));
    return this;
  }

  close() {
    if (!this.closed) {
      try { this.ws.close(); } catch {}
    }
    this.closed = true;
  }
}

async function fetchCdpJson(port, resource, timeoutMs = 2000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`http://127.0.0.1:${port}${resource}`, {
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function listAppTargets(port, expectedBrowserId = null) {
  const targets = await fetchCdpJson(port, "/json/list");
  if (!Array.isArray(targets)) throw new Error("CDP target list is not an array");
  if (expectedBrowserId) {
    const version = await fetchCdpJson(port, "/json/version");
    const actualBrowserId = browserIdFromVersion(version, port);
    if (actualBrowserId !== expectedBrowserId) {
      throw new CdpIdentityMismatchError(
        `CDP browser identity changed from ${expectedBrowserId} to ${actualBrowserId}`,
      );
    }
  }
  return targets.filter((item) => isValidCdpPageTarget(item, port));
}

async function connectBrowserIdentityAnchor(port, expectedBrowserId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let version;
  while (true) {
    try {
      version = await fetchCdpJson(port, "/json/version", Math.min(2000, Math.max(1, deadline - Date.now())));
      break;
    } catch (error) {
      if (error.name !== "AbortError" || Date.now() >= deadline) throw error;
      console.error("[dream-skin] initial CDP identity probe timed out; retrying within the startup deadline");
      await new Promise(resolve => setTimeout(resolve, Math.min(250, deadline - Date.now())));
    }
  }
  const actualBrowserId = browserIdFromVersion(version, port);
  if (actualBrowserId !== expectedBrowserId) {
    throw new CdpIdentityMismatchError(
      `CDP browser identity changed from ${expectedBrowserId} to ${actualBrowserId}`,
    );
  }
  return new BrowserIdentityAnchor(validatedDebuggerUrl(version, port)).open();
}

const THEME_CHOICES = {
  appearance: new Set(["auto", "light", "dark"]),
};

function normalizedChoice(value, name, choices, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  if (!choices.has(value)) throw new Error(`${name} has an unsupported value: ${value}`);
  return value;
}

function normalizedText(value, name, fallback, maxLength = 120) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value !== "string" || Array.from(value).length > maxLength || /[\u0000-\u001f]/.test(value)) {
    throw new Error(`${name} must be a short single-line string`);
  }
  return value.trim() || fallback;
}

function sameFileStat(left, right) {
  return left.isFile() && right.isFile()
    && left.dev === right.dev
    && left.ino === right.ino
    && left.size === right.size
    && left.mtimeMs === right.mtimeMs
    && left.ctimeMs === right.ctimeMs;
}

function isContainedRelativePath(relativePath) {
  return relativePath !== ""
    && !path.isAbsolute(relativePath)
    && relativePath !== ".."
    && !relativePath.startsWith(`..${path.sep}`);
}

async function loadSafeCss(themeRoot) {
  const cssPath = path.join(themeRoot, "theme.css");
  let handle;
  try {
    handle = await fs.open(cssPath, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    if (error.code === "ELOOP") throw new Error("Theme Safe CSS must not be a symbolic link");
    throw error;
  }
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size < 1 || before.size > MAX_SAFE_CSS_BYTES) {
      throw new Error(`Theme Safe CSS must be a non-empty file no larger than ${MAX_SAFE_CSS_BYTES} bytes`);
    }
    const bytes = await handle.readFile();
    const after = await handle.stat();
    if (!sameFileStat(before, after) || bytes.length !== after.size) {
      throw new Error("Theme Safe CSS changed while being loaded");
    }
    const { source, runtimeSource, validation } = decodeAndValidateSafeCss(bytes);
    return { path: cssPath, runtimeSource, source, stat: after, validation };
  } finally {
    await handle.close();
  }
}

export async function loadTheme(themeDir) {
  const realThemeDir = await fs.realpath(themeDir);
  const themePath = path.join(realThemeDir, "theme.json");
  const themeText = await fs.readFile(themePath, "utf8");
  const raw = JSON.parse(themeText);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Theme root must be an object");
  }
  if (raw.schemaVersion !== 1) {
    throw new Error("Theme must use schemaVersion 1");
  }
  const image = normalizedText(raw.image, "image", null, 240);
  if (!image || path.isAbsolute(image)) throw new Error("Theme image must be a relative path");
  const external = raw.externalSource?.kind === 'Image' ? raw.externalSource : null;
  if (external && (image !== 'external-image' || !path.isAbsolute(external.path ?? '') || !/^[a-f0-9]{64}$/.test(external.sha256 ?? ''))) throw new Error('Invalid external image identity');
  const imagePath = external ? path.resolve(external.path) : path.resolve(realThemeDir, image);
  const relativeImage = path.relative(realThemeDir, imagePath);
  if (!external && !isContainedRelativePath(relativeImage)) {
    throw new Error("Theme image must remain inside the selected theme directory");
  }
  const extension = path.extname(imagePath).toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".webp"].includes(extension)) {
    throw new Error(`Unsupported theme image format: ${extension || "missing"}`);
  }
  const realImagePath = await fs.realpath(imagePath);
  const realRelativeImage = path.relative(realThemeDir, realImagePath);
  if ((!external && !isContainedRelativePath(realRelativeImage)) || (external && path.resolve(realImagePath).toLowerCase() !== imagePath.toLowerCase())) {
    throw new Error("Theme image cannot escape through a link or junction");
  }
  const theme = {
    schemaVersion: 1,
    id: normalizedText(raw.id, "id", "custom", 80),
    name: normalizedText(raw.name, "name", "Codex wallpaper", 80),
    image,
    appearance: normalizedChoice(raw.appearance, "appearance", THEME_CHOICES.appearance, "auto"),
  };
  if (raw.imageShade !== undefined) {
    if (typeof raw.imageShade !== "number" || !Number.isFinite(raw.imageShade) || raw.imageShade < 0 || raw.imageShade > 1) throw new Error("Invalid wallpaper shade");
    theme.imageShade = raw.imageShade;
  }
  if (raw.imageOpacity !== undefined) {
    if (typeof raw.imageOpacity !== "number" || !Number.isFinite(raw.imageOpacity) || raw.imageOpacity < 0 || raw.imageOpacity > 1) {
      throw new Error("Invalid wallpaper image opacity");
    }
    theme.imageOpacity = raw.imageOpacity;
  }
  const [themeStat, imageStat, safeCss] = await Promise.all([
    fs.stat(themePath),
    fs.stat(realImagePath),
    loadSafeCss(realThemeDir),
  ]);
  if (!imageStat.isFile()) throw new Error("Theme image is not a file");
  if (imageStat.size < 1) throw new Error("Theme image cannot be empty");
  if (imageStat.size > MAX_ART_BYTES) {
    throw new Error(`Theme image exceeds the ${MAX_ART_BYTES / 1024 / 1024} MB limit`);
  }
  const imageBytes = await fs.readFile(realImagePath);
  if (external && (imageBytes.length !== external.size || createHash('sha256').update(imageBytes).digest('hex') !== external.sha256)) throw new Error('External image changed');
  if (imageBytes.length < 1 || imageBytes.length > MAX_ART_BYTES) {
    throw new Error(`Theme image must be between 1 byte and ${MAX_ART_BYTES / 1024 / 1024} MB`);
  }
  const artMetadata = readImageMetadata(imageBytes, extension);
  if (!artMetadata) {
    throw new Error("Theme image metadata is invalid or exceeds the 16384px / 50MP safety limit");
  }
  theme.artMetadata = artMetadata;
  const fingerprint = createHash("sha256")
    .update(themeText, "utf8")
    .update("\0")
    .update(imageBytes)
    .update("\0")
    .update(safeCss?.source ?? "")
    .digest("hex");
  return {
    theme,
    themePath,
    imagePath: realImagePath,
    externalSource: raw.externalSource ?? null,
    sourceDependencies: raw.sourceDependencies ?? null,
    imageBytes,
    safeCss: safeCss?.source ?? "",
    safeCssRuntime: safeCss?.runtimeSource ?? "",
    safeCssPath: safeCss?.path ?? null,
    safeCssStatus: safeCss ? "validated" : "none",
    fingerprint,
    sourceStamp: `${themeStat.size}:${themeStat.mtimeMs}:${imageStat.size}:${imageStat.mtimeMs}:` +
      (safeCss ? `${safeCss.stat.size}:${safeCss.stat.mtimeMs}` : "none"),
  };
}

export async function loadVideoReadiness(readyPath) {
  let handle;
  try {
    handle = await fs.open(
      path.resolve(readyPath),
      fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0),
    );
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 2 || stat.size > 4096) {
      throw new Error("state file must be between 2 and 4096 bytes");
    }
    const text = await handle.readFile({ encoding: "utf8" });
    const after = await handle.stat();
    if (!sameFileStat(stat, after) || Buffer.byteLength(text) !== after.size) {
      throw new Error("state file changed while being read");
    }
    const value = JSON.parse(text);
    const expectedKeys = [
      "fileSha256", "fileSize", "host", "pid", "port", "schema",
      "startedAt", "token", "tokenSha256", "url",
    ];
    if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).sort().join("\n") !== expectedKeys.join("\n") ||
      value.schema !== "codex-dream-skin-video-ready/1" ||
      !Number.isInteger(value.pid) || value.pid <= 0 ||
      typeof value.startedAt !== "string" || !Number.isFinite(Date.parse(value.startedAt)) ||
      value.host !== "127.0.0.1" ||
      !Number.isInteger(value.port) || value.port < 1024 || value.port > 65535 ||
      typeof value.token !== "string" || !/^[a-f0-9]{64}$/.test(value.token) ||
      typeof value.tokenSha256 !== "string" || !/^[a-f0-9]{64}$/.test(value.tokenSha256) ||
      !Number.isSafeInteger(value.fileSize) || value.fileSize <= 0 ||
      typeof value.fileSha256 !== "string" || !/^[a-f0-9]{64}$/.test(value.fileSha256)) {
      throw new Error("state fields are invalid");
    }
    const tokenSha256 = createHash("sha256").update(value.token).digest("hex");
    const expectedUrl = "http://127.0.0.1:" + value.port + "/" + value.token + "/video.mp4";
    if (tokenSha256 !== value.tokenSha256 || value.url !== expectedUrl) {
      throw new Error("token or URL identity is invalid");
    }
    return value;
  } catch (error) {
    throw new Error("Video readiness is invalid: " + (error?.message ?? String(error)));
  } finally {
    await handle?.close();
  }
}

// A video in this installation's own library can be opened by the page from disk.
// Everything else is uploaded: a file elsewhere, such as in a Steam folder, must
// not be kept open by Codex. The content is checked exactly like for the upload.
export async function localVideoFile(themeDir, video, readyPath) {
  const root = path.resolve(themeDir);
  if (!video || path.basename(root).toLowerCase() !== "active-theme") return null;
  const stateRoot = path.dirname(root);
  try {
    const config = JSON.parse((await fs.readFile(path.join(stateRoot, "video-theme.json"), "utf8")).replace(/^\uFEFF/, ""));
    if (config.schema !== "codex-dream-skin-video/1" || config.expectedSize !== video.fileSize ||
        String(config.expectedSha256).toLowerCase() !== video.fileSha256 || !path.isAbsolute(config.filePath ?? "")) return null;
    const file = path.resolve(config.filePath);
    const library = path.join(stateRoot, "wallpaper-library", "items") + path.sep;
    if (path.extname(file).toLowerCase() !== ".mp4" || !file.toLowerCase().startsWith(library.toLowerCase()) ||
        (await fs.realpath(file)).toLowerCase() !== file.toLowerCase()) return null;
    const { validateVideoSource } = await import("./video-server.mjs");
    await validateVideoSource({ filePath: file, expectedSize: video.fileSize, expectedSha256: video.fileSha256,
      hashCachePath: path.resolve(readyPath) + ".hash-cache.json" });
    return file;
  } catch { return null; }
}

function normalizeVideoPayloadConfig(videoConfig) {
  if (!videoConfig) return null;
  const parsed = new URL(String(videoConfig.url ?? ""));
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" ||
    !Number.isInteger(Number(parsed.port)) || Number(parsed.port) < 1024 || Number(parsed.port) > 65535 ||
    !/^\/[a-f0-9]{64}\/video\.mp4$/.test(parsed.pathname) || parsed.search || parsed.hash ||
    parsed.username || parsed.password) {
    throw new Error("Video payload URL must be an uncredentialed tokenized IPv4 loopback URL");
  }
  const normalized = { url: parsed.href, fileSize: videoConfig.fileSize, fileSha256: videoConfig.fileSha256 };
  // For this process only: never part of the script or the JSON sent to a page.
  if (videoConfig.filePath) Object.defineProperty(normalized, "filePath", { value: videoConfig.filePath });
  return normalized;
}

// The normal wallpaper stays on disk. Only the effective media for this
// payload changes, so one-shot verification and the watcher agree.
function workWarning(stage, error) {
  // Keep file names, paths, theme text and the original exception out of
  // the watcher log and the one-shot JSON protocol.
  const transient = ["EACCES", "EPERM", "EBUSY", "EMFILE", "EIO", "io-failed"].includes(error?.code);
  return transient ? stage + "-read-busy" : stage + "-unavailable";
}

async function wallpaperWork(themeDir, previous) {
  if (path.basename(themeDir).toLowerCase() !== 'active-theme') return null;
  try {
    const { stateRootForThemeDir, readActiveWork, readActiveWorkStamp } = await import('../minecodex/active-work.mjs');
    const stateRoot = stateRootForThemeDir(themeDir);
    const stamp = await readActiveWorkStamp(stateRoot, previous?.id);
    if (previous?.stateRoot === stateRoot && previous.stamp === stamp) return previous;
    const id = (await readActiveWork(stateRoot))?.id ?? null;
    return { stateRoot, id, stamp: await readActiveWorkStamp(stateRoot, id) };
  } catch (error) {
    return { warning: workWarning("selection", error) };
  }
}

async function wallpaperBackdrop(selection) {
  if (!selection?.id) return null;
  try {
    await fs.access(path.join(root, 'minecodex', 'renderer-bundle.js'));
    const { readWorkBackdrop } = await import('../minecodex/runtime-work-store.mjs');
    const art = await readWorkBackdrop(selection.stateRoot, selection.id, MAX_ART_BYTES);
    const metadata = art && readImageMetadata(art.bytes);
    if (metadata) return { ...art, metadata };
    if (art) return { warning: "backdrop-invalid-image" };
  } catch (error) {
    return { warning: workWarning("backdrop", error) };
  }
  return null;
}

export async function loadPayload(
  themeDir = path.join(root, "assets"), candidateTheme = null, videoConfig = null, { verifyOnly = false } = {},
) {
  // Even a caller providing a preloaded candidate may only supply source
  // accepted by the same whitelist. Never accept externally compiled CSS.
  const loadedTheme = candidateTheme ? {
    ...candidateTheme, safeCssRuntime: candidateTheme.safeCss ? compileSafeCss(candidateTheme.safeCss) : "",
  } : await loadTheme(themeDir);
  const workSelection = await wallpaperWork(themeDir);
  return buildWallpaperPayload(loadedTheme, videoConfig, workSelection, await wallpaperBackdrop(workSelection), verifyOnly);
}

function wallpaperArtKey(bytes) {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 20);
}

async function buildWallpaperPayload(loadedTheme, videoConfig, workSelection, backdrop, verifyOnly = false) {
  const workWarning = workSelection?.warning ?? backdrop?.warning;
  if (workWarning) backdrop = null;
  const artBytes = backdrop?.bytes ?? loadedTheme.imageBytes;
  const [template, baseCss] = await Promise.all([
    fs.readFile(path.join(root, "assets", "renderer-inject.js"), "utf8"),
    fs.readFile(path.join(root, "assets", "earth-background.css"), "utf8"),
  ]);
  const combinedCss = loadedTheme.safeCssRuntime ? baseCss + "\n" + loadedTheme.safeCssRuntime : baseCss;
  const styleRevision = createHash("sha256").update(combinedCss).digest("hex").slice(0, 20);
  const theme = { ...loadedTheme.theme, artKey: wallpaperArtKey(artBytes) };
  if (backdrop) {
    theme.artMetadata = backdrop.metadata;
    theme.imageOpacity = 1;
    delete theme.imageShade;
  }
  const normalizedVideo = backdrop ? null : normalizeVideoPayloadConfig(videoConfig);
  if (normalizedVideo && (loadedTheme.externalSource || loadedTheme.sourceDependencies)) normalizedVideo.persistentCache = false;
  const payloadTheme = normalizedVideo
    ? { ...theme, video: normalizedVideo }
    : theme;
  const revision = createHash("sha256")
    .update(SKIN_VERSION)
    .update(combinedCss)
    .update(template)
    .update(JSON.stringify(payloadTheme))
    .digest("hex")
    .slice(0, 20);
  // Verification needs the exact same content hashes, template, CSS, work
  // selection and video identity, but never sends a second renderer script.
  if (verifyOnly) return { theme, revision, video: normalizedVideo, workWarning };
  const extension = path.extname(loadedTheme.imagePath).toLowerCase();
  const mime = extension === ".jpg" || extension === ".jpeg" ? "image/jpeg"
    : extension === ".webp" ? "image/webp" : "image/png";
  // Video mode never mounts an image. Preserve the poster identity above
  // for change detection, but don't transmit an unused copy to each window.
  const artType = backdrop?.type ?? mime;
  if (!["image/png", "image/jpeg", "image/webp"].includes(artType) || !Buffer.isBuffer(artBytes)) {
    throw new Error("Invalid wallpaper media");
  }
  // Only a fixed MIME and Node-generated Base64 can enter this literal.
  // Neither alphabet needs escaping. Keep all user text on JSON.stringify.
  const artLiteral = normalizedVideo ? "null" :
    `"data:${artType};base64,${Buffer.prototype.toString.call(artBytes, "base64")}"`;
  // Every replacement uses a function so String.prototype.replace never
  // interprets $$, $&, $` or $' inside the substituted JSON. Theme text is
  // user-controlled (theme.json legitimately allows "$"), and a literal-string
  // replacement would splice the template source back into the payload -- a
  // stray "$`" produced a SyntaxError, while "$&"/"$$" silently corrupted the
  // theme name.
  // Substitute once. Chaining replacements after inserting multi-MiB
  // artwork repeatedly flattens the entire script and revisits user text.
  const inputs = { CSS: combinedCss, THEME: payloadTheme,
    VERSION: SKIN_VERSION, STYLE_REVISION: styleRevision, PAYLOAD_REVISION: revision };
  const payload = template.replace(/__DREAM_SKIN_([A-Z0-9_]+)_JSON__/g, (token, key) => {
    if (key === "ART") return artLiteral;
    return Object.hasOwn(inputs, key) ? JSON.stringify(inputs[key]) : token;
  });
  // Defence in depth for every caller, not just --check-payload: a template
  // splice leaves an unreplaced placeholder token behind and usually breaks the
  // syntax outright, so refuse to hand a corrupted script to the renderer.
  if (/__DREAM_SKIN_[A-Z0-9_]+_JSON__/.test(payload)) {
    throw new Error("Payload placeholders were not fully replaced");
  }
  try {
    // Compile-only: this parses the payload and discards the result. It never
    // runs the renderer script here.
    new Function(payload);
  } catch (error) {
    throw new Error(`Payload failed to parse as JavaScript: ${error.message}`);
  }
  const { imageBytes: _imageBytes, ...themeState } = loadedTheme;
  return { ...themeState, theme, workSelection, workWarning, usesBackdrop: Boolean(backdrop), payload, revision, video: normalizedVideo };
}

async function fileExists(filePath) {
  if (!filePath) return false;
  try {
    return (await fs.stat(filePath)).isFile();
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function readThemeSourceStamp(loadedTheme) {
  const [themeStat, imageStat, cssStat] = await Promise.all([
    fs.stat(loadedTheme.themePath),
    fs.stat(loadedTheme.imagePath),
    fs.stat(path.join(path.dirname(loadedTheme.themePath), "theme.css")).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    }),
  ]);
  return `${themeStat.size}:${themeStat.mtimeMs}:${imageStat.size}:${imageStat.mtimeMs}:` +
    (cssStat ? `${cssStat.size}:${cssStat.mtimeMs}` : "none");
}

// Reuse the existing watcher polling and strong audit. Do not read or
// re-encode the work image on each tick, or reinject on a widget-only edit.
export async function refreshWallpaperPayload(themeDir, current, videoConfig, audit = false) {
  const selection = await wallpaperWork(themeDir, current.workSelection);
  if (!audit && selection === current.workSelection) {
    const stamp = await readThemeSourceStamp(current).catch(() => null);
    if (stamp === current.sourceStamp) return current;
  }
  const theme = await loadTheme(themeDir);
  const result = await wallpaperBackdrop(selection);
  const warning = selection?.warning ?? result?.warning;
  if (warning?.endsWith("-read-busy") && current.usesBackdrop) {
    // Keep an already displayed image during a transient lock. Leave its
    // previous stamp intact so the next watch pass will retry the read.
    throw new Error(warning);
  }
  const backdrop = warning ? null : result;
  // On a strong audit, validate the asset again, but avoid rebuilding the
  // full script if only the work's widgets or its file timestamps changed.
  const sameArt = backdrop
    ? current.usesBackdrop && wallpaperArtKey(backdrop.bytes) === current.theme.artKey
    : !current.usesBackdrop;
  if (theme.fingerprint !== current.fingerprint || !sameArt) {
    return buildWallpaperPayload(theme, videoConfig, selection, result);
  }
  current.workWarning = warning;
  current.workSelection = selection;
  current.sourceStamp = theme.sourceStamp;
  return current;
}

// Windows of Codex that never show its main screen: the pet, the prepared detached window,
// the quick entry and dictation. They get neither wallpaper nor theme, like in active-work.mjs.
const SMALL_WINDOW_ROUTE = /^\/(?:avatar-overlay|detached-window|spotlight|global-dictation)(?:[/?]|$)/;

// waitMs: let the page itself watch for its interface to appear. Asking again and
// again from outside would queue behind the work of a starting Codex each time.
export async function probeSession(session, includeStructure = false, waitMs = 0) {
  const probe = probeExpression(includeStructure);
  if (!(waitMs > 0)) return session.evaluate(probe);
  return session.evaluate(`new Promise((resolve) => {
    const end = performance.now() + ${Math.round(waitMs)};
    const check = () => {
      let probe = null;
      try { probe = ${probe}; } catch {}
      if (probe?.codex || probe?.excludedPetSurface || performance.now() >= end) resolve(probe);
      else setTimeout(check, 60);
    };
    check();
  })`, waitMs + 10000);
}

function probeExpression(includeStructure) {
  return `(() => {
    const initialRoute = new URLSearchParams(String(location.search || ''))
      .get('initialRoute') || '';
    const pathname = String(location.pathname || '');
    const excludedPetSurface = location.protocol === 'app:' && (
      pathname.endsWith('/avatar-overlay-composition-surface.html') || ${SMALL_WINDOW_ROUTE}.test(initialRoute)
    );
    const genericCodexSurface = () => {
      if (location.protocol !== 'app:') return false;
      const main = document.querySelector('main, [role="main"]');
      const input = document.querySelector('textarea, [contenteditable="true"], [role="textbox"]');
      const branded = Boolean(document.querySelector(
        ${stableTestidLiteral("app-shell-header-context-menu-surface")},
      ));
      return Boolean(main && input && branded);
    };
    const markers = {
      shell: Boolean(document.querySelector(${selectorLiteral("shell-main")})),
      sidebar: Boolean(document.querySelector(${selectorLiteral("left-panel")})),
      composer: Boolean(document.querySelector(${selectorLiteral("composer-chrome")})),
      main: Boolean(document.querySelector(${selectorLiteral("home-route")})),
      generic: genericCodexSurface(),
    };
    const settings = Boolean(document.querySelector(${selectorLiteral("settings-panel")})) ||
      Boolean(document.querySelector(${selectorLiteral("appearance-radio")})) ||
      Boolean(document.querySelector(${stableTestidLiteral("theme-preview")}));
    const visible = node => !node.closest('[hidden], [aria-hidden="true"]') &&
      (typeof node.checkVisibility !== 'function' || node.checkVisibility({ checkVisibilityCSS: true }));
    const shell = [...document.querySelectorAll(${selectorLiteral("shell-main")})].find(visible);
    const routeVisible = selector => Boolean(shell && (shell.matches(selector) ||
      [...shell.querySelectorAll(selector)].some(visible)));
    const home = routeVisible(${selectorLiteral("home-route")});
    const chat = routeVisible(${selectorLiteral("thread-surface")});
    const settingsVisible = [...document.querySelectorAll(${selectorLiteral("settings-panel")})].some(visible);
    const scene = !excludedPetSurface && location.protocol === 'app:' && !settingsVisible && home !== chat
      ? (home ? 'home' : 'chat') : null;
    const codex = !excludedPetSurface && location.protocol === 'app:' &&
      ((markers.shell && markers.sidebar) || settings || markers.main || markers.generic);
    // Browser sign-in can show progress for minutes. Unmarked welcome pages still need to finish loading.
    const signIn = !codex && !excludedPetSurface && !initialRoute && location.protocol === 'app:' && document.readyState === 'complete' &&
      !document.body?.hasAttribute('data-desktop-starting') && !Object.values(markers).some(Boolean) &&
      (!pathname.endsWith('.html') || pathname === '/index.html') &&
      !document.querySelector(${stableTestidLiteral("app-shell-header-context-menu-surface")}) &&
      !document.querySelector(${selectorLiteral("thread-surface")}) &&
      !document.querySelector('textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], [role="textbox"]') &&
      (document.querySelector('[data-desktop-login-surface]') ||
        ![...document.querySelectorAll('[role="progressbar"], progress')].some(visible)) &&
      [...document.querySelectorAll('button:not(:disabled):not([aria-disabled="true"])')].some(visible);
    let structure;
    if (${includeStructure === true} && scene !== null) {
      const sidebar = document.querySelector(${selectorLiteral("left-panel")});
      const composerSelector = ${selectorLiteral("composer-chrome")};
      const composers = [...(scene === 'chat' ? shell : document).querySelectorAll(composerSelector)].filter(visible);
      const composer = scene === 'chat' && composers.length !== 1 ? null : composers[0];
      const controls = composer ? [...composer.querySelectorAll('button, [role="button"]')].filter(visible) : [];
      const classify = control => {
        const values = [control.getAttribute('data-testid'), control.getAttribute('aria-label'), control.getAttribute('title')];
        if (values.some(value => /^(?:composer[-_])?stop(?:[-_]button)?$|^stop (?:generating|response|generation)$|^停止(?:生成|响应)?$/i.test(value ?? ''))) return 'stop';
        if (values.some(value => /^(?:composer[-_])?(?:send|submit)(?:[-_]button)?$|^send message$|^发送(?:消息)?$/i.test(value ?? '')) || control.type === 'submit') return 'send';
        return null;
      };
      structure = {
        applicationHost: location.host === '-' || location.host === 'codex' ? location.host : 'unrecognized',
        indexDocument: pathname === '/index.html',
        routeSource: initialRoute ? 'initial-route' : 'path',
        sidebarPresent: Boolean(sidebar),
        sidebarThreadLinkCount: sidebar?.querySelectorAll('a[href*="/thread/"], a[href*="/threads/"], [data-thread-id]').length ?? 0,
        composerControlCount: controls.length,
        finalAssistantMarkerCount: scene === 'chat' ? [...shell.querySelectorAll(
          '.thread-scroll-container [data-local-conversation-final-assistant]',
        )].filter(visible).length : 0,
        composerActions: controls.flatMap(control => {
          const kind = classify(control);
          return kind ? [{ kind, disabled: control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true',
            hasAccessibleLabel: control.hasAttribute('aria-label') || control.hasAttribute('aria-labelledby') }] : [];
        }),
      };
    }
    return {
      markers,
      scene,
      structure,
      excludedPetSurface,
      // A Codex application document whose interface has not rendered yet.
      appDocument: !excludedPetSurface && location.protocol === 'app:',
      signIn,
      documentHidden: document.visibilityState === 'hidden',
      codex,
    };
  })()`;
}

async function waitForCodexProbe(session, timeoutMs = 1800) {
  const startedAt = Date.now();
  let probe = null;
  while (true) {
    const remaining = timeoutMs - (Date.now() - startedAt);
    try {
      probe = await probeSession(session, false, Math.min(1000, Math.max(0, remaining)));
      if (probe?.codex || probe?.excludedPetSurface) return probe;
    } catch {
      // The renderer may be between documents while the early payload waits.
    }
    if (Date.now() - startedAt >= timeoutMs || session.closed) return probe;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function connectTarget(target, port) {
  return new CdpSession(target, port).open();
}

function unavailableNativeWindow(error) {
  const message = String(error?.message ?? "");
  const cdpCode = Number(error?.cdpCode);
  const withoutCode = message.replace(/\s*\(-?\d+\)\s*$/, "").trim();
  const domainUnsupported = cdpCode === -32601
    || /\(-32601\)\s*$/.test(message)
    || /^method(?: ['"]Browser\.getWindowForTarget['"])? not found$/i.test(withoutCode)
    || /^['"]?Browser\.getWindowForTarget['"]? (?:wasn't|was not) found$/i.test(withoutCode);
  // Codex 26.721.x (Chrome/150) answers -32000 "Browser window not found" for
  // the app's real, focused, on-screen window -- verified live via CDP: the
  // error is identical before and after actually activating the window, while
  // documentVisibility correctly flips hidden -> visible. The domain exists but
  // this build never resolves a window for our target, so -32000 is exactly as
  // uninformative here as -32601 elsewhere. Treat both the same way and lean on
  // documentVisible, which stays a hard requirement in windowPass below, as the
  // real visibility signal. Matches macOS classifyNativeWindowError. See #256.
  const windowNotFound = cdpCode === -32000
    || /\(-32000\)\s*$/.test(message)
    || /^browser window not found$/i.test(withoutCode)
    || /^no window with given target found$/i.test(withoutCode);
  return {
    pass: false,
    bound: false,
    unsupported: domainUnsupported || windowNotFound,
    reason: domainUnsupported ? "browser-window-api-unavailable"
      : windowNotFound ? "browser-window-not-found"
      : "target-window-unavailable",
  };
}

export async function inspectTargetWindow(session, targetId) {
  if (typeof targetId !== "string" || !BROWSER_ID_PATTERN.test(targetId)) {
    return { pass: false, bound: false, reason: "invalid-target-id" };
  }

  let binding;
  try {
    binding = await session.send("Browser.getWindowForTarget", { targetId });
  } catch (error) {
    return unavailableNativeWindow(error);
  }
  if (!Number.isInteger(binding?.windowId) || binding.windowId <= 0) {
    return { pass: false, bound: false, reason: "invalid-window-binding" };
  }

  let latest;
  try {
    latest = await session.send("Browser.getWindowBounds", { windowId: binding.windowId });
  } catch (error) {
    return unavailableNativeWindow(error);
  }
  const bounds = { ...(binding.bounds ?? {}), ...(latest?.bounds ?? {}) };
  const state = typeof bounds.windowState === "string" ? bounds.windowState : null;
  const width = Number.isFinite(bounds.width) ? Number(bounds.width) : null;
  const height = Number.isFinite(bounds.height) ? Number(bounds.height) : null;
  const statePass = VISIBLE_WINDOW_STATES.has(state);
  const boundsPass = width !== null && height !== null &&
    width >= MIN_RENDERER_VIEWPORT_WIDTH && height >= MIN_RENDERER_VIEWPORT_HEIGHT;
  return {
    pass: statePass && boundsPass,
    bound: true,
    windowId: binding.windowId,
    state,
    width,
    height,
    reason: !statePass ? "window-not-visible" : !boundsPass ? "window-bounds-too-small" : null,
  };
}

export async function connectCodexTargets(port, timeoutMs, expectedBrowserId, readOnly = false, includeStructure = false) {
  const deadline = Date.now() + timeoutMs;
  // While Codex starts, a page can look for a moment as if it waited for somebody to sign in.
  const settleMs = Math.min(5000, timeoutMs / 2);
  let signInSince = new Map();
  let signIn;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const targets = await listAppTargets(port, expectedBrowserId);
      const connected = [];
      const asking = [];
      for (const target of targets) {
        let session;
        try {
          session = await connectTarget(target, port);
          const probe = await probeSession(session, includeStructure);
          if (probe?.codex) connected.push({ target, session, probe });
          else {
            if (!readOnly && probe?.excludedPetSurface && !await cleanupExcludedSurface(session)) {
              throw new Error("Excluded Pet surface cleanup did not verify");
            }
            session.close();
            if (probe?.signIn) asking.push({ targetId: target.id, result: { documentHidden: probe.documentHidden } });
          }
        } catch (error) {
          session?.close();
          lastError = error;
        }
      }
      if (connected.length) return connected;
      lastError = new Error("No page matched the expected Codex shell markers");
      // Only consecutive observations of the same page count, even when windows overlap.
      const now = Date.now();
      signInSince = new Map(asking.map(({ targetId }) => [targetId, signInSince.get(targetId) ?? now]));
      if (asking.some(({ targetId }) => now - signInSince.get(targetId) >= settleMs)) {
        signIn = asking;
        break;
      }
    } catch (error) {
      if (error instanceof CdpIdentityMismatchError) throw error;
      signInSince.clear();
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  if (signIn) throw Object.assign(new Error("Codex waits for somebody to sign in"), { signIn });
  throw new Error(`No verified Codex renderer on 127.0.0.1:${port}: ${lastError?.message ?? "timed out"}`);
}

// A load event and the watcher audit can race before the first byte has
// reached the renderer. The per-document upload marker doesn't exist yet.
// Share a matching transfer, but never coalesce different revisions.
const videoWriters = new WeakMap();
async function writeVideoOnce(session, payload, videoConfig, run) {
  if (!videoConfig) return run();
  const active = videoWriters.get(session);
  if (active) {
    if (active.payload === payload && active.videoConfig === videoConfig) return active.task;
    await active.task.catch(() => {});
    return writeVideoOnce(session, payload, videoConfig, run);
  }
  const task = Promise.resolve().then(run);
  videoWriters.set(session, { payload, videoConfig, task });
  try { return await task; }
  finally { videoWriters.delete(session); }
}

export async function applyToSession(session, payload, videoConfig = null, reportVideo) {
  const outcome = await writeVideoOnce(session, payload, videoConfig, () =>
    onCodexDocument(session, () => !session.closed, page => installPayload(page, payload, videoConfig, reportVideo)));
  if (!outcome) throw new Error("Current document is not a verified Codex surface");
  return outcome.value;
}

// Runs in the pinned document. Keep the old renderer (including its observers,
// stylesheet and Blob) intact until the replacement has decoded a frame.
function prepareVideoReplacement(token) {
  const previous = window.__CODEX_DREAM_SKIN_STATE__;
  if (!previous?.cleanup || window.__CODEX_DREAM_SKIN_DISABLED__) return false;
  previous.pendingVideo?.cancel();
  const pending = previous.pendingVideo = {
    installToken: token,
    cancel() {
      if (previous.pendingVideo !== pending) return;
      delete previous.pendingVideo;
      clearTimeout(pending.expiry);
      pending.frame?.removeAttribute('src');
      if (pending.videoBlobUrl) URL.revokeObjectURL(pending.videoBlobUrl);
    },
    attachVideoBlob(url) {
      const frame = pending.frame = document.createElement('video');
      frame.muted = true;
      frame.preload = 'auto';
      return new Promise((resolve,reject) => {
        const finish = ok => {
          clearTimeout(timer);
          frame.oncanplay = frame.onerror = null;
          if (ok) resolve(true);
          else reject(Error('Video decode failed or not playable'));
        };
        const timer = setTimeout(() => finish(false), 8000);
        frame.onerror = () => finish(false);
        frame.oncanplay = () => finish(true);
        frame.src = url;
      });
    },
  };
  // A terminated uploader cannot clean up a partial transfer itself.
  pending.expiry = setTimeout(pending.cancel, 200000);
  return true;
}

async function installPayload(page, payload, videoConfig, reportVideo) {
  if (!videoConfig) return page.evaluate(payload);
  const { installVideoBlob } = await import("./video-blob.mjs");
  const stageToken = randomUUID();
  const token = JSON.stringify(stageToken);
  const staged = await page.evaluate(`(${prepareVideoReplacement.toString()})(${token})`);
  let result;
  if (staged) {
    try {
      await installVideoBlob(page, videoConfig, reportVideo, stageToken);
      result = await page.evaluate(`(() => {
        const old = window.__CODEX_DREAM_SKIN_STATE__;
        const ready = old?.pendingVideo;
        if (window.__CODEX_DREAM_SKIN_DISABLED__ || ready?.installToken !== ${token} ||
            !ready.videoBlobUrl || ready.frame?.readyState < 2) throw Error("Video replacement superseded");
        clearTimeout(ready.expiry);
        delete old.pendingVideo;
        old.preparedFrame = ready.frame;
        try {
          const result = (
${payload}
          );
          const current = window.__CODEX_DREAM_SKIN_STATE__;
          if (current?.videoFrame !== ready.frame) throw Error("Video replacement failed");
          current.videoBlobUrl = ready.videoBlobUrl;
          current.videoBlobKey = ready.videoBlobKey;
          current.videoVisibilityHandler();
          return result;
        } catch (error) {
          URL.revokeObjectURL(ready.videoBlobUrl);
          throw error;
        } finally { delete old.preparedFrame; }
      })()`);
    } finally {
      await page.evaluate(`(() => {
        const pending = window.__CODEX_DREAM_SKIN_STATE__?.pendingVideo;
        if (pending?.installToken === ${token}) pending.cancel();
      })()`).catch(() => {});
    }
  } else {
    result = await page.evaluate(payload);
    await installVideoBlob(page, videoConfig, reportVideo);
  }
  reportVideo?.("attached", videoConfig.fileSize, videoConfig.fileSize);
  return result;
}

async function onCodexDocument(session, isCurrent, run) {
  if (!isCurrent()) return null;
  const page = session.pinDocument ? await session.pinDocument(isCurrent) : session;
  try {
    const probe = await probeSession(page);
    if (!probe?.codex || !isCurrent()) return null;
    return { value: await run(page) };
  } finally {
    if (page !== session) await page.release();
  }
}

export async function reapplyToSession(session, payload, videoConfig = null, isCurrent = () => !session.closed) {
  return Boolean(await writeVideoOnce(session, payload, videoConfig, () =>
    onCodexDocument(session, isCurrent, page => installPayload(page, payload, videoConfig))));
}

// Pages whose video could no longer be read from disk. They get a copy instead.
const unreadableFiles = new WeakSet();

export async function maintainSession(session, payload, videoConfig = null) {
  const active = videoWriters.get(session);
  if (active) return Boolean(await active.task);
  const fromFile = Boolean(videoConfig?.filePath) && !unreadableFiles.has(session);
  const present = await session.evaluate(`(() => {
    const state = window.__CODEX_DREAM_SKIN_STATE__;
    if (typeof state?.ensure !== "function" || window.__CODEX_DREAM_SKIN_DISABLED__) return false;
    state.ensure({root: true});
    if (${fromFile} && state.videoBlobUrl && !state.videoUpload && state.videoFrame?.error) {
      URL.revokeObjectURL(state.videoBlobUrl);
      state.videoBlobUrl = state.videoBlobKey = null;
      return "broken-file";
    }
    if (${Boolean(videoConfig)} && !state.videoBlobUrl && !state.videoUpload) return "missing-blob";
    return true;
  })()`);
  if (present === "broken-file") unreadableFiles.add(session);
  if (present === "missing-blob" || present === "broken-file") {
    const { installVideoBlob } = await import("./video-blob.mjs");
    // A plain copy of the configuration has no file path, see normalizeVideoPayloadConfig.
    const source = unreadableFiles.has(session) ? { ...videoConfig } : videoConfig;
    return Boolean(await writeVideoOnce(session, payload, videoConfig, () =>
      onCodexDocument(session, () => !session.closed, page => installVideoBlob(page, source))));
  }
  if (present) return true;
  // A reload can finish before the load listener is attached. Never reapply
  // to an unrelated page or an excluded pet surface on the same target.
  return reapplyToSession(session, payload, videoConfig);
}

export function earlyPayloadFor(payload, revision) {
  return `(() => {
    if (location.protocol !== "app:" || (window.top && window.top !== window)) return;
    const route = new URLSearchParams(location.search || "").get("initialRoute") || "";
    if (String(location.pathname || "").endsWith("/avatar-overlay-composition-surface.html") ||
        ${SMALL_WINDOW_ROUTE}.test(route)) return;
    const generationKey = "__CODEX_DREAM_SKIN_EARLY_GENERATION__";
    const appliedKey = "__CODEX_DREAM_SKIN_EARLY_APPLIED__";
    const generation = ${JSON.stringify(revision)};
    const stopKey = "__CODEX_DREAM_SKIN_EARLY_STOP__";
    if (typeof window[stopKey] === "function") window[stopKey]();
    if (window.__CODEX_DREAM_SKIN_DISABLED__) return;
    window[generationKey] = generation;
    let bootstrapTimer = null;
    let timeout = null;
    const stop = () => {
      if (bootstrapTimer) clearInterval(bootstrapTimer);
      bootstrapTimer = null;
      if (timeout) clearTimeout(timeout);
      timeout = null;
      document.removeEventListener?.("DOMContentLoaded", install);
      if (window[stopKey] === stop) delete window[stopKey];
    };
    const hasCodexSurface = () => {
      if (location.protocol !== "app:") return false;
      const shell = document.querySelector(${selectorLiteral("shell-main")});
      const sidebar = document.querySelector(${selectorLiteral("left-panel")});
      const main = document.querySelector(${selectorLiteral("home-route")});
      const settings = document.querySelector(${selectorLiteral("settings-panel")}) ||
        document.querySelector(${selectorLiteral("appearance-radio")}) ||
        document.querySelector(${stableTestidLiteral("theme-preview")});
      const genericMain = document.querySelector('main, [role="main"]');
      const genericInput = document.querySelector('textarea, [contenteditable="true"], [role="textbox"]');
      const branded = Boolean(document.querySelector(
        ${stableTestidLiteral("app-shell-header-context-menu-surface")},
      ));
      return Boolean((shell && sidebar) || settings || main ||
        (genericMain && genericInput && branded));
    };
    const install = () => {
      if (window.__CODEX_DREAM_SKIN_DISABLED__ || window[generationKey] !== generation) { stop(); return true; }
      const root = document.documentElement;
      // The shared renderer can install against documentElement before body is
      // committed; requiring body here would create a visible unskinned first
      // frame on cold navigation.
      if (!root || !hasCodexSurface()) return false;
      stop();
      ${payload};
      window[appliedKey] = generation;
      return true;
    };
    window[stopKey] = stop;
    if (install()) return;
    document.addEventListener?.("DOMContentLoaded", install, { once: true });
    bootstrapTimer = setInterval(install, 250);
    // A cache-bypassing reload can take well over 10 s before the Codex shell exists;
    // giving up early left the wallpaper to the 10 s health audit and a reconnect (TASK-114).
    timeout = setTimeout(stop, 45000);
  })()`;
}

async function registerEarlyPayload(session, payload, revision) {
  const result = await session.send("Page.addScriptToEvaluateOnNewDocument", {
    source: earlyPayloadFor(payload, revision),
  });
  return result.identifier ?? null;
}

async function removeEarlyPayload(session, identifier) {
  if (!identifier || session.closed) return;
  await session.send("Page.removeScriptToEvaluateOnNewDocument", { identifier }).catch(() => {});
}


function nextOperationToken() {
  operationSequence += 1;
  return `${process.pid}:${Date.now()}:${operationSequence}`;
}

export function shouldShowOperationUi(options) {
  return !options.silentUi && (options.mode === "once" || options.mode === "remove");
}

// Load artwork only for a visible operation. Progress updates reuse the mounted
// meter so that the icon is sent once per renderer, including after a reload.
let operationArtwork;
function loadOperationArtwork() {
  return operationArtwork ??= Promise.all([
    import("../minecodex/icon-progress.cjs"),
    fs.readFile(path.join(root, "..", "appearance", "skin-manager.ico")),
  ]).then(([{ default: factory }, icon]) => ({
    factory: factory.toString(),
    url: "data:image/x-icon;base64," + icon.toString("base64"),
  }));
}

function operationUiExpression(action, token, state = "loading", message = "", percent = 0, artwork) {
  const config = { action, token, state, message, percent: state === "success" ? 100 : percent };
  return `(() => {
    const config = ${JSON.stringify(config)};
    const hostId = ${JSON.stringify(OPERATION_UI_HOST_ID)};
    const registryKey = ${JSON.stringify(OPERATION_UI_REGISTRY_KEY)};
    const css = ${JSON.stringify(OPERATION_UI_CSS)};
    const revealDelayMs = 16;
    const minimumLoadingMs = 700;
    const stateTtl = (value) => value === "loading" ? 180000
      : value === "success" ? 1800 : value === "cancelled" ? 2400 : 6000;
    const issuedAt = (value) => Number(String(value).split(":")[1]) || 0;
    const positionInMainArea = (host) => {
      const main = document.querySelector(${selectorLiteral("shell-main")}) ||
        document.querySelector("main") ||
        document.querySelector('[role="main"]') || document.documentElement;
      const rect = main.getBoundingClientRect();
      const top = Math.max(0, rect.top);
      const left = Math.max(0, rect.left);
      const width = Math.max(1, Math.min(innerWidth - left, rect.width || innerWidth));
      const height = Math.max(1, Math.min(innerHeight - top, rect.height || innerHeight));
      host.style.setProperty("--dream-skin-operation-top", String(top) + "px");
      host.style.setProperty("--dream-skin-operation-left", String(left) + "px");
      host.style.setProperty("--dream-skin-operation-width", String(width) + "px");
      host.style.setProperty("--dream-skin-operation-height", String(height) + "px");
    };
    const clearTimer = (timer) => { if (timer) clearTimeout(timer); };
    const removeHost = (expectedToken, force = false) => {
      const host = document.getElementById(hostId);
      const registry = window[registryKey];
      if (!force && host?.dataset.operationToken !== expectedToken) return false;
      if (!force && registry?.token && registry.token !== expectedToken) return false;
      clearTimer(registry?.showTimer);
      clearTimer(registry?.expiryTimer);
      clearTimer(registry?.terminalTimer);
      host?.remove();
      if (force || registry?.token === expectedToken) delete window[registryKey];
      return true;
    };
    if (config.action === "clear") {
      removeHost("", true);
      return { visible: false, cleared: true };
    }
    if (config.action === "hide") {
      return { visible: false, removed: removeHost(config.token) };
    }
    let host = document.getElementById(hostId);
    if (config.action === "show") {
      const currentIssuedAt = Number(host?.dataset.operationIssuedAt || 0);
      if (host?.dataset.operationToken !== config.token && currentIssuedAt > issuedAt(config.token)) {
        return { visible: false, stale: true };
      }
      removeHost("", true);
      host = document.createElement("div");
      host.id = hostId;
      host.dataset.operationToken = config.token;
      host.dataset.operationIssuedAt = String(issuedAt(config.token));
      host.dataset.state = config.state;
      host.setAttribute("role", "status");
      host.setAttribute("aria-live", "polite");
      host.setAttribute("aria-atomic", "true");
      const rgb = getComputedStyle(document.body || document.documentElement).backgroundColor.match(/\\d+(?:\\.\\d+)?/g)?.map(Number);
      const light = rgb?.length >= 3
        ? (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) > 150
        : matchMedia("(prefers-color-scheme: light)").matches;
      host.dataset.tone = light ? "light" : "dark";
      positionInMainArea(host);
      const shadow = host.attachShadow({ mode: "open" });
      const styleNode = document.createElement("style");
      styleNode.textContent = css;
      const statusNode = document.createElement("div");
      statusNode.className = "status";
      const createProgress = ${artwork?.factory ?? "null"};
      const meter = createProgress("加载进度", ${JSON.stringify(artwork?.url || "")});
      const indicator = document.createElement("span");
      indicator.className = "indicator";
      indicator.setAttribute("aria-hidden", "true");
      const messageNode = document.createElement("span");
      messageNode.className = "message";
      messageNode.textContent = config.message;
      statusNode.append(meter, indicator, messageNode);
      shadow.append(styleNode, statusNode);
      document.documentElement.append(host);
      meter.setProgress(config.percent);
      const registry = {
        token: config.token,
        meter,
        startedAt: Date.now(),
        showTimer: null,
        expiryTimer: null,
        terminalTimer: null,
      };
      registry.showTimer = setTimeout(() => {
        const current = document.getElementById(hostId);
        if (current?.dataset.operationToken === config.token) current.dataset.visible = "true";
      }, revealDelayMs);
      registry.expiryTimer = setTimeout(() => removeHost(config.token), stateTtl(config.state));
      window[registryKey] = registry;
      return { visible: true, state: config.state };
    }
    if (!host || host.dataset.operationToken !== config.token) {
      return { visible: false, stale: true };
    }
    const registry = window[registryKey];
    clearTimer(registry?.terminalTimer);
    clearTimer(registry?.expiryTimer);
    positionInMainArea(host);
    const terminal = config.state === "success" || config.state === "error" || config.state === "cancelled";
    const remainingLoadingMs = terminal && host.dataset.state === "loading" && registry?.startedAt
      ? Math.max(0, registry.startedAt + minimumLoadingMs - Date.now())
      : 0;
    if (remainingLoadingMs > 0 && registry?.token === config.token) {
      registry.terminalTimer = setTimeout(() => {
        const current = document.getElementById(hostId);
        const currentRegistry = window[registryKey];
        if (current?.dataset.operationToken !== config.token || currentRegistry?.token !== config.token) return;
        current.dataset.state = config.state;
        current.dataset.visible = "true";
        currentRegistry.meter?.setProgress(config.percent);
        const currentMessage = current.shadowRoot?.querySelector(".message");
        if (currentMessage) currentMessage.textContent = config.message;
        clearTimer(currentRegistry.expiryTimer);
        currentRegistry.expiryTimer = setTimeout(() => removeHost(config.token), stateTtl(config.state));
      }, remainingLoadingMs);
      return { visible: true, state: "loading", deferred: true };
    }
    host.dataset.state = config.state;
    host.dataset.visible = "true";
    const messageNode = host.shadowRoot?.querySelector(".message");
    if (messageNode) messageNode.textContent = config.message;
    if (registry?.token === config.token) {
      registry.meter?.setProgress(config.percent);
      registry.expiryTimer = setTimeout(() => removeHost(config.token), stateTtl(config.state));
    }
    return { visible: true, state: config.state };
  })()`;
}

async function updateOperationUi(session, action, token, state, message, timeoutMs = 10000, percent = 0) {
  if (session.closed) return false;
  const artwork = action === "show" ? await loadOperationArtwork() : null;
  const result = await session.evaluate(
    operationUiExpression(action, token, state, message, percent, artwork),
    timeoutMs,
  );
  return Boolean(result?.visible || result?.cleared || result?.removed);
}

async function bestEffortOperationUi(session, action, token, state, message, timeoutMs = 10000, percent = 0) {
  try {
    return await updateOperationUi(session, action, token, state, message, timeoutMs, percent);
  } catch (error) {
    console.error(`[dream-skin] client status unavailable: ${error.message}`);
    return false;
  }
}

export async function presentOperationUi(session, token, state, message, timeoutMs = 10000, percent = 0) {
  if (await bestEffortOperationUi(session, "update", token, state, message, timeoutMs, percent)) return true;
  return bestEffortOperationUi(session, "show", token, state, message, timeoutMs, percent);
}

export async function removeFromSession(session) {
  return session.evaluate(`(() => {
    window.__CODEX_DREAM_SKIN_DISABLED__ = true;
    delete window.__CODEX_DREAM_SKIN_EARLY_GENERATION__;
    delete window.__CODEX_DREAM_SKIN_EARLY_APPLIED__;
    const stopEarly = window.__CODEX_DREAM_SKIN_EARLY_STOP__;
    if (typeof stopEarly === "function") stopEarly();
    const state = window.__CODEX_DREAM_SKIN_STATE__;
    let cleaned = false;
    try { cleaned = Boolean(state?.cleanup && state.cleanup()); } catch {}
    if (cleaned) return true;
    const root = document.documentElement;
    for (const attribute of [...(root?.attributes || [])]) {
      if (attribute.name.startsWith('data-dream-')) root.removeAttribute(attribute.name);
    }
    for (const property of [...(root?.style || [])]) {
      if (property.startsWith('--dream-') || property.startsWith('--ds-')) {
        root.style.removeProperty(property);
      }
    }
    for (const node of document.querySelectorAll('[data-ds-part]')) {
      node.removeAttribute('data-ds-part');
    }
    const sheets = window.__CODEX_DREAM_SKIN_STYLE_SHEETS__;
    if (sheets && 'adoptedStyleSheets' in document) {
      document.adoptedStyleSheets = [...document.adoptedStyleSheets]
        .filter((sheet) => !sheets.has(sheet));
    }
    delete window.__CODEX_DREAM_SKIN_STYLE_SHEETS__;
    try { if (state?.artUrl) URL.revokeObjectURL(state.artUrl); } catch {}
    try { if (state?.videoBlobUrl) URL.revokeObjectURL(state.videoBlobUrl); } catch {}
    if (state) delete state.videoUpload;
    for (const id of ['codex-dream-skin-video-frame','codex-dream-skin-video-overlay','codex-dream-skin-image']) {
      const media = document.getElementById(id);
      try { media?.pause?.(); media?.removeAttribute('src'); media?.load?.(); } catch {}
      media?.remove();
    }
    document.getElementById('codex-dream-skin-style')?.remove();
    delete window.__CODEX_DREAM_SKIN_STATE__;
    return true;
  })()`);
}

async function verifyRemovedSession(session) {
  return session.evaluate(`(() => {
    const root = document.documentElement;
    const hasAttributes = [...root.attributes].some((attribute) =>
      attribute.name.startsWith('data-dream-'));
    const hasVariables = [...root.style].some((property) =>
      property.startsWith('--dream-') || property.startsWith('--ds-'));
    const hasParts = Boolean(document.querySelector('[data-ds-part]'));
    const sheets = window.__CODEX_DREAM_SKIN_STYLE_SHEETS__;
    const hasSheets = Boolean(sheets?.size && 'adoptedStyleSheets' in document &&
      [...document.adoptedStyleSheets].some((sheet) => sheets.has(sheet)));
    return !hasAttributes && !hasVariables && !hasParts && !hasSheets &&
      !document.getElementById('codex-dream-skin-style') &&
      !document.getElementById('codex-dream-skin-video-frame') &&
      !document.getElementById('codex-dream-skin-video-overlay') &&
      !document.getElementById('codex-dream-skin-image') &&
      !window.__CODEX_DREAM_SKIN_STATE__;
  })()`);
}

export async function cleanupExcludedSurface(session) {
  if (!await removeFromSession(session)) return false;
  return verifyRemovedSession(session);
}

export async function verifySession(
  session,
  targetId,
  expectedThemeId = null,
  expectedRevision = null,
  expectedVideo = false,
) {
  const nativeWindow = await inspectTargetWindow(session, targetId);
  return session.evaluate(`(() => {
    const box = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const opacity = Number.parseFloat(style.opacity);
      const right = Number.isFinite(r.right) ? r.right : r.x + r.width;
      const bottom = Number.isFinite(r.bottom) ? r.bottom : r.y + r.height;
      let cssVisible = r.width > 0 && r.height > 0 && style.display !== 'none' &&
        style.visibility !== 'hidden' && style.visibility !== 'collapse' &&
        style.contentVisibility !== 'hidden' && (!Number.isFinite(opacity) || opacity > 0);
      try {
        if (typeof node.checkVisibility === 'function') {
          cssVisible = cssVisible && node.checkVisibility({
            checkOpacity: true,
            checkVisibilityCSS: true,
          });
        }
      } catch {}
      const intersectsViewport = right > 0 && bottom > 0 && r.x < innerWidth && r.y < innerHeight;
      return {
        x: Math.round(r.x), y: Math.round(r.y),
        width: Math.round(r.width), height: Math.round(r.height),
        visible: Boolean(node.isConnected !== false && cssVisible && intersectsViewport),
      };
    };
    const visibleMatch = (selector) => [...document.querySelectorAll(selector)]
      .find((node) => box(node)?.visible) ?? null;
    const homeIndicator = visibleMatch(${selectorLiteral("home-icon")});
    const homeSignal = homeIndicator ?? visibleMatch(${selectorLiteral("game-source")}) ??
      visibleMatch(${selectorLiteral("home-suggestions")});
    const homeRoute = homeSignal?.closest('[role="main"]') ?? null;
    // Codex 26.721.x can render the home content before home-icon. Reuse the
    // already-resolved semantic home container so a healthy home session is
    // not rejected solely because the stricter home-icon selector is late.
    const home = visibleMatch(${selectorLiteral("home-route")}) ?? homeRoute;
    const suggestions = home?.querySelector(${selectorLiteral("home-suggestions")}) ?? null;
    const cardButtons = suggestions ? [...suggestions.querySelectorAll('button')] : [];
    const cards = cardButtons.map(box);
    const visibleCards = cards.filter((item) => item?.visible);
    const suggestionLabels = cardButtons.flatMap((button) => {
      const expectedColor = getComputedStyle(button).color;
      return [...button.querySelectorAll('*')]
        .filter((node) => [...node.childNodes].some((child) =>
          child.nodeType === 3 && child.textContent.trim()))
        .map((node) => ({
          ...box(node),
          text: String(node.textContent ?? "").trim().slice(0, 80),
          color: getComputedStyle(node).color,
          expectedColor,
        }));
    });
    const visibleSuggestionLabels = suggestionLabels.filter((item) => item?.visible);
    const suggestionLabelColorsMatch = visibleSuggestionLabels.every((item) =>
      item.color === item.expectedColor);
    const settingsAnchor = document.querySelector(${selectorLiteral("settings-panel")}) ||
      document.querySelector(${selectorLiteral("appearance-radio")}) ||
      document.querySelector(${stableTestidLiteral("theme-preview")});
    const runtime = window.__CODEX_DREAM_SKIN_STATE__;
    const videoFrame = document.getElementById('codex-dream-skin-video-frame');
    const imageLayer = document.getElementById('codex-dream-skin-image');
    const videoState = document.documentElement.getAttribute('data-dream-video-state');
    // A work whose own video fills the window keeps the wallpaper behind it still.
    const covered = Boolean(document.querySelector('video[data-minecodex-wall]'));
    const adopted = runtime?.styleMode === 'adopted' &&
      [...document.adoptedStyleSheets].includes(runtime.styleSheet);
    const fallback = runtime?.styleMode === 'style' &&
      document.getElementById('codex-dream-skin-style') === runtime.styleNode;
    // Codex 26.721+ moved the real home content out of home.firstElementChild's
    // descendant chain: that wrapper now only holds the (usually empty) native
    // .home-banners slot, and the actual content became its sibling instead
    // (see #244). Prefer a sibling of the banner-holding wrapper when present;
    // fall back to the pre-26.721 first-child chain (deepest visible node)
    // otherwise, so older Codex builds keep working unchanged.
    const homeChildren = home?.children ? Array.from(home.children) : [];
    const bannerHolder = homeChildren.find((el) => el.querySelector(${selectorLiteral("home-banners")}));
    const siblingCandidates = homeChildren.filter((el) => el !== bannerHolder).map(box);
    const heroChain = [];
    for (let node = home?.firstElementChild ?? null; node && heroChain.length < 3;
      node = node.firstElementChild) heroChain.push(node);
    const boxableChain = heroChain.filter((node) => typeof node?.getBoundingClientRect === "function");
    const chainCandidates = boxableChain.map(box);
    const hero = siblingCandidates.find((item) => item?.visible && item.width >= 280 && item.height >= 120)
      ?? chainCandidates.findLast((item) => item?.visible)
      ?? siblingCandidates.find((item) => item?.visible)
      ?? box(boxableChain[boxableChain.length - 1]);
    const result = {
      installed: document.documentElement.getAttribute('data-dream-skin') === 'active',
      version: runtime?.version ?? null,
      expectedVersion: ${JSON.stringify(SKIN_VERSION)},
      themeId: runtime?.themeId ?? null,
      revision: runtime?.revision ?? null,
      styleMode: runtime?.styleMode ?? null,
      stylePresent: Boolean(adopted || fallback),
      scope: runtime?.scope ?? null,
      businessClassPollution: [...document.querySelectorAll('[class*="dream-"]')].filter((node) =>
        [...node.classList].some((name) => /^(?:dream-|codex-dream-skin(?:-|$))/.test(name))
      ).length,
      homePresent: Boolean(home),
      suggestionsPresent: Boolean(suggestions),
      homeSurface: box(home),
      settingsAnchor: box(settingsAnchor),
      hero,
      cards,
      visibleCardCount: visibleCards.length,
      suggestionLabels,
      suggestionLabelColorsMatch,
      composer: box(visibleMatch(${selectorLiteral("composer-chrome")})),
      shell: box(visibleMatch(${selectorLiteral("shell-main")})),
      sidebar: box(visibleMatch(${selectorLiteral("left-panel")})),
      genericMain: box(visibleMatch('[data-ds-part="main"], [data-ds-part="home"]')),
      genericInput: box(visibleMatch('[data-ds-part="composer"]')),
      nativeWindow: ${JSON.stringify(nativeWindow)},
      documentVisibility: document.visibilityState ?? null,
      documentHidden: document.hidden === true,
      viewport: { width: innerWidth, height: innerHeight },
      documentOverflow: {
        x: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        y: document.documentElement.scrollHeight > document.documentElement.clientHeight,
      },
      video: {
        expected: ${JSON.stringify(expectedVideo)},
        present: Boolean(videoFrame?.isConnected && runtime?.videoFrame === videoFrame),
        ready: Boolean(videoFrame?.isConnected && runtime?.videoFrame === videoFrame &&
          videoFrame.readyState >= 2 && videoFrame.videoWidth > 0 && !videoFrame.error &&
          (videoState === 'playing' || videoState === 'paused' ||
            ((document.hidden || covered) && videoState === 'loading' && videoFrame.paused && videoFrame.src === runtime.videoBlobUrl))),
        covered,
        playing: Boolean(
          videoFrame?.isConnected && runtime?.videoFrame === videoFrame && videoState === 'playing' &&
          videoFrame.readyState >= 2 && videoFrame.videoWidth > 0 && !videoFrame.error && !videoFrame.paused
        ),
        currentTime: videoFrame?.currentTime ?? null,
        width: videoFrame?.videoWidth ?? null,
        height: videoFrame?.videoHeight ?? null,
      },
      image: {
        expected: ${JSON.stringify(!expectedVideo)},
        present: Boolean(imageLayer?.isConnected && runtime?.imageLayer === imageLayer),
        ready: Boolean(imageLayer?.isConnected && runtime?.imageLayer === imageLayer &&
          imageLayer.complete && imageLayer.naturalWidth > 0),
      },
    };
    const homeScope = result.scope?.baseState === 'home' || result.homePresent;
    const l1ScopePass = result.scope?.level === 'L1' &&
      Array.isArray(result.scope?.missingL1) && result.scope.missingL1.length === 0;
    const genericStructurePass = l1ScopePass && Boolean(result.genericMain?.visible) &&
      Boolean(result.genericInput?.visible || (homeScope && result.homeSurface?.visible));
    const l0StructurePass = result.scope?.level === 'L0' &&
      result.scope?.baseState === 'settings' && Boolean(result.settingsAnchor?.visible);
    const structurePass = l0StructurePass || (l1ScopePass &&
      (Boolean(result.shell?.visible && result.sidebar?.visible) || genericStructurePass));
    const documentPass = result.documentVisibility === 'visible' && !result.documentHidden;
    const viewportPass = result.viewport.width >= ${MIN_RENDERER_VIEWPORT_WIDTH} &&
      result.viewport.height >= ${MIN_RENDERER_VIEWPORT_HEIGHT};
    const nativeWindowPass = result.nativeWindow?.pass === true;
    // Codex 26.721.x (Chrome/150) cannot resolve a native window for our target
    // even when that window is real, focused and on-screen (-32000), and older
    // builds omit the Browser domain outright (-32601). The injector classifies
    // both as unsupported; in that case fall back to the renderer's own
    // visibility evidence instead of failing every install. documentPass and
    // viewportPass below stay hard requirements, so a genuinely hidden or
    // collapsed window still fails closed. Mirrors the macOS
    // assessRendererVerification fallbackWindowPass. See #256.
    const fallbackWindowPass = result.nativeWindow?.unsupported === true;
    const windowPass = nativeWindowPass || fallbackWindowPass;
    const expectedThemeId = ${JSON.stringify(expectedThemeId)};
    const expectedRevision = ${JSON.stringify(expectedRevision)};
    const payloadPass = (!expectedThemeId || result.themeId === expectedThemeId) &&
      (!expectedRevision || result.revision === expectedRevision);
    result.expectedThemeId = expectedThemeId;
    result.expectedRevision = expectedRevision;
    result.readiness = {
      windowPass, documentPass, viewportPass, structurePass,
      nativeWindowPass, fallbackWindowPass,
    };
    // Also the start page of the ChatGPT mode, which the scope does not know as home.
    const currentHomeFallback = homeScope && l1ScopePass &&
      Boolean(result.shell?.visible && result.sidebar?.visible) &&
      Boolean(result.composer?.visible || result.genericInput?.visible);
    const homePass = !homeScope || currentHomeFallback || (
      result.homePresent && Boolean(result.homeSurface?.visible) &&
      ((result.hero?.visible && result.hero.width >= 280 && result.hero.height >= 120) ||
        Boolean(result.genericMain?.visible)) &&
      (!result.suggestionsPresent || result.visibleCardCount === 0 || (
        result.suggestionLabels.filter((item) => item?.visible).length >= result.visibleCardCount &&
        result.suggestionLabelColorsMatch
      ))
    );
    const videoPass = !result.video.expected || result.video.playing || (covered && result.video.ready);
    result.pass = result.installed && result.version === result.expectedVersion &&
      result.stylePresent && result.businessClassPollution === 0 && !result.documentOverflow.x &&
      windowPass && documentPass && viewportPass && structurePass &&
      payloadPass && homePass && videoPass && (!result.image.expected || result.image.ready);
    result.failedChecks = Object.entries({
      installed: result.installed,
      version: result.version === result.expectedVersion,
      stylePresent: result.stylePresent,
      pollution: result.businessClassPollution === 0,
      overflowX: !result.documentOverflow.x,
      windowPass, documentPass, viewportPass, structurePass, payloadPass, homePass, videoPass,
      imageReady: !result.image.expected || result.image.ready,
    }).filter(([, passed]) => !passed).map(([name]) => name);
    return result;
  })()`);
}

function classifyVerifyError(error) {
  const message = error?.message ?? "";
  if (error?.name === "AbortError" || message.startsWith("CDP command timed out: ") ||
      message === "CDP WebSocket open timed out") return "timeout";
  if (["CDP socket closed", "CDP session is closed", "CDP session closed"].includes(message)) {
    return "target-closed";
  }
  if (message.startsWith("Renderer evaluation failed: ")) return "evaluate-failed";
  return "other";
}

async function waitForVerifiedSession(
  session,
  targetId,
  timeoutMs,
  expectedThemeId = null,
  expectedRevision = null,
  expectedVideo = false,
  returnOnHidden = false,
  pollIntervalMs = 500,
) {
  const startedAt = Date.now();
  const deadline = startedAt + timeoutMs;
  let verifySamples = 0;
  let lastResult;
  let lastError;
  while (true) {
    verifySamples += 1;
    try {
      lastResult = await verifySession(
        session, targetId, expectedThemeId, expectedRevision, expectedVideo,
      );
      lastError = null;
      if (lastResult.pass) break;
      // Verification cannot make a hidden window visible. Return a failed
      // probe promptly so startup can activate it (or retain a pending plain
      // open). One-shot application still waits for actual visible playback.
      if (returnOnHidden && lastResult.installed === true && lastResult.stylePresent === true &&
          ((lastResult.documentHidden === true && lastResult.documentVisibility === 'hidden') ||
            onlyNativeMinimization(lastResult)) &&
          lastResult.expectedVersion && lastResult.version === lastResult.expectedVersion &&
          expectedThemeId && lastResult.themeId === expectedThemeId &&
          expectedRevision && lastResult.revision === expectedRevision &&
          lastResult.businessClassPollution === 0 &&
          lastResult.readiness?.structurePass === true && lastResult.readiness?.viewportPass === true) {
        break;
      }
    } catch (error) {
      lastError = error;
    }
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) break;
    // Sample again after the final wait, even if the timer reaches the deadline.
    await new Promise((resolve) => setTimeout(resolve, Math.min(pollIntervalMs, remainingMs)));
  }
  if (!lastResult && lastError) throw lastError;
  return {
    ...lastResult,
    verifySamples,
    verifyElapsedMs: Date.now() - startedAt,
    ...(lastError ? { lastSampleErrorKind: classifyVerifyError(lastError) } : {}),
  };
}

function onlyNativeMinimization(result) {
  // A bound Edge window can be minimized before (or without) a document
  // visibility event. A visible document must still pass playback checks.
  return result.documentHidden === false && result.documentVisibility === 'visible' &&
    result.nativeWindow?.bound === true && result.nativeWindow.state === 'minimized' &&
    result.nativeWindow.reason === 'window-not-visible' &&
    result.failedChecks?.length === 1 && result.failedChecks[0] === 'windowPass';
}

async function capture(session, outputPath) {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const result = await session.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await fs.writeFile(outputPath, Buffer.from(result.data, "base64"));
}

function hiddenOnly(result) {
  if (!result || result.lastSampleErrorKind || !result.expectedVersion || result.version !== result.expectedVersion ||
      !result.expectedThemeId || result.themeId !== result.expectedThemeId ||
      !result.expectedRevision || result.revision !== result.expectedRevision ||
      !result.readiness?.structurePass || !result.readiness?.viewportPass ||
      !Array.isArray(result.failedChecks)) return false;
  if (onlyNativeMinimization(result)) return true;
  if (result.documentHidden !== true || result.documentVisibility !== 'hidden' ||
      !result.failedChecks.includes('documentPass')) return false;
  // A hidden document pauses playback. It must still have decoded media,
  // and a failed native bounds lookup is not evidence of minimization.
  return result.failedChecks.every(name => name === 'documentPass' ||
    (name === 'windowPass' && result.nativeWindow?.bound && result.nativeWindow.state === 'minimized' &&
      result.nativeWindow.reason === 'window-not-visible') ||
    (name === 'videoPass' && result.video?.expected && result.video.present && result.video.ready));
}

export function oneShotSucceeded(results, mode) {
  if (!results.length || results.some(item => item.error || item.errorKind)) return false;
  if (mode === 'remove') return results.every(item => item.result === true);
  return results.some(item => item.result?.pass === true) &&
    results.every(item => item.result?.pass === true || hiddenOnly(item.result));
}

async function runOneShot(options) {
  let connected;
  try { connected = await connectCodexTargets(options.port, options.timeoutMs, options.browserId, options.mode === 'verify'); }
  catch (error) {
    if (!error.signIn || options.mode === 'remove') throw error;
    // No fault: the wallpaper belongs to the main window, and nobody has got that far.
    console.log(JSON.stringify({ mode: options.mode, port: options.port, signIn: true, targets: error.signIn }, null, 2));
    process.exitCode = 2;
    return;
  }
  const operationToken = shouldShowOperationUi(options)
    ? nextOperationToken()
    : null;
  if (operationToken) {
    const message = options.mode === "remove" ? "正在暂停壁纸…" : "正在准备壁纸…";
    await Promise.all(connected.map(({ session }) => bestEffortOperationUi(
      session, "show", operationToken, "loading", message,
    )));
  }
  let loadedPayload = null;
  try {
    const videoConfig = options.videoState ? await loadVideoReadiness(options.videoState) : null;
    loadedPayload = (options.mode === "once" || options.mode === "verify" || options.reload)
      ? await loadPayload(options.themeDir, null, videoConfig, {
        verifyOnly: options.mode === "verify" && !options.reload,
      }) : null;
  } catch (error) {
    if (operationToken) {
      await Promise.all(connected.map(({ session }) => presentOperationUi(
        session, operationToken, "error", "壁纸准备失败",
      )));
    }
    for (const { session } of connected) session.close();
    throw error;
  }
  const payload = loadedPayload?.payload ?? null;
  const results = [];
  let screenshotCaptured = false;
  try {
    for (const { target, session, probe } of connected) {
      try {
        if (options.mode === "remove") await removeFromSession(session);
        else if (options.mode === "once") {
          if (operationToken) {
            await bestEffortOperationUi(
              session, "update", operationToken, "loading",
              `正在应用「${loadedPayload.theme.name}」…`, undefined, 33,
            );
          }
          await applyToSession(session, payload, loadedPayload?.video);
          // The verification loop below waits for decoding and visible playback.
          // Ready images do not need an unconditional pre-verification delay.
        }
        if (options.reload) {
          await reloadAndWaitForPage(session);
          if (options.mode !== "remove") {
            if (!(await waitForCodexProbe(session, Math.min(10000, options.timeoutMs)))?.codex) {
              throw new Error("Reloaded page did not return to the Codex shell");
            }
            if (operationToken) {
              await presentOperationUi(
                session, operationToken, "loading",
                `正在应用「${loadedPayload.theme.name}」…`, undefined, 50,
              );
            }
            await applyToSession(session, payload, loadedPayload?.video);
          }
        }
        if (operationToken) {
          await presentOperationUi(
            session,
            operationToken,
            "loading",
            options.mode === "remove" ? "正在确认壁纸已暂停…" : "正在检查显示效果…",
            undefined, options.mode === "remove" ? 50 : 67,
          );
        }
        const verified = options.mode === "remove"
          ? await verifyRemovedSession(session)
          : (options.reload || options.mode === "once" || options.mode === "verify")
            ? await waitForVerifiedSession(
              session,
              target.id,
              options.timeoutMs,
              loadedPayload?.theme.id ?? null,
              loadedPayload?.revision ?? null,
              Boolean(loadedPayload?.video),
              options.mode === 'verify' || connected.length > 1,
              options.mode === 'verify' ? options.pollIntervalMs : undefined,
            )
            : await verifySession(session, target.id);
        results.push({ targetId: target.id, markers: probe.markers, result: verified });
        if (operationToken) {
          const passed = options.mode === "remove" ? verified === true : verified?.pass;
          await presentOperationUi(
            session,
            operationToken,
            passed ? "success" : "error",
            passed
              ? options.mode === "remove" ? "壁纸已暂停" : `已应用「${loadedPayload.theme.name}」`
              : options.mode === "remove" ? "暂停校验失败" : "显示校验失败",
          );
        }
        if (options.screenshot && !screenshotCaptured) {
          if (operationToken) {
            await bestEffortOperationUi(session, "hide", operationToken, "loading", "");
          }
          await capture(session, options.screenshot);
          screenshotCaptured = true;
        }
      } catch (error) {
        if (operationToken) {
          await presentOperationUi(
            session,
            operationToken,
            "error",
            options.mode === "remove" ? "暂停失败，请重试" : "应用失败，请重试",
          );
        }
        results.push({
          targetId: target.id, markers: probe?.markers, error: error.message,
          errorKind: classifyVerifyError(error),
        });
      } finally {
        session.close();
      }
    }
  } finally {
    for (const { session } of connected) session.close();
  }
  // Windows PowerShell reads this in the code page of the computer, where Chinese words of the page can swallow a quote.
  console.log(JSON.stringify({ mode: options.mode, port: options.port, workWarning: loadedPayload?.workWarning, targets: results }, null, 2)
    .replace(/[\u0080-\uffff]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`));
  if (!oneShotSucceeded(results, options.mode)) process.exitCode = 2;
}

export async function externalSourceUnavailable(themeDir) {
  let source, dependencies;
  try {
    const raw = JSON.parse(await fs.readFile(path.join(themeDir, 'theme.json'), 'utf8'));
    source = raw.externalSource;
    dependencies = raw.sourceDependencies;
  } catch { return false; }
  if (dependencies !== undefined) {
    if (!Array.isArray(dependencies) || !dependencies.length || dependencies.length > 4) return true;
    for (const entry of dependencies) {
      try {
        const timestamp = Date.parse(entry.lastWriteTimeUtc);
        if (!path.isAbsolute(entry.path ?? '') || !Number.isFinite(timestamp) || !(entry.size > 0)) return true;
        const stat = await fs.stat(entry.path);
        if (!stat.isFile() || stat.size !== entry.size || Math.abs(stat.mtimeMs - timestamp) >= 1) return true;
      } catch { return true; }
    }
  }
  if (!source) return false;
  try {
    if (!path.isAbsolute(source.path ?? '') || !['Image', 'Video'].includes(source.kind)) return true;
    const stat = await fs.stat(source.path);
    return !stat.isFile() || stat.size !== source.size;
  } catch { return true; }
}

const UNHEALTHY_RECHECK_MS = 1500;
const UNHEALTHY_RECONNECT_MS = 60000;
const UNANSWERED_RECONNECT_MS = 600000;
const NEW_TARGET_WINDOW_MS = 90000;
// Signing in takes a trip to the browser and back. The wallpaper should be there when it is done.
const SIGN_IN_WINDOW_MS = 600000;
const PENDING_SHELL_WAIT_MS = 1000;
const SESSION_REPORT_MS = 3000;
const PAGE_LIST_MS = 5000;

// MineCodex works follow the standard <StateRoot>/active-theme layout only (TASK-112).
// Loaded lazily so packages without engine/minecodex keep the wallpaper watcher working.
async function createWatchWorks(themeDir) {
  try {
    const { stateRootForThemeDir } = await import("../minecodex/active-work.mjs");
    const stateRoot = stateRootForThemeDir(themeDir);
    if (!stateRoot) return null;
    const { createWorkFollowerController } = await import("../minecodex/work-follower.mjs");
    return createWorkFollowerController({
      stateRoot,
      bundlePath: path.join(root, "minecodex", "renderer-bundle.js"),
      contractPath: path.join(root, "assets", "selectors.json"),
    });
  } catch (error) {
    console.error(`[dream-skin] MineCodex works unavailable: ${error.message}`);
    return null;
  }
}

// Only the first transfer of this watcher feeds the manager's startup UI.
// Keep stdout bounded and free of URLs, media paths, and video bytes.
export function createVideoProgressReporter(write = console.log) {
  const phases = ["read", "upload", "attached"];
  let lastPhase = -1, lastPercent = -1;
  return (phase, received, total) => {
    const index = phases.indexOf(phase);
    const percent = Math.floor(20 * received / total) * 5;
    if (index < 0 || index < lastPhase || (index === lastPhase && percent <= lastPercent)) return;
    lastPhase = index;
    lastPercent = percent;
    write(`@video:${process.pid}:${phase}:${percent}`);
  };
}

async function dropUnusedVideoCopy(session) {
  const { dropUnusedVideoCopy: drop } = await import("./video-blob.mjs");
  return drop(session);
}

async function runWatch(options) {
  const identityAnchor = await connectBrowserIdentityAnchor(options.port, options.browserId, options.timeoutMs);
  const sessions = new Map();
  const earlyScripts = new Map();
  const fallbackTargets = new Map();
  const fallbackListeners = new Set();
  const targetFailures = new Map();
  const cleanedPets = new Map();
  let stopping = false;
  let listFailures = 0;
  let lastListErrorLogAt = 0;
  let lastThemeErrorLogAt = 0;
  let lastWorkWarning;
  let lastStrongThemeAuditAt = 0;
  let lastSessionAuditAt = 0;
  const unhealthySince = new Map();
  const unansweredSince = new Map(); // first question without an answer since the wallpaper was last seen
  let loadedPayload = null;
  const videoConfig = options.videoState && !await externalSourceUnavailable(options.themeDir) ? await loadVideoReadiness(options.videoState) : null;
  if (videoConfig) videoConfig.filePath = await localVideoFile(options.themeDir, videoConfig, options.videoState);
  const reportVideo = videoConfig ? createVideoProgressReporter() : null;
  let paused = false;
  const works = await createWatchWorks(options.themeDir);
  const stop = () => { stopping = true; };
  // Codex can take from a few seconds to almost a minute to render its main
  // screen after it starts. While a target is new, retry it quickly instead of
  // backing off to 30 s, which used to leave the window without wallpaper.
  const targetFirstSeen = new Map();
  // Pages that asked somebody to sign in. From there Codex goes on to its main screen
  // over others, and between two of them it shows one with nothing on it yet.
  const signingIn = new Set();
  const targetIsNew = (target) => {
    if (!targetFirstSeen.has(target.id)) targetFirstSeen.set(target.id, Date.now());
    return Date.now() - targetFirstSeen.get(target.id) < (signingIn.has(target.id) ? SIGN_IN_WINDOW_MS : NEW_TARGET_WINDOW_MS);
  };
  // Pages whose interface has not rendered yet. They stay connected, so that the
  // wallpaper follows at once, and one of them never holds up another window.
  const waiting = new Map();
  let known = [];
  let listing = null;
  let listedAt = 0;
  const startedAt = Date.now();
  // The monitor and the manager want to know when the wallpaper was really shown.
  let reported = null;
  let nextReportAt = 0;
  let copyChecked = false;
  const report = (state) => {
    if (state === reported) return;
    reported = state;
    console.log(`@session:${process.pid}:${state}`);
  };
  const reportSession = async () => {
    if (reported === "visible" || paused || Date.now() < nextReportAt) return;
    // A window can stay minimized for hours. The monitor waits 90 s for this answer.
    nextReportAt = Date.now() + (Date.now() - startedAt < NEW_TARGET_WINDOW_MS ? SESSION_REPORT_MS : 10 * SESSION_REPORT_MS);
    for (const [id, session] of sessions) {
      const result = await verifySession(session, id, loadedPayload.theme.id, loadedPayload.revision, Boolean(loadedPayload.video)).catch(() => null);
      const state = result?.pass ? "visible" : result?.installed && result.documentHidden ? "hidden" : null;
      if (!state || (state === "hidden" && sessions.size > 1)) continue;
      report(state);
      if (state === "visible") return;
    }
  };
  const rejectTarget = (target, baseDelayMs, error = null, maxDelayMs = 30000) => {
    const previous = targetFailures.get(target.id) ?? { failures: 0, lastLogAt: 0 };
    const failures = previous.failures + 1;
    const delayMs = Math.min(maxDelayMs, baseDelayMs * (2 ** Math.min(failures - 1, 4)));
    const now = Date.now();
    if (error && (failures === 1 || now - previous.lastLogAt >= 30000)) {
      console.error(`[dream-skin] inject failed for ${target.id}: ${error.message}; retrying in ${delayMs}ms`);
      previous.lastLogAt = now;
    }
    targetFailures.set(target.id, { url: target.url, failures, lastLogAt: previous.lastLogAt, until: now + delayMs });
  };
  const attachLoadFallback = (id, target, session) => {
    if (fallbackListeners.has(id)) return;
    fallbackListeners.add(id);
    let lastReinjectErrorLogAt = 0;
    session.on("Page.loadEventFired", () => {
      if (!fallbackTargets.get(id)) return;
      setTimeout(() => {
        const current = loadedPayload;
        const isCurrent = () => !paused && !stopping && !identityAnchor.closed && !session.closed &&
          sessions.get(id) === session && fallbackTargets.get(id) && loadedPayload === current;
        if (!isCurrent()) return;
        reapplyToSession(session, current.payload, current.video, isCurrent).then((applied) => {
          // The interface can come later than the page itself. Look again soon.
          if (!applied && isCurrent()) unhealthySince.set(id, Date.now());
        }).catch((error) => {
          if (Date.now() - lastReinjectErrorLogAt >= 30000) {
            console.error(`[dream-skin] reinject failed for ${target.id}: ${error.message}`);
            lastReinjectErrorLogAt = Date.now();
          }
        });
      }, 250);
    });
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  try {
    const missingAtStart = await externalSourceUnavailable(options.themeDir);
    loadedPayload = await loadPayload(missingAtStart ? path.join(root, 'assets') : options.themeDir, null, missingAtStart ? null : videoConfig);
    lastStrongThemeAuditAt = Date.now();
    paused = missingAtStart || await fileExists(options.pauseFile);
    while (!stopping) {
      if (identityAnchor.closed) {
        console.error("[dream-skin] original CDP browser identity closed; watcher is stopping instead of reconnecting");
        process.exitCode = 3;
        break;
      }
      let targets = known;
      // This request is most of the work of a quiet watcher. Once pages are connected, repeat
      // it after a reported change, or in five seconds to be sure.
      const settled = !listing && identityAnchor.reportsPages && !identityAnchor.pagesChanged &&
        Date.now() - listedAt < PAGE_LIST_MS && sessions.size && [...sessions.values()].every((session) => !session.closed);
      if (!settled) try {
        if (!listing) {
          identityAnchor.pagesChanged = false;
          listedAt = Date.now();
          listing = listAppTargets(options.port);
        }
        // A starting Codex can leave this request unanswered for seconds. A page that is
        // already connected and only waits for its interface does not wait for that.
        targets = await (waiting.size ? Promise.race([listing, new Promise((resolve) => setTimeout(resolve, 50, known))]) : listing);
        if (targets !== known) {
          known = targets;
          listing = null;
          listFailures = 0;
        }
      } catch (error) {
        listing = null;
        identityAnchor.pagesChanged = true;
        listFailures += 1;
        const retryMs = waiting.size ? 0 : Math.min(10000, 1000 * (2 ** Math.min(listFailures - 1, 4)));
        if (listFailures === 1 || Date.now() - lastListErrorLogAt >= 30000) {
          console.error(`[dream-skin] ${new Date().toISOString()} ${error.message}; retrying in ${retryMs}ms`);
          lastListErrorLogAt = Date.now();
        }
        if (!waiting.size) {
          await new Promise((resolve) => setTimeout(resolve, retryMs));
          continue;
        }
        targets = known;
      }

      const nextPaused = await fileExists(options.pauseFile) || await externalSourceUnavailable(options.themeDir);
      let nextPayload = loadedPayload;
      if (!nextPaused) {
        try {
          const now = Date.now();
          const audit = now - lastStrongThemeAuditAt >= STRONG_THEME_AUDIT_MS;
          nextPayload = await refreshWallpaperPayload(options.themeDir, loadedPayload, videoConfig, audit);
          if (audit) lastStrongThemeAuditAt = now;
        } catch (error) {
          if (Date.now() - lastThemeErrorLogAt >= 30000) {
            console.error(`[dream-skin] theme update rejected: ${error.message}; keeping the active theme`);
            lastThemeErrorLogAt = Date.now();
          }
        }
      }
      if (!nextPaused && nextPayload.workWarning !== lastWorkWarning) {
        lastWorkWarning = nextPayload.workWarning;
        if (lastWorkWarning) console.error(`[dream-skin] ${lastWorkWarning}; using the local wallpaper`);
      }
      const pauseChanged = nextPaused !== paused;
      const payloadChanged = !nextPaused && nextPayload !== loadedPayload;
      loadedPayload = nextPayload;
      paused = nextPaused;

      if (pauseChanged || payloadChanged) {
        for (const [id, session] of sessions) {
          try {
            const previousEarlyScript = earlyScripts.get(id);
            if (paused) {
              await removeEarlyPayload(session, previousEarlyScript);
              await removeFromSession(session);
              earlyScripts.delete(id);
              // Keep the load listener attached to this live session. The
              // paused state only disables its target; deleting the marker
              // here would register a duplicate listener on every resume.
              fallbackTargets.delete(id);
            } else {
              if (!(await probeSession(session))?.codex) throw new Error("Surface changed before theme refresh");
              let nextEarlyScript = null;
              try {
                if (loadedPayload.video) {
                  fallbackTargets.set(id, true);
                  attachLoadFallback(id, { id }, session);
                } else {
                nextEarlyScript = await registerEarlyPayload(
                  session,
                  loadedPayload.payload,
                  loadedPayload.revision,
                );
                if (!nextEarlyScript) throw new Error("CDP did not return an early-script identifier");
                fallbackTargets.set(id, false);
                }
              } catch (error) {
                fallbackTargets.set(id, true);
                console.error(`[dream-skin] early theme refresh unavailable for ${id}: ${error.message}`);
                attachLoadFallback(id, { id }, session);
              }
              if (nextEarlyScript) earlyScripts.set(id, nextEarlyScript);
              else earlyScripts.delete(id);
              await removeEarlyPayload(session, previousEarlyScript);
              await applyToSession(session, loadedPayload.payload, loadedPayload.video, reportVideo);
            }
          } catch (error) {
            console.error(`[dream-skin] live theme update failed for ${id}: ${error.message}`);
            await removeEarlyPayload(session, earlyScripts.get(id));
            earlyScripts.delete(id);
            fallbackTargets.delete(id);
            fallbackListeners.delete(id);
            session.close();
            sessions.delete(id);
          }
        }
        console.log(paused ? "[dream-skin] paused" : `[dream-skin] active theme ${loadedPayload.theme.id}`);
      }

      const activeIds = new Set(targets.map((target) => target.id));
      for (const id of cleanedPets.keys()) if (!activeIds.has(id)) cleanedPets.delete(id);
      for (const id of targetFirstSeen.keys()) {
        if (!activeIds.has(id)) {
          targetFirstSeen.delete(id);
          signingIn.delete(id);
        }
      }
      for (const id of targetFailures.keys()) {
        if (!activeIds.has(id)) targetFailures.delete(id);
      }
      for (const [id, session] of waiting) {
        if (activeIds.has(id) && !session.closed) continue;
        waiting.delete(id);
        session.close();
      }
      for (const [id, session] of sessions) {
        if (!activeIds.has(id) || session.closed) {
          await removeEarlyPayload(session, earlyScripts.get(id));
          earlyScripts.delete(id);
          fallbackTargets.delete(id);
          fallbackListeners.delete(id);
          session.close();
          sessions.delete(id);
          targetFailures.delete(id);
        }
      }

      // A reload leaves the page without wallpaper state until the Codex shell returns,
      // which can take tens of seconds. Re-check quickly instead of dropping the session,
      // and reconnect only after a sustained failure (TASK-114).
      for (const checks of [unhealthySince, unansweredSince]) {
        for (const id of checks.keys()) if (!sessions.has(id)) checks.delete(id);
      }
      const auditInterval = unhealthySince.size ? UNHEALTHY_RECHECK_MS : 10000;
      if (!paused && Date.now() - lastSessionAuditAt >= auditInterval) {
        lastSessionAuditAt = Date.now();
        for (const [id, session] of sessions) {
          try {
            if (await maintainSession(session, loadedPayload.payload, loadedPayload.video)) {
              unhealthySince.delete(id);
              unansweredSince.delete(id);
              continue;
            }
          } catch (error) {
            if (!unhealthySince.has(id)) console.error(`[dream-skin] health repair deferred for ${id}: ${error.message}`);
            if (!session.closed && error.message.startsWith("CDP command timed out")) {
              // A page too busy to answer has not lost its wallpaper. Connecting again would
              // send everything once more to a busy page, so only its answers count here.
              if (!unansweredSince.has(id)) unansweredSince.set(id, Date.now());
              if (Date.now() - unansweredSince.get(id) < UNANSWERED_RECONNECT_MS) {
                unhealthySince.set(id, Date.now());
                continue;
              }
            }
          }
          const since = unhealthySince.get(id) ?? Date.now();
          if (!session.closed && Date.now() - since < UNHEALTHY_RECONNECT_MS) {
            unhealthySince.set(id, since);
            continue;
          }
          unhealthySince.delete(id);
          unansweredSince.delete(id);
          await removeEarlyPayload(session, earlyScripts.get(id));
          earlyScripts.delete(id);
          fallbackTargets.delete(id);
          fallbackListeners.delete(id);
          session.close();
          sessions.delete(id);
        }
      }

      for (const target of targets) {
        if (identityAnchor.closed) break;
        if (sessions.has(target.id) || cleanedPets.get(target.id) === target.url) continue;
        cleanedPets.delete(target.id);
        // Navigation can replace a stalled document without changing its target ID.
        const failed = targetFailures.get(target.id);
        if (failed && failed.url !== target.url) targetFailures.delete(target.id);
        else if (failed?.until > Date.now()) continue;
        let session = waiting.get(target.id);
        let earlyScriptId = null;
        try {
          session ??= await connectTarget(target, options.port);
          waiting.delete(target.id);
          if (identityAnchor.closed) throw new CdpIdentityMismatchError("Original CDP browser identity closed");
          const probe = await waitForCodexProbe(session, PENDING_SHELL_WAIT_MS / (waiting.size + 1));
          if (!probe?.codex) {
            if (probe?.signIn) {
              signingIn.add(target.id);
              if (!paused && !sessions.size) report("sign-in");
            }
            // Probe before sending any wallpaper bytes. A cleaned Pet is
            // terminal only for this target ID + URL, never for a later page.
            if (probe?.excludedPetSurface) {
              if (!await cleanupExcludedSurface(session)) throw new Error("Excluded Pet surface cleanup did not verify");
              cleanedPets.set(target.id, target.url);
              targetFailures.delete(target.id);
              targetFirstSeen.delete(target.id);
              signingIn.delete(target.id);
            } else if (probe?.appDocument && !session.closed && targetIsNew(target)) {
              // Still starting, or somebody signs in. Look at pause and theme changes, then wait on.
              waiting.set(target.id, session);
              continue;
            } else {
              rejectTarget(target, 5000);
            }
            session.close();
            continue;
          }
          const earlyInjectionFallback = Boolean(loadedPayload?.video);
          fallbackTargets.set(target.id, earlyInjectionFallback);
          if (earlyInjectionFallback) attachLoadFallback(target.id, target, session);
          if (paused) await removeFromSession(session);
          else {
            // Show the wallpaper first. The copy for later reloads is just as large
            // and would delay it while Codex is busiest.
            await applyToSession(session, loadedPayload.payload, loadedPayload.video, reportVideo);
            if (!loadedPayload.video) {
              try {
                earlyScriptId = await registerEarlyPayload(
                  session,
                  loadedPayload.payload,
                  loadedPayload.revision,
                );
                if (!earlyScriptId) throw new Error("CDP did not return an early-script identifier");
              } catch (error) {
                await removeEarlyPayload(session, earlyScriptId);
                earlyScriptId = null;
                fallbackTargets.set(target.id, true);
                attachLoadFallback(target.id, target, session);
                console.error(`[dream-skin] early injection unavailable for ${target.id}: ${error.message}`);
              }
            }
          }
          if (identityAnchor.closed) throw new CdpIdentityMismatchError("Original CDP browser identity closed");
          sessions.set(target.id, session);
          if (earlyScriptId) earlyScripts.set(target.id, earlyScriptId);
          targetFailures.delete(target.id);
          targetFirstSeen.delete(target.id);
          signingIn.delete(target.id);
          console.log(`[dream-skin] injected target ${target.id}`);
          nextReportAt = Date.now() + 1000;
        } catch (error) {
          await removeEarlyPayload(session, earlyScriptId);
          fallbackTargets.delete(target.id);
          fallbackListeners.delete(target.id);
          session?.close();
          if (identityAnchor.closed || error instanceof CdpIdentityMismatchError) break;
          rejectTarget(target, 2500, error, targetIsNew(target) ? 10000 : 30000);
        }
      }
      if (works) {
        try { await works.sync(sessions, paused, waiting); }
        catch (error) { console.error(`[dream-skin] MineCodex work sync failed: ${error.message}`); }
      }
      await reportSession();
      // Once, long after the start, and only when no page of this Codex is left out.
      if (!copyChecked && !paused && sessions.size && Date.now() - startedAt >= NEW_TARGET_WINDOW_MS &&
          targets.every((target) => sessions.has(target.id) || cleanedPets.has(target.id))) {
        copyChecked = true;
        dropUnusedVideoCopy(sessions.values().next().value).catch(() => {});
      }
      // Find the first page of a starting Codex quickly, then settle down. The next request is not put off by that.
      const starting = waiting.size > 0 || (!sessions.size && Date.now() - startedAt < NEW_TARGET_WINDOW_MS);
      const rest = starting ? 0 : Math.min(1200, listedAt + PAGE_LIST_MS - Date.now());
      await new Promise((resolve) => setTimeout(resolve, Math.max(150, rest)));
    }
  } finally {
    await works?.disposeAll().catch(() => {});
    identityAnchor.close();
    for (const session of waiting.values()) session.close();
    for (const [id, session] of sessions) {
      await removeEarlyPayload(session, earlyScripts.get(id));
      session.close();
    }
    earlyScripts.clear();
    fallbackTargets.clear();
    fallbackListeners.clear();
  }
}

if (path.resolve(process.argv[1] || "") === path.resolve(scriptPath)) {
  const options = parseArgs(process.argv.slice(2));
  if (options.mode === "self-test") {
  const valid = validatedDebuggerUrl({ webSocketDebuggerUrl: `ws://127.0.0.1:${options.port}/devtools/page/test` }, options.port);
  const browserId = browserIdFromVersion({
    webSocketDebuggerUrl: `ws://127.0.0.1:${options.port}/devtools/browser/test-browser`,
  }, options.port);
  const invalid = [
    "ws://example.com/devtools/page/test",
    `ws://127.0.0.1:${options.port + 1}/devtools/page/test`,
    `wss://127.0.0.1:${options.port}/devtools/page/test`,
    `ws://user@127.0.0.1:${options.port}/devtools/page/test`,
    `ws://127.0.0.1:${options.port}/unexpected/test`,
    `ws://127.0.0.1:${options.port}/devtools/page/test?query=1`,
  ];
  for (const value of invalid) {
    let rejected = false;
    try { validatedDebuggerUrl({ webSocketDebuggerUrl: value }, options.port); } catch { rejected = true; }
    if (!rejected) throw new Error(`CDP URL validation accepted an unsafe URL: ${value}`);
  }
  const invalidBrowserUrls = [
    `ws://127.0.0.1:${options.port}/devtools/page/not-a-browser`,
    `ws://127.0.0.1:${options.port}/devtools/browser/bad%20id`,
    `ws://127.0.0.1:${options.port}/devtools/browser/test?query=1`,
  ];
  for (const value of invalidBrowserUrls) {
    let rejected = false;
    try { browserIdFromVersion({ webSocketDebuggerUrl: value }, options.port); } catch { rejected = true; }
    if (!rejected) throw new Error(`Browser identity validation accepted an unsafe URL: ${value}`);
  }
  const validPageTarget = {
    id: "page-test",
    type: "page",
    url: "app://codex/",
    webSocketDebuggerUrl: `ws://127.0.0.1:${options.port}/devtools/page/page-test`,
  };
  const invalidPageTargets = [
    { ...validPageTarget, webSocketDebuggerUrl: `ws://127.0.0.1:${options.port}/devtools/browser/page-test` },
    { ...validPageTarget, id: "other-page" },
    { ...validPageTarget, id: 123 },
    { ...validPageTarget, type: "other" },
  ];
  if (!valid || browserId !== "test-browser" || !isValidCdpPageTarget(validPageTarget, options.port) ||
      invalidPageTargets.some((item) => isValidCdpPageTarget(item, options.port))) {
    throw new Error("CDP URL and target validation self-test failed");
  }
  const validMessage = parseCdpMessage('{"id":7,"result":{"ok":true}}');
  const invalidMessages = ["{not-json", "null", '"text"', "42", "true"];
  if (validMessage?.id !== 7 || validMessage.result?.ok !== true ||
      invalidMessages.some((value) => parseCdpMessage(value) !== null)) {
    throw new Error("CDP message validation self-test failed");
  }
  if (/dispatchKeyEvent|dispatchMouseEvent/.test(capture.toString())) {
    throw new Error("Screenshot capture must not dispatch renderer input events");
  }
  console.log(JSON.stringify({ pass: true, version: SKIN_VERSION, test: "loopback-cdp-validation" }));
  } else if (options.mode === "check-payload") {
    const videoConfig = options.videoState ? await loadVideoReadiness(options.videoState) : null;
    const loaded = await loadPayload(options.themeDir, null, videoConfig);
    const unresolved = /__DREAM_SKIN_[A-Z0-9_]+_JSON__/.test(loaded.payload);
    if (unresolved) {
      throw new Error("Payload placeholders were not fully replaced");
    }
    console.log(JSON.stringify({
      pass: true,
      version: SKIN_VERSION,
      payloadBytes: Buffer.byteLength(loaded.payload),
      themeId: loaded.theme.id,
      appearance: loaded.theme.appearance,
      colorMode: loaded.theme.colorMode,
      explicitColorKeys: loaded.theme.explicitColorKeys,
      hasColors: !!loaded.theme.colors && typeof loaded.theme.colors === "object",
      hasPalette: Object.hasOwn(loaded.theme, "palette"),
      art: loaded.theme.art,
      artMetadata: loaded.theme.artMetadata ?? null,
      safeCssStatus: loaded.safeCssStatus,
      workWarning: loaded.workWarning,
    }));
  } else if (options.mode === "probe-shell") {
    const connected = await connectCodexTargets(options.port, options.timeoutMs, options.browserId, true, true);
    try {
      console.log(JSON.stringify({ mode: options.mode, targets: connected.map(({ target, probe }) =>
        ({ targetId: target.id, markers: probe.markers, scene: probe.scene, structure: probe.structure })) }, null, 2));
    } finally {
      for (const { session } of connected) session.close();
    }
  } else if (options.mode === "watch") await runWatch(options);
  else await runOneShot(options);
}
