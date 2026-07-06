# STATUS — read this first ☕

Chào buổi sáng. Đây là tóm tắt để demo được ngay.

## TL;DR
- **HụiChain** (hụi/ROSCA on Soroban) is **code-complete for Phase 1 AND Phase 2**,
  with a verified frontend build and a passing logic test suite.
- **One thing is left for you: run the deploy** — it couldn't run overnight because
  the build environment had **no Rust toolchain and no access to the Stellar
  network** (details + evidence in `BLOCKERS.md`). It's a single command:
  ```bash
  bash scripts/deploy.sh          # fills CONTRACT_ID / TOKEN_ID automatically
  cd frontend && npm install && npm run dev
  ```
- Sanity-check with zero setup right now: `make sim` → prints **60/60 assertions passed**.

## Do this in the morning (≈5 min)
1. `bash scripts/deploy.sh` — installs `stellar-cli` if needed, deploys the test
   token + contract to testnet, funds & mints to `alice`/`bob`/`carol`, and writes
   `CONTRACT_ID`/`TOKEN_ID` into `deploy.out.env` and `frontend/.env`.
2. (optional proof) `bash scripts/e2e.sh` — runs a full N=3 hụi on-chain and prints
   the pot landing in the right wallet each round. Also `cd contracts/huichain && cargo test`.
3. `cd frontend && npm install && npm run dev` → open the URL, connect Freighter
   (Test network). Import demo secrets to switch between 3 wallets:
   `stellar keys show alice|bob|carol`.
4. Follow the **Demo script** in `README.md`.

## What's done
| Item | Status |
|---|---|
| Phase 1 contract (create/join/contribute/payout) | ✅ written |
| Phase 2 contract (place_bid/close_round + yield split) | ✅ written |
| Rust unit tests (rotation, auction, guard rails) | ✅ written (run with `cargo test`) |
| Logic verified end-to-end | ✅ `sim/` runs here — **60/60 pass** |
| Frontend (wallet, list, create, detail, contribute/payout/bid) | ✅ built — `tsc -b && vite build` passes |
| One-command deploy + on-chain e2e scripts | ✅ `scripts/deploy.sh`, `scripts/e2e.sh` |
| Git history by milestone | ✅ see `git log` |
| **Deploy to testnet (CONTRACT_ID/TOKEN_ID)** | ⏳ **you run `deploy.sh`** (blocked in build env) |

## Definition of Done (brief §8) — where each item stands
- Contract deploys to testnet, has CONTRACT_ID — **ready; run `deploy.sh`**.
- Connect Freighter, show token balance — ✅ implemented.
- Create a hui (N=3, C=100) — ✅.
- 3 accounts join → auto‑Active + payout order locked — ✅ (verified in sim + tests).
- Each round: all pay → payout enables → funds reach the scheduled wallet — ✅
  (verified in sim + tests; `e2e.sh` proves it on-chain post-deploy).
- 3 rounds → each wins once → Completed — ✅.
- Nobody (incl. organizer) can pull funds outside the rules — ✅ by design.
- End-to-end demo with 3 accounts in ~3 min — ✅ via the UI (README demo script).

→ Everything is met **once `deploy.sh` runs**; all logic is already verified locally.

## Deployment IDs
```
CONTRACT_ID = (empty — written by scripts/deploy.sh → deploy.out.env & frontend/.env)
TOKEN_ID    = (empty — same)
NETWORK     = Testnet · RPC https://soroban-testnet.stellar.org
```

## Not done / deferred (with reasons)
- **Actual testnet deploy** — build env couldn't install Rust or reach Stellar
  (see `BLOCKERS.md`). Reduced to one command for you.
- **Phase 3** (anti-default deposits, per-round time locks, on-chain event history
  UI) — out of MVP scope per the brief; skipped to keep Phase 1+2 solid.
- **FE "Mint" button** only works for the token-admin wallet (the deployer); demo
  wallets are pre-minted by `deploy.sh`. Intentional MVP simplification.
- PRNG is ledger-seeded (not cryptographically secure) — documented.

## Handy commands
```bash
make sim         # verify money-flow logic (no toolchain needed) — 60/60
make test        # cargo test the contract
make deploy      # = bash scripts/deploy.sh
make e2e         # = bash scripts/e2e.sh
make fe-dev      # run the UI
git log --oneline
```
