import { useCallback, useEffect, useState } from "react";
import { connect as fConnect, currentAddress } from "../lib/freighter";

export function useWallet() {
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    currentAddress().then((a) => {
      if (a) setAddress(a);
    });
  }, []);

  const connect = useCallback(async () => {
    setConnecting(true);
    setError(null);
    try {
      const a = await fConnect();
      setAddress(a);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setConnecting(false);
    }
  }, []);

  return { address, connect, connecting, error };
}
