import { defineConfig } from 'vitepress'

const reference = [
  { text: 'Format specification', link: '/spec' },
  { text: 'Reference examples', link: '/examples' },
  { text: 'Player API', link: '/player' },
  { text: 'Embedding guide', link: '/embed' },
  { text: 'Command line', link: '/cli' },
]
export default defineConfig({
  title: 'WebVideo',
  srcExclude: ['README.md'],
  description: 'A browser-native JSON format and player for timed, interactive video.',
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo-light.svg', media: '(prefers-color-scheme: light)' }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo-dark.svg', media: '(prefers-color-scheme: dark)' }],
    ['script', { type: 'module', src: '/player/v1/embed.js' }],
  ],
  sitemap: { hostname: 'https://webvideo.dev' },
  appearance: { initialValue: 'dark' },
  vue: { template: { compilerOptions: { isCustomElement: tag => tag === 'webvideo-player' } } },
  themeConfig: {
    logo: { light: '/logo-light.svg', dark: '/logo-dark.svg' },
    search: { provider: 'local' },
    nav: [
      { text: 'Specification', link: '/spec' },
      { text: 'Examples', link: '/examples' },
      { text: 'Player', link: '/player' },
      { text: 'Embed', link: '/embed' },
      { text: 'CLI', link: '/cli' },
      { text: 'Open a video', link: 'https://webvideo.dev/play/' },
    ],
    sidebar: [
      { text: 'WebVideo 1.0', items: reference },
      { text: 'Site information', items: [
        { text: 'Privacy', link: '/privacy' },
        { text: 'Imprint', link: '/impressum' },
      ] },
    ],
    footer: { message: '<a href="/privacy.html">Privacy</a> · <a href="/impressum.html">Imprint</a>' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/bitbeamer/webvideo' }],
  },
})
