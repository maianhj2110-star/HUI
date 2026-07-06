#![no_std]
//! HuiChain — on-chain ROSCA (Vietnamese "hui/ho") for Stellar Soroban.
//!
//! One deployed contract instance manages MANY hui chains, keyed by `hoi_id`.
//! The contract custodies every chain's funds; payout follows hard-coded rules,
//! so no organizer can ever run off with the pot ("giat hui" is impossible).
//!
//! Two modes, chosen at creation time via `is_auction`:
//!   * Phase 1 — rotating: winner each round follows a randomized `payout_order`.
//!   * Phase 2 — auction : members bid the interest they'll forgo; highest bid
//!                         wins `pot - bid`, and the bid is shared as yield.
//!
//! Verified against soroban-sdk 26.1.0 (crates.io, 2026-07).

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, token, Address, Env,
    String, Symbol, Vec,
};

// ---------------------------------------------------------------------------
// TTL / storage bump constants (~5s per ledger on Stellar)
// ---------------------------------------------------------------------------
const DAY_IN_LEDGERS: u32 = 17_280;
const BUMP_AMOUNT: u32 = 45 * DAY_IN_LEDGERS; // extend entries ~45 days
const LIFETIME_THRESHOLD: u32 = BUMP_AMOUNT - DAY_IN_LEDGERS;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

#[contracttype]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Status {
    Open = 0,
    Active = 1,
    Completed = 2,
}

/// All state for a single hui chain.
#[contracttype]
#[derive(Clone)]
pub struct HoiData {
    pub id: u32,
    pub name: String,
    pub organizer: Address,
    pub token: Address,
    pub contribution: i128,
    pub num_members: u32,
    pub joined_count: u32,
    pub current_round: u32, // 1-indexed, runs 1..=num_members
    pub status: Status,
    pub payout_order: Vec<Address>, // fixed when status -> Active (Phase 1)
    pub contributed_this_round: u32,
    pub pot: i128,
    // ---- Phase 2 (auction) ----
    pub is_auction: bool,
    pub round_closed: bool, // guards against double payout within a round
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Counter,                        // -> u32   (instance)
    AllHois,                        // -> Vec<u32> (instance)
    Hoi(u32),                       // -> HoiData (persistent)
    Members(u32),                   // -> Vec<Address> (persistent)
    HasWon(u32, Address),           // -> bool (persistent)
    Contributed(u32, u32, Address), // (hoi, round, member) -> bool (persistent)
    Bid(u32, u32, Address),         // (hoi, round, member) -> i128 (persistent)
}

#[contracterror]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Error {
    HoiNotFound = 1,
    NotOpen = 2,
    NotActive = 3,
    AlreadyMember = 4,
    NotMember = 5,
    AlreadyContributed = 6,
    RoundNotFunded = 7,
    AlreadyWon = 8,
    InvalidParams = 9,
    NotAuctionMode = 10,
    IsAuctionMode = 11,
    InvalidBid = 12,
    RoundAlreadyClosed = 13,
    NoEligibleWinner = 14,
}

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

#[contract]
pub struct HuiChain;

#[contractimpl]
impl HuiChain {
    // -------- Writes: lifecycle --------

    /// Create a new hui chain. The organizer has NO special privilege — to play
    /// they must `join_hoi` like anyone else. Returns the new `hoi_id`.
    pub fn create_hoi(
        env: Env,
        organizer: Address,
        token: Address,
        contribution: i128,
        num_members: u32,
        name: String,
        is_auction: bool,
    ) -> Result<u32, Error> {
        organizer.require_auth();
        if num_members < 2 || contribution <= 0 {
            return Err(Error::InvalidParams);
        }

        let mut counter: u32 = env
            .storage()
            .instance()
            .get(&DataKey::Counter)
            .unwrap_or(0);
        counter += 1;
        let id = counter;

        let hoi = HoiData {
            id,
            name,
            organizer: organizer.clone(),
            token,
            contribution,
            num_members,
            joined_count: 0,
            current_round: 1,
            status: Status::Open,
            payout_order: Vec::new(&env),
            contributed_this_round: 0,
            pot: 0,
            is_auction,
            round_closed: false,
        };

        env.storage().instance().set(&DataKey::Counter, &counter);
        let mut all: Vec<u32> = env
            .storage()
            .instance()
            .get(&DataKey::AllHois)
            .unwrap_or(Vec::new(&env));
        all.push_back(id);
        env.storage().instance().set(&DataKey::AllHois, &all);
        env.storage()
            .instance()
            .extend_ttl(LIFETIME_THRESHOLD, BUMP_AMOUNT);

        set_hoi(&env, id, &hoi);
        set_members(&env, id, &Vec::new(&env));

        env.events()
            .publish((symbol_short!("create"), id), organizer);
        Ok(id)
    }

