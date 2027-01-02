import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { createServer } from "vite";

const ROOT = resolve(import.meta.dirname, "..");
const WEB_ROOT = resolve(ROOT, "apps/web");

function loadMessages(locale) {
  return JSON.parse(
    readFileSync(
      resolve(WEB_ROOT, `src/shared/i18n/messages/${locale}.json`),
      "utf8",
    ),
  );
}

function renderWithIntl(element, locale = "en") {
  return renderToStaticMarkup(
    createElement(
      IntlProvider,
      { locale, messages: loadMessages(locale) },
      element,
    ),
  );
}

test("web achievements components render self progress, friend unlocked-only view, banner, Courtside Lock suppression, and all 8 locales", async (t) => {
  const vite = await createServer({
    root: WEB_ROOT,
    configFile: resolve(WEB_ROOT, "vite.config.ts"),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
  });
  t.after(() => vite.close());

  const achievementEntity = await vite.ssrLoadModule(
    "/src/entities/achievement/index.ts",
  );
  const bannerMod = await vite.ssrLoadModule(
    "/src/app/achievement-unlock-banner.tsx",
  );
  const courtsideMod = await vite.ssrLoadModule(
    "/src/shared/lib/courtside-lock.ts",
  );

  // Pure helper assertions
  assert.equal(
    achievementEntity.achievementProgressPercent(3, 5, "bronze"),
    60,
  );
  assert.equal(
    achievementEntity.achievementProgressPercent(15, null, "gold"),
    100,
  );
  assert.equal(achievementEntity.achievementProgressPercent(0, 1, null), 0);

  const sampleSelfAchievements = [
    {
      key: "comeback_kid",
      sport: "table_tennis",
      category: "match_performance",
      progression: "tiered",
      tiers: [
        { tier: "bronze", threshold: 1 },
        { tier: "silver", threshold: 5 },
        { tier: "gold", threshold: 15 },
      ],
      progress: 3,
      currentTier: "bronze",
      nextThreshold: 5,
      unlocks: [
        {
          id: "u1",
          tier: "bronze",
          unlockedAt: "2026-02-14T12:00:00.000Z",
          acknowledgedAt: "2026-02-14T12:05:00.000Z",
        },
      ],
    },
    {
      key: "clean_sheet",
      sport: "table_tennis",
      category: "match_performance",
      progression: "one-off",
      tiers: [{ tier: "milestone", threshold: 1 }],
      progress: 0,
      currentTier: null,
      nextThreshold: 1,
      unlocks: [],
    },
  ];

  // SelfAchievementsView: unlocked + locked, progress bars, unlock date
  const selfHtml = renderWithIntl(
    createElement(achievementEntity.SelfAchievementsView, {
      achievements: sampleSelfAchievements,
      isPending: false,
      error: null,
    }),
  );
  assert.match(selfHtml, /Table tennis achievements/);
  assert.match(selfHtml, /1 of 2 unlocked/);
  assert.match(selfHtml, /Comeback Kid/);
  assert.match(selfHtml, /3 \/ 5 toward Silver/);
  assert.match(selfHtml, /role="progressbar"/);
  assert.match(selfHtml, /aria-valuenow="3"/);
  assert.match(selfHtml, /aria-valuemax="5"/);
  assert.match(selfHtml, /Clean Sheet/);
  assert.match(selfHtml, /Locked/);
  assert.match(selfHtml, /Unlocked /);

  // SelfAchievementsView: empty and retryable error states
  const selfEmptyHtml = renderWithIntl(
    createElement(achievementEntity.SelfAchievementsView, {
      achievements: [],
      isPending: false,
      error: null,
    }),
  );
  assert.match(selfEmptyHtml, /No achievements available yet\./);

  const selfErrorHtml = renderWithIntl(
    createElement(achievementEntity.SelfAchievementsView, {
      achievements: undefined,
      isPending: false,
      error: new Error("Network failure"),
      retry: () => {},
    }),
  );
  assert.match(selfErrorHtml, /role="alert"/);
  assert.match(selfErrorHtml, /Try again/);

  // FriendAchievementsContent: unlocked-only badges, zero progress bars/counts
  const friendHtml = renderWithIntl(
    createElement(achievementEntity.FriendAchievementsContent, {
      friendName: "Maya",
      achievements: [
        {
          key: "clean_sheet",
          sport: "table_tennis",
          category: "match_performance",
          progression: "one-off",
          currentTier: "milestone",
          unlockedAt: "2026-02-14T12:00:00.000Z",
          unlocks: [
            { tier: "milestone", unlockedAt: "2026-02-14T12:00:00.000Z" },
          ],
        },
      ],
      isPending: false,
      error: null,
      onClose: () => {},
    }),
  );
  assert.match(friendHtml, /Maya’s achievements/);
  assert.match(friendHtml, /Clean Sheet/);
  assert.match(friendHtml, /Milestone/);
  assert.doesNotMatch(friendHtml, /role="progressbar"/);
  assert.doesNotMatch(friendHtml, /Locked/);
  assert.doesNotMatch(friendHtml, /Comeback Kid/);

  // FriendAchievementsContent: empty and retryable error states
  const friendEmptyHtml = renderWithIntl(
    createElement(achievementEntity.FriendAchievementsContent, {
      friendName: "Maya",
      achievements: [],
      isPending: false,
      error: null,
    }),
  );
  assert.match(friendEmptyHtml, /No unlocked achievements yet\./);

  const friendErrorHtml = renderWithIntl(
    createElement(achievementEntity.FriendAchievementsContent, {
      friendName: "Maya",
      achievements: undefined,
      isPending: false,
      error: new Error("Failed to load"),
      retry: () => {},
    }),
  );
  assert.match(friendErrorHtml, /role="alert"/);
  assert.match(friendErrorHtml, /Try again/);

  // AchievementUnlockBannerView: tiered + milestone + dismiss button + remaining count
  const bannerTieredHtml = renderWithIntl(
    createElement(bannerMod.AchievementUnlockBannerView, {
      unlock: {
        id: "unlock-1",
        sport: "table_tennis",
        achievementKey: "nerves_of_steel",
        tier: "silver",
        unlockedAt: "2026-02-15T10:00:00.000Z",
      },
      remainingCount: 2,
      onDismiss: () => {},
    }),
  );
  assert.match(bannerTieredHtml, /Nerves of Steel/);
  assert.match(bannerTieredHtml, /Silver/);
  assert.match(bannerTieredHtml, /\+2 more/);
  assert.match(bannerTieredHtml, /Dismiss/);

  const bannerMilestoneHtml = renderWithIntl(
    createElement(bannerMod.AchievementUnlockBannerView, {
      unlock: {
        id: "unlock-2",
        sport: "table_tennis",
        achievementKey: "clean_sheet",
        tier: "milestone",
        unlockedAt: "2026-02-15T10:00:00.000Z",
      },
      onDismiss: () => {},
    }),
  );
  assert.match(bannerMilestoneHtml, /Clean Sheet/);
  assert.match(bannerMilestoneHtml, /Milestone/);

  // Courtside Lock suppression state toggles cleanly and supports nested enter/exit
  assert.equal(courtsideMod.isCourtsideLockActive(), false);
  const release = courtsideMod.enterCourtsideLock();
  assert.equal(courtsideMod.isCourtsideLockActive(), true);
  release();
  release(); // idempotent
  assert.equal(courtsideMod.isCourtsideLockActive(), false);

  // Localization smoke test across all 8 locales
  for (const locale of ["en", "uk", "cs", "sk", "pl", "de", "fr", "es"]) {
    const localizedSelf = renderWithIntl(
      createElement(achievementEntity.SelfAchievementsView, {
        achievements: sampleSelfAchievements,
        isPending: false,
        error: null,
      }),
      locale,
    );
    const messages = loadMessages(locale);
    assert.ok(
      localizedSelf.includes(messages["achievements.sectionHeading"]),
      `Expected ${locale} heading in rendered HTML`,
    );
    assert.ok(
      localizedSelf.includes(messages["achievements.rule.comeback_kid.title"]),
      `Expected ${locale} rule title in rendered HTML`,
    );
    assert.ok(
      localizedSelf.includes(messages["achievements.tier.bronze"]),
      `Expected ${locale} bronze tier in rendered HTML`,
    );
  }
});
