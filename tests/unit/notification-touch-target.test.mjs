import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

test('notification actions are 48px touch targets on coarse pointers', () => {
  const listCss = read('src/renderer/components/FtNotificationCenter/FtNotificationList.css')
  assert.match(
    listCss,
    /@media \(any-pointer: coarse\), \(width <= 680px\) \{\s*\.entryAction \{\s*inline-size: 48px;\s*block-size: 48px;/
  )

  const centerCss = read('src/renderer/components/FtNotificationCenter/FtNotificationCenter.css')
  assert.match(
    centerCss,
    /@media \(any-pointer: coarse\), \(width <= 680px\) \{\s*\.notificationActions button \{\s*inline-size: 48px;\s*block-size: 48px;/
  )
})