    /// Join an Open hui. When the Nth member joins, the chain locks to Active
    /// and the payout order is randomized with the ledger PRNG.
    pub fn join_hoi(env: Env, hoi_id: u32, member: Address) -> Result<(), Error> {
        member.require_auth();
        let mut hoi = get_hoi_or_err(&env, hoi_id)?;
        if hoi.status != Status::Open {
            return Err(Error::NotOpen);
        }
        let mut members = get_members(&env, hoi_id);
        if contains_addr(&members, &member) {
            return Err(Error::AlreadyMember);
        }

        members.push_back(member.clone());
        hoi.joined_count += 1;

        if hoi.joined_count == hoi.num_members {
            hoi.status = Status::Active;
            hoi.payout_order = shuffle(&env, &members);
            env.events()
                .publish((symbol_short!("active"), hoi_id), hoi.payout_order.clone());
        }

        set_members(&env, hoi_id, &members);
        set_hoi(&env, hoi_id, &hoi);
        env.events().publish((symbol_short!("join"), hoi_id), member);
        Ok(())
    }

    /// Contribute this round's fixed amount `C`. Pulls tokens from the member's
    /// wallet into the contract (requires the member's authorization).
    pub fn contribute(env: Env, hoi_id: u32, member: Address) -> Result<(), Error> {
        member.require_auth();
        let mut hoi = get_hoi_or_err(&env, hoi_id)?;
        if hoi.status != Status::Active {
            return Err(Error::NotActive);
        }
        let members = get_members(&env, hoi_id);
        if !contains_addr(&members, &member) {
            return Err(Error::NotMember);
        }
        let ckey = DataKey::Contributed(hoi_id, hoi.current_round, member.clone());
        if env.storage().persistent().get(&ckey).unwrap_or(false) {
            return Err(Error::AlreadyContributed);
        }

        // Move funds member -> this contract.
        let client = token::TokenClient::new(&env, &hoi.token);
        client.transfer(
            &member,
            &env.current_contract_address(),
            &hoi.contribution,
        );

        env.storage().persistent().set(&ckey, &true);
        bump(&env, &ckey);
        hoi.contributed_this_round += 1;
        hoi.pot += hoi.contribution;
        set_hoi(&env, hoi_id, &hoi);

        env.events().publish(
            (symbol_short!("contrib"), hoi_id, hoi.current_round),
            member,
        );
        Ok(())
    }

    /// PHASE 1 — permissionless payout to the scheduled winner once everyone
    /// has funded the round. Logic is fixed, so anyone may trigger it.
    pub fn payout(env: Env, hoi_id: u32) -> Result<Address, Error> {
        let mut hoi = get_hoi_or_err(&env, hoi_id)?;
        if hoi.status != Status::Active {
            return Err(Error::NotActive);
        }
        if hoi.is_auction {
            return Err(Error::IsAuctionMode);
        }
        if hoi.contributed_this_round != hoi.num_members {
            return Err(Error::RoundNotFunded);
        }

        let winner = hoi
            .payout_order
            .get(hoi.current_round - 1)
            .ok_or(Error::NoEligibleWinner)?;

        let client = token::TokenClient::new(&env, &hoi.token);
        client.transfer(&env.current_contract_address(), &winner, &hoi.pot);

        mark_won(&env, hoi_id, &winner);
        env.events().publish(
            (symbol_short!("payout"), hoi_id, hoi.current_round),
            (winner.clone(), hoi.pot),
        );

        advance_round(&env, &mut hoi);
        set_hoi(&env, hoi_id, &hoi);
        Ok(winner)
    }

