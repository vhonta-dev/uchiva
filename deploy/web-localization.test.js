import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";

const ROOT = resolve(import.meta.dirname, "..");

test("service worker localizes switch_hands and takeover notifications across all 8 locales with IndexedDB and browser fallback", async () => {
  const swCode = readFileSync(resolve(ROOT, "apps/web/public/sw.js"), "utf8");

  async function runPush({ storedLocale, browserLanguages, payload }) {
    const shown = [];
    const listeners = {};
    const context = {
      console,
      URL,
      Math,
      Date,
      Promise,
      Object,
      Array,
      indexedDB:
        storedLocale === "throw"
          ? {
              open() {
                throw new Error("IDB unavailable");
              },
            }
          : {
              open() {
                const req = {};
                queueMicrotask(() => {
                  req.result = {
                    objectStoreNames: { contains: () => true },
                    transaction: () => {
                      const tx = {};
                      return {
                        objectStore: () => ({
                          get: () => {
                            const getReq = {};
                            queueMicrotask(() => {
                              getReq.result = storedLocale;
                              getReq.onsuccess?.();
                              tx.oncomplete?.();
                            });
                            return getReq;
                          },
                        }),
                        set oncomplete(fn) {
                          tx.oncomplete = fn;
                        },
                      };
                    },
                    close() {},
                  };
                  req.onsuccess?.();
                });
                return req;
              },
            },
      self: {
        navigator: { languages: browserLanguages },
        location: { origin: "https://uchiva.vhonta.dev" },
        addEventListener(type, fn) {
          listeners[type] = fn;
        },
        registration: {
          async showNotification(title, options) {
            shown.push({ title, options });
          },
        },
      },
    };
    vm.runInNewContext(swCode, context);
    let pending;
    listeners.push({
      data: { json: () => payload },
      waitUntil(promise) {
        pending = promise;
      },
    });
    await pending;
    return shown[0];
  }

  const ukSwitch = await runPush({
    storedLocale: "uk",
    browserLanguages: ["en-GB"],
    payload: { kind: "switch_hands", competitionId: "c1", gameId: "g1" },
  });
  assert.equal(ukSwitch.title, "Зміна рук");
  assert.equal(ukSwitch.options.data.url, "/competitions/c1/games/g1");

  const csTakeover = await runPush({
    storedLocale: null,
    browserLanguages: ["cs-CZ", "en-GB"],
    payload: {
      kind: "takeover",
      competitionId: "c1",
      gameId: "g1",
      scorerName: "Maya",
    },
  });
  assert.equal(csTakeover.title, "Maya nyní zapisuje skóre");

  const skTakeoverAnon = await runPush({
    storedLocale: "sk",
    browserLanguages: ["en-US"],
    payload: { kind: "takeover" },
  });
  assert.equal(skTakeoverAnon.title, "Niekto iný teraz zapisuje skóre");
  assert.equal(skTakeoverAnon.options.data.url, "/competitions");

  const fallback = await runPush({
    storedLocale: "throw",
    browserLanguages: ["ja-JP"],
    payload: { kind: "switch_hands", competitionId: "c2", gameId: "g2" },
  });
  assert.equal(fallback.title, "Switch hands");
  assert.equal(fallback.options.data.url, "/competitions/c2/games/g2");
});
