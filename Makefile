# HuiChain — top-level convenience targets.
CONTRACT_DIR = contracts/huichain
FE_DIR       = frontend

.PHONY: help sim test build deploy e2e fe-install fe-dev fe-build all-check

help:
	@echo "HuiChain targets:"
	@echo "  make sim         # run the Node logic simulation (no toolchain needed)"
	@echo "  make test        # cargo test the contract (needs Rust)"
	@echo "  make build       # stellar contract build (needs stellar-cli)"
	@echo "  make deploy      # deploy token + contract to testnet (scripts/deploy.sh)"
	@echo "  make e2e         # on-chain end-to-end demo (scripts/e2e.sh)"
	@echo "  make fe-install  # install frontend deps"
	@echo "  make fe-dev      # run the frontend dev server"
	@echo "  make fe-build    # production build of the frontend"

sim:
	node sim/huichain-sim.mjs

test:
	cd $(CONTRACT_DIR) && cargo test

build:
	cd $(CONTRACT_DIR) && stellar contract build

deploy:
	bash scripts/deploy.sh

e2e:
	bash scripts/e2e.sh

fe-install:
	cd $(FE_DIR) && npm install

fe-dev:
	cd $(FE_DIR) && npm run dev

fe-build:
	cd $(FE_DIR) && npm run build

# Everything that can run without the Stellar toolchain / network.
all-check: sim fe-build
	@echo "local checks passed"
