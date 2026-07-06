import { useBalance } from "../hooks/useHois";
import { mint } from "../lib/huichain";
import { fromStroops, toStroops, shortAddr, accountUrl } from "../lib/format";
import { TOKEN_SYMBOL, isConfigured } from "../config";
import type { RunFn } from "../App";

interface Props {
  address: string | null;
  connect: () => void;
  connecting: boolean;
  run: RunFn;
}

export default function WalletBar({ address, connect, connecting, run }: Props) {
  const { data: bal } = useBalance(address);

  if (!address) {
    return (
      <button
        onClick={connect}
        disabled={connecting}
        className="rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 px-4 py-2 text-sm font-semibold"
      >
        {connecting ? "Connecting…" : "Connect Freighter"}
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <div className="text-right leading-tight hidden sm:block">
        <div className="text-sm font-semibold">
          {fromStroops(bal ?? 0n)}{" "}
          <span className="text-slate-400 text-xs">{TOKEN_SYMBOL}</span>
        </div>
        <div className="text-[10px] text-slate-500">balance</div>
      </div>
      {isConfigured() && (
        <button
          title="Dev faucet — only works if this wallet is the token admin (deployer). Demo wallets are pre-minted by deploy.sh."
          onClick={() =>
            run("Mint 1000", () => mint(address, toStroops(1000), address))
          }
          className="rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-2 text-xs"
        >
          + Mint
        </button>
      )}
      <a
        href={accountUrl(address)}
        target="_blank"
        rel="noreferrer"
        className="rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-2 text-xs mono"
      >
        {shortAddr(address, 4)} ↗
      </a>
    </div>
  );
}
