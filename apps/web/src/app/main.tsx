import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { lazy, StrictMode, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useIntl } from "react-intl";
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router";
import { currentPlayerQuery } from "@/entities/player";
import {
  disableSwitchHandsAlerts,
  forgetPushSubscription,
  registerServiceWorker,
} from "@/entities/push-subscription";
import { AccountDeletion } from "@/pages/account-deletion";
import { AdminPage, adminAccountsQuery } from "@/pages/admin";
import {
  CompetitionDetail,
  CompetitionScoreboard,
  CompetitionsPage,
} from "@/pages/competitions";
import { PlayersPage } from "@/pages/players";
import { Approval, Registration } from "@/pages/registration";
import { SocialSignIn } from "@/pages/sign-in";
import { StatsPage } from "@/pages/stats";
import { ApiError, request } from "@/shared/api/request";
import {
  appSessionsEnabled,
  finishWebSignIn,
  initializeWebSessions,
  sessionChangeKey,
  signOutKey,
  signOutWeb,
  webSignedOut,
  webSignOutPending,
} from "@/shared/api/web-session";
import { I18nProvider, LanguagePicker } from "@/shared/i18n";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { AchievementUnlockBanner } from "./achievement-unlock-banner";
import { GameInvitationBanner } from "./game-invitation-banner";
import {
  DesktopNavigation,
  MobileNavigation,
  MobileTabBar,
} from "./navigation";
import "./styles.css";

const DesignPrototype = import.meta.env.DEV
  ? lazy(() => import("@/pages/competitions/ui/design-prototype"))
  : null;

function App() {
  const isDeletion = window.location.pathname === "/account/deletion";
  return (
    <I18nProvider titleKey={isDeletion ? "app.title.deletion" : "app.title"}>
      <AppContent />
    </I18nProvider>
  );
}

function AppContent() {
  const intl = useIntl();
  if (
    DesignPrototype &&
    window.location.pathname === "/competitions/design-prototype"
  ) {
    return (
      <Suspense
        fallback={
          <Loading>
            {intl.formatMessage({ id: "app.loading.prototype" })}
          </Loading>
        }
      >
        <DesignPrototype />
      </Suspense>
    );
  }
  return <ConfiguredApp />;
}

function ConfiguredApp() {
  const intl = useIntl();
  const config = useQuery({
    queryKey: ["session-config"],
    queryFn: ({ signal }) => initializeWebSessions(signal),
    staleTime: Infinity,
  });
  if (config.isPending)
    return (
      <Loading>{intl.formatMessage({ id: "app.loading.signIn" })}</Loading>
    );
  if (config.error)
    return (
      <RequestError error={config.error} retry={() => void config.refetch()} />
    );
  if (window.location.pathname === "/account/deletion")
    return <AccountDeletion />;
  return <ProductApp />;
}

