// Must be imported before @stellar/stellar-sdk. ES module siblings evaluate in
// source order, so importing this first guarantees Buffer exists on globalThis
// before the SDK's module graph is evaluated.
import { Buffer } from "buffer";

const g = globalThis as unknown as { Buffer?: typeof Buffer };
if (typeof g.Buffer === "undefined") {
  g.Buffer = Buffer;
}
