#!/usr/bin/env node
/**
 * HuiChain logic simulation (runnable, no Stellar toolchain required).
 *
 * This is a faithful JavaScript port of the Soroban contract's state machine
 * (contracts/huichain/src/lib.rs). Its purpose is to prove the money-flow
 * algorithm end-to-end in an environment where the Rust/wasm toolchain and the
 * Stellar testnet are not reachable. The authoritative implementation is the
 * Rust contract + its `cargo test` suite; this mirror executes the identical
 * rules and asserts funds land in the correct wallet every round.
 *
 * Run:  node sim/huichain-sim.mjs
 */

// ----------------------------- mock token ledger ---------------------------
class Token {
  constructor() { this.bal = new Map(); }
  mint(a, amt) { this.bal.set(a, (this.bal.get(a) || 0n) + BigInt(amt)); }
  balance(a) { return this.bal.get(a) || 0n; }
  transfer(from, to, amt) {
    amt = BigInt(amt);
    const fb = this.balance(from);
    if (fb < amt) throw new Error(`insufficient balance: ${from} has ${fb}, needs ${amt}`);
    this.bal.set(from, fb - amt);
    this.bal.set(to, this.balance(to) + amt);
  }
}

const CONTRACT = "CONTRACT"; // stand-in for env.current_contract_address()

// ----------------------------- contract port -------------------------------
class HuiChain {
  constructor(token, { rng } = {}) {
    this.token = token;
    this.counter = 0;
    this.hois = new Map();          // id -> HoiData
    this.members = new Map();       // id -> [address]
    this.hasWon = new Map();        // `${id}:${m}` -> bool
    this.contributed = new Map();   // `${id}:${r}:${m}` -> bool
    this.bids = new Map();          // `${id}:${r}:${m}` -> bigint
    this.events = [];
    // deterministic PRNG for reproducible tests; defaults to Math.random
    this.rng = rng || Math.random;
  }

  #emit(name, data) { this.events.push({ name, data }); }

  createHoi(organizer, token, contribution, numMembers, name, isAuction) {
    contribution = BigInt(contribution);
    if (numMembers < 2 || contribution <= 0n) throw new Error("InvalidParams");
    const id = ++this.counter;
    this.hois.set(id, {
      id, name, organizer, token, contribution, numMembers,
      joinedCount: 0, currentRound: 1, status: "Open",
      payoutOrder: [], contributedThisRound: 0, pot: 0n,
      isAuction: !!isAuction, roundClosed: false,
    });
    this.members.set(id, []);
    this.#emit("create", { id, organizer });
    return id;
  }

  #shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  joinHoi(id, member) {
    const h = this.#get(id);
    if (h.status !== "Open") throw new Error("NotOpen");
    const mem = this.members.get(id);
    if (mem.includes(member)) throw new Error("AlreadyMember");
    mem.push(member);
    h.joinedCount++;
    if (h.joinedCount === h.numMembers) {
      h.status = "Active";
      h.payoutOrder = this.#shuffle(mem);
      this.#emit("active", { id, order: h.payoutOrder.slice() });
    }
    this.#emit("join", { id, member });
  }

  contribute(id, member) {
    const h = this.#get(id);
    if (h.status !== "Active") throw new Error("NotActive");
    if (!this.members.get(id).includes(member)) throw new Error("NotMember");
    const ck = `${id}:${h.currentRound}:${member}`;
    if (this.contributed.get(ck)) throw new Error("AlreadyContributed");
    this.token.transfer(member, CONTRACT, h.contribution);
    this.contributed.set(ck, true);
    h.contributedThisRound++;
    h.pot += h.contribution;
    this.#emit("contrib", { id, round: h.currentRound, member });
  }

  payout(id) {
    const h = this.#get(id);
    if (h.status !== "Active") throw new Error("NotActive");
    if (h.isAuction) throw new Error("IsAuctionMode");
    if (h.contributedThisRound !== h.numMembers) throw new Error("RoundNotFunded");
    const winner = h.payoutOrder[h.currentRound - 1];
    this.token.transfer(CONTRACT, winner, h.pot);
    this.hasWon.set(`${id}:${winner}`, true);
    this.#emit("payout", { id, round: h.currentRound, winner, pot: h.pot });
    this.#advance(h);
    return winner;
  }

  placeBid(id, member, amount) {
    amount = BigInt(amount);
    const h = this.#get(id);
    if (h.status !== "Active") throw new Error("NotActive");
    if (!h.isAuction) throw new Error("NotAuctionMode");
    if (!this.members.get(id).includes(member)) throw new Error("NotMember");
    if (this.hasWon.get(`${id}:${member}`)) throw new Error("AlreadyWon");
    if (h.contributedThisRound !== h.numMembers) throw new Error("RoundNotFunded");
    if (amount < 0n || amount >= h.pot) throw new Error("InvalidBid");
    this.bids.set(`${id}:${h.currentRound}:${member}`, amount);
    this.#emit("bid", { id, round: h.currentRound, member, amount });
  }

  closeRound(id) {
    const h = this.#get(id);
    if (h.status !== "Active") throw new Error("NotActive");
    if (!h.isAuction) throw new Error("NotAuctionMode");
    if (h.roundClosed) throw new Error("RoundAlreadyClosed");
    if (h.contributedThisRound !== h.numMembers) throw new Error("RoundNotFunded");

    let winner = null, best = -1n;
    for (const m of this.members.get(id)) {
      if (this.hasWon.get(`${id}:${m}`)) continue;
      const bid = this.bids.get(`${id}:${h.currentRound}:${m}`) ?? 0n;
      if (bid > best) { best = bid; winner = m; }
    }
    if (winner === null) throw new Error("NoEligibleWinner");
    const winningBid = best < 0n ? 0n : best;

    const payoutAmt = h.pot - winningBid;
    this.token.transfer(CONTRACT, winner, payoutAmt);

    if (winningBid > 0n && h.numMembers > 1) {
      const share = winningBid / BigInt(h.numMembers - 1);
      if (share > 0n) {
        for (const m of this.members.get(id)) {
          if (m !== winner) this.token.transfer(CONTRACT, m, share);
        }
      }
    }
    this.hasWon.set(`${id}:${winner}`, true);
    this.#emit("close", { id, round: h.currentRound, winner, payoutAmt, winningBid });
    this.#advance(h);
    return winner;
  }

  #advance(h) {
    if (h.currentRound === h.numMembers) { h.status = "Completed"; h.roundClosed = true; }
    else { h.currentRound++; h.contributedThisRound = 0; h.pot = 0n; h.roundClosed = false; }
  }

  // views
  #get(id) { const h = this.hois.get(id); if (!h) throw new Error("HoiNotFound"); return h; }
  getHoi(id) { return this.#get(id); }
  listHoiIds() { return [...this.hois.keys()]; }
  wonBy(id, m) { return !!this.hasWon.get(`${id}:${m}`); }
}

