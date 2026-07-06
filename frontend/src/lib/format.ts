import { TOKEN_DECIMALS, EXPLORER } from "../config";

export const shortAddr = (a?: string, n = 4): string =>
  !a ? "" : a.length <= n * 2 + 3 ? a : `${a.slice(0, n)}…${a.slice(-n)}`;

/** stroops (bigint) -> human token string, e.g. 1000000000n -> "100" */
export function fromStroops(v: bigint | number, maxFrac = 4): string {
  const b = typeof v === "bigint" ? v : BigInt(Math.trunc(v));
  const base = 10n ** BigInt(TOKEN_DECIMALS);
  const whole = b / base;
  const frac = b % base;
  if (frac === 0n) return whole.toString();
  let fs = frac.toString().padStart(TOKEN_DECIMALS, "0").replace(/0+$/, "");
  if (fs.length > maxFrac) fs = fs.slice(0, maxFrac);
  return `${whole}.${fs}`;
}

/** human token string -> stroops (bigint), e.g. "100" -> 1000000000n */
export function toStroops(v: string | number): bigint {
  const s = String(v).trim();
  if (!s || isNaN(Number(s))) return 0n;
  const neg = s.startsWith("-");
  const [w, f = ""] = s.replace("-", "").split(".");
  const frac = (f + "0".repeat(TOKEN_DECIMALS)).slice(0, TOKEN_DECIMALS);
  const result = BigInt(w || "0") * 10n ** BigInt(TOKEN_DECIMALS) + BigInt(frac || "0");
  return neg ? -result : result;
}

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const contractUrl = (id: string) => `${EXPLORER}/contract/${id}`;
export const accountUrl = (id: string) => `${EXPLORER}/account/${id}`;
