# Build webvideo.dev

From the private repository root, use Node.js 22.22 or later with a clean, built public checkout in its parent directory.

```sh
npm ci --ignore-scripts --prefix webvideo-site
npm --prefix webvideo-site run build -- --cli-source "$PWD/.."
npm --prefix webvideo-site run preview
```

Run `node webvideo-site/generate.mjs --cli-source ..` to generate the static assets and `spec.md`. The generator runs the public `pack:webvideo` task in a temporary directory. The two bundled player modules already contain their runtime dependencies. The release tree supplies `SPEC.md`, both schemas and the base example. Edit `scripts/pack-webvideo/SPEC.md` in the public checkout to change the specification. The generator links the page to the hosted schemas and the same two-card example as the distribution. The separate homepage example adds timed SVG scenes and unmodified human recordings. Ajv checks the resulting manifest before VitePress builds the site. The build scans all output HTML, including the independent launcher, before deployment.

The three WAV files come from [Jackson’s recordings in the Free Spoken Digit Dataset](https://github.com/Jakobovski/free-spoken-digit-dataset/tree/26eb9aaf76e81b692f806f9140c2d2777410d7a1/recordings) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Keep the attribution on the homepage.

Only deploy `.vitepress/dist/`. Follow the [WebVideo cutover instructions](../ansible/iaac/README.md#webvideo-cutover).
