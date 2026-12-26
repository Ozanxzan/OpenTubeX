import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const source = await readFile(new URL('../../src/main/index.js', import.meta.url), 'utf8')
const jumpListSource = source.slice(
  source.indexOf('  function setWindowsJumpList'),
  source.indexOf('  // Zoom steps')
)
assert.ok(jumpListSource.includes('app.setUserTasks'), 'jump list source not found in src/main/index.js')

function fixture({ platform = 'win32', portable = false, translations = {} } = {}) {
  const userTasks = []
  const context = vm.createContext({
    process: { platform, execPath: 'C:\\OpenTubeX\\OpenTubeX.exe' },
    isPortableBuild: () => portable,
    // Round-trip out of the vm realm so deepEqual compares plain objects
    app: { setUserTasks: tasks => userTasks.push(JSON.parse(JSON.stringify(tasks))) },
    tray: { setTranslator() {} },
    dockMedia: { translate() {} },
    getMainTranslator: async () => key => translations[key] ?? key,
  })
  vm.runInContext(jumpListSource, context)
  return { context, userTasks }
}

test('Windows jump list starts in English and follows the app language', async () => {
  const { context, userTasks } = fixture({
    translations: { 'New Window': 'Jendela Baru', 'Open New Window': 'Buka Jendela Baru' }
  })

  context.setWindowsJumpList()
  assert.deepEqual(userTasks, [[{
    program: 'C:\\OpenTubeX\\OpenTubeX.exe',
    arguments: '--new-window',
    iconPath: 'C:\\OpenTubeX\\OpenTubeX.exe',
    iconIndex: 0,
    title: 'New Window',
    description: 'Open New Window'
  }]])

  // The same call that retranslates the tray and dock menus on startup
  // and on a language change replaces the jump list labels too.
  await context.translateTrayAndDock()
  assert.equal(userTasks.length, 2)
  assert.equal(userTasks[1][0].title, 'Jendela Baru')
  assert.equal(userTasks[1][0].description, 'Buka Jendela Baru')
  assert.equal(userTasks[1][0].arguments, '--new-window')
})

test('Windows jump list is only set for installed Windows builds', async () => {
  for (const options of [{ platform: 'linux' }, { platform: 'darwin' }, { portable: true }]) {
    const { context, userTasks } = fixture(options)
    context.setWindowsJumpList()
    await context.translateTrayAndDock()
    assert.deepEqual(userTasks, [])
  }
})
