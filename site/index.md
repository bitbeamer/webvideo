---
layout: page
title: WebVideo
titleTemplate: A browser-native format for interactive video
---
<script setup>
import { useData } from 'vitepress'
import Example from './.vitepress/theme/Example.vue'
const { isDark } = useData()
</script>

<div class="wv-home">
<header>
<div>
<span class="version">FORMAT VERSION 1.0</span>
<h1><img :src="isDark ? '/logo-dark.svg' : '/logo-light.svg'" alt="">WebVideo</h1>
<p>Build interactive video with HTML, SVG, images, and clips. Sync audio, captions, and vector effects on one JSON timeline.</p>
</div>
<nav aria-label="Get started">
<a href="/examples/dive/">Watch the demo</a>
<a href="/spec.html">Read the specification</a>
<a href="/examples.html">Browse live examples</a>
<a href="/embed.html">Embed a video</a>
</nav>
</header>

<Example src="/examples/dive/webvideo.json" title="Beneath the Surface" featured />

<section>
<div>
<h2>Four browser primitives</h2>
<p>Every visual layer is native <code>html</code>, <code>svg</code>, <code>image</code>, or <code>video</code>. Press play to watch the words light up with the narration, pause to select text or inspect the jellyfish, or open <strong>Chapters</strong> to switch cuts and read the code behind each scene.</p>
</div>
<div>
<h2>Keep the original assets</h2>
<p>An MP4 flattens diagrams and UI into pixels. WebVideo renders SVG and HTML at display resolution and composites effects, motion, and PiP layers live. Explore <a href="/examples.html">the reference examples</a> covering animated posters, sound cues, HTML views, path motion, cuts, interactions, and localization.</p>
</div>
<div>
<h2>Use a static host</h2>
<p>Serve <code>webvideo.json</code> and its assets together. <a href="/examples/dive/" target="_blank">Open Beneath the Surface</a> on its own, inspect the <a href="/schemas/webvideo.v1.json" target="_blank">JSON Schema</a>, or <a href="/cli.html">run the local player</a>.</p>
</div>
</section>
</div>
