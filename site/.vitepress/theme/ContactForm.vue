<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'

const SITE_KEY = '0x4AAAAAAG1-JNPRAGTq36JX'
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const TOPICS = [
  'Enterprise / On-Premise',
  'Hosted Q&A & Analytics',
  'Partnership / Integration',
  'General',
]

const { isDark } = useData()

const topic = ref(TOPICS[0])
const name = ref('')
const email = ref('')
const company = ref('')
const message = ref('')
const website = ref('')
const token = ref('')

const status = ref('idle') // idle | submitting | success | error
const errorKind = ref('') // '' | 'verification' | 'submission'
const feedback = ref('')
const turnstileContainer = ref(null)
let widgetId = null
let scriptLoadPromise = null

function loadTurnstileScript() {
  if (typeof window === 'undefined') return Promise.resolve()
  if (window.turnstile) return Promise.resolve()
  if (scriptLoadPromise) return scriptLoadPromise
  const existing = document.querySelector(`script[src="${SCRIPT_SRC}"]`)
  if (existing) existing.remove()
  scriptLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      script.remove()
      scriptLoadPromise = null
      reject(new Error('Failed to load verification script.'))
    }
    document.head.appendChild(script)
  })
  return scriptLoadPromise
}

function removeWidget() {
  if (widgetId !== null && typeof window !== 'undefined' && window.turnstile) {
    try { window.turnstile.remove(widgetId) } catch {}
  }
  widgetId = null
  token.value = ''
}

function renderWidget() {
  if (!turnstileContainer.value || typeof window === 'undefined' || !window.turnstile) return
  removeWidget()
  widgetId = window.turnstile.render(turnstileContainer.value, {
    sitekey: SITE_KEY,
    action: 'contact',
    theme: isDark.value ? 'dark' : 'light',
    callback: t => {
      token.value = t
      if (status.value === 'error' && errorKind.value === 'verification') {
        status.value = 'idle'
        errorKind.value = ''
        feedback.value = ''
      }
    },
    'expired-callback': () => {
      token.value = ''
    },
    'error-callback': () => {
      token.value = ''
    },
  })
}

function resetWidget() {
  token.value = ''
  if (widgetId !== null && typeof window !== 'undefined' && window.turnstile) {
    try { window.turnstile.reset(widgetId) } catch {}
  }
}

onMounted(async () => {
  try {
    await loadTurnstileScript()
    renderWidget()
  } catch {
    status.value = 'error'
    errorKind.value = 'verification'
    feedback.value = 'Could not load the anti-spam check. You can also email hello@webvideo.dev directly.'
  }
})

watch(isDark, () => {
  if (widgetId !== null) renderWidget()
})

onBeforeUnmount(() => {
  removeWidget()
})

async function submitForm() {
  if (status.value === 'submitting') return
  if (!token.value) {
    status.value = 'error'
    errorKind.value = 'verification'
    feedback.value = 'Please complete the anti-spam verification before sending.'
    return
  }

  status.value = 'submitting'
  errorKind.value = ''
  feedback.value = ''

  try {
    const res = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        topic: topic.value,
        name: name.value,
        email: email.value,
        company: company.value,
        message: message.value,
        website: website.value,
        'cf-turnstile-response': token.value,
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.ok) {
      status.value = 'error'
      errorKind.value = 'submission'
      feedback.value = data.error || 'Could not send your message. Please try again or email hello@webvideo.dev.'
      return
    }
    status.value = 'success'
    errorKind.value = ''
    feedback.value = 'Message sent. Thank you — we will get back to you shortly.'
    name.value = ''
    email.value = ''
    company.value = ''
    message.value = ''
  } catch {
    status.value = 'error'
    errorKind.value = 'submission'
    feedback.value = 'Network error while sending your message. Please try again or email hello@webvideo.dev.'
  } finally {
    resetWidget()
  }
}
</script>

<template>
  <form class="wv-contact-form" @submit.prevent="submitForm">
    <div class="wv-contact-grid">
      <label class="wv-field">
        <span>Topic</span>
        <select v-model="topic" name="topic">
          <option v-for="item in TOPICS" :key="item" :value="item">{{ item }}</option>
        </select>
      </label>

      <label class="wv-field">
        <span>Company <small>(optional)</small></span>
        <input v-model="company" type="text" name="company" maxlength="120" autocomplete="organization" placeholder="Acme Corp">
      </label>

      <label class="wv-field">
        <span>Name</span>
        <input v-model="name" type="text" name="name" required maxlength="120" autocomplete="name" placeholder="Alex Rivera">
      </label>

      <label class="wv-field">
        <span>Email</span>
        <input v-model="email" type="email" name="email" required maxlength="254" autocomplete="email" placeholder="alex@company.com">
      </label>
    </div>

    <label class="wv-field">
      <span>Message</span>
      <textarea
        v-model="message"
        name="message"
        required
        minlength="10"
        maxlength="4000"
        rows="5"
        placeholder="Tell us about your use case, deployment environment, or question..."
      ></textarea>
    </label>

    <div class="wv-honeypot" aria-hidden="true">
      <label>
        Website
        <input v-model="website" type="text" name="website" tabindex="-1" autocomplete="off">
      </label>
    </div>

    <div class="wv-turnstile-wrap">
      <div ref="turnstileContainer"></div>
    </div>

    <div class="wv-contact-actions">
      <button type="submit" class="wv-submit" :disabled="status === 'submitting'">
        {{ status === 'submitting' ? 'Sending…' : 'Send message' }}
      </button>
      <p v-if="feedback" class="wv-feedback" :class="status" role="status" aria-live="polite">
        {{ feedback }}
      </p>
    </div>
  </form>
</template>

<style scoped>
.wv-contact-form {
  display: grid;
  gap: 18px;
  max-width: 680px;
  margin-top: 24px;
  padding: 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}
.wv-contact-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.wv-field {
  display: grid;
  gap: 6px;
}
.wv-field > span {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}
.wv-field > span small {
  font-weight: 400;
  color: var(--vp-c-text-3);
}
.wv-field input,
.wv-field select,
.wv-field textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font: inherit;
  font-size: 14.5px;
  line-height: 1.5;
  transition: border-color 0.15s ease;
}
.wv-field input:focus,
.wv-field select:focus,
.wv-field textarea:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
}
.wv-field textarea {
  resize: vertical;
  min-height: 120px;
}
.wv-honeypot {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.wv-turnstile-wrap {
  min-height: 65px;
}
.wv-contact-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
}
.wv-submit {
  padding: 10px 20px;
  border: 1px solid var(--vp-c-brand-1);
  border-radius: 8px;
  background: var(--vp-c-brand-1);
  color: var(--vp-c-bg);
  font-weight: 600;
  font-size: 14.5px;
  cursor: pointer;
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.wv-submit:hover:not(:disabled) {
  opacity: 0.92;
  transform: translateY(-1px);
}
.wv-submit:disabled {
  opacity: 0.6;
  cursor: wait;
}
.wv-feedback {
  margin: 0;
  font-size: 14px;
  line-height: 1.45;
}
.wv-feedback.success {
  color: var(--vp-c-green-1, #16a34a);
}
.wv-feedback.error {
  color: var(--vp-c-red-1, #dc2626);
}
@media (max-width: 640px) {
  .wv-contact-form {
    padding: 18px;
  }
  .wv-contact-grid {
    grid-template-columns: 1fr;
  }
}
</style>
