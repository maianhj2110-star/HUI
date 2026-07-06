// Network + deployment configuration.
// After deploying (scripts/deploy.sh), fill CONTRACT_ID / TOKEN_ID here or via
// a .env file (VITE_CONTRACT_ID, VITE_TOKEN_ID). See .env.example.

export const NETWORK = {
  rpcUrl:
    (import.meta.env.VITE_SOROBAN_RPC_URL as string) ||
    "https://soroban-testnet.stellar.org",
  passphrase:
    (import.meta.env.VITE_NETWORK_PASSPHRASE as string) ||
    "Test SDF Network ; September 2015",
  horizonUrl: "https://horizon-testnet.stellar.org",
};

// Filled in after deployment. Empty string => app shows a "not configured" banner.
export const CONTRACT_ID = (import.meta.env.VITE_CONTRACT_ID as string) || "";
export const TOKEN_ID = (import.meta.env.VITE_TOKEN_ID as string) || "";

// Stellar assets use 7 decimals (stroops). Keep FE and contract in sync.
export const TOKEN_DECIMALS = 7;
export const TOKEN_SYMBOL = "HUIT";

export const EXPLORER = "https://stellar.expert/explorer/testnet";

export const isConfigured = () => CONTRACT_ID.length > 0 && TOKEN_ID.length > 0;
