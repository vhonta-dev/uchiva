import { queryOptions } from "@tanstack/react-query";
import { adminAccounts } from "./admin.client";
export const adminAccountsQuery = queryOptions({
  queryKey: ["admin", "players"],
  queryFn: ({ signal }) => adminAccounts(signal),
  retry: false,
});