    // -------- Writes: Phase 2 (auction) --------

    /// Place / update a bid for the current round. Bid = interest you'll forgo.
    /// Only members who have NOT yet won may bid, and only after the round is
    /// fully funded. `amount` must be in [0, pot).
    pub fn place_bid(
        env: Env,
        hoi_id: u32,
        member: Address,
        amount: i128,
    ) -> Result<(), Error> {
        member.require_auth();
        let hoi = get_hoi_or_err(&env, hoi_id)?;
        if hoi.status != Status::Active {
            return Err(Error::NotActive);
        }
        if !hoi.is_auction {
            return Err(Error::NotAuctionMode);
        }
        let members = get_members(&env, hoi_id);
        if !contains_addr(&members, &member) {
            return Err(Error::NotMember);
        }
        if has_won(&env, hoi_id, &member) {
            return Err(Error::AlreadyWon);
        }
        if hoi.contributed_this_round != hoi.num_members {
            return Err(Error::RoundNotFunded);
        }
        if amount < 0 || amount >= hoi.pot {
            return Err(Error::InvalidBid);
        }

        let bkey = DataKey::Bid(hoi_id, hoi.current_round, member.clone());
        env.storage().persistent().set(&bkey, &amount);
        bump(&env, &bkey);
        env.events()
            .publish((symbol_short!("bid"), hoi_id, hoi.current_round), (member, amount));
        Ok(())
    }

    /// PHASE 2 — permissionless. Determines the highest bidder among members who
    /// have not yet won, pays them `pot - winning_bid`, and distributes the
    /// `winning_bid` equally to every OTHER member as yield (MVP method A).
    pub fn close_round(env: Env, hoi_id: u32) -> Result<Address, Error> {
        let mut hoi = get_hoi_or_err(&env, hoi_id)?;
        if hoi.status != Status::Active {
            return Err(Error::NotActive);
        }
        if !hoi.is_auction {
            return Err(Error::NotAuctionMode);
        }
        if hoi.round_closed {
            return Err(Error::RoundAlreadyClosed);
        }
        if hoi.contributed_this_round != hoi.num_members {
            return Err(Error::RoundNotFunded);
        }

        let members = get_members(&env, hoi_id);

        // Winner = eligible (not-yet-won) member with the highest bid.
        // Ties and all-zero bids resolve to the first eligible member.
        let mut winner: Option<Address> = None;
        let mut best_bid: i128 = -1;
        for m in members.iter() {
            if has_won(&env, hoi_id, &m) {
                continue;
            }
            let bid: i128 = env
                .storage()
                .persistent()
                .get(&DataKey::Bid(hoi_id, hoi.current_round, m.clone()))
                .unwrap_or(0);
            if bid > best_bid {
                best_bid = bid;
                winner = Some(m.clone());
            }
        }
        let winner = winner.ok_or(Error::NoEligibleWinner)?;
        let winning_bid = if best_bid < 0 { 0 } else { best_bid };

        let client = token::TokenClient::new(&env, &hoi.token);
        let payout_amt = hoi.pot - winning_bid;
        client.transfer(&env.current_contract_address(), &winner, &payout_amt);

        // Distribute the bid equally to every other member (method A).
        if winning_bid > 0 && hoi.num_members > 1 {
            let share = winning_bid / ((hoi.num_members - 1) as i128);
            if share > 0 {
                for m in members.iter() {
                    if m != winner {
                        client.transfer(&env.current_contract_address(), &m, &share);
                    }
                }
            }
            // Any integer-division dust stays in the contract (see README).
        }

        mark_won(&env, hoi_id, &winner);
        env.events().publish(
            (symbol_short!("close"), hoi_id, hoi.current_round),
            (winner.clone(), payout_amt, winning_bid),
        );

        advance_round(&env, &mut hoi);
        set_hoi(&env, hoi_id, &hoi);
        Ok(winner)
    }

