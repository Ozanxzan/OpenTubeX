<template>
  <FtSettingsSection
    :title="$t('Settings.Proxy Settings.Proxy Settings')"
    :icon="['fas', 'network-wired']"
  >
    <p
      v-if="useProxy"
      class="settingsNotice"
    >
      <FtIcon
        :icon="['fas', 'triangle-exclamation']"
        class="settingsNoticeIcon"
      />
      <span>{{ $t('Settings.Proxy Settings.Proxy Warning') }}</span>
    </p>
    <div class="settingsRows">
      <FtSettingsRow
        :title="$t('Settings.Proxy Settings.Enable Tor / Proxy')"
        :icon="['fas', 'network-wired']"
      >
        <FtToggleSwitch
          :label="$t('Settings.Proxy Settings.Enable Tor / Proxy')"
          hide-label
          :default-value="useProxy"
          @change="handleUpdateProxy"
        />
      </FtSettingsRow>
      <FtSettingsRow
        v-if="useProxy"
        :title="$t('Settings.Proxy Settings.Proxy Protocol')"
        :icon="['fas', 'shield-halved']"
      >
        <FtSelect
          hide-label
          :placeholder="$t('Settings.Proxy Settings.Proxy Protocol')"
          :value="proxyProtocol"
          :select-names="PROTOCOL_NAMES"
          :select-values="PROTOCOL_VALUES"
          @change="handleUpdateProxyProtocol"
        />
      </FtSettingsRow>
    </div>
    <template
      v-if="useProxy"
    >
      <FtFlexBox>
        <FtInput
          :icon="['fas', 'network-wired']"
          :label="$t('Settings.Proxy Settings.Proxy Host')"
          placeholder="127.0.0.1"
          :show-action-button="false"
          show-label
          :value="proxyHostname"
          @input="handleUpdateProxyHostname"
          @keydown.enter.exact="testProxy"
        />
        <FtInput
          :icon="['fas', 'network-wired']"
          :label="$t('Settings.Proxy Settings.Proxy Port Number')"
          :placeholder="t('Form Inputs.Example', { example: '1080' })"
          :show-action-button="false"
          show-label
          :value="proxyPort"
          :maxlength="5"
          @input="handleUpdateProxyPort"
          @keydown.enter.exact="testProxy"
        />
      </FtFlexBox>
      <FtFlexBox
        v-if="areCredentialsSupported"
      >
        <FtInput
          :icon="['fas', 'circle-user']"
          :label="$t('Settings.Proxy Settings.Proxy Username')"
          :placeholder="t('Form Inputs.Example', { example: 'alex' })"
          :show-action-button="false"
          show-label
          :value="proxyUsername"
          @input="handleUpdateProxyUsername"
          @keydown.enter.exact="testProxy"
        />
        <FtInput
          :icon="['fas', 'lock']"
          :label="$t('Settings.Proxy Settings.Proxy Password')"
          :placeholder="t('Form Inputs.Enter Password Hint')"
          :show-action-button="false"
          show-label
          :value="proxyPassword"
          input-type="password"
          @input="handleUpdateProxyPassword"
          @keydown.enter.exact="testProxy"
        />
      </FtFlexBox>
      <p
        class="center"
      >
        {{ $t('Settings.Proxy Settings.Clicking on Test Proxy will send a request to') }} {{ proxyTestUrl }}
      </p>
      <FtFlexBox class="proxyTestActions">
        <FtButton
          :label="$t('Settings.Proxy Settings.Test Proxy')"
          :icon="['fas', 'flask']"
          @click="testProxy"
        />
      </FtFlexBox>
      <FtLoader
        v-if="isLoading"
      />
      <div
        v-else-if="dataAvailable"
        class="center"
      >
        <h3>
          {{ $t('Settings.Proxy Settings.Your Info') }}
        </h3>
        <p>
          {{ $t('Display Label', { label: $t('Settings.Proxy Settings.Ip'), value: proxyIp }) }}
        </p>
        <p>
          {{ $t('Display Label', { label: $t('Settings.Proxy Settings.Country'), value: proxyCountry }) }}
        </p>
        <p>
          {{ $t('Display Label', { label: $t('Settings.Proxy Settings.Region'), value: proxyRegion }) }}
        </p>
        <p>
          {{ $t('Display Label', { label: $t('Settings.Proxy Settings.City'), value: proxyCity }) }}
        </p>
      </div>
    </template>
    <FtFlexBox
      v-if="!IS_CAPACITOR"
      class="settingsFlexStart500px"
    >
      <FtPathPicker
        :label="$t('Settings.Proxy Settings.IP Block Recovery Script Path')"
        placeholder="/path/to/script"
        :value="videoIpBlockScriptPath"
        :tooltip="$t('Tooltips.Proxy Settings.IP Block Recovery Script Path')"
        @browse="handlePickVideoIpBlockRecoveryScriptPath"
        @clear="store.dispatch('updateVideoIpBlockScriptPath', '')"
      />
    </FtFlexBox>
  </FtSettingsSection>
