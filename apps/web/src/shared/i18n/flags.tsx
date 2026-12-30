import type { SupportedLocale } from "./languages";

export function LanguageFlag({
  locale,
  className = "h-3.5 w-5 shrink-0 rounded-[2px] ring-1 ring-black/15",
}: {
  locale: SupportedLocale;
  className?: string;
}) {
  switch (locale) {
    case "en":
      // United Kingdom flag (Union Jack) for English.
      return (
        <svg
          viewBox="0 0 60 36"
          aria-hidden="true"
          className={className}
          focusable="false"
        >
          <rect width="60" height="36" fill="#012169" />
          <path d="M0,0 L60,36 M60,0 L0,36" stroke="#FFFFFF" strokeWidth="7" />
          <path
            d="M0,0 L60,36 M60,0 L0,36"
            stroke="#C8102E"
            strokeWidth="3.2"
          />
          <path d="M30,0 V36 M0,18 H60" stroke="#FFFFFF" strokeWidth="10" />
          <path d="M30,0 V36 M0,18 H60" stroke="#C8102E" strokeWidth="6" />
        </svg>
      );
    case "uk":
      return (
        <svg
          viewBox="0 0 60 36"
          aria-hidden="true"
          className={className}
          focusable="false"
        >
          <rect width="60" height="18" fill="#0057B7" />
          <rect y="18" width="60" height="18" fill="#FFD700" />
        </svg>
      );
    case "cs":
      return (
        <svg
          viewBox="0 0 60 36"
          aria-hidden="true"
          className={className}
          focusable="false"
        >
          <rect width="60" height="18" fill="#FFFFFF" />
          <rect y="18" width="60" height="18" fill="#D7141A" />
          <polygon points="0,0 30,18 0,36" fill="#11457E" />
        </svg>
      );
    case "sk":
      return (
        <svg
          viewBox="0 0 60 36"
          aria-hidden="true"
          className={className}
          focusable="false"
        >
          <rect width="60" height="12" fill="#FFFFFF" />
          <rect y="12" width="60" height="12" fill="#0B4EA2" />
          <rect y="24" width="60" height="12" fill="#EE1C25" />
          <path
            d="M12,9 h12 v10 c0,5 -6,8 -6,8 s-6,-3 -6,-8 z"
            fill="#EE1C25"
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
          <path
            d="M18,11 v10 M15,14 h6 M14,17.5 h8"
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
          <path
            d="M13.3,22.5 c1.6,-1.6 3.2,-1.6 4.7,-0.4 c1.5,-1.2 3.1,-1.2 4.7,0.4 c-1.2,2.2 -3,3.5 -4.7,4.2 c-1.7,-0.7 -3.5,-2 -4.7,-4.2 z"
            fill="#0B4EA2"
          />
        </svg>
      );
    case "pl":
      return (
        <svg
          viewBox="0 0 60 36"
          aria-hidden="true"
          className={className}
          focusable="false"
        >
          <rect width="60" height="18" fill="#FFFFFF" />
          <rect y="18" width="60" height="18" fill="#DC143C" />
        </svg>
      );
    case "de":
      return (
        <svg
          viewBox="0 0 60 36"
          aria-hidden="true"
          className={className}
          focusable="false"
        >
          <rect width="60" height="12" fill="#000000" />
          <rect y="12" width="60" height="12" fill="#DD0000" />
          <rect y="24" width="60" height="12" fill="#FFCE00" />
        </svg>
      );
    case "fr":
      return (
        <svg
          viewBox="0 0 60 36"
          aria-hidden="true"
          className={className}
          focusable="false"
        >
          <rect width="20" height="36" fill="#002395" />
          <rect x="20" width="20" height="36" fill="#FFFFFF" />
          <rect x="40" width="20" height="36" fill="#ED2939" />
        </svg>
      );
    case "es":
      return (
        <svg
          viewBox="0 0 60 36"
          aria-hidden="true"
          className={className}
          focusable="false"
        >
          <rect width="60" height="9" fill="#AA151B" />
          <rect y="9" width="60" height="18" fill="#F1BF00" />
          <rect y="27" width="60" height="9" fill="#AA151B" />
          <rect x="14" y="13.5" width="6" height="9" rx="1.5" fill="#AA151B" />
        </svg>
      );
  }
}

export function AutoLanguageIcon({
  className = "h-3.5 w-5 shrink-0 text-muted-foreground",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
      className={className}
      focusable="false"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 0 0 18M12 3a13.5 13.5 0 0 1 0 18" />
    </svg>
  );
}
