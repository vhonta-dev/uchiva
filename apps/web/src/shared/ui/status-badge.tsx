import { useIntl } from "react-intl";

const statusMessageIds = {
  open: "status.open",
  ended: "status.ended",
  in_progress: "status.in_progress",
  finished: "status.finished",
  abandoned: "status.abandoned",
} as const;

export function StatusBadge({
  status,
  label,
}: {
  status: keyof typeof statusMessageIds;
  label?: string;
}) {
  const intl = useIntl();
  return (
    <span className="uchiva-status wrap-anywhere" data-status={status}>
      {label ?? intl.formatMessage({ id: statusMessageIds[status] })}
    </span>
  );
}