</template>

<script setup>
import { FtIcon } from '@opentubex/icons'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import FtSettingsRow from '../../FtSettingsRow/FtSettingsRow.vue'
import FtSettingsSection from '../../FtSettingsSection/FtSettingsSection.vue'
import FtToggleSwitch from '../../FtToggleSwitch/FtToggleSwitch.vue'
import FtButton from '../../FtButton/FtButton.vue'
import FtSelect from '../../FtSelect/FtSelect.vue'
import FtInput from '../../FtInput/FtInput.vue'
import FtPathPicker from '../../FtPathPicker/FtPathPicker.vue'
import FtLoader from '../../FtLoader/FtLoader.vue'
import FtFlexBox from '../../ft-flex-box/ft-flex-box.vue'

import store from '../../../store/index'
import { normalizeProxyPort, proxyHostnameForUrl } from '../../../../settingChoice.js'
import { getProxyTestUrl } from '../../../helpers/proxy-test'
import { boundEntryTextValue } from '../../../helpers/api/invidious-feed-parsers.js'
import { capacitorHttpFetch } from '../../../helpers/api/capacitor-http'
import { MAX_PLATFORM_RESPONSE_BYTES, readLimitedText } from '../../../../platforms/request.js'

import { debounce, showToast } from '../../../helpers/utils'

const { locale, t } = useI18n()
const IS_CAPACITOR = !!process.env.IS_CAPACITOR

const PROTOCOL_NAMES = [
  'HTTP',
  'HTTPS',
  'SOCKS4',
  'SOCKS5'
]

const PROTOCOL_VALUES = [
  'http',
  'https',
  'socks4',
  'socks5'
]

const isLoading = ref(false)
const dataAvailable = ref(false)
// A test that finishes after a newer one started, or after the proxy was
// switched off and on, must not publish its result over the current state.
let proxyTestGeneration = 0
// The saves of the proxy fields in flight. A field shows its typed value
// before the save commits it, so applying or testing the proxy from the
// saved values can still name the previous proxy until these settle.
let pendingProxySave = Promise.resolve()
let proxySaveGeneration = 0

// A result measured through settings that have since changed, including
// changed back, or with the proxy switched off and on meanwhile, describes
// a proxy that is no longer the one shown. The loader goes with it, as the
// dropped test's finally must not clear a newer test's loader.
function invalidateProxyTest() {
  proxyTestGeneration++
  isLoading.value = false
  dataAvailable.value = false
}
const proxyIp = ref('')
const proxyCountry = ref('')
const proxyRegion = ref('')
const proxyCity = ref('')

/** @type {import('vue').ComputedRef<boolean>} */
const useProxy = computed(() => {
  return store.getters.getUseProxy
})

// Quick Settings can switch the proxy without going through the toggle here
watch(useProxy, invalidateProxyTest)

/** @type {import('vue').ComputedRef<string>} */
const proxyProtocol = computed(() => {
  return store.getters.getProxyProtocol
})

