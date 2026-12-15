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
<p>Compose native HTML, SVG, image, and video layers with audio, captions, and vector effects on one JSON timeline to an interactive video experience.</p>
</div>
<nav aria-label="Get started">
<a href="/spec.html">Read the specification</a>
<a href="/examples.html">Browse 5 live examples</a>
<a href="/embed.html">Embed a video</a>
</nav>
</header>

<Example src="/examples/minimal/webvideo.json" title="From point to triangle" />

<section>
<div>
<h2>Four browser primitives</h2>
<p>Every visual layer is native <code>html</code>, <code>svg</code>, <code>image</code>, or <code>video</code>. Press play to hear the narration, or inspect the active visual JSON beside the player. Open <strong>Chapters</strong> to jump straight to the triangle.</p>
</div>
<div>
<h2>Keep the original assets</h2>
<p>An MP4 flattens diagrams and UI into pixels. WebVideo renders SVG and HTML at display resolution and composites effects, motion, and PiP layers live. Explore <a href="/examples.html">all five reference examples</a> covering HTML views, path motion, cuts, interactions, and localization.</p>
</div>
<div>
<h2>Use a static host</h2>
<p>Serve <code>webvideo.json</code> and its assets together. <a href="/examples/minimal/" target="_blank">Open the example</a> on its own, inspect the <a href="/schemas/webvideo.v1.json" target="_blank">JSON Schema</a>, or <a href="/cli.html">run the local player</a>.</p>
</div>
</section>
<small>Unmodified recordings by speaker Jackson from the <a href="https://github.com/Jakobovski/free-spoken-digit-dataset/tree/26eb9aaf76e81b692f806f9140c2d2777410d7a1">Free Spoken Digit Dataset</a>, licensed under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</small>
</div>
