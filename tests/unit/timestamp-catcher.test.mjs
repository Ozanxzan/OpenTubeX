import assert from 'node:assert/strict'
import test from 'node:test'
import { threadCpuMilliseconds } from '../helpers/cpu-time.mjs'
import { setUpComponent } from '../helpers/mount-component.mjs'

async function displayText(inputHtml) {
  const bindings = await setUpComponent('src/renderer/components/FtTimestampCatcher.vue', {
    props: { inputHtml },
    stand: {
      useRouter: () => ({
        currentRoute: { value: { params: { id: 'video' }, path: '/watch/video', query: {} } },
        resolve: ({ path, query }) => ({ href: `#${path}?timestamp=${query.timestamp}` }),
      }),
    },
  })
  return bindings.displayText.value
}

const link = (time, text) => `<a tabindex="0" href="#/watch/video?timestamp=${time}" data-time="${time}">${text}</a>`

test('links minute and hour timestamps', async () => {
  assert.equal(
    await displayText('Intro 0:05, part 12:34 and 1:02:03 until 10:00:00:00'),
    `Intro ${link(5, '0:05')}, part ${link(754, '12:34')} and ${link(3723, '1:02:03')} until ${link(36000, '10:00:00')}:00`
  )
})

test('scans long digit runs from remote text in linear time', async () => {
  const digits = '1'.repeat(100_000)
  const started = threadCpuMilliseconds()
  assert.equal(await displayText(`${digits} ${digits}:`), `${digits} ${digits}:`)
  const elapsed = threadCpuMilliseconds() - started
  assert.ok(elapsed < 1000, `scanning took ${Math.round(elapsed)} ms of CPU time`)
})

test('leaves times in tag attributes unchanged', async () => {
  const linked = '<a href="http://192.168.0.1:8080/?t=12:34">website</a>'
  assert.equal(await displayText(`${linked} from 0:05`), `${linked} from ${link(5, '0:05')}`)
})

test('leaves ratios, scores and impossible seconds as plain text', async () => {
  assert.equal(
    await displayText('Shot in 16:9, won 2:1, at 12:99 and 1:90:00, from 90:00'),
    `Shot in 16:9, won 2:1, at 12:99 and 1:90:00, from ${link(5400, '90:00')}`
  )
})

test('leaves times in plain link labels unchanged', async () => {
  const linked = '<a href="https://example.com/watch/12:34">12:34</a>'
  assert.equal(await displayText(`${linked} from 0:05`), `${linked} from ${link(5, '0:05')}`)
})

test('leaves times in link labels with nested tags unchanged', async () => {
  const linked = '<a href="https://example.com/"><b>12:34</b> intro <span>1:02:03</span></a>'
  assert.equal(await displayText(`${linked} from 0:05`), `${linked} from ${link(5, '0:05')}`)
})

test('leaves times in the label of links that show one instead of their URL', async () => {
  const linked = '<a tabindex="0" href="https://www.youtube.com/watch?v=AAAAAAAAAAA" data-link-icon="youtube"><img src="data:image/svg+xml;charset=utf-8,%3Csvg%3E" alt="" width="18" height="18">A 10:00 timer</a>'
  assert.equal(await displayText(`${linked} from 0:05`), `${linked} from ${link(5, '0:05')}`)
})

test('modified timestamp clicks open a new tab or window instead of seeking', async () => {
  class FakeElement {
    dataset = { time: '754' }
    href = '#/watch/video?timestamp=754'

    closest() {
      return this
    }

    getAttribute(name) {
      return name === 'href' ? this.href : null
    }
  }
  globalThis.Element = FakeElement
  globalThis.window = { scrollTo() {} }

  const emitted = []
  const bindings = await setUpComponent('src/renderer/components/FtTimestampCatcher.vue', {
    props: {
      inputHtml: 'Part 12:34',
      onTimestampEvent: time => emitted.push(time),
    },
    stand: {
      useRouter: () => ({
        currentRoute: { value: { params: { id: 'video' }, path: '/watch/video', query: {} } },
        resolve: ({ path, query }) => ({ href: `#${path}?timestamp=${query.timestamp}` }),
      }),
    },
  })

  const click = (modifiers, href) => {
    const target = new FakeElement()
    if (href !== undefined) target.href = href
    const event = {
      target,
      button: 0,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      ...modifiers,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true },
    }
    bindings.catchTimestampClick(event)
    return event.defaultPrevented
  }

  assert.equal(click({}), true)
  assert.deepEqual(emitted, [754])

  // Ctrl/Cmd+click and Shift+click (including Ctrl+Enter on the focused
  // link) must reach the browser / App link handler, which opens the
  // timestamp href in a new tab or window.
  for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) {
    assert.equal(click(modifiers), false, JSON.stringify(modifiers))
  }
  assert.deepEqual(emitted, [754])

  // Middle and right clicks never seek: the middle button opens the href
  // through `auxclick`, the right button opens the context menu.
  for (const button of [1, 2]) {
    assert.equal(click({ button }), false, `button ${button}`)
  }
  assert.deepEqual(emitted, [754])

  // Remote markup can carry `data-time` without an href, or have its href
  // stripped by the sanitizer. A modified click then has nothing to open,
  // so it still seeks instead of doing nothing.
  assert.equal(click({ ctrlKey: true }, null), true)
  assert.deepEqual(emitted, [754, 754])
})