/** @type {import('vue').ComputedRef<string>} */
const proxyHostname = computed(() => {
  return store.getters.getProxyHostname
})

/** @type {import('vue').ComputedRef<string>} */
const proxyPort = computed(() => {
  return store.getters.getProxyPort
})

/** @type {import('vue').ComputedRef<string>} */
const proxyUsername = computed(() => {
  return store.getters.getProxyUsername
})

/** @type {import('vue').ComputedRef<string>} */
const proxyPassword = computed(() => {
  return store.getters.getProxyPassword
})

/** @type {import('vue').ComputedRef<string>} */
const videoIpBlockScriptPath = computed(() => {
  return store.getters.getVideoIpBlockScriptPath
})

const proxyTestUrl = computed(() => getProxyTestUrl(locale.value))

/** @type {import('vue').ComputedRef<boolean>} */
const areCredentialsSupported = computed(() => {
  return proxyProtocol.value === 'http' || proxyProtocol.value === 'https' ||
    (IS_CAPACITOR && proxyProtocol.value === 'socks5')
})

/**
 * @param {boolean} enabled
 */
function handleUpdateProxy(enabled) {
  invalidateProxyTest()
  if (enabled) {
    enableProxy()
  } else {
    // an edit made just before disabling the proxy must not turn it back on
    debouncedEnableProxy.cancel()
    disableProxy()
  }

  saveProxySetting('updateUseProxy', enabled)
}

/**
 * @param {string} value
 */
function handleUpdateProxyProtocol(value) {
  invalidateProxyTest()
  if (useProxy.value) {
    // apply the new protocol, not the one that is still saved
    enableProxy(value)
  }

  saveProxySetting('updateProxyProtocol', value)
}

/**
 * @param {string} value
 */
function handleUpdateProxyHostname(value) {
  invalidateProxyTest()
  if (useProxy.value) {
    debouncedEnableProxy()
  }

  saveProxySetting('updateProxyHostname', value)
}

onBeforeUnmount(() => {
  if (proxyHostname.value === '') {
    saveProxySetting('updateProxyHostname', '127.0.0.1')
  }

  if (proxyPort.value === '') {
    saveProxySetting('updateProxyPort', '9050')
  }
})

/**
 * @param {string} value
 */
function handleUpdateProxyPort(value) {
  invalidateProxyTest()
  if (useProxy.value) {
    debouncedEnableProxy()
  }

  saveProxySetting('updateProxyPort', value)
}

/**
 * @param {string} value
 */
function handleUpdateProxyUsername(value) {
  invalidateProxyTest()
  if (useProxy.value) {
    debouncedEnableProxy()
  }

  saveProxySetting('updateProxyUsername', value)
}

/**
 * @param {string} value
 */
function handleUpdateProxyPassword(value) {
  invalidateProxyTest()
  if (useProxy.value) {
    debouncedEnableProxy()
  }

  saveProxySetting('updateProxyPassword', value)
}

async function handlePickVideoIpBlockRecoveryScriptPath() {
  try {
    await window.ftElectron.chooseIpBlockRecoveryScript()
  } catch (error) {
    console.error('Failed to select IP block recovery script:', error)
    showToast({
      message: t('Settings.Proxy Settings.Failed to select IP block recovery script'),
      icon: ['fas', 'circle-exclamation'],
    })
  }
}

function enableProxy(protocol = proxyProtocol.value) {
  if (process.env.IS_ELECTRON) {
    // The host and port the fields name, as the main process builds the
    // startup proxy URL, brackets around an IPv6 host included.
    return window.ftElectron.enableProxy(
      `${protocol}://${proxyHostnameForUrl(proxyHostname.value)}:${normalizeProxyPort(proxyPort.value)}`
    )
  }
}

// Quick Settings can disable the proxy while an edit here is still pending
const debouncedEnableProxy = debounce(() => {
  if (useProxy.value) {
    enableProxy()
  }
}, 200)

