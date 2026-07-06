import { useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isConfigured, CONTRACT_ID, TOKEN_ID, TOKEN_SYMBOL } from "./config";
import { shortAddr, contractUrl, txUrl } from "./lib/format";
import { useWallet } from "./hooks/useWallet";
import WalletBar from "./components/WalletBar";
import HoiList from "./components/HoiList";
import CreateHoiForm from "./components/CreateHoiForm";
import HoiDetail from "./components/HoiDetail";

export type RunFn = (
  label: string,
  fn: () => Promise<{ hash?: string } | unknown>
) => Promise<void>;

interface Toast {
  ok: boolean;
  msg: string;
  hash?: string;
}

export default function App() {
  const { address, connect, connecting, error: walletError } = useWallet();
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const run = useCallback<RunFn>(
    async (label, fn) => {
      setBusy(label);
      setToast(null);
      try {
        const res = (await fn()) as { hash?: string } | undefined;
        await qc.invalidateQueries();
        setToast({ ok: true, msg: `${label} confirmed`, hash: res?.hash });
      } catch (e) {
        setToast({
          ok: false,
          msg: `${label} failed: ${e instanceof Error ? e.message : String(e)}`,
        });
      } finally {
        setBusy(null);
      }
    },
    [qc]
  );

  const configured = isConfigured();

  return (
    <div className="min-h-full flex flex-col">
      <header className="border-b border-white/10 bg-black/20 backdrop-blur sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button
            onClick={() => setSelectedId(null)}
            className="flex items-center gap-2 text-left"
          >
            <span className="text-2xl">🪙</span>
            <span>
              <span className="font-bold text-lg tracking-tight">HụiChain</span>
              <span className="block text-[11px] text-slate-400 -mt-0.5">
                On-chain ROSCA · Stellar Testnet
              </span>
            </span>
          </button>
          <WalletBar
            address={address}
            connect={connect}
            connecting={connecting}
            run={run}
          />
        </div>
      </header>

      {walletError && (
        <Banner tone="warn">
          Wallet: {walletError}. Install Freighter and switch it to the Test
          network.
        </Banner>
      )}

      {!configured && (
        <Banner tone="warn">
          Contract not configured. Deploy with{" "}
          <code className="mono">scripts/deploy.sh</code>, then set{" "}
          <code className="mono">VITE_CONTRACT_ID</code> and{" "}
          <code className="mono">VITE_TOKEN_ID</code> (see{" "}
          <code className="mono">frontend/.env.example</code>) and reload.
        </Banner>
      )}

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6">
        {selectedId != null ? (
          <HoiDetail
            id={selectedId}
            address={address}
            run={run}
            busy={busy}
            onBack={() => setSelectedId(null)}
          />
        ) : (
          <>
            <CreateHoiForm address={address} run={run} busy={busy} />
            <HoiList onOpen={setSelectedId} />
          </>
        )}
      </main>

      <footer className="border-t border-white/10 text-[11px] text-slate-500">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap gap-x-4 gap-y-1 justify-between">
          <span>
            Token: <span className="mono">{TOKEN_SYMBOL}</span>{" "}
            {TOKEN_ID ? `(${shortAddr(TOKEN_ID, 4)})` : "(not set)"}
          </span>
          <span>
            {CONTRACT_ID ? (
              <a
                className="hover:text-slate-300 underline"
                href={contractUrl(CONTRACT_ID)}
                target="_blank"
                rel="noreferrer"
              >
                Contract {shortAddr(CONTRACT_ID, 5)} ↗
              </a>
            ) : (
              "Contract not deployed"
            )}
          </span>
        </div>
      </footer>

      {busy && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 bg-slate-800 border border-white/10 rounded-full px-4 py-2 text-sm shadow-lg flex items-center gap-2">
          <Spinner /> {busy}… confirming on-chain
        </div>
      )}
      {toast && !busy && (
        <button
          onClick={() => setToast(null)}
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-30 rounded-lg px-4 py-2 text-sm shadow-lg border max-w-[90vw] text-left ${
            toast.ok
              ? "bg-emerald-900/80 border-emerald-500/40 text-emerald-100"
              : "bg-rose-900/80 border-rose-500/40 text-rose-100"
          }`}
        >
          {toast.msg}
          {toast.hash && (
            <a
              className="underline ml-2"
              href={txUrl(toast.hash)}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
            >
              view tx ↗
            </a>
          )}
        </button>
      )}
    </div>
  );
}

function Banner({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "warn" | "info";
}) {
  return (
    <div
      className={`px-4 py-2 text-sm text-center ${
        tone === "warn"
          ? "bg-amber-500/10 text-amber-200 border-b border-amber-500/20"
          : "bg-sky-500/10 text-sky-200 border-b border-sky-500/20"
      }`}
    >
      {children}
    </div>
  );
}

export function Spinner() {
  return (
    <span className="inline-block w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
  );
}
