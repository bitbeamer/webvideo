// dist/urls.js
const MANIFEST_FILENAME_RE = /^webvideo(?:\.[A-Za-z0-9-]+)?\.json$/i;
function isWebVideoManifestFilename(name) {
	return MANIFEST_FILENAME_RE.test(name);
}
/**
* Normalizes any WebVideo target URL (directory, index.html, webvideo.json,
* or localized webvideo.<lang>.json) into its canonical sibling page URL and
* manifest URL.
*/
function webVideoUrls(target) {
	if (target.protocol !== "http:" && target.protocol !== "https:") throw new Error("WebVideo URL must use http:// or https://");
	const clean = new URL(target.href);
	clean.search = "";
	clean.hash = "";
	const segments = clean.pathname.split("/");
	const last = segments[segments.length - 1] ?? "";
	if (isWebVideoManifestFilename(last)) {
		const manifest = new URL(clean.href);
		return {
			page: new URL("./index.html", manifest),
			manifest
		};
	}
	if (last.toLowerCase() === "index.html") {
		const page = new URL(clean.href);
		return {
			page,
			manifest: new URL("./webvideo.json", page)
		};
	}
	if (last.includes(".")) throw new Error(`Unsupported WebVideo URL target: ${last}`);
	const dirHref = clean.pathname.endsWith("/") ? clean.href : `${clean.href}/`;
	const base = new URL(dirHref);
	return {
		page: new URL("index.html", base),
		manifest: new URL("webvideo.json", base)
	};
}
// dist/bridge.js
const MAX_ID_LENGTH = 256;
function isPlainObject(value) {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function parseExpectedOrigin(rawUrl) {
	if (!rawUrl) return void 0;
	try {
		const parsed = new URL(rawUrl);
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return void 0;
		return parsed.origin && parsed.origin !== "null" ? parsed.origin : void 0;
	} catch {
		return;
	}
}
/**
* Validates `event.origin` against an expected origin while accounting for
* opaque `'null'` origins produced when iframe sandboxing omits `allow-same-origin`.
* Callers must always verify `event.source` against the expected window as well.
*/
function isAllowedMessageOrigin(actualOrigin, expectedOrigin, options) {
	if (!expectedOrigin) return true;
	if (actualOrigin === "null") return Boolean(options?.allowOpaque);
	return actualOrigin === expectedOrigin;
}
function sanitizePlayerStatePatch(detail) {
	if (!isPlainObject(detail)) return {};
	const patch = {};
	if (typeof detail.status === "string" && detail.status.length <= 64) patch.status = detail.status;
	if (typeof detail.elapsedMs === "number" && Number.isFinite(detail.elapsedMs) && detail.elapsedMs >= 0) patch.elapsedMs = detail.elapsedMs;
	if (typeof detail.durationMs === "number" && Number.isFinite(detail.durationMs) && detail.durationMs >= 0) patch.durationMs = detail.durationMs;
	if (typeof detail.chapterId === "string" && detail.chapterId.length <= MAX_ID_LENGTH) patch.chapterId = detail.chapterId;
	else if (detail.chapterId === void 0 && "chapterId" in detail) patch.chapterId = void 0;
	if (typeof detail.cutId === "string" && detail.cutId.length <= MAX_ID_LENGTH) patch.cutId = detail.cutId;
	else if (detail.cutId === void 0 && "cutId" in detail) patch.cutId = void 0;
	if (typeof detail.lang === "string" && detail.lang.length <= MAX_ID_LENGTH) patch.lang = detail.lang;
	else if (detail.lang === void 0 && "lang" in detail) patch.lang = void 0;
	if (typeof detail.playbackRate === "number" && Number.isFinite(detail.playbackRate) && detail.playbackRate > 0) patch.playbackRate = detail.playbackRate;
	if (typeof detail.muted === "boolean") patch.muted = detail.muted;
	return patch;
}
// dist/embed.js
const OBSERVED_ATTRIBUTES = [
	"src",
	"player-src",
	"title",
	"aspect-ratio",
	"chapter",
	"start",
	"lang",
	"cut",
	"autoplay",
	"muted",
	"loop",
	"rate",
	"volume",
	"captions",
	"panel",
	"tab",
	"transcript",
	"theme",
	"accent",
	"background",
	"controls"
];
const FORWARDED_EVENTS = /* @__PURE__ */ new Set([
	"webvideo:ready",
	"webvideo:state",
	"webvideo:ended",
	"webvideo:error",
	"webvideo:chapter",
	"webvideo:copy",
	"webvideo:link",
	"webvideo:interaction",
	"webvideo:fullscreen"
]);
const activeFullscreenHosts = /* @__PURE__ */ new Set();
let savedDocOverflow;
function setHostFullscreenLock(host, active) {
	host.toggleAttribute("data-wv-fullscreen", active);
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	if (active) {
		if (activeFullscreenHosts.size === 0) {
			savedDocOverflow = root.style.overflow;
			root.style.overflow = "hidden";
		}
		activeFullscreenHosts.add(host);
	} else if (activeFullscreenHosts.delete(host) && activeFullscreenHosts.size === 0) {
		root.style.overflow = savedDocOverflow ?? "";
		savedDocOverflow = void 0;
	}
}
var WebVideoPlayerElement = class extends HTMLElement {
	static observedAttributes = [...OBSERVED_ATTRIBUTES];
	#frame;
	#ready = false;
	#revealTimer;
	#requestedUrl = "";
	#targetOrigin = "*";
	#pendingCommands = [];
	#state = {
		status: "loading",
		elapsedMs: 0,
		durationMs: 0,
		playbackRate: 1,
		muted: false
	};
	#onMessage;
	constructor() {
		super();
		this.attachShadow({ mode: "open" });
		this.#onMessage = (event) => {
			if (!this.#frame || event.source !== this.#frame.contentWindow) return;
			const expectedOrigin = this.#targetOrigin === "*" ? void 0 : this.#targetOrigin;
			if (!isAllowedMessageOrigin(event.origin, expectedOrigin, { allowOpaque: true })) return;
			const msg = event.data;
			if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;
			if (!FORWARDED_EVENTS.has(msg.type)) return;
			if (!this.#ready && msg.type !== "webvideo:ready" && msg.type !== "webvideo:error") return;
			const rawDetail = msg.detail && typeof msg.detail === "object" && !Array.isArray(msg.detail) ? msg.detail : {};
			if (msg.type === "webvideo:ready" || msg.type === "webvideo:error") this.#reveal();
			if (msg.type === "webvideo:ready") {
				this.#ready = true;
				if (this.#pendingCommands.length > 0) {
					const queued = this.#pendingCommands.splice(0);
					for (const item of queued) this.#frame?.contentWindow?.postMessage({
						type: "webvideo:cmd",
						command: item.command,
						...item.payload
					}, this.#targetOrigin);
				}
			}
			if (msg.type === "webvideo:fullscreen") setHostFullscreenLock(this, rawDetail.active === true);
			if (msg.type === "webvideo:state" || msg.type === "webvideo:ready") this.#state = {
				...this.#state,
				...sanitizePlayerStatePatch(rawDetail)
			};
			this.dispatchEvent(new CustomEvent(msg.type, {
				detail: rawDetail,
				bubbles: true,
				composed: true
			}));
		};
	}
	get state() {
		return { ...this.#state };
	}
	connectedCallback() {
		window.addEventListener("message", this.#onMessage);
		this.#render();
	}
	disconnectedCallback() {
		window.removeEventListener("message", this.#onMessage);
		setHostFullscreenLock(this, false);
		this.#clearRevealTimer();
	}
	#clearRevealTimer() {
		if (this.#revealTimer !== void 0) {
			window.clearTimeout(this.#revealTimer);
			this.#revealTimer = void 0;
		}
	}
	#reveal() {
		this.#clearRevealTimer();
		this.#frame?.classList.add("ready");
	}
	attributeChangedCallback(name, oldVal, newVal) {
		if (oldVal === newVal || !this.isConnected) return;
		this.#render(name);
	}
	#send(command, payload) {
		if (!this.#ready) {
			this.#pendingCommands.push({
				command,
				payload
			});
			return;
		}
		this.#frame?.contentWindow?.postMessage({
			type: `webvideo:cmd`,
			command,
			...payload
		}, this.#targetOrigin);
	}
	play() {
		this.#send("play");
	}
	pause() {
		this.#send("pause");
	}
	restart() {
		this.#send("restart");
	}
	seek(ms) {
		if (typeof ms === "number" && Number.isFinite(ms) && ms >= 0) this.#send("seek", { ms });
	}
	setRate(rate) {
		if (typeof rate === "number" && Number.isFinite(rate) && rate >= .25 && rate <= 4) this.#send("setRate", { rate });
	}
	setMuted(muted) {
		if (typeof muted === "boolean") this.#send("setMuted", { muted });
	}
	setVolume(volume) {
		if (typeof volume === "number" && Number.isFinite(volume) && volume >= 0 && volume <= 1) this.#send("setVolume", { volume });
	}
	setChapter(chapterId) {
		if (typeof chapterId === "string") this.#send("setChapter", { chapterId });
	}
	setCut(cutId) {
		if (typeof cutId === "string") this.#send("setCut", { cutId });
	}
	setLang(lang) {
		if (typeof lang === "string") this.#send("setLang", { lang });
	}
	#buildFrameUrl() {
		const rawSrc = this.getAttribute("src")?.trim() || "./webvideo.json";
		const { page, manifest } = webVideoUrls(new URL(rawSrc, document.baseURI));
		const playerSrcAttr = this.getAttribute("player-src")?.trim();
		let target;
		if (playerSrcAttr) {
			target = new URL(playerSrcAttr, document.baseURI);
			target.searchParams.set("url", manifest.href);
		} else {
			target = new URL(page.href);
			if (!manifest.pathname.endsWith("/webvideo.json")) target.searchParams.set("url", manifest.href);
		}
		target.searchParams.set("embed", "1");
		const chapter = this.getAttribute("chapter")?.trim();
		if (chapter) target.searchParams.set("chapter", chapter);
		const start = this.getAttribute("start")?.trim();
		if (start) target.searchParams.set("t", start);
		const lang = this.getAttribute("lang")?.trim();
		if (lang) target.searchParams.set("lang", lang);
		const cut = this.getAttribute("cut")?.trim();
		if (cut) target.searchParams.set("cut", cut);
		if (this.hasAttribute("autoplay") && this.getAttribute("autoplay") !== "false" && this.getAttribute("autoplay") !== "0") target.searchParams.set("autoplay", "1");
		if (this.hasAttribute("muted") && this.getAttribute("muted") !== "false" && this.getAttribute("muted") !== "0") target.searchParams.set("muted", "1");
		if (this.hasAttribute("loop") && this.getAttribute("loop") !== "false" && this.getAttribute("loop") !== "0") target.searchParams.set("loop", "1");
		const rate = this.getAttribute("rate")?.trim();
		if (rate) target.searchParams.set("rate", rate);
		const volume = this.getAttribute("volume")?.trim();
		if (volume) target.searchParams.set("volume", volume);
		const captions = this.getAttribute("captions")?.trim().toLowerCase();
		if (captions === "on" || captions === "1" || captions === "true") target.searchParams.set("captions", "1");
		else if (captions === "off" || captions === "0" || captions === "false") target.searchParams.set("captions", "0");
		const panel = this.getAttribute("panel")?.trim().toLowerCase();
		const transcript = this.getAttribute("transcript")?.trim().toLowerCase();
		if (panel === "open" || panel === "1" || transcript === "open") target.searchParams.set("panel", "1");
		else if (panel === "closed" || panel === "0") target.searchParams.set("panel", "0");
		const tab = this.getAttribute("tab")?.trim().toLowerCase();
		if (tab) target.searchParams.set("tab", tab);
		const theme = this.getAttribute("theme")?.trim().toLowerCase();
		if (theme) target.searchParams.set("theme", theme);
		const accent = this.getAttribute("accent")?.trim();
		if (accent) target.searchParams.set("accent", accent);
		const background = this.getAttribute("background")?.trim();
		if (background) target.searchParams.set("background", background);
		const controls = this.getAttribute("controls")?.trim().toLowerCase();
		if (controls === "hidden" || controls === "0") target.searchParams.set("controls", "hidden");
		return target.href;
	}
	#render(changed) {
		const shadow = this.shadowRoot;
		if (!shadow) return;
		const aspect = this.getAttribute("aspect-ratio")?.trim() || "16 / 9";
		const title = this.getAttribute("title")?.trim() || "WebVideo";
		let srcUrl;
		try {
			srcUrl = this.#buildFrameUrl();
		} catch (err) {
			shadow.innerHTML = `<div style="padding:16px;font:14px system-ui,sans-serif;color:#fca5a5;background:#151d28;border-radius:12px">Invalid WebVideo URL: ${err instanceof Error ? err.message : String(err)}</div>`;
			return;
		}
		const theme = this.getAttribute("theme")?.trim().toLowerCase();
		const bgAttr = this.getAttribute("background")?.trim().toLowerCase();
		const hostBg = bgAttr === "transparent" ? "transparent" : theme === "light" ? "#e6ecf2" : "#0b0f19";
		const scheme = bgAttr === "transparent" ? "normal" : theme === "light" ? "light" : "dark";
		const css = `:host{display:block;width:100%;aspect-ratio:${aspect};border-radius:var(--wv-radius,var(--sv-radius,12px));overflow:hidden;background:${hostBg};color-scheme:${scheme}}\niframe{display:block;width:100%;height:100%;border:0;background:${hostBg};color-scheme:${scheme};opacity:0;transition:opacity .16s ease}\niframe.ready{opacity:1}\n:host([data-wv-fullscreen]){position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;max-width:none;aspect-ratio:auto;border-radius:0;z-index:2147483647}`;
		if (!this.#frame) {
			shadow.innerHTML = `<style>${css}</style>`;
			const iframe = document.createElement("iframe");
			iframe.allow = "autoplay; fullscreen; clipboard-write";
			iframe.allowFullscreen = true;
			iframe.loading = "lazy";
			iframe.sandbox.add("allow-scripts", "allow-same-origin", "allow-forms", "allow-popups", "allow-popups-to-escape-sandbox");
			iframe.addEventListener("load", () => {
				this.#clearRevealTimer();
				this.#revealTimer = window.setTimeout(() => this.#reveal(), 350);
			});
			this.#frame = iframe;
			shadow.appendChild(iframe);
		} else {
			const style = shadow.querySelector("style");
			if (style) style.textContent = css;
		}
		this.#frame.title = title;
		if (this.#requestedUrl === srcUrl) return;
		this.#requestedUrl = srcUrl;
		this.#targetOrigin = parseExpectedOrigin(srcUrl) ?? "*";
		if (this.#ready && (changed === "theme" || changed === "accent")) {
			const value = new URL(srcUrl).searchParams.get(changed);
			this.#send("setAppearance", { [changed]: changed === "theme" ? value === "light" ? "light" : "dark" : value });
		} else {
			setHostFullscreenLock(this, false);
			this.#ready = false;
			this.#pendingCommands.length = 0;
			this.#clearRevealTimer();
			this.#frame.classList.remove("ready");
			this.#frame.src = srcUrl;
		}
	}
};
if (typeof customElements !== "undefined" && !customElements.get("webvideo-player")) customElements.define("webvideo-player", WebVideoPlayerElement);
export { WebVideoPlayerElement };
