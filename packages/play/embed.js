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
	"webvideo:interaction"
]);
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
			if (this.#targetOrigin !== "*" && event.origin !== this.#targetOrigin) return;
			const msg = event.data;
			if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;
			if (!FORWARDED_EVENTS.has(msg.type)) return;
			const detail = msg.detail && typeof msg.detail === "object" ? msg.detail : {};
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
			if (msg.type === "webvideo:state" || msg.type === "webvideo:ready") this.#state = {
				...this.#state,
				...detail
			};
			this.dispatchEvent(new CustomEvent(msg.type, {
				detail,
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
		this.#send("seek", { ms });
	}
	setRate(rate) {
		this.#send("setRate", { rate });
	}
	setMuted(muted) {
		this.#send("setMuted", { muted });
	}
	setVolume(volume) {
		this.#send("setVolume", { volume });
	}
	setChapter(chapterId) {
		this.#send("setChapter", { chapterId });
	}
	setCut(cutId) {
		this.#send("setCut", { cutId });
	}
	setLang(lang) {
		this.#send("setLang", { lang });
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
		const css = `:host{display:block;width:100%;aspect-ratio:${aspect};border-radius:var(--wv-radius,var(--sv-radius,12px));overflow:hidden;background:${hostBg};color-scheme:${scheme}}\niframe{display:block;width:100%;height:100%;border:0;background:${hostBg};color-scheme:${scheme};opacity:0;transition:opacity .16s ease}\niframe.ready{opacity:1}`;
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
		try {
			const parsedOrigin = new URL(srcUrl).origin;
			this.#targetOrigin = parsedOrigin && parsedOrigin !== "null" ? parsedOrigin : "*";
		} catch {
			this.#targetOrigin = "*";
		}
		if (this.#ready && (changed === "theme" || changed === "accent")) this.#send("setAppearance", { [changed]: new URL(srcUrl).searchParams.get(changed) });
		else {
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
