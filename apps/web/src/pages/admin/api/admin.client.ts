import type { ApprovalStatus } from "@/entities/player";
import { request } from "@/shared/api/request";
export type ApprovalAccount = {
  id: string;
  email: string;
  displayName: string;
  approvalStatus: ApprovalStatus;
  linked: boolean;
  createdAt?: string;
};
export const adminAccounts = (signal: AbortSignal) =>
  request<{ players: ApprovalAccount[] }>("admin/players", { signal });
export const decideApproval = (
  id: string,
  status: Exclude<ApprovalStatus, "pending">,
) =>
  request<{ player: ApprovalAccount }>(`admin/players/${id}/approval`, {
    body: { status },
  });
export const linkVerifiedAccount = (id: string, uid: string) =>
  request<{ player: ApprovalAccount }>(`admin/players/${id}/link`, {
    body: { uid, verifiedOwnership: true },
  });