/**
 * Saves a proxy field and, once the saved value is the one shown, applies
 * it: an edit applied from the fields before its save landed, or one whose
 * save failed, would otherwise leave the previous proxy in use.
 * @param {string} action
 * @param {string | boolean} value
 */
function saveProxySetting(action, value) {
  const generation = ++proxySaveGeneration
  const save = store.dispatch(action, value)
  const pending = Promise.allSettled([pendingProxySave, save])
  pendingProxySave = pending
  // Settled saves are not waited on again, and keeping the chain would
  // retain one link per keystroke for as long as the section stays open.
  pending.then(() => {
    if (pendingProxySave === pending) pendingProxySave = Promise.resolve()
  })
  Promise.allSettled([save]).then(() => {
    // A newer edit is still saving; applying now would put the proxy it
    // replaces back in use until its own save settles and applies it.
    if (generation !== proxySaveGeneration) return
    if (useProxy.value) {
      debouncedEnableProxy()
    } else {
      disableProxy()
    }
  })
  return save
}

function disableProxy() {
  if (process.env.IS_ELECTRON) {
    window.ftElectron.disableProxy()
  }

  dataAvailable.value = false
  proxyIp.value = ''
  proxyCountry.value = ''
  proxyRegion.value = ''
  proxyCity.value = ''
}

async function testProxy() {
  const generation = ++proxyTestGeneration
  isLoading.value = true
  // A field edited just before the test is not the saved proxy yet, and
  // the main process answers its authentication challenge from the saved
  // host, port and credentials, so measure only once the edits are saved.
  // Editing during the wait invalidates the test through the generation.
  await pendingProxySave
  // An edit or a switch-off during the wait already dropped this test;
  // it must not apply the proxy it was about to measure over that state.
  if (generation !== proxyTestGeneration || !useProxy.value) {
    if (generation === proxyTestGeneration) isLoading.value = false
    return
  }
  // The proxy this test measures; editing a field during it makes the
  // result describe a proxy that is no longer the one shown.
  const testedProxy = () => JSON.stringify([
    proxyProtocol.value, proxyHostname.value, proxyPort.value,
    proxyUsername.value, proxyPassword.value, proxyTestUrl.value
  ])
  const snapshot = testedProxy()
  const isCurrent = () => generation === proxyTestGeneration && useProxy.value && testedProxy() === snapshot

  try {
    if (!isCurrent()) return
    // Apply the proxy as edited now, so the test cannot run through the previous one
    debouncedEnableProxy.cancel()
    await enableProxy()
    if (IS_CAPACITOR) {
      await store.dispatch('waitForAndroidProxySettings')
      if (!useProxy.value) return
    }
    // Do not send the test request at all once it would no longer measure
    // the proxy shown, such as after switching it off during the test
    if (!isCurrent()) return
    const response = await (IS_CAPACITOR ? capacitorHttpFetch : fetch)(proxyTestUrl.value)
    if (!response.ok) throw new Error('Proxy test request failed')
    const json = JSON.parse(await readLimitedText(response, MAX_PLATFORM_RESPONSE_BYTES))
    if (!isCurrent()) return

    const field = value => typeof value === 'string' ? boundEntryTextValue(value, 200) : ''
    proxyIp.value = field(json?.ip)
    proxyCountry.value = field(json?.country)
    proxyRegion.value = field(json?.region)
    proxyCity.value = field(json?.city)
    dataAvailable.value = true
  } catch (error) {
    if (!isCurrent()) return
    console.error('errored while testing proxy:', error)
    showToast({
      message: t('Settings.Proxy Settings["Error getting network information. Is your proxy configured properly?"]'),
      icon: ['fas', 'circle-exclamation'],
    })
    dataAvailable.value = false
  } finally {
    if (!useProxy.value) {
      disableProxy()
    }

    if (generation === proxyTestGeneration) {
      isLoading.value = false
    }
  }
}
</script>

<style scoped src="./ProxySettings.css" />