// ----------------------------- tiny test harness ---------------------------
let passed = 0, failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; }
  else { failed++; console.error(`  ✗ FAIL: ${msg}`); }
}
function eq(a, b, msg) { assert(a === b, `${msg} (got ${a}, want ${b})`); }
function section(t) { console.log(`\n── ${t} ──`); }

// seeded RNG so runs are reproducible
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================ Scenario 1: Phase 1 ==========================
function phase1() {
  section("Phase 1 — rotating hui, N=3, C=100");
  const tok = new Token();
  const app = new HuiChain(tok, { rng: mulberry32(42) });
  const [alice, bob, carol] = ["alice", "bob", "carol"];
  const members = [alice, bob, carol];
  const START = 1000;
  members.forEach(m => tok.mint(m, START));

  const id = app.createHoi(alice, "TOKEN", 100, 3, "Team Lunch Hui", false);
  eq(id, 1, "first hoi id is 1");
  eq(app.getHoi(id).status, "Open", "starts Open");

  app.joinHoi(id, alice);
  app.joinHoi(id, bob);
  eq(app.getHoi(id).status, "Open", "still Open with 2/3");
  app.joinHoi(id, carol);
  eq(app.getHoi(id).status, "Active", "Active at 3/3");
  eq(app.getHoi(id).payoutOrder.length, 3, "payout order fixed with 3");

  // each address appears exactly once in the order
  const order = app.getHoi(id).payoutOrder;
  members.forEach(m => eq(order.filter(x => x === m).length, 1, `${m} appears once in order`));
  console.log(`  payout order: ${order.join(" -> ")}`);

  for (let round = 1; round <= 3; round++) {
    const expected = app.getHoi(id).payoutOrder[round - 1];
    members.forEach(m => app.contribute(id, m));
    // capture AFTER contributions so we verify the winner receives the full pot
    const beforePayout = tok.balance(expected);
    eq(app.getHoi(id).pot, 300n, `round ${round} pot = 300`);
    eq(tok.balance(CONTRACT), 300n, `round ${round} contract holds 300`);
    const w = app.payout(id);
    eq(w, expected, `round ${round} winner = scheduled ${expected}`);
    eq(tok.balance(expected), beforePayout + 300n, `round ${round} ${expected} received full pot 300`);
    eq(tok.balance(CONTRACT), 0n, `round ${round} contract drained to 0`);
    console.log(`  round ${round}: ${w} hoted 300 (net +200 after own contribution) ✅`);
  }

  eq(app.getHoi(id).status, "Completed", "Completed after 3 rounds");
  members.forEach(m => assert(app.wonBy(id, m), `${m} won exactly once`));
  members.forEach(m => eq(tok.balance(m), BigInt(START), `${m} net zero (paid 300, got 300)`));
  eq(tok.balance(CONTRACT), 0n, "contract fully settled");
}

