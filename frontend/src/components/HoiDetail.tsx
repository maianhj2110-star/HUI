import { useState } from "react";
import { useHoiDetail, type MemberState } from "../hooks/useHois";
import { Status, statusLabel } from "../types";
import { StatusBadge } from "./HoiList";
import { fromStroops, toStroops, shortAddr, accountUrl } from "../lib/format";
import { TOKEN_SYMBOL } from "../config";
import { joinHoi, contribute, payout, placeBid, closeRound } from "../lib/huichain";
import { Spinner, type RunFn } from "../App";

interface Props {
  id: number;
  address: string | null;
  run: RunFn;
  busy: string | null;
  onBack: () => void;
}

export default function HoiDetail({ id, address, run, busy, onBack }: Props) {
  const { data, isLoading } = useHoiDetail(id);
  const [bid, setBid] = useState("0");

  if (isLoading || !data)
    return (
      <div>
        <BackBtn onBack={onBack} />
        <p className="text-slate-400 text-sm mt-4">Loading hui…</p>
      </div>
    );

  const { hoi, members } = data;
  const me: MemberState | undefined = members.find((m) => m.address === address);
  const isMember = !!me;
  const funded = hoi.contributed_this_round === hoi.num_members;
  const anyBusy = busy != null;

  const upcoming =
    !hoi.is_auction && hoi.status === Status.Active
      ? hoi.payout_order[hoi.current_round - 1]
      : undefined;

  return (
    <div>
      <BackBtn onBack={onBack} />

      <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{hoi.name}</h1>
              <StatusBadge status={hoi.status} />
            </div>
            <div className="text-xs text-slate-400 mt-1">
              {hoi.is_auction ? "💰 Auction hui" : "🔁 Rotating hui"} · #{hoi.id}{" "}
              · organizer {shortAddr(hoi.organizer)}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Info label="Members" value={`${hoi.joined_count}/${hoi.num_members}`} />
          <Info
            label="Round"
            value={
              hoi.status === Status.Open
                ? "—"
                : `${hoi.current_round}/${hoi.num_members}`
            }
          />
          <Info
            label="Per round"
            value={`${fromStroops(hoi.contribution)} ${TOKEN_SYMBOL}`}
          />
          <Info
            label="Pot this round"
            value={`${fromStroops(hoi.pot)} ${TOKEN_SYMBOL}`}
          />
        </div>

        {/* status-specific hint */}
        {hoi.status === Status.Open && (
          <p className="mt-4 text-sm text-sky-200">
            Waiting for {hoi.num_members - hoi.joined_count} more member(s) to
            join. The chain locks and a random payout order is set once full.
          </p>
        )}
        {upcoming && (
          <p className="mt-4 text-sm text-emerald-200">
            👑 Next to receive the pot:{" "}
            <a
              className="mono underline"
              href={accountUrl(upcoming)}
              target="_blank"
              rel="noreferrer"
            >
              {shortAddr(upcoming)}
            </a>
            {upcoming === address && " — that's you!"}
          </p>
        )}
        {hoi.status === Status.Completed && (
          <p className="mt-4 text-sm text-slate-300">
            ✅ Completed — every member received the pot exactly once. The
            contract holds no funds.
          </p>
        )}
      </div>

      {/* Members */}
      <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-5">
        <h2 className="text-sm font-semibold text-slate-300 mb-3">
          Members{" "}
          <span className="text-slate-500 font-normal">
            (this round: {hoi.contributed_this_round}/{hoi.num_members} paid)
          </span>
        </h2>
        <ul className="divide-y divide-white/5">
          {members.length === 0 && (
            <li className="text-sm text-slate-500 py-2">No members yet.</li>
          )}
          {members.map((m, i) => (
            <li key={m.address} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-5 text-slate-500 text-xs">{i + 1}</span>
              <a
                href={accountUrl(m.address)}
                target="_blank"
                rel="noreferrer"
                className="mono hover:underline"
              >
                {shortAddr(m.address, 5)}
              </a>
              {m.address === address && (
                <span className="text-[10px] rounded bg-indigo-500/20 text-indigo-200 px-1.5 py-0.5">
                  you
                </span>
              )}
              {m.won && <span title="already received the pot">👑</span>}
              <span className="ml-auto flex items-center gap-2">
                {hoi.is_auction && m.bid > 0n && (
                  <span className="text-[11px] text-amber-200">
                    bid {fromStroops(m.bid)}
                  </span>
                )}
                {hoi.status === Status.Active &&
                  (m.contributed ? (
                    <span className="text-emerald-300 text-xs">✅ paid</span>
                  ) : (
                    <span className="text-slate-500 text-xs">⏳ pending</span>
                  ))}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Actions */}
      <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-300">Actions</h2>

        {!address && (
          <p className="text-sm text-amber-300">
            Connect a wallet to interact.
          </p>
        )}

        {/* JOIN */}
        {hoi.status === Status.Open && address && !isMember && (
          <Action
            label="Join hui"
            busyLabel={busy}
            onClick={() => run("Join hui", () => joinHoi(id, address))}
          />
        )}
        {hoi.status === Status.Open && isMember && (
          <p className="text-sm text-slate-400">
            You've joined. Waiting for the chain to fill up.
          </p>
        )}

        {/* CONTRIBUTE */}
        {hoi.status === Status.Active && isMember && !me?.contributed && (
          <Action
            label={`Contribute ${fromStroops(hoi.contribution)} ${TOKEN_SYMBOL}`}
            busyLabel={busy}
            runningLabel="Contribute"
            onClick={() => run("Contribute", () => contribute(id, address!))}
          />
        )}
        {hoi.status === Status.Active && isMember && me?.contributed && (
          <p className="text-sm text-emerald-300">
            ✅ You've contributed this round.
          </p>
        )}
        {hoi.status === Status.Active && !isMember && (
          <p className="text-sm text-slate-400">
            You are not a member of this hui.
          </p>
        )}

        {/* ROTATING: payout */}
        {hoi.status === Status.Active && !hoi.is_auction && (
          <Action
            label={
              funded
                ? "Close round & pay out"
                : `Pay out (needs ${hoi.num_members - hoi.contributed_this_round} more contribution)`
            }
            disabled={!funded || !address}
            busyLabel={busy}
            runningLabel="Payout"
            tone="emerald"
            onClick={() => run("Payout", () => payout(id, address!))}
          />
        )}

        {/* AUCTION: bid + close */}
        {hoi.status === Status.Active && hoi.is_auction && (
          <div className="space-y-3">
            {isMember && !me?.won && (
              <div className="flex items-end gap-2">
                <label className="flex-1">
                  <span className="block text-xs text-slate-400 mb-1">
                    Your bid (interest you forgo, &lt; pot)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={bid}
                    onChange={(e) => setBid(e.target.value)}
                    disabled={!funded}
                    className="w-full rounded-lg bg-slate-900/70 border border-white/10 px-3 py-2 text-sm outline-none focus:border-indigo-400 disabled:opacity-50"
                  />
                </label>
                <Action
                  label="Place bid"
                  disabled={!funded}
                  busyLabel={busy}
                  runningLabel="Place bid"
                  onClick={() =>
                    run("Place bid", () =>
                      placeBid(id, address!, toStroops(bid))
                    )
                  }
                />
              </div>
            )}
            {!funded && (
              <p className="text-xs text-slate-500">
                Bidding opens once all {hoi.num_members} members have contributed
                this round.
              </p>
            )}
            <Action
              label={
                funded
                  ? "Close round (pay highest bidder)"
                  : `Close round (needs ${hoi.num_members - hoi.contributed_this_round} more contribution)`
              }
              disabled={!funded || !address}
              busyLabel={busy}
              runningLabel="Close round"
              tone="emerald"
              onClick={() => run("Close round", () => closeRound(id, address!))}
            />
          </div>
        )}

        <p className="text-[11px] text-slate-500 pt-1">
          Payout / close-round is permissionless — anyone can trigger it. The
          winner and amount are fixed by contract rules, so no organizer can
          divert funds.
        </p>
      </div>
    </div>
  );
}

function BackBtn({ onBack }: { onBack: () => void }) {
  return (
    <button
      onClick={onBack}
      className="text-sm text-slate-400 hover:text-slate-200"
    >
      ← All hui chains
    </button>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-900/50 border border-white/5 p-3">
      <div className="text-base font-semibold">{value}</div>
      <div className="text-[10px] text-slate-500 mt-0.5">{label}</div>
    </div>
  );
}

function Action({
  label,
  onClick,
  disabled,
  busyLabel,
  runningLabel,
  tone = "indigo",
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busyLabel: string | null;
  runningLabel?: string;
  tone?: "indigo" | "emerald";
}) {
  const isRunning = busyLabel != null && busyLabel === runningLabel;
  const anyBusy = busyLabel != null;
  const color =
    tone === "emerald"
      ? "bg-emerald-500 hover:bg-emerald-400"
      : "bg-indigo-500 hover:bg-indigo-400";
  return (
    <button
      onClick={onClick}
      disabled={disabled || anyBusy}
      className={`rounded-lg ${color} disabled:opacity-50 px-4 py-2 text-sm font-semibold flex items-center gap-2`}
    >
      {isRunning && <Spinner />} {label}
    </button>
  );
}
