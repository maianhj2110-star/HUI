#!/usr/bin/env bash
# =============================================================================
# HuiChain — on-chain end-to-end check (Definition of Done, Phase 1).
#
# Drives a full N=3 rotating hui on testnet purely via the CLI and prints the
# token balance moving to the correct wallet each round. Run AFTER deploy.sh:
#     bash scripts/e2e.sh
#
# Note on args: the contract's multi-word params are exposed by stellar-cli as
# kebab-case flags (hoi_id -> --hoi-id, etc.). If your CLI version reports an
# unknown argument, swap the hyphen for an underscore.
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck disable=SC1091
source "$ROOT_DIR/deploy.out.env"

NET="$NETWORK"
CID="$CONTRACT_ID"
C_STROOPS=1000000000     # 100 HUIT (7 decimals)

inv() { local src="$1"; shift; stellar contract invoke --id "$CID" --source "$src" --network "$NET" -- "$@"; }
bal() { stellar contract invoke --id "$TOKEN_ID" --source deployer --network "$NET" -- balance --id "$1" 2>/dev/null; }
line() { printf '\033[1;36m%s\033[0m\n' "== $* =="; }

declare -A ADDR=( [alice]="$ALICE" [bob]="$BOB" [carol]="$CAROL" )
show_balances() {
  for a in alice bob carol; do printf "   %-6s %s : %s stroops\n" "$a" "${ADDR[$a]:0:6}…" "$(bal "${ADDR[$a]}")"; done
}

line "Create rotating hui (organizer alice, N=3, C=100 HUIT)"
HOI=$(inv alice create_hoi \
  --organizer "$ALICE" --token "$TOKEN_ID" --contribution "$C_STROOPS" \
  --num-members 3 --name "E2E Demo" --is-auction false)
HOI=$(echo "$HOI" | tr -d '"[:space:]')
echo "   hoi_id = $HOI"

line "Members join (organizer has no privilege — alice joins as a player too)"
inv alice join_hoi --hoi-id "$HOI" --member "$ALICE"
inv bob   join_hoi --hoi-id "$HOI" --member "$BOB"
inv carol join_hoi --hoi-id "$HOI" --member "$CAROL"

line "Chain state after fill (expect status Active + fixed payout order)"
inv alice get_hoi --hoi-id "$HOI"

echo; line "Balances before rounds"; show_balances

for r in 1 2 3; do
  echo; line "ROUND $r — everyone contributes 100 HUIT"
  inv alice contribute --hoi-id "$HOI" --member "$ALICE"
  inv bob   contribute --hoi-id "$HOI" --member "$BOB"
  inv carol contribute --hoi-id "$HOI" --member "$CAROL"
  echo "   -> triggering payout (permissionless)"
  WINNER=$(inv alice payout --hoi-id "$HOI")
  echo "   winner of round $r: $WINNER"
  show_balances
done

echo; line "Final state (expect status Completed)"
inv alice get_hoi --hoi-id "$HOI"

cat <<'EOF'

✔ If each account ended one round richer by the full pot (300 HUIT) exactly
  once and status is Completed, the Definition of Done is met on-chain.
EOF
