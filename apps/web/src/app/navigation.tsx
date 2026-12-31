import { Popover } from "radix-ui";
import { useState } from "react";
import { useIntl } from "react-intl";
import { NavLink } from "react-router";
import { Icon } from "@/shared/ui/icon";

const sections = [
  { to: "/competitions", labelId: "nav.competitions", icon: "competitions" },
  { to: "/players", labelId: "nav.players", icon: "players" },
  { to: "/profile", labelId: "nav.profile", icon: "profile" },
] as const;

function NavigationLinks({
  onNavigate,
  tabs = false,
}: {
  onNavigate?: () => void;
  tabs?: boolean;
}) {
  const intl = useIntl();
  return (
    <nav
      aria-label={intl.formatMessage({ id: "nav.mainAria" })}
      className={
        tabs ? "mx-auto grid max-w-md grid-cols-3 gap-1" : "grid gap-1"
      }
    >
      {sections.map(({ to, labelId, icon }) => (
        <NavLink
          key={to}
          to={to}
          className={tabs ? "mobile-tab" : "nav-link"}
          onClick={onNavigate}
        >
          <Icon name={icon} />
          <span>{intl.formatMessage({ id: labelId })}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function MobileNavigation() {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden">
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-md hover:bg-white/15 focus-visible:outline-2"
            aria-label={intl.formatMessage({ id: "nav.menuAria" })}
          >
            <Icon name="menu" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            aria-label={intl.formatMessage({ id: "nav.popoverAria" })}
            align="end"
            sideOffset={8}
            className="z-40 w-60 rounded-xl border bg-card p-2 text-card-foreground shadow-md lg:hidden"
          >
            <NavigationLinks onNavigate={() => setOpen(false)} />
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

export function DesktopNavigation() {
  return (
    <aside className="panel sticky top-6 hidden self-start lg:block">
      <NavigationLinks />
    </aside>
  );
}
