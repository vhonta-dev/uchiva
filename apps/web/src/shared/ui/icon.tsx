const paths = {
  competitions:
    "M8 3H16V10Q16 14 12 15Q8 14 8 10ZM8 5H4V8Q4 11 8 11M16 5H20V8Q20 11 16 11M12 15V20M8 20H16",
  players:
    "M11.5 8A3.5 3.5 0 1 0 4.5 8A3.5 3.5 0 1 0 11.5 8M2 21V19Q2 14 8 14Q14 14 14 19V21M17 5A3 3 0 0 1 17 11M17 14Q22 14 22 19V21",
  profile:
    "M12 11A4 4 0 1 0 12 3A4 4 0 1 0 12 11M4 21V19Q4 14 12 14Q20 14 20 19V21",
  stats: "M4 20V14H7V20ZM10.5 20V9H13.5V20ZM17 20V4H20V20Z",
  back: "M19 12H5M12 5L5 12L12 19",
  chevron: "M9 5L16 12L9 19",
  account:
    "M12 22A10 10 0 1 0 12 2A10 10 0 1 0 12 22M8.5 9A3.5 3.5 0 1 0 15.5 9A3.5 3.5 0 1 0 8.5 9M5 19Q6 15 12 15Q18 15 19 19",
  refresh:
    "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5",
  menu: "M4 6H20M4 12H20M4 18H20",
} as const;

export function Icon({
  name,
  className = "size-5",
}: {
  name: keyof typeof paths;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
