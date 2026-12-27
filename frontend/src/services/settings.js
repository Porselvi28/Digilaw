const SETTINGS_KEY = 'digilaw_app_settings'

export const defaultSettings = {
  theme: 'Light',
  notifications: {
    documentProcessing: false,
    caseAnalysis: false,
    security: false,
  },
  privacy: {
    includeCaseDocumentsInAsk: false,
  },
}

export function getAppSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')
    return {
      ...defaultSettings,
      ...saved,
      notifications: { ...defaultSettings.notifications, ...saved.notifications },
      privacy: { ...defaultSettings.privacy, ...saved.privacy },
    }
  } catch {
    return {
      ...defaultSettings,
      notifications: { ...defaultSettings.notifications },
      privacy: { ...defaultSettings.privacy },
    }
  }
}

export function saveAppSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

export function notifyIfEnabled(preference, title, body) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted' || !getAppSettings().notifications[preference]) return false
  try {
    new Notification(title, { body })
    return true
  } catch {
    return false
  }
}

