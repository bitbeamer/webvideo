<script setup>
import { onMounted, ref, computed, watchPostEffect } from 'vue'
import { useData } from 'vitepress'

const { isDark } = useData()
const appearance = ref()
onMounted(() => {
  watchPostEffect(() => {
    appearance.value = {
      theme: isDark.value ? 'dark' : 'light',
      accent: getComputedStyle(document.documentElement).getPropertyValue('--vp-c-brand-1').trim(),
    }
  })
})

const props = defineProps({
  featured: Boolean,
  src: { type: String, default: '/examples/minimal/webvideo.json' },
  title: { type: String, default: 'From point to triangle' },
  panel: { type: String, default: 'closed' },
  lang: { type: String, default: '' },
  cut: { type: String, default: '' },
})

const manifest = ref()
const activeId = ref('')
const failed = ref(false)

const excerpt = computed(() => {
  if (!manifest.value) return null
  const visuals = manifest.value.visuals ?? []
  const byId = visuals.find(v => v.id === activeId.value)
  if (byId) return byId
  const ch = (manifest.value.chapters ?? []).find(c => c.id === activeId.value)
  if (ch) {
    return visuals.find(v => ch.start_ms >= v.start_ms && ch.start_ms < v.end_ms) ?? visuals[0]
  }
  return visuals[0] ?? manifest.value
})

function onChapter(event) {
  if (event.detail?.chapterId) activeId.value = event.detail.chapterId
}

onMounted(async () => {
  if (props.featured) return
  try {
    const response = await fetch(props.src)
    if (!response.ok) throw new Error()
    manifest.value = await response.json()
    activeId.value = manifest.value.chapters?.[0]?.id ?? manifest.value.visuals?.[0]?.id ?? ''
  } catch {
    failed.value = true
  }
})
</script>

<template>
  <div class="example-wrap">
    <div class="example" :class="{ featured }">
      <webvideo-player
        v-if="appearance"
        v-bind="appearance"
        :src="src"
        :title="title"
        :panel="panel"
        :lang="lang || undefined"
        :cut="cut || undefined"
        @webvideo:chapter="onChapter"
        @webvideo:ready="onChapter"
      />
      <div v-else class="player-placeholder" aria-hidden="true"></div>
      <div v-if="!featured" class="source">
        <div class="bar">
          <span>webvideo.json</span>
          <a :href="src" target="_blank" rel="noopener">Full file ↗</a>
        </div>
        <pre v-if="excerpt"><code>{{ JSON.stringify(excerpt, null, 2) }}</code></pre>
        <p v-else>{{ failed ? 'Manifest unavailable' : 'Loading manifest…' }}</p>
        <div class="status">
          <span>ACTIVE VISUAL</span>
          <strong>{{ excerpt?.id ?? activeId }}</strong>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.example-wrap { container-type:inline-size; margin:16px 0 }
.example { display:grid; grid-template-columns:minmax(0,1.85fr) minmax(280px,1fr); border-radius:16px; background:var(--vp-c-bg-alt); color:var(--vp-c-text-1); border:1px solid var(--vp-c-divider); overflow:hidden; align-items:stretch }
webvideo-player,.player-placeholder { display:block; width:100%; min-width:0; aspect-ratio:16 / 9; --wv-radius:0; overflow:hidden }
.source { display:flex; flex-direction:column; min-width:0; min-height:0; max-height:480px; border-left:1px solid var(--vp-c-divider); font:12.5px/1.55 var(--vp-font-family-mono); overflow:hidden }
.bar,.status { display:flex; justify-content:space-between; align-items:center; padding:10px 18px; gap:8px; flex:none }
.bar { border-bottom:1px solid var(--vp-c-divider) }
.status { border-top:1px solid var(--vp-c-divider); font-size:11px; letter-spacing:.08em; color:var(--vp-c-text-2) }
.status strong { color:var(--vp-c-brand-1); font-size:12.5px; letter-spacing:0 }
.bar a { color:var(--vp-c-brand-1) }
pre,p { margin:0; padding:14px 18px; overflow:auto; flex:1 }
code { font:inherit }
@container (max-width: 860px) {
  .example { grid-template-columns:minmax(0,1fr) }
  .source { border-left:0; border-top:1px solid var(--vp-c-divider); max-height:300px }
}
@media (max-width: 1180px) {
  .example { grid-template-columns:minmax(0,1fr) }
  .source { border-left:0; border-top:1px solid var(--vp-c-divider); max-height:300px }
}
.example.featured { display:block }
</style>