// ============================ Scenario 2: Phase 2 ==========================
function phase2() {
  section("Phase 2 — auction hui, N=3, C=100");
  const tok = new Token();
  const app = new HuiChain(tok, { rng: mulberry32(7) });
  const [a, b, c] = ["a", "b", "c"];
  const members = [a, b, c];
  members.forEach(m => tok.mint(m, 1000));
  const id = app.createHoi(a, "TOKEN", 100, 3, "Bidding Hui", true);
  members.forEach(m => app.joinHoi(id, m));
  eq(app.getHoi(id).status, "Active", "auction Active at 3/3");

  // Round 1: a bids 30 (highest), b bids 10, c none
  members.forEach(m => app.contribute(id, m));
  eq(app.getHoi(id).pot, 300n, "R1 pot 300");
  app.placeBid(id, a, 30);
  app.placeBid(id, b, 10);
  let ba = tok.balance(a), bb = tok.balance(b), bc = tok.balance(c);
  eq(app.closeRound(id), a, "R1 winner = a (highest bid)");
  eq(tok.balance(a), ba + 270n, "R1 a gets pot-bid = 270");
  eq(tok.balance(b), bb + 15n, "R1 b gets interest 15");
  eq(tok.balance(c), bc + 15n, "R1 c gets interest 15");
  eq(tok.balance(CONTRACT), 0n, "R1 contract settled");
  console.log("  R1: a won 270, interest 15 to b & c ✅");

  // a already won -> cannot bid
  try { app.contribute(id, a); app.contribute(id, b); app.contribute(id, c);
        app.placeBid(id, a, 5); assert(false, "won member cannot bid"); }
  catch (e) { eq(e.message, "AlreadyWon", "won member blocked from bidding"); }

  // Round 2: b bids 20, c none
  app.placeBid(id, b, 20);
  ba = tok.balance(a); bb = tok.balance(b); bc = tok.balance(c);
  eq(app.closeRound(id), b, "R2 winner = b");
  eq(tok.balance(b), bb + 280n, "R2 b gets 280");
  eq(tok.balance(a), ba + 10n, "R2 a gets interest 10");
  eq(tok.balance(c), bc + 10n, "R2 c gets interest 10");
  console.log("  R2: b won 280, interest 10 to a & c ✅");

  // Round 3: only c eligible, bids 0 -> full pot
  members.forEach(m => app.contribute(id, m));
  bc = tok.balance(c);
  eq(app.closeRound(id), c, "R3 winner = c (last eligible)");
  eq(tok.balance(c), bc + 300n, "R3 c gets full pot 300");
  eq(app.getHoi(id).status, "Completed", "auction Completed");
  members.forEach(m => assert(app.wonBy(id, m), `${m} won once`));
  eq(tok.balance(CONTRACT), 0n, "contract settled to 0");
  console.log("  R3: c won 300 ✅");
}

// ============================ Scenario 3: guards ===========================
function guards() {
  section("Guard rails — invalid actions rejected");
  const tok = new Token();
  const app = new HuiChain(tok, { rng: mulberry32(1) });
  ["a", "b"].forEach(m => tok.mint(m, 1000));
  const throws = (fn, err, msg) => {
    try { fn(); assert(false, `${msg} (did not throw)`); }
    catch (e) { eq(e.message, err, msg); }
  };
  throws(() => app.createHoi("a", "T", 100, 1, "x", false), "InvalidParams", "N<2 rejected");
  throws(() => app.createHoi("a", "T", 0, 3, "x", false), "InvalidParams", "C<=0 rejected");
  const id = app.createHoi("a", "T", 100, 2, "x", false);
  app.joinHoi(id, "a");
  throws(() => app.joinHoi(id, "a"), "AlreadyMember", "double join rejected");
  throws(() => app.payout(id), "NotActive", "payout before Active rejected");
  app.joinHoi(id, "b");
  throws(() => app.joinHoi(id, "c"), "NotOpen", "join after Active rejected");
  throws(() => app.contribute(id, "stranger"), "NotMember", "non-member contribute rejected");
  throws(() => app.payout(id), "RoundNotFunded", "payout before funded rejected");
  app.contribute(id, "a");
  throws(() => app.contribute(id, "a"), "AlreadyContributed", "double contribute rejected");
  const auc = app.createHoi("a", "T", 100, 2, "auc", true);
  app.joinHoi(auc, "a"); app.joinHoi(auc, "b");
  app.contribute(auc, "a"); app.contribute(auc, "b");
  throws(() => app.payout(auc), "IsAuctionMode", "phase1 payout on auction rejected");
  throws(() => app.placeBid(auc, "a", 200), "InvalidBid", "bid >= pot rejected");
}

// =============================== run =======================================
console.log("HuiChain logic simulation — mirrors contracts/huichain/src/lib.rs");
phase1();
phase2();
guards();
console.log(`\n${"=".repeat(48)}`);
console.log(`RESULT: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
console.log("ALL ASSERTIONS PASSED ✅  money reaches the correct wallet every round.");
