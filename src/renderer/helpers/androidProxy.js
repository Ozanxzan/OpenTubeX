import { registerPluginOnce } from './capacitorPlugins.js'
import {
  PROXY_PROTOCOL_CHOICES,
  normalizeProxyHostname,
  normalizeProxyPort,
  normalizeSettingChoice
} from '../../settingChoice.js'

const AndroidProxy = process.env.IS_ANDROID ? registerPluginOnce('AndroidProxy') : null

export const ANDROID_PROXY_SETTING_KEYS = [
  'useProxy', 'proxyProtocol', 'proxyHostname', 'proxyPort', 'proxyUsername', 'proxyPassword'
]

export function configureAndroidProxy(settings) {
  if (process.env.IS_IOS && settings.useProxy) {
    return Promise.reject(new Error('Proxy configuration is unavailable on iOS'))
  }
  if (!AndroidProxy) return Promise.resolve()
  return AndroidProxy.configure({
    // Native rejects a non-boolean enabled and stringifies non-text
    // credentials, so saved values that are not those types act as off/none.
    enabled: settings.useProxy === true,
    // The same choice the picker shows, as the saved state reaches here raw
    protocol: normalizeSettingChoice(settings.proxyProtocol, PROXY_PROTOCOL_CHOICES, 'socks5'),
    // The host and port the free-text fields name, as the desktop URL
    // builder reads them, not URL structure smuggled inside them.
    hostname: normalizeProxyHostname(settings.proxyHostname),
    port: normalizeProxyPort(settings.proxyPort),
    username: typeof settings.proxyUsername === 'string' ? settings.proxyUsername : '',
    password: typeof settings.proxyPassword === 'string' ? settings.proxyPassword : '',
  })
}

export async function readAndroidProxySettings() {
  if (!AndroidProxy) return null
  const configuration = await AndroidProxy.getConfiguration()
  return {
    useProxy: configuration.enabled,
    proxyProtocol: configuration.protocol,
    proxyHostname: configuration.hostname,
    proxyPort: configuration.port,
    proxyUsername: configuration.username,
    proxyPassword: configuration.password,
  }
}
