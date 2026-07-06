// Typed client for the HuiChain contract + the SAC test token.
// Hand-written (equivalent to `stellar contract bindings typescript`) so the FE
// has no generated-code build step. ScVal conversions match the contract ABI.
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { readHui, invokeHui, readCall, invoke } from "./stellar";
import { CONTRACT_ID, TOKEN_ID } from "../config";
import type { HoiData } from "../types";

// ---- ScVal builders -------------------------------------------------------
const u32 = (n: number): xdr.ScVal => nativeToScVal(n, { type: "u32" });
const i128 = (n: bigint): xdr.ScVal => nativeToScVal(n, { type: "i128" });
const addr = (a: string): xdr.ScVal => new Address(a).toScVal();
const str = (s: string): xdr.ScVal => nativeToScVal(s, { type: "string" });
const bool = (b: boolean): xdr.ScVal => nativeToScVal(b); // auto-detects ScBool

// ---- Writes ---------------------------------------------------------------
export const createHoi = (
  organizer: string,
  token: string,
  contribution: bigint,
  numMembers: number,
  name: string,
  isAuction: boolean
) =>
  invokeHui(
    "create_hoi",
    [addr(organizer), addr(token), i128(contribution), u32(numMembers), str(name), bool(isAuction)],
    organizer
  );

export const joinHoi = (id: number, member: string) =>
  invokeHui("join_hoi", [u32(id), addr(member)], member);

export const contribute = (id: number, member: string) =>
  invokeHui("contribute", [u32(id), addr(member)], member);

export const payout = (id: number, caller: string) =>
  invokeHui("payout", [u32(id)], caller);

export const placeBid = (id: number, member: string, amount: bigint) =>
  invokeHui("place_bid", [u32(id), addr(member), i128(amount)], member);

export const closeRound = (id: number, caller: string) =>
  invokeHui("close_round", [u32(id)], caller);

// ---- Reads ----------------------------------------------------------------
export const listHoiIds = () => readHui<number[]>("list_hoi_ids");

export const getHoi = (id: number) => readHui<HoiData>("get_hoi", [u32(id)]);

export const getMembers = (id: number) =>
  readHui<string[]>("get_members", [u32(id)]);

export const hasWon = (id: number, member: string) =>
  readHui<boolean>("has_won", [u32(id), addr(member)]);

export const hasContributed = (id: number, round: number, member: string) =>
  readHui<boolean>("has_contributed", [u32(id), u32(round), addr(member)]);

export const getBid = (id: number, round: number, member: string) =>
  readHui<bigint>("get_bid", [u32(id), u32(round), addr(member)]);

// ---- Token (SAC) helpers --------------------------------------------------
export const tokenBalance = async (who: string): Promise<bigint> => {
  if (!TOKEN_ID) return 0n;
  try {
    return await readCall<bigint>(TOKEN_ID, "balance", [addr(who)]);
  } catch {
    return 0n;
  }
};

/** Dev faucet. Only succeeds if the connected wallet is the token's SAC admin
 *  (the deploy account). Demo balances are otherwise pre-minted by deploy.sh. */
export const mint = (to: string, amount: bigint, admin: string) =>
  invoke(TOKEN_ID, "mint", [addr(to), i128(amount)], admin);

export const ready = () => CONTRACT_ID.length > 0 && TOKEN_ID.length > 0;
