// Shows switch-hands and takeover alerts sent through Web Push.
// Every push must show a notification, or Safari revokes the subscription.

const I18N_DB_NAME = "uchiva-i18n";
const I18N_DB_VERSION = 1;
const I18N_STORE_NAME = "preferences";
const I18N_LOCALE_KEY = "locale";

const PUSH_MESSAGES = {
  en: {
    switchHands: "Switch hands",
    takeoverNamed: "{name} is now scoring",
    takeoverAnonymous: "Someone else is now scoring",
  },
  uk: {
    switchHands: "Зміна рук",
    takeoverNamed: "{name} тепер веде рахунок",
    takeoverAnonymous: "Хтось інший тепер веде рахунок",
  },
  cs: {
    switchHands: "Vyměňte ruce",
    takeoverNamed: "{name} nyní zapisuje skóre",
    takeoverAnonymous: "Někdo jiný nyní zapisuje skóre",
  },
  sk: {
    switchHands: "Vymeňte ruky",
    takeoverNamed: "{name} teraz zapisuje skóre",
    takeoverAnonymous: "Niekto iný teraz zapisuje skóre",
  },
  pl: {
    switchHands: "Zmień ręce",
    takeoverNamed: "{name} teraz zlicza punkty",
    takeoverAnonymous: "Ktoś inny teraz zlicza punkty",
  },
  de: {
    switchHands: "Handwechsel",
    takeoverNamed: "{name} zählt jetzt",
    takeoverAnonymous: "Jemand anderes zählt jetzt",
  },
  fr: {
    switchHands: "Changez de main",
    takeoverNamed: "{name} compte maintenant les points",
    takeoverAnonymous: "Quelqu’un d’autre compte maintenant les points",
  },
  es: {
    switchHands: "Cambio de mano",
    takeoverNamed: "{name} lleva ahora el marcador",
    takeoverAnonymous: "Otra persona lleva ahora el marcador",
  },
};

function matchSupportedLocale(tag) {
  if (typeof tag !== "string") return null;
  const normalized = tag.trim().toLowerCase().replace(/_/g, "-");
  if (!normalized) return null;
  if (Object.hasOwn(PUSH_MESSAGES, normalized)) return normalized;
  const primary = normalized.split("-")[0];
  if (primary && Object.hasOwn(PUSH_MESSAGES, primary)) return primary;
  return null;
}

function browserLocale() {
  try {
    const languages =
      Array.isArray(self.navigator?.languages) &&
      self.navigator.languages.length > 0
        ? self.navigator.languages
        : self.navigator?.language
          ? [self.navigator.language]
          : [];
    for (const tag of languages) {
      const matched = matchSupportedLocale(tag);
      if (matched) return matched;
    }
  } catch {
    // Fallback to English below.
  }
  return "en";
}

function readStoredLocale() {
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
      request.onerror = () => resolve(null);
      request.onsuccess = () => {
        const db = request.result;
        try {
          if (!db.objectStoreNames.contains(I18N_STORE_NAME)) {
            db.close();
            resolve(null);
            return;
          }
          const tx = db.transaction(I18N_STORE_NAME, "readonly");
          const getReq = tx.objectStore(I18N_STORE_NAME).get(I18N_LOCALE_KEY);
          getReq.onsuccess = () => resolve(matchSupportedLocale(getReq.result));
          getReq.onerror = () => resolve(null);
          tx.oncomplete = () => db.close();
          tx.onabort = () => {
            db.close();
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

async function resolveActiveLocale() {
  const stored = await readStoredLocale().catch(() => null);
  return stored || browserLocale() || "en";
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function readPayload(data) {
  try {
    const payload = data?.json();
    return payload && typeof payload === "object" ? payload : {};
  } catch {
    return {};
  }
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function scoreboardPath(competitionId, gameId) {
  if (!competitionId) return "/competitions";
  const competition = `/competitions/${encodeURIComponent(competitionId)}`;
  return gameId
    ? `${competition}/games/${encodeURIComponent(gameId)}`
    : competition;
}

self.addEventListener("push", (event) => {
  const payload = readPayload(event.data);
  const kind = payload.kind === "takeover" ? "takeover" : "switch_hands";
  const scorerName = text(payload.scorerName);
  const url = scoreboardPath(text(payload.competitionId), text(payload.gameId));
  event.waitUntil(
    (async () => {
      const locale = await resolveActiveLocale();
      const catalog = PUSH_MESSAGES[locale] || PUSH_MESSAGES.en;
      const title =
        kind === "takeover"
          ? scorerName
            ? catalog.takeoverNamed.replace("{name}", scorerName)
            : catalog.takeoverAnonymous
          : catalog.switchHands;
      return self.registration.showNotification(title, {
        // A fresh tag per push, so each alert vibrates instead of replacing the last.
        tag: `${kind}:${Date.now()}:${Math.random().toString(36).slice(2)}`,
        icon: "/icons/icon-192.png",
        vibrate: [400, 200, 400, 200, 400],
        timestamp: Date.now(),
        data: { url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    text(event.notification.data?.url) || "/competitions",
    self.location.origin,
  ).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const open = windows.find((client) => client.url === target);
      if (open) return open.focus();
      const [existing] = windows;
      if (existing) {
        try {
          const focused = await existing.focus();
          const navigated = await focused.navigate(target);
          if (navigated) return navigated;
        } catch {
          // An uncontrolled window cannot navigate; open a new one below.
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});
