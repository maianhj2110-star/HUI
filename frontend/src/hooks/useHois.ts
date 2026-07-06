import { useQuery } from "@tanstack/react-query";
import {
  listHoiIds,
  getHoi,
  getMembers,
  hasContributed,
  hasWon,
  getBid,
  tokenBalance,
  ready,
} from "../lib/huichain";
import type { HoiData } from "../types";

export interface MemberState {
  address: string;
  contributed: boolean;
  won: boolean;
  bid: bigint;
}

export interface HoiDetail {
  hoi: HoiData;
  members: MemberState[];
}

export function useHoiIds() {
  return useQuery({
    queryKey: ["hoiIds"],
    queryFn: listHoiIds,
    enabled: ready(),
    refetchInterval: 8_000,
  });
}

export function useHoi(id: number) {
  return useQuery({
    queryKey: ["hoi", id],
    queryFn: () => getHoi(id),
    enabled: ready(),
    refetchInterval: 8_000,
  });
}

export function useHoiDetail(id: number | null) {
  return useQuery({
    queryKey: ["hoiDetail", id],
    enabled: id != null && ready(),
    refetchInterval: 6_000,
    queryFn: async (): Promise<HoiDetail> => {
      const hid = id as number;
      const hoi = await getHoi(hid);
      const members = await getMembers(hid);
      const states = await Promise.all(
        members.map(async (m): Promise<MemberState> => ({
          address: m,
          contributed: await hasContributed(hid, hoi.current_round, m),
          won: await hasWon(hid, m),
          bid: hoi.is_auction ? await getBid(hid, hoi.current_round, m) : 0n,
        }))
      );
      return { hoi, members: states };
    },
  });
}

export function useBalance(address: string | null | undefined) {
  return useQuery({
    queryKey: ["balance", address],
    enabled: !!address && ready(),
    refetchInterval: 8_000,
    queryFn: () => tokenBalance(address as string),
  });
}
