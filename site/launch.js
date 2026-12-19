const root = document.getElementById('webvideo-root')
const rawUrl = new URLSearchParams(location.search).get('url')?.trim()

function loadShellStyles() {
  if (document.querySelector('link[href="/play/shell.css"]')) return
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = '/play/shell.css'
  document.head.append(style)
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function isSameOriginHttpUrl(raw) {
  try {
    const resolved = new URL(raw, location.href)
    return (resolved.protocol === 'http:' || resolved.protocol === 'https:')
      && resolved.origin === location.origin
  } catch {
    return false
  }
}

const examples = [
  { href: '/examples/drones/', title: '2,400 Drone Show', note: 'Interactive WebGL swarm with live text input and branching finale.' },
  { href: '/examples/dive/', title: 'Beneath the Surface', note: 'Underwater field guide with camera zoom, PiP, audio ducking, and cuts.' },
  { href: '/examples/elk-bugle/', title: 'Yellowstone Elk Bugle', note: 'Existing MP4 with motion-tracked localized comic bubbles, stereo SFX, and hotspot.' },
  { href: '/examples/totality/', title: 'Totality', note: 'Procedural solar eclipse HTML view with vector effects and chapters.' },
  { href: '/examples/molecular-ramen/', title: 'Impossible Kitchen: Molecular Ramen', note: 'Branching playable food film with live physics playground.' },
]

function renderExamplesList() {
  return `<ul class="examples">${examples.map(ex => (
    `<li><a href="${ex.href}"><strong>${ex.title}</strong><span>${ex.note}</span></a></li>`
  )).join('')}</ul>`
}

if (rawUrl) {
  if (isSameOriginHttpUrl(rawUrl)) {
    await import('/player/v1/player.js')
  } else {
    loadShellStyles()
    const safeRaw = escapeHtml(rawUrl)
    root.innerHTML = `<main>
      <img src="/logo-dark.svg" width="48" alt="">
      <h1>Unsupported WebVideo source</h1>
      <p class="error" role="alert">This player only loads WebVideos hosted on <code>${escapeHtml(location.origin)}</code>. External manifest URLs cannot be opened here.</p>
      <p>To watch or distribute a WebVideo hosted on another domain:</p>
      <ul class="steps">
        <li><strong>Preview locally with the CLI:</strong> <code>npx @webvideo/play ${safeRaw}</code></li>
        <li><strong>Self-host on your own domain:</strong> publish <code>index.html</code> and <code>@webvideo/player</code> alongside your <code>webvideo.json</code> bundle.</li>
      </ul>
      <p class="links"><a href="/examples.html">Official examples</a> · <a href="/publishing.html">Self-hosting guide</a> · <a href="/cli.html">CLI reference</a></p>
    </main>`
  }
} else {
  loadShellStyles()
  root.innerHTML = `<main>
    <img src="/logo-dark.svg" width="56" alt="">
    <h1>Official WebVideo examples</h1>
    <p>This player plays official WebVideos hosted on <code>${escapeHtml(location.origin)}</code>. Pick an example below:</p>
    ${renderExamplesList()}
    <h2>Opening publisher-hosted WebVideos</h2>
    <p>WebVideo bundles are designed to be self-hosted on the publisher’s own domain alongside <code>@webvideo/player</code>. To preview any public manifest URL locally, run <code>npx @webvideo/play &lt;url&gt;</code>.</p>
    <p class="links"><a href="/examples.html">All examples</a> · <a href="/publishing.html">Self-hosting guide</a> · <a href="/player.html">Player reference</a> · <a href="/cli.html">CLI reference</a></p>
  </main>`
}
