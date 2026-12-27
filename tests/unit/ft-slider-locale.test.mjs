import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, ref } from 'vue'

import { loadModules } from '../helpers/load-module.mjs'

test('slider values use the app locale decimal and grouping separators', async (t) => {
  const locale = ref('de-DE')
  const [{ default: component }] = await loadModules(
    ['src/renderer/components/FtSlider/FtSlider.vue', 'src/renderer/helpers/utils.js'],
    {
      i18n: { global: { locale } },
      inject: () => null,
      useId: () => 'slider-test',
    },
    { shallow: true }
  )

  const scope = effectScope()
  t.after(() => scope.stop())
  const slider = (props) => scope.run(() => component.setup(
    { label: 'Speed', valueExtension: 'x', minValueLabel: '', disabled: false, hideLabel: false, tooltip: '', settingKey: '', isChanged: null, ...props },
    { emit() {}, expose() {} }
  ))

  // A playback-rate slider in German reads 1,25x, not the English 1.25x
  // that Number#toFixed always writes.
  const rate = slider({ defaultValue: 1.25, minValue: 0.25, maxValue: 4, step: 0.05 })
  assert.equal(rate.displayValue.value, '1,25')

  locale.value = 'en-US'
  assert.equal(rate.displayValue.value, '1.25')

  // The width reservation is formatted the same way, grouping included,
  // so the label does not jump when the value gains a separator.
  locale.value = 'de-DE'
  const large = slider({ defaultValue: 1234.5, minValue: 0, maxValue: 10000, step: 0.5 })
  assert.equal(large.displayValue.value, '1.234,5')
  assert.equal(large.widestValue.value, '10.000,0x')

  // A grouped negative minimum is wider than the grouped maximum, and
  // the reservation follows it; trailing precision zeros stay.
  const negative = slider({ defaultValue: 1.5, minValue: -1000, maxValue: 9999, step: 0.05 })
  assert.equal(negative.displayValue.value, '1,50')
  assert.equal(negative.widestValue.value, '-1.000,00x')
})
