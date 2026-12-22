import { Popover } from "radix-ui";
import { useState } from "react";
import { NavLink } from "react-router";
import { Icon } from "@/shared/ui/icon";
import { SwitchHandsAlerts } from "./switch-hands-alerts";

const sections = [
  { to: "/competitions", label: "Competitions", icon: "competitions" },
  { to: "/players", label: "Players", icon: "players" },
  { to: "/stats", label: "Stats", icon: "stats" },
] as const;

function NavigationLinks({
  onNavigate,
  tabs = false,
}: {
  onNavigate?: () => void;
  tabs?: boolean;
}) {
  return (
    <nav
      aria-label="Main"
      className={
        tabs ? "mx-auto grid max-w-md grid-cols-3 gap-1" : "grid gap-1"
      }
    >
      {sections.map(({ to, label, icon }) => (
        <NavLink
          key={to}
          to={to}
          className={tabs ? "mobile-tab" : "nav-link"}
          onClick={onNavigate}
        >
          <Icon name={icon} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function MobileNavigation({
  showSections,
  signOut,
  owner,
}: {
  showSections: boolean;
  owner: boolean;
  signOut: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden">
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-md hover:bg-white/15 focus-visible:outline-2"
            aria-label={showSections ? "Navigation menu" : "Account menu"}
          >
            <Icon name={showSections ? "menu" : "account"} />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            aria-label="Navigation"
            align="end"
            sideOffset={8}
            className="z-40 w-56 rounded-xl border bg-card p-2 text-card-foreground shadow-md lg:hidden"
          >
            {showSections && (
              <NavigationLinks onNavigate={() => setOpen(false)} />
            )}
            <div className={showSections ? "mt-2 border-t pt-2" : ""}>
              <SwitchHandsAlerts />
            </div>
            {owner && (
              <NavLink
                className="nav-link"
                to="/admin/players"
                onClick={() => setOpen(false)}
              >
                Account administration
              </NavLink>
            )}
            {signOut && (
              <button
                type="button"
                className="nav-link w-full text-destructive"
                onClick={() => {
                  setOpen(false);
                  signOut();
                }}
              >
                Sign out
              </button>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

export function MobileTabBar() {
  return (
    <div className="mobile-tabs lg:hidden">
      <NavigationLinks tabs />
    </div>
  );
}

export function DesktopNavigation({ owner }: { owner: boolean }) {
  return (
    <aside className="panel sticky top-6 hidden self-start lg:block">
      <NavigationLinks />
      {owner && (
        <NavLink className="nav-link" to="/admin/players">
          Account administration
        </NavLink>
      )}
      <div className="mt-2 border-t pt-2">
        <SwitchHandsAlerts />
      </div>
    </aside>
  );
}
