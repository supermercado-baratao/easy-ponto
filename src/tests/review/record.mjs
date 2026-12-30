import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

import { chromium } from '@playwright/test'

const task = process.argv[2] ?? ''
if (!/^[\w-]+$/.test(task)) {
  throw new Error('Uso: pnpm review:record <etapa>')
}
const root = path.resolve('.ux-review')
const stamp = new Date().toISOString().slice(0, 19).replaceAll(/[:T]/g, '-')
const folder = path.join(root, 'recordings', `${task}-${stamp}`)
mkdirSync(folder, { recursive: true })
const file = path.join(folder, 'events.jsonl')
const started = Date.now()
const events = []
const save = (event) => {
  const entry = { t: Date.now() - started, ...event }
  events.push(entry)
  appendFileSync(file, `${JSON.stringify(entry)}\n`)
}

// Playwright sends the source of this function to the page, so what it uses stays inside it. The
// labels are what the person sees, which only innerText gives
/* eslint-disable unicorn/consistent-function-scoping, unicorn/no-global-object-property-assignment, unicorn/prefer-dom-node-text-content */
const instrument = () => {
  if (window.top !== globalThis || globalThis.__uxRecorder) return
  globalThis.__uxRecorder = true
  const send = (event) =>
    globalThis.__record({ url: location.pathname + location.search, ...event })
  const HOST = 'ux-recorder-note'
  const isOurs = (node) => node?.nodeName?.toLowerCase() === HOST
  const describe = (element) => {
    const target =
      element.closest('button,a,input,select,textarea,label,[role]') ?? element
    const label =
      target.getAttribute('aria-label') ||
      target.labels?.[0]?.innerText ||
      target.innerText ||
      target.getAttribute('name') ||
      ''
    return {
      role: target.getAttribute('role') ?? target.tagName.toLowerCase(),
      label: label.trim().replaceAll(/\s+/g, ' ').slice(0, 100)
    }
  }
  const visible = (element) =>
    element.checkVisibility?.({
      opacityProperty: true,
      visibilityProperty: true
    })
  const isBusy = () =>
    [
      ...document.querySelectorAll(
        '[aria-busy="true"],[role="status"] svg.animate-spin,.animate-spin'
      )
    ].some((element) => visible(element))

  let current = null
  let lastChange = 0
  const begin = (kind, element) => {
    if (current) finish('interrompida por outra ação')
    current = {
      kind,
      ...describe(element),
      from: location.href,
      start: performance.now(),
      first: null,
      busy: null,
      navigated: null
    }
    const mine = current
    lastChange = current.start
    const tick = () => {
      if (current !== mine) return
      const now = performance.now()
      if (mine.busy === null && isBusy())
        mine.busy = Math.round(now - mine.start)
      if (mine.navigated === null && location.href !== mine.from)
        mine.navigated = Math.round(now - mine.start)
      if (now - Math.max(lastChange, mine.start) > 800 && !isBusy())
        return finish('estável')
      if (now - mine.start > 30_000) return finish('30 s sem estabilizar')
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
  const finish = (end) => {
    const { start, ...action } = current
    delete action.from
    current = null
    send({
      type: 'action',
      ...action,
      settled: Math.round(lastChange - start),
      end,
      toasts: [...document.querySelectorAll('[data-sonner-toast]')].map(
        (toast) => toast.innerText.replaceAll(/\s+/g, ' ')
      )
    })
  }
  new MutationObserver((records) => {
    if (records.every(({ target }) => isOurs(target))) return
    lastChange = performance.now()
    if (current && current.first === null)
      current.first = Math.round(lastChange - current.start)
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true
  })

  addEventListener(
    'click',
    (event) => {
      if (event.isTrusted && !isOurs(event.target)) begin('click', event.target)
    },
    true
  )
  addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && !isOurs(event.target))
        begin('enter', event.target)
    },
    true
  )
  // Only which field changed: the typed values are never saved
  addEventListener(
    'change',
    (event) => {
      if (!isOurs(event.target))
        send({ type: 'field', ...describe(event.target) })
    },
    true
  )

  let lastPage = ''
  const measure = () => {
    if (
      isBusy() ||
      location.href === lastPage ||
      performance.now() - lastChange < 600
    )
      return
    lastPage = location.href
    const main = document.querySelector('main') ?? document.body
    send({
      type: 'page',
      title: document.title,
      words: main.innerText.trim().split(/\s+/).length,
      controls: [
        ...main.querySelectorAll(
          'button,a,input,select,textarea,[role="combobox"]'
        )
      ].filter((element) => visible(element)).length,
      screens: +(document.documentElement.scrollHeight / innerHeight).toFixed(1)
    })
  }
  setInterval(measure, 300)

  const mount = () => {
    const host = document.createElement(HOST)
    const shadow = host.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>div{position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:2147483647;font:13px sans-serif}button{padding:6px 12px;border-radius:99px;border:0;background:#7c3aed;color:#fff;cursor:pointer}form{display:flex;gap:6px;padding:8px;border-radius:8px;background:#7c3aed}input{width:420px;padding:6px}[hidden]{display:none}</style><div><button id="open" type="button">Anotar (F8)</button><form hidden><input placeholder="O que incomodou aqui? Enter salva, Esc fecha"></form></div>`
    const button = shadow.querySelector('#open')
    const form = shadow.querySelector('form')
    const input = shadow.querySelector('input')
    const toggle = (open) => {
      form.hidden = !open
      button.hidden = open
      if (open) input.focus()
    }
    button.addEventListener('click', () => toggle(true))
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      if (input.value.trim()) send({ type: 'note', text: input.value.trim() })
      input.value = ''
      toggle(false)
    })
    for (const name of ['keydown', 'keyup', 'keypress'])
      host.addEventListener(name, (event) => {
        event.stopPropagation()
        if (name === 'keydown' && event.key === 'Escape') toggle(false)
      })
    addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'F8') {
          return
        }

        event.preventDefault()
        toggle(true)
      },
      true
    )
    document.documentElement.append(host)
  }
  if (document.readyState === 'loading')
    addEventListener('DOMContentLoaded', mount)
  else mount()
}
/* eslint-enable unicorn/consistent-function-scoping, unicorn/no-global-object-property-assignment, unicorn/prefer-dom-node-text-content */

