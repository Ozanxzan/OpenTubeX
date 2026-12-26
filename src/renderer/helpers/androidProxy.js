import { registerPluginOnce } from './capacitorPlugins.js'
import { PROXY_PROTOCOL_CHOICES, normalizeSettingChoice } from '../../settingChoice.js'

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
    enabled: settings.useProxy,
    // The same choice the picker shows, as the saved state reaches here raw
    protocol: normalizeSettingChoice(settings.proxyProtocol, PROXY_PROTOCOL_CHOICES, 'socks5'),
    hostname: settings.proxyHostname,
    port: settings.proxyPort,
    username: settings.proxyUsername,
    password: settings.proxyPassword,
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
