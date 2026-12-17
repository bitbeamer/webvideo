---
title: HTML Views & Bridge
description: Build deterministic, scrub-accurate kind html views for WebVideo using the framework-neutral postMessage protocol for elapsedMs animation, DOM geometry measurement, and navigation.
---

# HTML views & bridge

A `kind: "html"` layer renders an external HTML document inside a pooled `<iframe>`. Static HTML pages work with zero JavaScript; animated or interactive views communicate with the player through a small, framework-neutral `postMessage` bridge.

## Deterministic `elapsedMs` animation

Avoid wall-clock CSS animations or `setInterval` timers inside animated HTML views—they drift out of sync on pause, seek, or playback-rate changes. Instead, compute all visual state directly from `webvideo:step`'s `elapsedMs`:

```js
window.addEventListener('message', event => {
  const msg = event.data
  if (!msg || typeof msg !== 'object') return

  if (msg.type === 'webvideo:step') {
    renderAt(msg.view, msg.step, msg.elapsedMs)
  }
})

// Notify the player once initial render is ready
window.parent.postMessage({ type: 'webvideo:applied', view: 'intro', step: 0 }, '*')
```

When paused and `interactive_on_pause` is not `false`, the player enables pointer events on the iframe so viewers can select text, follow links, or inspect elements directly on the stage.

## Bridge message reference

| Direction | `data.type` | Payload | Purpose |
| --- | --- | --- | --- |
| Player → HTML | `webvideo:step` | `{ view, step, seek, elapsedMs, playing, rate, muted, media }` | Sent on view/step changes and every rendered frame while active. |
| HTML → Player | `webvideo:applied` | `{ view, step }` | Confirms async mount completed so the player reveals the iframe without flash. |
| Player → HTML | `webvideo:measure` | `{ requestId, view, step, targets }` | Requests normalized `0..1` boxes for semantic CSS selectors. |
| HTML → Player | `webvideo:geometry` | `{ requestId, geometry }` | Replies with `{ box, boxes, words }` after `document.fonts.ready`. |
| HTML → Player | `webvideo:navigate` | `{ view, step }` | Syncs the player timeline when a viewer navigates inside a paused HTML view. |
| HTML → Player | `webvideo:key` | `{ key, code }` | Forwards player keyboard shortcuts (`Space`, `[`, `]`, `T`, `F`, `/`). |

## Measuring DOM targets (`webvideo:measure`)

Bind an effect to the HTML visual with `visual` and provide a CSS `selector` or visible `text`. Return geometry keyed by the exact target IDs you receive (multi-target effects such as arrows, spotlights, and lasers send individual suffixed IDs and match each reply back to its own endpoint or target).

Use explicit boxes for cameras and interactions, and include optional fallback boxes on effects when cross-origin or static fallback is desired. This handler resolves a selector after fonts load:

```js
if (msg.type === 'webvideo:measure') {
  const send = () => {
    const geometry = {}
    for (const item of msg.targets) {
      const el = item.target.selector && document.querySelector(item.target.selector)
      if (!el) continue
      const r = el.getBoundingClientRect()
      const w = window.innerWidth || 1
      const h = window.innerHeight || 1
      const box = { x: r.left / w, y: r.top / h, width: r.width / w, height: r.height / h }
      geometry[item.id] = { box, boxes: [box] }
    }
    window.parent.postMessage({ type: 'webvideo:geometry', requestId: msg.requestId, geometry }, '*')
  }
  document.fonts?.ready ? document.fonts.ready.then(send) : send()
}
```

## Isolation & pooling

Give each distinct HTML view its own subfolder (e.g. `views/main/index.html`) so relative assets stay isolated. Consecutive non-overlapping `kind: "html"` layers sharing the same `src` automatically reuse one kept-alive iframe; overlapping layers allocate separate pooled iframes. See [Totality](/examples/totality/views/totality/index.html) for a complete single-file reference view.
