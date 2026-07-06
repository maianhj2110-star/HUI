// Mirrors the contract's HoiData struct (scValToNative yields snake_case keys).

export enum Status {
  Open = 0,
  Active = 1,
  Completed = 2,
}

export const statusLabel = (s: number): string =>
  s === Status.Open ? "Open" : s === Status.Active ? "Active" : "Completed";

export interface HoiData {
  id: number;
  name: string;
  organizer: string;
  token: string;
  contribution: bigint;
  num_members: number;
  joined_count: number;
  current_round: number;
  status: number;
  payout_order: string[];
  contributed_this_round: number;
  pot: bigint;
  is_auction: boolean;
  round_closed: boolean;
}
