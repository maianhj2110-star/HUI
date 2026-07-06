default: build

# Build optimized wasm. stellar-cli auto-selects the correct wasm target.
build:
	stellar contract build

# Run the full unit-test suite (native, no network needed).
test:
	cargo test

fmt:
	cargo fmt --all

clean:
	cargo clean
	rm -rf ../../target

.PHONY: default build test fmt clean
