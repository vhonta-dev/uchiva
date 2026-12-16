const labels = {
  open: "Open",
  ended: "Ended",
  in_progress: "Live",
  finished: "Finished",
  abandoned: "Abandoned",
};

export function StatusBadge({
  status,
  label = labels[status],
}: {
  status: keyof typeof labels;
  label?: string;
}) {
  return (
    <span className="uchiva-status wrap-anywhere" data-status={status}>
      {label}
    </span>
  );
}
