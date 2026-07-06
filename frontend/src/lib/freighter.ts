// Thin wrapper over @stellar/freighter-api 6.x.
// In 6.x the calls return objects like { address, error } / { signedTxXdr, ... }.
import {
  isConnected,
  requestAccess,
  getAddress,
  signTransaction,
  getNetwork,
} from "@stellar/freighter-api";

export async function freighterInstalled(): Promise<boolean> {
  try {
    const res = await isConnected();
    // 6.x returns { isConnected: boolean }; older returns boolean
    return typeof res === "boolean" ? res : !!res?.isConnected;
  } catch {
    return false;
  }
}

/** Prompt the user to connect and return their public key. */
export async function connect(): Promise<string> {
  const res = await requestAccess();
  if (res.error) throw new Error(String(res.error));
  if (!res.address) throw new Error("No address returned by Freighter");
  return res.address;
}

/** Get the currently authorized address without prompting (or null). */
export async function currentAddress(): Promise<string | null> {
  try {
    const res = await getAddress();
    if (res.error || !res.address) return null;
    return res.address;
  } catch {
    return null;
  }
}

export async function network(): Promise<{ networkPassphrase: string } | null> {
  try {
    const res = await getNetwork();
    if (res.error) return null;
    return { networkPassphrase: res.networkPassphrase };
  } catch {
    return null;
  }
}

/** Sign a transaction XDR; returns the signed XDR string. */
export async function sign(
  xdr: string,
  networkPassphrase: string,
  address: string
): Promise<string> {
  const res = await signTransaction(xdr, { networkPassphrase, address });
  if (res.error) {
    const msg =
      typeof res.error === "string" ? res.error : JSON.stringify(res.error);
    throw new Error(msg);
  }
  return res.signedTxXdr;
}
