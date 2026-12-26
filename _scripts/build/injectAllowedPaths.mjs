/**
 * Injects the paths that the renderer process is allowed to read into the main.js file,
 * by replacing __FREETUBE_ALLOWED_PATHS__ with an array of strings with the paths.
 *
 * This allows the main process to validate the paths which the renderer process accesses,
 * to ensure that it cannot access other files on the disk, without the users permission (e.g. file picker).
 * Note: The constant name __FREETUBE_ALLOWED_PATHS__ is kept for compatibility but this is for OpenTubeX.
 */
import { closeSync, ftruncateSync, openSync, readFileSync, readdirSync, writeSync } from 'fs'
import { join, relative, resolve, sep } from 'path'

// Optionally pass a different dist directory name (e.g. "dist-e2e" for the E2E build)
const distDirectory = resolve(import.meta.dirname, '../..', process.argv[2] ?? 'dist')
// Other builds sharing dist, and the yt-dlp plugins the main process runs:
// none of them are files this renderer loads.
const excludedDirectories = ['web', 'capacitor', 'tvos', 'tvos-testing', 'ytDlpPlugins'].map(name => join(distDirectory, name))

// Files only the main process runs or reads, by name in dist: its own
// bundle, the preload and BotGuard scripts, its worker bundles, and the
// native helpers it spawns. The renderer loads none of them over app://,
// so none belong in the list it may read. Their .LICENSE.txt files go too.
const MAIN_ONLY_FILES = new Set([
  'main.js',
  'preload.js',
  'botGuardScript.js',
  'subscriptionBackgroundWorker.js',
  'sqliteNodeWorker.js',
  'backupArchiveWorker.js',
  'opentubex-cast',
  'opentubex-cast.exe',
  'windows_share.node',
  'macos_native.node',
  'fontlist'
])

const paths = readdirSync(distDirectory, {
  recursive: true,
  withFileTypes: true
})
  .filter(dirent => {
    // only include files not directories
    return dirent.isFile() &&
      !MAIN_ONLY_FILES.has(dirent.name.replace(/\.LICENSE\.txt$/, '')) &&
      // disallow the renderer process/browser windows to read the main.js chunks
      !/^main\.\d+\.js(?:\.LICENSE\.txt)?$/.test(dirent.name) &&
      !excludedDirectories.some(directory =>
        dirent.parentPath === directory || dirent.parentPath.startsWith(directory + sep))
  })
  .map(dirent => {
    const joined = join(dirent.parentPath, dirent.name)
    return '/' + relative(distDirectory, joined).replaceAll('\\', '/')
  })

let fileHandle
try {
  fileHandle = openSync(join(distDirectory, 'main.js'), 'r+')

  let contents = readFileSync(fileHandle, 'utf-8')

  contents = contents.replace('__FREETUBE_ALLOWED_PATHS__', JSON.stringify(paths))

  ftruncateSync(fileHandle)
  writeSync(fileHandle, contents, 0, 'utf-8')
} finally {
  if (typeof fileHandle !== 'undefined') {
    closeSync(fileHandle)
  }
}
