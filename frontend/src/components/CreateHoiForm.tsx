import { useState } from "react";
import { createHoi } from "../lib/huichain";
import { toStroops } from "../lib/format";
import { TOKEN_ID, TOKEN_SYMBOL, isConfigured } from "../config";
import { Spinner, type RunFn } from "../App";

interface Props {
  address: string | null;
  run: RunFn;
  busy: string | null;
}

export default function CreateHoiForm({ address, run, busy }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [members, setMembers] = useState(3);
  const [contribution, setContribution] = useState("100");
  const [auction, setAuction] = useState(false);

  const disabled = !address || !isConfigured() || busy != null;

  const submit = () => {
    const nm = name.trim() || (auction ? "Bidding Hui" : "Rotating Hui");
    run("Create hui", () =>
      createHoi(
        address as string,
        TOKEN_ID,
        toStroops(contribution),
        members,
        nm,
        auction
      )
    ).then(() => {
      setOpen(false);
      setName("");
    });
  };

  if (!open) {
    return (
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-200">Hui chains</h2>
        <button
          onClick={() => setOpen(true)}
          disabled={!isConfigured()}
          className="rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 px-4 py-2 text-sm font-semibold"
        >
          + Create hui
        </button>
      </div>
    );
  }

  return (
    <div className="mb-6 rounded-xl border border-white/10 bg-white/5 p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-semibold">Create a new hui</h2>
        <button
          onClick={() => setOpen(false)}
          className="text-slate-400 hover:text-slate-200 text-sm"
        >
          ✕
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Name">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Team Lunch Hui"
            className={input}
          />
        </Field>
        <Field label="Members (N)">
          <input
            type="number"
            min={2}
            max={12}
            value={members}
            onChange={(e) => setMembers(Math.max(2, Number(e.target.value)))}
            className={input}
          />
        </Field>
        <Field label={`Contribution per round (${TOKEN_SYMBOL})`}>
          <input
            type="number"
            min={0}
            step="1"
            value={contribution}
            onChange={(e) => setContribution(e.target.value)}
            className={input}
          />
        </Field>
        <Field label="Mode">
          <div className="flex gap-2">
            <ModeBtn on={!auction} onClick={() => setAuction(false)}>
              🔁 Rotating
            </ModeBtn>
            <ModeBtn on={auction} onClick={() => setAuction(true)}>
              💰 Auction
            </ModeBtn>
          </div>
        </Field>
      </div>

      <p className="text-xs text-slate-400 mt-3">
        {auction
          ? "Auction: each round, members who haven't won bid the interest they'll forgo. Highest bid wins pot − bid; the bid is shared as yield."
          : "Rotating: a randomized order decides who receives the pot each round. Everyone receives exactly once."}
      </p>

      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={submit}
          disabled={disabled}
          className="rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-4 py-2 text-sm font-semibold flex items-center gap-2"
        >
          {busy === "Create hui" && <Spinner />} Create
        </button>
        {!address && (
          <span className="text-xs text-amber-300">Connect a wallet first.</span>
        )}
      </div>
    </div>
  );
}

const input =
  "w-full rounded-lg bg-slate-900/70 border border-white/10 px-3 py-2 text-sm outline-none focus:border-indigo-400";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-xs text-slate-400 mb-1">{label}</span>
      {children}
    </label>
  );
}

function ModeBtn({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 rounded-lg px-3 py-2 text-sm border ${
        on
          ? "bg-indigo-500/20 border-indigo-400 text-indigo-100"
          : "bg-slate-900/70 border-white/10 text-slate-300"
      }`}
    >
      {children}
    </button>
  );
}
