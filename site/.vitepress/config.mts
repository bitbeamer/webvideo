import { defineConfig } from 'vitepress'

const reference = [
  { text: 'Format specification', link: '/spec' },
  { text: 'Reference examples', link: '/examples' },
  { text: 'Player API', link: '/player' },
  { text: 'Embedding guide', link: '/embed' },
  { text: 'Command line', link: '/cli' },
]
const SITE_URL = 'https://webvideo.dev'
const DEFAULT_DESCRIPTION = 'An open, browser-native JSON format and player for timed, interactive video with live HTML, SVG, media, Web Audio, captions, and chapters.'

export default defineConfig({
  lang: 'en',
  title: 'WebVideo',
  srcExclude: ['README.md'],
  description: DEFAULT_DESCRIPTION,
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo-light.svg', media: '(prefers-color-scheme: light)' }],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo-dark.svg', media: '(prefers-color-scheme: dark)' }],
    ['script', { type: 'module', src: '/player/v1/embed.js' }],
  ],
  transformHead({ pageData }) {
    const slug = pageData.relativePath
      .replace(/(?:^|\/)index\.md$/, '')
      .replace(/\.md$/, '.html')
    const canonical = slug ? `${SITE_URL}/${slug}` : `${SITE_URL}/`
    const isHome = pageData.relativePath === 'index.md'
    const pageTitle = isHome
      ? 'WebVideo — A browser-native format for interactive video'
      : pageData.title
        ? `${pageData.title} | WebVideo`
        : 'WebVideo'
    const description = (pageData.frontmatter?.description as string | undefined) || pageData.description || DEFAULT_DESCRIPTION
    const ogImage = `${SITE_URL}/og-preview.jpg`

    const tags: Array<[string, Record<string, string>, string?]> = [
      ['link', { rel: 'canonical', href: canonical }],
      ['meta', { property: 'og:site_name', content: 'WebVideo' }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:title', content: pageTitle }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: canonical }],
      ['meta', { property: 'og:image', content: ogImage }],
      ['meta', { property: 'og:image:alt', content: 'WebVideo browser-native interactive video player' }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
      ['meta', { name: 'twitter:title', content: pageTitle }],
      ['meta', { name: 'twitter:description', content: description }],
      ['meta', { name: 'twitter:image', content: ogImage }],
    ]

    if (isHome) {
      tags.push([
        'script',
        { type: 'application/ld+json' },
        JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebSite',
              name: 'WebVideo',
              url: `${SITE_URL}/`,
              description: DEFAULT_DESCRIPTION,
            },
            {
              '@type': 'SoftwareApplication',
              name: '@webvideo/player',
              applicationCategory: 'MultimediaApplication',
              operatingSystem: 'Web',
              url: `${SITE_URL}/`,
              license: 'https://www.apache.org/licenses/LICENSE-2.0',
              codeRepository: 'https://github.com/bitbeamer/webvideo',
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            },
          ],
        }),
      ])
    }

    return tags
  },
  sitemap: { hostname: SITE_URL },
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
