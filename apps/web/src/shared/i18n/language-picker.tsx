import { Popover } from "radix-ui";
import { useState } from "react";
import { useIntl } from "react-intl";
import { AutoLanguageIcon, LanguageFlag } from "./flags";
import {
  LANGUAGE_OPTIONS,
  type LocalePreference,
  languageOption,
} from "./languages";
import { useLocale } from "./provider";

export function LanguagePicker({
  variant = "pill",
  onSelect,
}: {
  variant?: "pill" | "header" | "menu";
  onSelect?: () => void;
}) {
  const intl = useIntl();
  const { locale, preference, browserLocale, setPreference } = useLocale();
  const [open, setOpen] = useState(false);
  const current = languageOption(locale);
  const browserOption = languageOption(browserLocale);

  function choose(next: LocalePreference) {
    setPreference(next);
    setOpen(false);
    onSelect?.();
  }

  const triggerClass =
    variant === "header"
      ? "inline-flex min-h-11 items-center gap-2 rounded-md border border-white/25 bg-white/10 px-3 text-sm font-medium text-white hover:bg-white/20 focus-visible:outline-2"
      : variant === "menu"
        ? "nav-link w-full justify-between"
        : "inline-flex min-h-10 items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary focus-visible:outline-2";

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={triggerClass}
          aria-label={intl.formatMessage({ id: "language.pickerAria" })}
        >
          <span className="inline-flex items-center gap-2">
            <LanguageFlag locale={current.code} />
            <span>
              {variant === "header" ? current.shortCode : current.nativeName}
            </span>
          </span>
          <svg
            viewBox="0 0 16 16"
            className="size-3.5 shrink-0 opacity-70"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path
              d="M4 6l4 4 4-4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          aria-label={intl.formatMessage({ id: "language.pickerAria" })}
          className="z-50 w-64 max-w-[calc(100vw-2rem)] rounded-xl border bg-card p-1.5 text-card-foreground shadow-lg"
        >
          <div className="grid gap-0.5" role="listbox">
            <button
              type="button"
              role="option"
              aria-selected={preference === null}
              onClick={() => choose(null)}
              className={`flex min-h-10 w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-secondary ${
                preference === null ? "bg-secondary font-semibold" : ""
              }`}
            >
              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                <AutoLanguageIcon />
                <span className="truncate">
                  {intl.formatMessage(
                    { id: "language.auto" },
                    { language: browserOption.nativeName },
                  )}
                </span>
              </span>
              {preference === null && (
                <span aria-hidden="true" className="shrink-0 text-primary">
                  ✓
                </span>
              )}
            </button>
            <div aria-hidden="true" className="my-1 border-t" />
            {LANGUAGE_OPTIONS.map((option) => {
              const selected = preference === option.code;
              return (
                <button
                  key={option.code}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => choose(option.code)}
                  className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-secondary ${
                    selected ? "bg-secondary font-semibold" : ""
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <LanguageFlag locale={option.code} />
                    <span className="truncate">{option.nativeName}</span>
                  </span>
                  {selected && (
                    <span aria-hidden="true" className="text-primary">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
