import { useHoiIds, useHoi } from "../hooks/useHois";
import { statusLabel, Status } from "../types";
import { fromStroops } from "../lib/format";
import { TOKEN_SYMBOL, isConfigured } from "../config";

export default function HoiList({ onOpen }: { onOpen: (id: number) => void }) {
  const { data: ids, isLoading } = useHoiIds();

  if (!isConfigured()) return null;
  if (isLoading)
    return <p className="text-slate-400 text-sm">Loading hui chains…</p>;
  if (!ids || ids.length === 0)
    return (
      <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-slate-400">
        No hui yet. Create the first one above.
      </div>
    );

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {[...ids].reverse().map((id) => (
        <HoiCard key={id} id={id} onOpen={onOpen} />
      ))}
    </div>
  );
}

function HoiCard({ id, onOpen }: { id: number; onOpen: (id: number) => void }) {
  const { data: h } = useHoi(id);
  if (!h) return <div className="rounded-xl border border-white/10 h-28 animate-pulse bg-white/5" />;

  return (
    <button
      onClick={() => onOpen(id)}
      className="text-left rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 transition p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="font-semibold truncate">{h.name}</div>
        <StatusBadge status={h.status} />
      </div>
      <div className="mt-1 text-xs text-slate-400">
        {h.is_auction ? "💰 Auction" : "🔁 Rotating"} · #{h.id}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="Members" value={`${h.joined_count}/${h.num_members}`} />
        <Stat
          label="Per round"
          value={`${fromStroops(h.contribution)} ${TOKEN_SYMBOL}`}
        />
        <Stat
          label="Round"
          value={
            h.status === Status.Open ? "—" : `${h.current_round}/${h.num_members}`
          }
        />
      </div>
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-sm font-semibold">{value}</div>
      <div className="text-[10px] text-slate-500">{label}</div>
    </div>
  );
}

export function StatusBadge({ status }: { status: number }) {
  const map: Record<number, string> = {
    [Status.Open]: "bg-sky-500/20 text-sky-200 border-sky-500/30",
    [Status.Active]: "bg-emerald-500/20 text-emerald-200 border-emerald-500/30",
    [Status.Completed]: "bg-slate-500/20 text-slate-300 border-slate-500/30",
  };
  return (
    <span
      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${map[status]}`}
    >
      {statusLabel(status)}
    </span>
  );
}