// The project only installs the headless Chromium, so any full version in the cache serves
const cache = path.join(homedir(), '.cache/ms-playwright')
const executablePath = readdirSync(cache)
  .filter((name) => /^chromium-\d+$/.test(name))
  .toSorted((a, b) => Number(b.split('-', 2)[1]) - Number(a.split('-', 2)[1]))
  .map((name) => path.join(cache, name, 'chrome-linux64/chrome'))
  .find((file) => existsSync(file))
if (!executablePath)
  throw new Error('Rode: pnpm exec playwright install chromium')

const context = await chromium.launchPersistentContext(
  path.join(root, 'profile'),
  {
    executablePath,
    headless: process.env.UX_HEADLESS === '1',
    viewport:
      process.env.UX_HEADLESS === '1' ? { width: 1366, height: 768 } : null,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    args: ['--start-maximized']
  }
)
const takeScreenshot = async (previous, page, screenshot) => {
  await previous
  try {
    await page.screenshot({
      path: path.join(folder, screenshot),
      timeout: 5000
    })
  } catch {
    // The page may have closed or navigated: the event is saved anyway
  }
}
let shots = 0
let queue = Promise.resolve()
await context.exposeBinding('__record', ({ page }, event) => {
  if (event.type === 'field') return save(event)
  const screenshot = `${String(++shots).padStart(3, '0')}-${event.type}.png`
  save({ ...event, screenshot })
  queue = takeScreenshot(queue, page, screenshot)
})
await context.addInitScript(instrument)
const watch = (page) => {
  page.on('console', (message) => {
    if (message.type() === 'error')
      save({ type: 'console-error', text: message.text().slice(0, 500) })
  })
  page.on('pageerror', (error) =>
    save({ type: 'page-error', text: String(error).slice(0, 500) })
  )
  page.on('response', (response) => {
    if (response.status() >= 400)
      save({
        type: 'http-error',
        status: response.status(),
        url: new URL(response.url()).pathname
      })
  })
}
context.on('page', watch)
const page = context.pages()[0] ?? (await context.newPage())
watch(page)

const toRows = (actions) =>
  actions.map(
    (action) =>
      `| ${action.screenshot} | ${action.url} | ${action.label || action.role} | ${action.first ?? 'nada'} | ${action.busy ?? '-'} | ${action.settled} |`
  )

const finish = () => {
  const actions = events.filter(({ type }) => type === 'action')
  const header = [
    '| Captura | Tela | Ação | 1ª reação (ms) | Loading (ms) | Estável (ms) |',
    '| --- | --- | --- | --- | --- | --- |'
  ]
  writeFileSync(
    path.join(folder, 'summary.md'),
    [
      `# ${task}`,
      '',
      `Duração: ${Math.round((Date.now() - started) / 1000)} s · Ações: ${actions.length}`,
      '',
      '## Anotações',
      ...events
        .filter(({ type }) => type === 'note')
        .map((event) => `- ${event.text} (${event.url}, ${event.screenshot})`),
      '',
      '## Ações lentas ou sem reação',
      ...header,
      ...toRows(
        actions.filter(
          (event) =>
            event.first === null ||
            event.first > 100 ||
            (event.settled > 1000 && event.busy === null)
        )
      ),
      '',
      '## Telas',
      '| Tela | Palavras | Controles | Alturas de tela |',
      '| --- | --- | --- | --- |',
      ...events
        .filter(({ type }) => type === 'page')
        .map(
          (event) =>
            `| ${event.url} | ${event.words} | ${event.controls} | ${event.screens} |`
        ),
      '',
      '## Erros',
      ...events
        .filter(({ type }) => type.endsWith('error'))
        .map(
          (event) =>
            `- ${event.type}: ${event.status ?? ''} ${event.text ?? event.url}`
        ),
      ''
    ].join('\n')
  )
  console.log(`Gravação salva em ${folder}`)
}
context.on('close', () => {
  finish()
  // eslint-disable-next-line unicorn/no-process-exit -- the page's bindings keep the process alive
  process.exit()
})
process.on('SIGINT', async () => {
  await queue
  await context.close()
})
await page.goto('http://localhost:3003')
console.log('Gravando. Feche o navegador ao terminar.')
