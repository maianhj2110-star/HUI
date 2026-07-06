// Low-level Soroban RPC helpers built on @stellar/stellar-sdk 16.x.
import {
  rpc,
  TransactionBuilder,
  Contract,
  Account,
  Keypair,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { NETWORK, CONTRACT_ID } from "../config";
import { sign as freighterSign } from "./freighter";

export const server = new rpc.Server(NETWORK.rpcUrl, {
  allowHttp: NETWORK.rpcUrl.startsWith("http://"),
});

// Higher inclusion fee; prepareTransaction adds the Soroban resource fee on top.
const BASE_FEE = "1000000";

// A throwaway source account is fine for read-only simulation (no signature,
// sequence, or balance is checked by simulateTransaction).
const DUMMY_PUBKEY = Keypair.random().publicKey();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Simulate a contract call and decode the return value (read-only). */
export async function readCall<T = unknown>(
  contractId: string,
  method: string,
  args: xdr.ScVal[] = []
): Promise<T> {
  const contract = new Contract(contractId);
  const source = new Account(DUMMY_PUBKEY, "0");
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`simulate ${method} failed: ${sim.error}`);
  }
  const retval = sim.result?.retval;
  if (!retval) return undefined as unknown as T;
  return scValToNative(retval) as T;
}

/** Convenience read against the HuiChain contract. */
export const readHui = <T = unknown>(method: string, args: xdr.ScVal[] = []) =>
  readCall<T>(CONTRACT_ID, method, args);

export interface SendResult {
  hash: string;
  returnValue?: unknown;
}

/**
 * Build → simulate/assemble (prepareTransaction) → sign via Freighter →
 * submit → poll to finality. Returns the tx hash and decoded return value.
 */
export async function invoke(
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  walletAddress: string
): Promise<SendResult> {
  const contract = new Contract(contractId);
  const account = await server.getAccount(walletAddress);
  const built = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK.passphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(120)
    .build();

  // Simulate + assemble footprint & auth entries.
  const prepared = await server.prepareTransaction(built);

  const signedXdr = await freighterSign(
    prepared.toXDR(),
    NETWORK.passphrase,
    walletAddress
  );
  const signedTx = TransactionBuilder.fromXDR(signedXdr, NETWORK.passphrase);

  const sent = await server.sendTransaction(signedTx);
  if (sent.status === "ERROR") {
    throw new Error(`submit failed: ${JSON.stringify(sent.errorResult)}`);
  }

  let got = await server.getTransaction(sent.hash);
  const started = Date.now();
  while (got.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
    if (Date.now() - started > 60_000) throw new Error("tx confirmation timeout");
    await sleep(1200);
    got = await server.getTransaction(sent.hash);
  }
  if (got.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`tx ${sent.hash} failed on-chain`);
  }
  let returnValue: unknown;
  try {
    if (got.returnValue) returnValue = scValToNative(got.returnValue);
  } catch {
    /* not all calls return a value */
  }
  return { hash: sent.hash, returnValue };
}

export const invokeHui = (
  method: string,
  args: xdr.ScVal[],
  walletAddress: string
) => invoke(CONTRACT_ID, method, args, walletAddress);
