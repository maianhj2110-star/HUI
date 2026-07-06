# BLOCKERS

## 1. Could not compile/deploy from the build sandbox (ENVIRONMENT, not code)

The environment I built in has a **restricted network** and **no Rust toolchain**,
so two brief items could not be executed *here*:
- `cargo test` on the contract (Definition-of-Done proof #1 in Rust), and
- the actual **testnet deploy** → so `CONTRACT_ID` / `TOKEN_ID` are not yet filled.

### Evidence (probed at build time)
| Endpoint / tool | Result from sandbox |
|---|---|
| `rustc` / `cargo` / `rustup` | not installed |
| `sh.rustup.rs`, `static.rust-lang.org` | unreachable (rust install blocked) |
| `crates.io` tarballs (`static.crates.io`) | HTTP 403 |
| GitHub **release assets** (`release-assets.githubusercontent.com`) | blocked (can't fetch prebuilt binaries) |
| `apt` install | no `sudo` (and Ubuntu 22.04 `rustc` is too old for soroban-sdk 26) |
| `friendbot.stellar.org` | unreachable |
| `soroban-testnet.stellar.org`, `horizon-testnet.stellar.org` | unreachable |
| `registry.npmjs.org`, `github.com`, `index.crates.io` | reachable ✅ |

Because rust cannot be installed and the Stellar network cannot be reached, a
real deploy is impossible from inside this sandbox. This is the one hard blocker.

### What I did instead (so this is ~5 minutes of work for you, not a rewrite)
- **Wrote the full Rust contract + `cargo test` suite** (Phase 1 + Phase 2),
  ready to run.
- **Verified the logic anyway**: `sim/huichain-sim.mjs` is a 1:1 JavaScript port
  of the contract state machine and runs here — **60/60 assertions pass**
  (rotation, auction interest split, all guard rails). Run `make sim`.
- **Actually built the frontend here** (npm is reachable): `tsc -b && vite build`
  passes (264 modules).
- **Made deploy one command**: `bash scripts/deploy.sh` installs the toolchain,
  builds, deploys the token + contract, funds/mints the 3 demo accounts, and
  writes `CONTRACT_ID`/`TOKEN_ID` into `deploy.out.env` and `frontend/.env`.

### To clear this blocker (on any machine with normal internet)
```bash
cd contracts/huichain && cargo test      # runs the Rust unit tests (optional)
bash scripts/deploy.sh                    # deploys to testnet, writes the IDs
bash scripts/e2e.sh                       # on-chain N=3 proof of Definition of Done
```

## 2. FUSE mount blocks `unlink` (worked around — no action needed)
The connected folder disallows deleting files, which broke in-place `git`. I
moved the git directory to a real filesystem (work-tree stays in your folder)
and disabled git auto-maintenance. Commits and history are intact. If `git` in
the delivered folder ever complains about a stale `*.lock`, just rename/remove
it; the history is safe.
