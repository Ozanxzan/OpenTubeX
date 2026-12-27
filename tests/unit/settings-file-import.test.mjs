import assert from 'node:assert/strict'
import test from 'node:test'
import { parseLineDelimitedJson } from '../../src/renderer/helpers/line-delimited-json.js'
import { isValidSettingValue } from '../../src/renderer/helpers/unifiedBackup.js'
import { isRecord } from '../../src/sharedUtils.js'
import { setUpComponent } from '../helpers/mount-component.mjs'

async function importFile(content, failingKeys = [], authorizedRulesWrite = null) {
  const changes = {}
  const toasts = []
  const settings = {
    uiScale: 100,
    rememberHistory: true,
    ytDlpAutomaticDownloadRules: '{}',
    syncServerToken: 'private',
    subscriptionGroups: [],
    sponsorBlockUrl: '',
    channelsHidden: '[]',
  }
  const { importSettings } = await setUpComponent('src/renderer/components/Settings/Data/DataSettings.vue', {
    stand: {
      parseLineDelimitedJson,
      isRecord,
      authorizeAutomaticDownloadRulesWrite: () => authorizedRulesWrite,
      readFileWithPicker: async () => {
      // The click's activation expires while the file dialog is open.
        authorizedRulesWrite = null
        return content === null ? null : { content }
      },
      migrateLegacySettings: value => value,
      isValidSettingValue,
      defaultUpdaterId: key => key,
      withSharedSettings: operation => operation(),
      NON_TRANSFERABLE_SETTINGS: new Set(['syncServerToken']),
      transferableSettings: {
        value: {
          uiScale: 100,
          rememberHistory: true,
          ytDlpAutomaticDownloadRules: '{}',
          subscriptionGroups: [],
          sponsorBlockUrl: '',
          channelsHidden: '[]',
        },
      },
      store: {
        getters: { profileById: id => id === 'profile' ? { _id: id } : undefined },
        state: { settings },
        dispatch: async (key, value) => {
          if (failingKeys.includes(key)) return false
          changes[key] = value
          return true
        },
      },
      showToast: toast => toasts.push(toast),
      useI18n: () => ({ t: (key, values) => values ? `${key} ${JSON.stringify(values)}` : key }),
      console: { error() {} },
    }
  })
  await importSettings()
  return { applied: Object.keys(changes).length ? [changes] : [], toasts }
}

test('imports a settings object and a one-row settings database', async () => {
  for (const content of ['{"uiScale":125}', '\uFEFF{"uiScale":125}', '{"_id":"uiScale","value":125}\n']) {
    const result = await importFile(content)
    assert.deepEqual(result.applied, [{ uiScale: 125 }])
    assert.equal(result.toasts.at(-1).message, 'Settings.Data Settings.All settings have been successfully imported')
  }
})

test('settings database import skips malformed rows and preserves valid values', async () => {
  const result = await importFile([
    '{"_id":"uiScale","value":125}',
    '{truncated',
    'null',
    '{"_id":"theme"}',
    '{"_id":"rememberHistory","value":false}',
  ].join('\n'))
  assert.deepEqual(result.applied, [{ uiScale: 125, rememberHistory: false }])
  assert.ok(result.toasts.some(toast => toast.message.includes('Invalid JSON row')))
  assert.ok(result.toasts.some(toast => toast.message.includes('insufficient data')))
})

test('invalid settings files report failure without applying settings or announcing success', async () => {
  for (const content of ['', '{truncated', 'null', '[]', '42', '"settings"',
    '{"_id":"uiScale"}', '{"value":125}', '{"_id":"","value":125}',
    '{"unknownSetting":true}', '{"syncServerToken":"replacement"}']) {
    const result = await importFile(content)
    assert.deepEqual(result.applied, [], content)
    assert.ok(result.toasts.length > 0, content)
    assert.ok(result.toasts.every(toast => toast.icon[1] === 'circle-exclamation'), content)
  }
})

test('settings that fail to save are reported instead of announcing success', async () => {
  const toastText = toasts => toasts.map(toast => `${toast.icon[1]}: ${toast.message}`)
  const partial = await importFile('{"uiScale":125,"rememberHistory":false}', ['uiScale'])
  assert.deepEqual(partial.applied, [{ rememberHistory: false }])
  assert.deepEqual(toastText(partial.toasts), [
    'circle-exclamation: Settings.Data Settings.Some settings could not be imported {"failed":1,"total":2}',
  ])

  const failed = await importFile('{"uiScale":125}', ['uiScale'])
  assert.deepEqual(toastText(failed.toasts), ['circle-exclamation: Settings.Data Settings.Settings could not be imported'])
})

test('settings past the backup text caps do not import, the rest still do', async () => {
  // A group name past 1,000, an address past 8,192, a key past 8,192 and a
  // profile's own giant group name would be stored as they are, as in a
  // backup, so each fails on its own while the other settings import.
  const giantName = 'a'.repeat(1001)
  const giantId = 'a'.repeat(8193)
  for (const content of [
    JSON.stringify({ uiScale: 125, subscriptionGroups: [{ id: 'group', name: giantName, channelIds: [] }] }),
    `{"_id":"uiScale","value":125}\n${JSON.stringify({ _id: 'sponsorBlockUrl', value: giantId })}`,
    `{"_id":"uiScale","value":125}\n${JSON.stringify({ _id: giantId, value: true })}`,
    JSON.stringify({
      uiScale: 125,
      profileSettings: { profile: { subscriptionGroups: [{ id: 'group', name: giantName, channelIds: [] }] } },
    }),
  ]) {
    const result = await importFile(content)
    assert.deepEqual(result.applied, [{ uiScale: 125 }], content.slice(0, 60))
    assert.deepEqual(result.toasts.map(toast => toast.message), [
      'Settings.Data Settings.Some settings could not be imported {"failed":1,"total":2}',
    ])
  }
  // Ones exactly at the caps still import, as does a JSON list setting that
  // many entries make longer than the text cap in total.
  const groups = [{ id: 'group', name: 'a'.repeat(1000), channelIds: ['a'.repeat(8192)] }]
  const hidden = JSON.stringify(Array.from({ length: 2000 }, (_, index) =>
    ({ name: `channel${index}`, preferredName: `Channel ${index}`, icon: 'https://example.com/a.jpg' })))
  const result = await importFile(JSON.stringify({ subscriptionGroups: groups, channelsHidden: hidden }))
  assert.deepEqual(result.applied, [{ subscriptionGroups: groups, channelsHidden: hidden }])
  assert.equal(result.toasts.at(-1).message, 'Settings.Data Settings.All settings have been successfully imported')
})

test('imported automatic download rules use the write authorized by the import click', async () => {
  const authorizedWrite = async () => null
  const result = await importFile('{"ytDlpAutomaticDownloadRules":"{\\"UC1\\":{}}"}', [], authorizedWrite)
  assert.equal(result.applied[0].ytDlpAutomaticDownloadRules.value, '{"UC1":{}}')
  assert.equal(result.applied[0].ytDlpAutomaticDownloadRules.authorizedWrite, authorizedWrite)
})
