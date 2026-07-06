# HụiChain — traditional *hụi* (ROSCA) as a Stellar smart contract

> **One-liner:** Play the traditional Vietnamese *hụi/họ* savings game on a
> Soroban smart contract — the money lives in the contract, the organizer can
> never touch it, and every payout is automatic and transparent. It kills the
> single biggest risk of *hụi*: the organizer running off with the pot
> (*"giật hụi"*).

Built for the **APAC Stellar Hackathon (Rise In) — DeFi & Liquidity** track.

---

## Why this matters

A *hụi* (a ROSCA — Rotating Savings and Credit Association) is one of the most
common grassroots financial products across APAC: *hụi/họ/biêu/phường* in
Vietnam, *hui* in China, *tanda*, *arisan*, *chit fund* elsewhere. N people each
put a fixed amount `C` into a pot every period; each period one member takes the
whole pot; rotate until everyone has taken once.

The traditional model needs a trusted **organizer** who collects the cash — and
the classic failure mode is that organizer disappearing with the money.
HụiChain replaces the organizer with a smart contract: funds are custodied
on-chain, payouts follow hard-coded rules, and anyone can verify the whole
thing. It is a **local, APAC-native financial primitive brought on-chain**, and
it composes with any Stellar asset (a stablecoin/anchor asset in production).

Two modes:
- **Phase 1 — Rotating:** a randomized order decides who receives each period.
- **Phase 2 — Auction:** members bid the interest they'll forgo to receive early;
  the highest bidder takes `pot − bid`, and the bid is shared as **yield** to the
  rest — the authentic *"hụi chết hưởng lãi"* mechanic, now a native on-chain yield.

---

## Verified toolchain (checked against live docs/registries, 2026‑07)

The Stellar toolchain renames things often, so every version below was verified
against crates.io / npm / developers.stellar.org before coding — not from memory.

| Component | Version used | Notes |
|---|---|---|
| `stellar-cli` | **27.0.0** | `stellar contract build\|deploy\|invoke`, `stellar keys`, `stellar contract asset deploy` |
| `soroban-sdk` | **26.1.0** | latest stable; `env.storage().persistent()/instance()`, `env.prng()`, `token::TokenClient`, `register_stellar_asset_contract_v2` |
| `@stellar/stellar-sdk` | **16.0.1** | `rpc.Server`, `TransactionBuilder`, `Contract.call`, `prepareTransaction`, `scValToNative` |
| `@stellar/freighter-api` | **6.0.1** | returns objects: `requestAccess()→{address,error}`, `signTransaction()→{signedTxXdr,signerAddress}` |
| `@tanstack/react-query` | 5.101.2 | polling + cache invalidation after each tx |
| React / Vite / TypeScript | 19.2 / 8.1 / 6.0 | Tailwind v4 via `@tailwindcss/vite` |

---

## Architecture

```
┌────────────────────────────┐        ┌───────────────────────────────┐
│  Frontend (React/Vite/TS)  │  RPC   │  Soroban contract (Rust)      │
│  Freighter connect/sign    │ <────> │  1 instance ⇒ many hui        │
│  TanStack Query state      │        │  keyed by hoi_id → HoiData    │
│  hand-written typed client │        │  token::TokenClient moves     │
└────────────────────────────┘        │  funds in/out of the contract │
                                       └───────────────────────────────┘
                                                    │
                                                    ▼
                                    Stellar Testnet + Friendbot + SAC token
```

State machine of one chain: `Open ──(N join)──► Active ──(N rounds)──► Completed`.

### Contract surface (`contracts/huichain/src/lib.rs`)
- **Writes:** `create_hoi`, `join_hoi`, `contribute`, `payout` (Phase 1),
  `place_bid`, `close_round` (Phase 2).
- **Reads:** `get_hoi`, `get_members`, `list_hoi_ids`, `has_won`,
  `has_contributed`, `get_bid`.
- Funds move via the SAC `token::TokenClient`. `contribute` pulls from the member
  (`member.require_auth()`); `payout`/`close_round` push from the contract (which
  authorizes its own transfers). No path lets anyone withdraw outside the rules.

