// Run from a checkout with playwright-core, axe-core and Chrome installed.
// --live checks the deployed entry point. --webkit selects Playwright WebKit.
const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium, webkit } = require('playwright-core')

const useWebKit = process.argv.includes('--webkit')
const live = process.argv.includes('--live')
const entry = live ? 'https://luffyfan789.github.io/abu/'
  : 'http://127.0.0.1/abu/'
const tab = useWebKit ? 'Alt+Tab' : 'Tab'

async function audit(page) {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
  const issues = await page.evaluate(async () => {
    const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']
    const result = await axe.run(document, { runOnly: { type: 'tag', values: tags } })
    return result.violations.map(v => [v.id, v.nodes.map(n => n.target)])
  })
  assert.deepEqual(issues, [])
}

async function checkPage(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile, isMobile: mobile, reducedMotion: 'no-preference'
  })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()) })
  // Keep the Pages subdirectory and a same-origin stylesheet during local tests.
  if (!live) await page.route('**/*', route => {
    const url = route.request().url()
    if (!url.startsWith(entry)) return route.abort()
    const file = url.slice(entry.length) || 'index.html'
    if (!/^(?:media\/|fonts\/)?[\w-]+\.[\w]+$/.test(file)) return route.abort()
    return route.fulfill({ path: path.resolve(__dirname, '../..', file) })
  })
  const response = await page.goto(entry, { timeout: 30000 })
  assert.equal(response.status(), 200)
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(Array.from(document.images, img => { img.loading = 'eager'; return img.decode() }))
  })

  assert.equal(await page.locator('h1').innerText(), 'Software Engineer')
  assert.deepEqual(await page.locator('.project h3').allTextContents(),
    ['Candlune', 'Penny Ledger', 'Audix', 'CI Lens'])
  assert.equal(await page.locator('article').count(), 9)
  assert.equal(await page.locator('.section-title a').getAttribute('href'),
    'https://github.com/Luffyfan789/Luffyfan789/blob/main/CONTRIBUTIONS.md')
  assert.equal(await page.locator('.social a').count(), 2)
  assert.equal(await page.locator('a[href*="/QuotaMile/"]').count(), 1)
  assert.equal(await page.locator('a[href$="/QuotaMile"]').count(), 1)
  const broken = await page.locator('a').evaluateAll(links => links.filter(a => {
    const url = a.getAttribute('href')
    if (url.startsWith('#')) return !document.getElementById(url.slice(1))
    return a.protocol !== 'https:' || a.target !== '_blank' ||
      !a.relList.contains('noopener') || !a.relList.contains('noreferrer')
  }).map(a => a.href))
  assert.deepEqual(broken, [])

  const still = () => Array.from(document.querySelectorAll('[data-depth]'))
    .every(el => getComputedStyle(el).transform === 'none')
  await page.mouse.move(12, 20, { steps: 3 })
  if (mobile) assert(await page.evaluate(still))
  else if (await page.evaluate(() => matchMedia('(any-hover:hover) and (any-pointer:fine)').matches)) {
    await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-depth]'))
      .some(el => el.style.transform && new DOMMatrix(getComputedStyle(el).transform).m41 > 1))
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.mouse.move(300, 250, { steps: 3 })
  await page.waitForFunction(still)
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto')
  await audit(page)

  if (!mobile) {
    const links = page.locator('a')
    const count = await links.count()
    for (let i = 0; i < count; i++) {
      await page.keyboard.press(tab)
      assert(await links.nth(i).evaluate(a => a.matches(':focus-visible') &&
        getComputedStyle(a).outlineStyle !== 'none'), 'Missing keyboard focus on link ' + (i + 1))
    }
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => location.hash === '#top' && scrollY < 3)
    await page.keyboard.press(tab)
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.activeElement.id === 'work' && scrollY > 0)
  }

  for (const a of await page.locator('a[href^="#"]:not(.skip)').all()) {
    const hash = await a.getAttribute('href')
    if (mobile) await a.tap()
    else await a.click()
    await page.waitForFunction(h => {
      const rect = document.querySelector(h).getBoundingClientRect()
      return location.hash === h && rect.top < innerHeight && rect.bottom > 0 &&
        (h !== '#top' || scrollY < 3)
    }, hash)
  }

  for (const width of (mobile ? [390, 320] : [1440, 1024, 768])) {
    await page.setViewportSize({ width, height: 800 })
    for (const scale of [100, 200]) {
      const overflow = await page.evaluate(percent => {
        document.documentElement.style.fontSize = percent + '%'
        return document.documentElement.scrollWidth - innerWidth
      }, scale)
      assert(overflow <= 1, 'Horizontal overflow at ' + width + 'px and ' + scale + '% text')
    }
  }
  assert.deepEqual(errors, [])
  await page.close()
  console.log(mobile ? 'Mobile checks passed' : 'Desktop checks passed')
}

async function run() {
  const browser = useWebKit ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE })
    : await chromium.launch({ channel: 'chrome' })
  try {
    await checkPage(browser, false)
    await checkPage(browser, true)
  } finally {
    await browser.close()
  }
}
run().catch(e => { console.error(e); process.exitCode = 1 })
