// Each Settings category loads on its own, so opening Settings does not parse
// every section. A failed load is not kept, so the next attempt loads it again.

export const SETTINGS_SECTION_LOADERS = {
  general: () => import('../components/Settings/General/GeneralSection.vue'),
  appearance: () => import('../components/Settings/Appearance/AppearanceSection.vue'),
  playback: () => import('../components/Settings/Playback/PlaybackSection.vue'),
  'add-ons': () => import('../components/Settings/AddOns/AddOnsSection.vue'),
  subscriptions: () => import('../components/Settings/Subscriptions/SubscriptionsSection.vue'),
  download: () => import('../components/Settings/Downloads/DownloadsSection.vue'),
  focus: () => import('../components/Settings/Focus/FocusSection.vue'),
  privacy: () => import('../components/Settings/Privacy/PrivacySection.vue'),
  data: () => import('../components/Settings/Data/DataSection.vue'),
  sync: () => import('../components/Settings/Accounts/AccountsSection.vue'),
  advanced: () => import('../components/Settings/Advanced/AdvancedSection.vue')
}

/**
 * @param {Record<string, () => Promise<{ default: object }>>} [loaders]
 * @param {(sectionType: string, component: object) => void} [onLoad]
 */
export function createSettingsSectionLoader(loaders = SETTINGS_SECTION_LOADERS, onLoad = () => {}) {
  /** @type {Map<string, object>} */
  const loaded = new Map()
  /** @type {Map<string, Promise<object>>} */
  const requests = new Map()

  return {
    /** @param {string} sectionType */
    get(sectionType) {
      return loaded.get(sectionType) ?? null
    },
    /** @param {string} sectionType */
    request(sectionType) {
      return requests.get(sectionType) ?? null
    },
    /** @param {string} sectionType */
    load(sectionType) {
      const component = loaded.get(sectionType)
      if (component) return Promise.resolve(component)
      let request = requests.get(sectionType)
      if (!request) {
        request = loaders[sectionType]()
          .then(({ default: loadedComponent }) => {
            // Publish only after onLoad, so its failure retries instead of
            // leaving a loaded section nothing was told about.
            onLoad(sectionType, loadedComponent)
            loaded.set(sectionType, loadedComponent)
            return loadedComponent
          })
          .catch((error) => {
            if (requests.get(sectionType) === request) requests.delete(sectionType)
            throw error
          })
        requests.set(sectionType, request)
      }
      return request
    }
  }
}