    // -------- Reads (view functions) --------

    pub fn get_hoi(env: Env, hoi_id: u32) -> Result<HoiData, Error> {
        get_hoi_or_err(&env, hoi_id)
    }

    pub fn get_members(env: Env, hoi_id: u32) -> Vec<Address> {
        get_members(&env, hoi_id)
    }

    pub fn list_hoi_ids(env: Env) -> Vec<u32> {
        env.storage()
            .instance()
            .get(&DataKey::AllHois)
            .unwrap_or(Vec::new(&env))
    }

    pub fn has_won(env: Env, hoi_id: u32, member: Address) -> bool {
        has_won(&env, hoi_id, &member)
    }

    pub fn has_contributed(env: Env, hoi_id: u32, round: u32, member: Address) -> bool {
        env.storage()
            .persistent()
            .get(&DataKey::Contributed(hoi_id, round, member))
            .unwrap_or(false)
    }

    pub fn get_bid(env: Env, hoi_id: u32, round: u32, member: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::Bid(hoi_id, round, member))
            .unwrap_or(0)
    }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

fn set_hoi(env: &Env, id: u32, hoi: &HoiData) {
    let key = DataKey::Hoi(id);
    env.storage().persistent().set(&key, hoi);
    bump(env, &key);
}

fn get_hoi_or_err(env: &Env, id: u32) -> Result<HoiData, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Hoi(id))
        .ok_or(Error::HoiNotFound)
}

fn set_members(env: &Env, id: u32, members: &Vec<Address>) {
    let key = DataKey::Members(id);
    env.storage().persistent().set(&key, members);
    bump(env, &key);
}

fn get_members(env: &Env, id: u32) -> Vec<Address> {
    env.storage()
        .persistent()
        .get(&DataKey::Members(id))
        .unwrap_or(Vec::new(env))
}

fn has_won(env: &Env, id: u32, member: &Address) -> bool {
    env.storage()
        .persistent()
        .get(&DataKey::HasWon(id, member.clone()))
        .unwrap_or(false)
}

fn mark_won(env: &Env, id: u32, member: &Address) {
    let key = DataKey::HasWon(id, member.clone());
    env.storage().persistent().set(&key, &true);
    bump(env, &key);
}

/// Advance to the next round, or mark the chain Completed after the last round.
fn advance_round(env: &Env, hoi: &mut HoiData) {
    let _ = env; // reserved for future event hooks
    if hoi.current_round == hoi.num_members {
        hoi.status = Status::Completed;
        hoi.round_closed = true;
    } else {
        hoi.current_round += 1;
        hoi.contributed_this_round = 0;
        hoi.pot = 0;
        hoi.round_closed = false;
    }
}

fn bump<K>(env: &Env, key: &K)
where
    K: soroban_sdk::IntoVal<Env, soroban_sdk::Val>,
{
    env.storage()
        .persistent()
        .extend_ttl(key, LIFETIME_THRESHOLD, BUMP_AMOUNT);
}

fn contains_addr(members: &Vec<Address>, who: &Address) -> bool {
    for a in members.iter() {
        if a == *who {
            return true;
        }
    }
    false
}

/// In-place Fisher–Yates shuffle seeded by the ledger PRNG.
/// Good enough to remove organizer privilege for a demo; NOT cryptographically
/// secure (seed is ledger-derived). See README "Security notes".
fn shuffle(env: &Env, members: &Vec<Address>) -> Vec<Address> {
    let mut result = members.clone();
    let n = result.len();
    if n <= 1 {
        return result;
    }
    let prng = env.prng();
    let mut i = n - 1;
    while i > 0 {
        let j = prng.gen_range(0..=(i as u64)) as u32;
        let a = result.get_unchecked(i);
        let b = result.get_unchecked(j);
        result.set(i, b);
        result.set(j, a);
        i -= 1;
    }
    result
}

mod test;