---

## Repository layout

```
contracts/huichain/    Soroban contract (Rust) + unit tests
  src/lib.rs           Phase 1 (rotating) + Phase 2 (auction)
  src/test.rs          cargo test suite (full rotation, auction, guard rails)
sim/huichain-sim.mjs   Runnable JS port of the contract — proves the money flow
frontend/              React + Vite + TS dapp (Freighter, TanStack Query)
scripts/deploy.sh      One-command testnet deploy (token + contract + accounts)
scripts/e2e.sh         On-chain N=3 end-to-end demo / Definition-of-Done check
Makefile               sim / test / build / deploy / e2e / fe-* targets
DECISIONS.md BLOCKERS.md STATUS.md
```

---

## Deployment IDs

> Deploy could not run from the build environment (no Rust toolchain + Stellar
> network blocked there — see **BLOCKERS.md**). Running `scripts/deploy.sh` on a
> machine with normal internet fills these in automatically.

```
CONTRACT_ID = <run scripts/deploy.sh> (also written to deploy.out.env & frontend/.env)
TOKEN_ID    = <run scripts/deploy.sh>
NETWORK     = Testnet  (Test SDF Network ; September 2015)
RPC         = https://soroban-testnet.stellar.org
```

---

## Run it

### 0. Verify the logic with no toolchain (works anywhere)
```bash
make sim        # → "ALL ASSERTIONS PASSED ✅" (60/60)
```

### 1. Deploy to testnet (one command)
```bash
bash scripts/deploy.sh
```
Installs `stellar-cli` if needed, builds the contract, deploys the `HUIT` test
token (SAC) and the HuiChain contract, funds `alice`/`bob`/`carol` via Friendbot,
mints them tokens, and writes `CONTRACT_ID`/`TOKEN_ID` to `deploy.out.env` and
`frontend/.env`.

### 2. (optional) Prove it on-chain
```bash
bash scripts/e2e.sh     # runs a full N=3 rotating hui and prints per-round balances
cd contracts/huichain && cargo test   # runs the Rust unit tests
```

### 3. Start the UI
```bash
cd frontend && npm install && npm run dev
```
Open the printed URL, connect **Freighter** (set it to the **Test** network). To
demo three participants, import the demo secrets into Freighter and switch
accounts between steps:
```bash
stellar keys show alice   # prints S... secret to paste into Freighter
stellar keys show bob
stellar keys show carol
```

---

## Demo script (≈3 minutes, 3 accounts)

1. **alice** connects → *Create hui* → name it, N=3, C=100, **Rotating** → Create.
2. **alice** opens the hui → **Join**. Switch Freighter to **bob** → **Join**.
   Switch to **carol** → **Join**. On the 3rd join the status flips to **Active**
   and a random payout order is locked.
3. **Round 1:** each of alice/bob/carol clicks **Contribute** (100 HUIT). When all
   three have paid, **Close round & pay out** enables and shows who's next.
   Click it → the full 300 HUIT lands in that member's wallet (balance updates).
4. Repeat for **rounds 2 and 3**. After round 3 the status is **Completed** and
   every member has received the pot exactly once (👑 on each).
5. Point out: the organizer never held the money; payout is permissionless; the
   contract balance is 0 at every settle. For **Phase 2**, create an **Auction**
   hui and use **Place bid** + **Close round** to show yield flowing to the others.

---

## Security notes / simplifications (MVP)
- **PRNG shuffle** is ledger-seeded (`env.prng()`) — good enough to remove
  organizer privilege for a demo, **not** cryptographically secure. Production:
  commit‑reveal or a VRF.
- **Auction interest** is split equally to all other members ("method A"); dust
  from integer division stays in the contract (demo amounts are divisible).
- **No penalties/deposits/time-locks** (Phase 3). "Payout only when everyone has
  paid" already enforces participation for the MVP.
- Test token is freely mintable by its issuer for demo convenience; production
  would use USDC or a local anchor asset (the contract works with any SEP‑41 token).

## License
MIT (hackathon MVP).
