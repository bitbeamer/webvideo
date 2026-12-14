// WebVideo embeddable Web Component (<webvideo-player>)
const DEFAULT_RATIO = "16 / 9";
function webVideoUrls(target) {
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) {
        throw new Error('Expected an HTTP or HTTPS video URL without credentials');
    }
    const page = new URL(target.href);
    const isManifest = page.pathname.endsWith('/webvideo.json');
    if (page.pathname.endsWith('.json') && !isManifest)
        throw new Error('Expected webvideo.json');
    if (isManifest) {
        page.pathname = page.pathname.slice(0, -'webvideo.json'.length) + 'index.html';
    }
    else if (!/\/index\.html?$/i.test(page.pathname)) {
        if (!page.pathname.endsWith('/'))
            page.pathname += '/';
        page.pathname += 'index.html';
    }
    const manifest = isManifest ? new URL(target.href) : new URL('webvideo.json', page);
    manifest.hash = '';
    return { page, manifest };
}

const WebVideoPlayerElement = typeof HTMLElement === 'undefined' ? undefined : class WebVideoPlayerElement extends HTMLElement {
  static playbackAttributes = [
    'autoplay',
    'muted',
    'loop',
    'controls',
    'background',
    'start',
    'scene',
    'rate',
    'volume',
    'theme',
    'accent',
    'captions',
    'transcript',
    'panel',
    'tab',
  ];

  static observedAttributes = ['src', 'player-src', 'aspect-ratio', 'title', ...this.playbackAttributes];

  #iframe = null;
  #targetOrigin = '';
  #readyDispatched = false;
  #lastStatus = '';
  #state = null;
  #onMessage = event => {
    if (!this.#iframe || event.source !== this.#iframe.contentWindow || event.origin !== this.#targetOrigin) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'webvideo-embed-event' && typeof data.event === 'string') {
      if (data.event === 'chapter' || data.event === 'copy' || data.event === 'link') {
        this.dispatchEvent(new CustomEvent(`webvideo:${data.event}`, { detail: data.detail ?? {}, bubbles: true, composed: true }));
      }
      return;
    }
    if (data.type !== 'webvideo-embed-state') return;
    this.#state = data;
    this.dispatchEvent(new CustomEvent('webvideo:state', { detail: data, bubbles: true, composed: true }));
    if (!this.#readyDispatched && (data.status === 'ready' || data.status === 'playing' || data.status === 'paused' || data.status === 'ended')) {
      this.#readyDispatched = true;
      this.dispatchEvent(new CustomEvent('webvideo:ready', { detail: data, bubbles: true, composed: true }));
    }
    if (data.status === 'ended' && this.#lastStatus !== 'ended') {
      this.dispatchEvent(new CustomEvent('webvideo:ended', { detail: data, bubbles: true, composed: true }));
    }
    if (data.status === 'error' && this.#lastStatus !== 'error') {
      this.dispatchEvent(new CustomEvent('webvideo:error', { detail: data, bubbles: true, composed: true }));
    }
    this.#lastStatus = data.status || '';
  };

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>
      :host {
        display: block;
        width: 100%;
      }
      .frame {
        position: relative;
        width: 100%;
        aspect-ratio: var(--sv-aspect-ratio, ${DEFAULT_RATIO});
        border-radius: var(--sv-radius, 12px);
        overflow: hidden;
        background: #0b0f19;
      }
      iframe {
        display: block;
        width: 100%;
        height: 100%;
        border: 0;
      }
    </style><div class="frame"><iframe sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" allow="autoplay; fullscreen; clipboard-write" allowfullscreen loading="lazy"></iframe></div>`;
    this.#iframe = shadow.querySelector('iframe');
  }

  get state() {
    return this.#state;
  }

  connectedCallback() {
    window.addEventListener('message', this.#onMessage);
    this.#syncFrame();
  }

  disconnectedCallback() {
    window.removeEventListener('message', this.#onMessage);
  }

  attributeChangedCallback() {
    if (this.isConnected) this.#syncFrame();
  }

  #buildFrameUrl() {
    const raw = (this.getAttribute('src') || 'webvideo.json').trim();
    const base = this.ownerDocument.baseURI;
    const { page, manifest } = webVideoUrls(new URL(raw, base));
    const override = this.getAttribute('player-src')?.trim();
    const url = override ? new URL(override, base) : page;
    if (override) {
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        throw new Error('Expected an HTTP or HTTPS player page without credentials');
      }
      for (const key of ['t', ...WebVideoPlayerElement.playbackAttributes]) {
        if (page.searchParams.has(key)) {
          url.searchParams.set(key, page.searchParams.get(key));
          manifest.searchParams.delete(key);
        }
      }
      url.searchParams.set('url', manifest.href);
    }
    const ratio = this.getAttribute('aspect-ratio')?.trim();
    if (ratio) url.searchParams.set('aspect', ratio);
    if (!url.searchParams.has('embed')) url.searchParams.set('embed', '1');
    if (this.hasAttribute('autoplay') && this.getAttribute('autoplay') !== 'false') {
      url.searchParams.set('autoplay', '1');
    }
    if (this.hasAttribute('muted') && this.getAttribute('muted') !== 'false') {
      url.searchParams.set('muted', '1');
    }
    if (this.hasAttribute('loop')) {
      const loop = this.getAttribute('loop');
      url.searchParams.set('loop', loop === 'false' || loop === '0' ? '0' : '1');
    }
    const start = this.getAttribute('start');
    if (start && start.trim()) url.searchParams.set('t', start.trim());
    const scene = this.getAttribute('scene');
    if (scene && scene.trim()) url.searchParams.set('scene', scene.trim());
    for (const key of ['rate', 'volume', 'theme', 'accent', 'controls', 'background']) {
      const value = this.getAttribute(key)?.trim();
      if (value) url.searchParams.set(key, value);
    }
    const captions = this.getAttribute('captions');
    if (captions === 'off' || captions === '0' || captions === 'false') {
      url.searchParams.set('captions', '0');
    } else if (captions === 'on' || captions === '1' || captions === 'true') {
      url.searchParams.set('captions', '1');
    }
    const panel = this.getAttribute('panel');
    if (panel === 'open' || panel === '1' || panel === 'true') {
      url.searchParams.set('panel', '1');
    } else if (panel === 'closed' || panel === '0' || panel === 'false') {
      url.searchParams.set('panel', '0');
    }
    const tab = this.getAttribute('tab');
    if (tab && tab.trim()) url.searchParams.set('tab', tab.trim());
    const transcript = this.getAttribute('transcript');
    if (transcript === 'open' || transcript === '1' || transcript === 'true') {
      url.searchParams.set('transcript', '1');
    }
    return url;
  }

  #syncFrame() {
    if (!this.#iframe) return;
    const ratio = (this.getAttribute('aspect-ratio') || DEFAULT_RATIO).trim();
    const frame = this.shadowRoot?.querySelector('.frame');
    if (frame) frame.style.setProperty('--sv-aspect-ratio', ratio);
    this.#iframe.title = this.getAttribute('title') || 'WebVideo interactive video';
    let url;
    try {
      url = this.#buildFrameUrl();
    } catch (error) {
      this.#targetOrigin = '';
      this.#iframe.removeAttribute('src');
      this.#state = { status: 'error', message: error.message };
      this.dispatchEvent(new CustomEvent('webvideo:error', { detail: this.#state, bubbles: true, composed: true }));
      return;
    }
    // A sandboxed ancestor can force its descendants into opaque origins.
    this.#targetOrigin = window.origin === 'null' ? 'null' : url.origin;
    if (frame) frame.style.background = url.searchParams.get('background') === 'transparent' ? 'transparent' : '';
    if (this.#iframe.src !== url.href) {
      this.#readyDispatched = false;
      this.#lastStatus = '';
      this.#state = null;
      this.#iframe.src = url.href;
    }
  }

  #send(action, payload = {}) {
    if (!this.#iframe?.contentWindow || !this.#targetOrigin) return;
    const target = this.#targetOrigin === 'null' ? '*' : this.#targetOrigin;
    this.#iframe.contentWindow.postMessage({ type: 'webvideo-embed-command', action, ...payload }, target);
  }

  play() { this.#send('play'); }
  pause() { this.#send('pause'); }
  restart() { this.#send('restart'); }
  seek(ms) { this.#send('seek', { ms: Number(ms) || 0 }); }
  setRate(rate) { this.#send('setRate', { rate: Number(rate) || 1 }); }
  setMuted(muted) { this.#send('setMuted', { muted: Boolean(muted) }); }
};

if (WebVideoPlayerElement && !customElements.get('webvideo-player')) {
  customElements.define('webvideo-player', WebVideoPlayerElement);
}

export { WebVideoPlayerElement };