function ProductApp() {
  const intl = useIntl();
  const client = useQueryClient();
  const [signedOut, setSignedOut] = useState(webSignedOut);
  const [signOutError, setSignOutError] = useState<Error>();
  const [signingOut, setSigningOut] = useState(false);
  const me = useQuery({ ...currentPlayerQuery, enabled: !signedOut });
  const registered = Boolean(me.data?.player) && !me.isError;
  const owner = useQuery({ ...adminAccountsQuery, enabled: registered });
  const { pathname } = useLocation();
  const showTabs =
    registered && !/^\/competitions\/[^/]+\/games\//.test(pathname);
  useEffect(() => {
    if (!appSessionsEnabled()) return;
    if (webSignOutPending()) {
      setSigningOut(true);
      void forgetPushSubscription().catch(() => undefined);
      void signOutWeb()
        .catch(() =>
          setSignOutError(
            new ApiError(
              "You’re signed out on this tab. Try again to finish signing out on the server.",
              0,
              "SIGN_OUT_INCOMPLETE",
            ),
          ),
        )
        .finally(() => setSigningOut(false));
    }
    function sync(event: StorageEvent) {
      if (event.key === signOutKey || event.key === sessionChangeKey) {
        client.clear();
        window.location.reload();
      }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [client]);

  function signOut() {
    setSignedOut(true);
    setSigningOut(true);
    // Stop alerts while the session can still call the API.
    const revoke = disableSwitchHandsAlerts()
      .catch(() => undefined)
      .then(signOutWeb);
    client.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session-config",
    });
    setSignOutError(undefined);
    void revoke
      .catch((error: unknown) => {
        setSignOutError(
          error instanceof Error
            ? error
            : new ApiError(
                "You’re signed out on this tab. Try again to finish signing out on the server.",
                0,
                "SIGN_OUT_INCOMPLETE",
              ),
        );
      })
      .finally(() => setSigningOut(false));
  }

  async function bootstrap(proof: string) {
    await request("session/bootstrap", { body: {}, firebaseProof: proof });
    finishWebSignIn();
    client.removeQueries({
      predicate: (query) => query.queryKey[0] !== "session-config",
    });
    setSignedOut(false);
    await client.invalidateQueries({ queryKey: currentPlayerQuery.queryKey });
  }

  if (signedOut || (me.error instanceof ApiError && me.error.status === 401)) {
    return (
      <main className="grid min-h-dvh place-items-center p-4">
        <section className="panel w-full max-w-md space-y-4 text-center">
          <div className="flex justify-end">
            <LanguagePicker variant="pill" />
          </div>
          <img
            src="/uchiva.png"
            alt=""
            className="mx-auto size-14 rounded-xl"
          />
          <h1 className="text-2xl font-bold tracking-tight">
            {intl.formatMessage({ id: "app.signIn.heading" })}
          </h1>
          <p className="text-muted-foreground">
            {intl.formatMessage({ id: "app.signIn.subtitle" })}
          </p>
          {signOutError && (
            <RequestError error={signOutError} retry={signOut} />
          )}
          <SocialSignIn disabled={signingOut} onProof={bootstrap} />
          <a className="text-sm underline" href="/account/deletion">
            {intl.formatMessage({ id: "app.deleteAccount" })}
          </a>
        </section>
      </main>
    );
  }

  return (
    <div
      className={`mx-auto px-4 sm:px-8 ${showTabs ? "pb-28 lg:pb-10" : "pb-10"} ${registered ? "max-w-6xl" : "max-w-3xl"}`}
    >
      <header className="uchiva-header mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-b-xl px-4 py-3">
        <NavLink
          to="/competitions"
          className="flex items-center gap-2 text-xl font-bold tracking-tight"
        >
          <img src="/uchiva.png" className="size-9 rounded-lg" alt="" />
          {intl.formatMessage({ id: "app.name" })}
        </NavLink>
        <div className="flex items-center gap-2">
          <div className={registered ? "hidden lg:block" : "block"}>
            <LanguagePicker variant="header" />
          </div>
          {registered && (
            <MobileNavigation
              showSections={!showTabs}
              owner={owner.isSuccess}
              signOut={appSessionsEnabled() ? signOut : undefined}
            />
          )}
          {(registered || me.data) && appSessionsEnabled() && (
            <button
              type="button"
              className={`${registered ? "hidden lg:inline-flex" : "inline-flex"} min-h-11 items-center rounded-md border px-3`}
              onClick={signOut}
            >
              {intl.formatMessage({ id: "app.signOut" })}
            </button>
          )}
        </div>
      </header>
      <div
        className={
          registered
            ? "lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-6"
            : undefined
        }
      >
        {registered && <DesktopNavigation owner={owner.isSuccess} />}
        <main className="min-w-0">
          {registered && me.data?.player && (
            <>
              <GameInvitationBanner
                key={`invitations-${me.data.player.id}`}
                viewerId={me.data.player.id}
              />
              <AchievementUnlockBanner
                key={`achievements-${me.data.player.id}`}
                viewerId={me.data.player.id}
              />
            </>
          )}
          {me.isPending ? (
            <Loading>
              {intl.formatMessage({ id: "app.loading.profile" })}
            </Loading>
          ) : me.isError ? (
            <RequestError error={me.error} retry={() => void me.refetch()} />
          ) : !me.data.player ? (
            me.data.approval ? (
              <Approval status={me.data.approval} signOut={signOut} />
            ) : (
              <Registration key={me.data.email} email={me.data.email} />
            )
          ) : (
            <Routes key={me.data.player.id}>
              <Route
                path="/competitions"
                element={<CompetitionsPage organizer={me.data.player} />}
              />
              <Route
                path="/competitions/:id"
                element={<CompetitionDetail playerId={me.data.player.id} />}
              />
              <Route
                path="/competitions/:id/games/:gameId"
                element={<CompetitionScoreboard playerId={me.data.player.id} />}
              />
              <Route
                path="/players"
                element={<PlayersPage profile={me.data.player} />}
              />
              <Route
                path="/stats"
                element={
                  <StatsPage key={me.data.player.id} viewer={me.data.player} />
                }
              />
              <Route path="/admin/players" element={<AdminPage />} />
              <Route
                path="*"
                element={<Navigate to="/competitions" replace />}
              />
            </Routes>
          )}
        </main>
      </div>
      {showTabs && <MobileTabBar />}
    </div>
  );
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void registerServiceWorker().catch(() => undefined);
  });
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing root element");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) =>
        count < 1 &&
        (!(error instanceof ApiError) ||
          error.status === 0 ||
          error.status >= 500),
    },
  },
});

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
