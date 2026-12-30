import { isSupportedLocale, type LocalePreference } from "./languages";

export const LOCALE_STORAGE_KEY = "uchiva-locale";
export const I18N_DB_NAME = "uchiva-i18n";
export const I18N_DB_VERSION = 1;
export const I18N_STORE_NAME = "preferences";
export const I18N_LOCALE_KEY = "locale";

let memoryPreference: LocalePreference | undefined;

export function readLocalePreferenceSync(): LocalePreference {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isSupportedLocale(raw)) return raw;
    if (raw === null && memoryPreference !== undefined) return memoryPreference;
  } catch {
    if (memoryPreference !== undefined) return memoryPreference;
  }
  return null;
}

function writeLocalStorage(preference: LocalePreference) {
  memoryPreference = preference;
  try {
    if (preference) localStorage.setItem(LOCALE_STORAGE_KEY, preference);
    else localStorage.removeItem(LOCALE_STORAGE_KEY);
  } catch {
    // Restricted storage keeps the preference in memory and IndexedDB.
  }
}

function openPreferencesDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(I18N_DB_NAME, I18N_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(I18N_STORE_NAME)) {
          db.createObjectStore(I18N_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readLocalePreferenceFromDb(): Promise<
  LocalePreference | undefined
> {
  const db = await openPreferencesDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(I18N_STORE_NAME, "readonly");
      const req = tx.objectStore(I18N_STORE_NAME).get(I18N_LOCALE_KEY);
      req.onsuccess = () => {
        const value = req.result;
        resolve(isSupportedLocale(value) ? value : null);
      };
      req.onerror = () => resolve(undefined);
      tx.oncomplete = () => db.close();
      tx.onabort = () => {
        db.close();
        resolve(undefined);
      };
    } catch {
      db.close();
      resolve(undefined);
    }
  });
}

export async function persistLocalePreference(
  preference: LocalePreference,
): Promise<void> {
  writeLocalStorage(preference);
  const db = await openPreferencesDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(I18N_STORE_NAME, "readwrite");
      const store = tx.objectStore(I18N_STORE_NAME);
      if (preference) store.put(preference, I18N_LOCALE_KEY);
      else store.delete(I18N_LOCALE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
