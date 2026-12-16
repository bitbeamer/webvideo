---
layout: page
title: WebVideo
titleTemplate: A browser-native format for interactive video
description: An open, browser-native JSON format and player for timed, interactive video with live HTML, SVG, media, Web Audio, captions, and chapters.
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
<a href="/start.html">Get started</a>
<a href="/examples.html">Browse live examples</a>
<a href="/spec.html">Format specification</a>
<a href="/player.html">Player API</a>
</nav>
</header>

<Example src="/examples/drones/webvideo.json" title="2,400 Drone Show" featured />

<section>
<div>
<h2>Browser-native primitives</h2>
<p>Every visual layer is native <code>html</code>, <code>svg</code>, <code>image</code>, <code>video</code>, or a nested <code>webvideo</code> composition. Press play to watch 2,400 WebGL drones assemble the logo in real time, then choose how to shut down the swarm—<strong>Supernova Detonation</strong> or <strong>Aurora Sky Ascent</strong>—at the 20-second interactive pause.</p>
</div>
<div>
<h2>Keep the original assets</h2>
<p>An MP4 flattens 3D scenes, diagrams, and UI into pixels. WebVideo renders live HTML, WebGL, and SVG at display resolution and composites effects, motion, and PiP layers live. Explore <a href="/examples.html">the reference examples</a> covering underwater video, procedural HTML views, path motion, cuts, and stage interactions.</p>
</div>
<div>
<h2>Use a static host</h2>
<p>Serve <code>webvideo.json</code> and its assets together. <a href="/examples/drones/" target="_blank">Open the 2,400 Drone Show</a> on its own, inspect the <a href="/schemas/webvideo.v1.json" target="_blank">JSON Schema</a>, or <a href="/cli.html">run the local player</a>.</p>
</div>
</section>

<div class="wv-compare">
<h2>WebVideo vs. MP4</h2>
<div class="wv-compare-scroll">
<table>
  <thead>
    <tr>
      <th scope="col">Dimension</th>
      <th scope="col">MP4 (<code>&lt;video&gt;</code>)</th>
      <th scope="col">WebVideo (<code>webvideo.json</code>)</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <th scope="row">Resolution &amp; text</th>
      <td>Fixed pixel grid; UI, code, and diagrams soften on zoom or 4K/Retina screens.</td>
      <td><code>html</code> and <code>svg</code> render crisply at native display DPI alongside <code>image</code> and <code>video</code> layers.</td>
    </tr>
    <tr>
      <th scope="row">File size</th>
      <td>Encodes every frame as pixels (15–60 MB for crisp 4K UI/diagrams; multiplied per cut and language).</td>
      <td>Ships lightweight <code>.html</code>/<code>.svg</code> + audio once—often 5×–20× smaller for UI and diagrams, sharing visuals across cuts and languages.</td>
    </tr>
    <tr>
      <th scope="row">Re-editing</th>
      <td>Baked binary output; fixing one typo or spoken line requires the original NLE project and a full re-render.</td>
      <td>Directly editable open files (<code>.json</code>, <code>.html</code>, <code>.svg</code>, <code>.m4a</code>); update a label or swap one clip in Git with zero re-encoding.</td>
    </tr>
    <tr>
      <th scope="row">Interactivity</th>
      <td>Passive linear playback.</td>
      <td>Pause to select text or follow links, trigger stage CTAs/hotspots/choices, search a word-timed transcript, or copy code.</td>
    </tr>
    <tr>
      <th scope="row">Variants &amp; localization</th>
      <td>Export and host a separate video file for every cut or translated language.</td>
      <td>Switch <code>cuts[]</code> and sibling <code>locales[]</code> (<code>webvideo.&lt;lang&gt;.json</code>) live on the same visual assets.</td>
    </tr>
    <tr>
      <th scope="row">Hosting</th>
      <td>Static file or streaming CDN.</td>
      <td>Static folder on any HTTP host or CDN (no media streaming server required).</td>
    </tr>
    <tr>
      <th scope="row">Best for</th>
      <td>Camera footage, social feeds, video platforms, and non-web apps <em>(and embedded as <code>kind: "video"</code> layers inside WebVideo)</em>.</td>
      <td>Interactive product and docs walkthroughs, technical explainers, playable specs, and multi-language demos.</td>
    </tr>
  </tbody>
</table>
</div>
</div>
</div>
