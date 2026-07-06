#![cfg(test)]
//! Unit tests for HuiChain. Run with `cargo test` (from contracts/huichain).

extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events},
    token, Address, Env, String,
};

// ---- helpers ---------------------------------------------------------------

fn setup() -> (Env, HuiChainClient<'static>) {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(HuiChain, ());
    let client = HuiChainClient::new(&env, &contract_id);
    (env, client)
}

/// Deploy a mintable test token (Stellar Asset Contract) and return
/// (token_address, admin_client). admin_client can mint.
fn make_token<'a>(
    env: &Env,
    admin: &Address,
) -> (Address, token::StellarAssetClient<'a>, token::TokenClient<'a>) {
    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let addr = sac.address();
    let admin_client = token::StellarAssetClient::new(env, &addr);
    let token_client = token::TokenClient::new(env, &addr);
    (addr, admin_client, token_client)
}

fn contract_balance(token: &token::TokenClient, contract_id: &Address) -> i128 {
    token.balance(contract_id)
}

// ---- Phase 1: full rotating flow N=3 --------------------------------------

#[test]
fn phase1_full_rotation_three_members() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, mint, tok) = make_token(&env, &admin);

    let alice = Address::generate(&env);
    let bob = Address::generate(&env);
    let carol = Address::generate(&env);
    let members = [alice.clone(), bob.clone(), carol.clone()];

    let c: i128 = 100;
    let n: u32 = 3;
    for m in &members {
        mint.mint(m, &1_000);
    }

    // create + join
    let id = client.create_hoi(
        &alice,
        &token,
        &c,
        &n,
        &String::from_str(&env, "Team Lunch Hui"),
        &false,
    );
    assert_eq!(id, 1);
    assert_eq!(client.get_hoi(&id).status, Status::Open);

    client.join_hoi(&id, &alice);
    client.join_hoi(&id, &bob);
    assert_eq!(client.get_hoi(&id).status, Status::Open);
    client.join_hoi(&id, &carol);

    // Nth join -> Active, payout order fixed with all 3 members.
    let hoi = client.get_hoi(&id);
    assert_eq!(hoi.status, Status::Active);
    assert_eq!(hoi.payout_order.len(), 3);
    assert_eq!(hoi.current_round, 1);

    // Track who has to still win; each address must appear exactly once.
    let order = hoi.payout_order.clone();
    for m in &members {
        assert!(order.iter().any(|a| &a == m), "member missing from order");
    }

    let contract_id = client.address.clone();

    // Run all 3 rounds.
    for round in 1..=n {
        let expected_winner = client.get_hoi(&id).payout_order.get(round - 1).unwrap();
        let before = tok.balance(&expected_winner);

        // everyone contributes C
        for m in &members {
            assert!(!client.has_contributed(&id, &round, m));
            client.contribute(&id, m);
            assert!(client.has_contributed(&id, &round, m));
        }
        let hoi = client.get_hoi(&id);
        assert_eq!(hoi.contributed_this_round, n);
        assert_eq!(hoi.pot, c * (n as i128));
        assert_eq!(contract_balance(&tok, &contract_id), c * (n as i128));

        // payout to the scheduled winner
        let winner = client.payout(&id);
        assert_eq!(winner, expected_winner);
        assert_eq!(tok.balance(&expected_winner), before + c * (n as i128));
        assert!(client.has_won(&id, &winner));
        // contract fully drained each round
        assert_eq!(contract_balance(&tok, &contract_id), 0);
    }

    // After 3 rounds: Completed, everyone won exactly once, all net zero.
    assert_eq!(client.get_hoi(&id).status, Status::Completed);
    for m in &members {
        assert!(client.has_won(&id, m));
        assert_eq!(tok.balance(m), 1_000); // paid 3*100, received 300 once
    }
    assert_eq!(contract_balance(&tok, &contract_id), 0);
}

// ---- Phase 1: guard rails --------------------------------------------------

#[test]
fn create_validates_params() {
    let (env, client) = setup();
    let alice = Address::generate(&env);
    let admin = Address::generate(&env);
    let (token, _, _) = make_token(&env, &admin);

    // num_members < 2
    let r = client.try_create_hoi(
        &alice,
        &token,
        &100,
        &1,
        &String::from_str(&env, "bad"),
        &false,
    );
    assert_eq!(r, Err(Ok(Error::InvalidParams)));

    // contribution <= 0
    let r = client.try_create_hoi(
        &alice,
        &token,
        &0,
        &3,
        &String::from_str(&env, "bad"),
        &false,
    );
    assert_eq!(r, Err(Ok(Error::InvalidParams)));
}

#[test]
fn cannot_join_twice_or_when_active() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, mint, _) = make_token(&env, &admin);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    for m in [&a, &b] {
        mint.mint(m, &1_000);
    }
    let id = client.create_hoi(&a, &token, &100, &2, &String::from_str(&env, "x"), &false);

    client.join_hoi(&id, &a);
    // double join
    assert_eq!(
        client.try_join_hoi(&id, &a),
        Err(Ok(Error::AlreadyMember))
    );
    client.join_hoi(&id, &b); // now Active
    assert_eq!(client.get_hoi(&id).status, Status::Active);
    // joining an Active hui fails
    let c = Address::generate(&env);
    assert_eq!(client.try_join_hoi(&id, &c), Err(Ok(Error::NotOpen)));
}

#[test]
fn cannot_contribute_twice_or_payout_early() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, mint, _) = make_token(&env, &admin);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    for m in [&a, &b] {
        mint.mint(m, &1_000);
    }
    let id = client.create_hoi(&a, &token, &100, &2, &String::from_str(&env, "x"), &false);
    client.join_hoi(&id, &a);
    client.join_hoi(&id, &b);

    // payout before anyone funded
    assert_eq!(client.try_payout(&id), Err(Ok(Error::RoundNotFunded)));

    client.contribute(&id, &a);
    // double contribute
    assert_eq!(
        client.try_contribute(&id, &a),
        Err(Ok(Error::AlreadyContributed))
    );
    // still not everyone -> payout blocked
    assert_eq!(client.try_payout(&id), Err(Ok(Error::RoundNotFunded)));

    client.contribute(&id, &b);
    client.payout(&id); // ok now
}

#[test]
fn non_member_cannot_contribute() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, mint, _) = make_token(&env, &admin);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    let stranger = Address::generate(&env);
    for m in [&a, &b, &stranger] {
        mint.mint(m, &1_000);
    }
    let id = client.create_hoi(&a, &token, &100, &2, &String::from_str(&env, "x"), &false);
    client.join_hoi(&id, &a);
    client.join_hoi(&id, &b);
    assert_eq!(
        client.try_contribute(&id, &stranger),
        Err(Ok(Error::NotMember))
    );
}

#[test]
fn list_ids_and_multi_hoi_isolation() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, _, _) = make_token(&env, &admin);
    let a = Address::generate(&env);
    let id1 = client.create_hoi(&a, &token, &100, &3, &String::from_str(&env, "one"), &false);
    let id2 = client.create_hoi(&a, &token, &50, &2, &String::from_str(&env, "two"), &true);
    assert_eq!(id1, 1);
    assert_eq!(id2, 2);
    let ids = client.list_hoi_ids();
    assert_eq!(ids.len(), 2);
    assert_eq!(client.get_hoi(&id1).is_auction, false);
    assert_eq!(client.get_hoi(&id2).is_auction, true);
    assert_eq!(client.get_hoi(&id2).contribution, 50);
}

#[test]
fn payout_rejects_on_auction_hoi() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, mint, _) = make_token(&env, &admin);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    for m in [&a, &b] {
        mint.mint(m, &1_000);
    }
    let id = client.create_hoi(&a, &token, &100, &2, &String::from_str(&env, "auc"), &true);
    client.join_hoi(&id, &a);
    client.join_hoi(&id, &b);
    client.contribute(&id, &a);
    client.contribute(&id, &b);
    // Phase-1 payout must refuse an auction hui.
    assert_eq!(client.try_payout(&id), Err(Ok(Error::IsAuctionMode)));
}

// ---- Phase 2: auction flow N=3 --------------------------------------------

#[test]
fn phase2_auction_three_members() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, mint, tok) = make_token(&env, &admin);

    let a = Address::generate(&env);
    let b = Address::generate(&env);
    let c = Address::generate(&env);
    let members = [a.clone(), b.clone(), c.clone()];
    for m in &members {
        mint.mint(m, &1_000);
    }
    let contract_id = client.address.clone();

    let contribution: i128 = 100;
    let id = client.create_hoi(
        &a,
        &token,
        &contribution,
        &3,
        &String::from_str(&env, "Bidding Hui"),
        &true,
    );
    client.join_hoi(&id, &a);
    client.join_hoi(&id, &b);
    client.join_hoi(&id, &c);
    assert_eq!(client.get_hoi(&id).status, Status::Active);

    // ---- Round 1: everyone funds, a bids highest (30) ----
    for m in &members {
        client.contribute(&id, m);
    }
    assert_eq!(client.get_hoi(&id).pot, 300);
    client.place_bid(&id, &a, &30);
    client.place_bid(&id, &b, &10);
    // c does not bid -> defaults to 0
    let bal_a = tok.balance(&a);
    let bal_b = tok.balance(&b);
    let bal_c = tok.balance(&c);
    let w1 = client.close_round(&id);
    assert_eq!(w1, a);
    // a receives pot - bid = 270; b & c each get 30/2 = 15
    assert_eq!(tok.balance(&a), bal_a + 270);
    assert_eq!(tok.balance(&b), bal_b + 15);
    assert_eq!(tok.balance(&c), bal_c + 15);
    assert!(client.has_won(&id, &a));
    assert_eq!(contract_balance(&tok, &contract_id), 0);
    assert_eq!(client.get_hoi(&id).current_round, 2);

    // ---- Round 2: a already won (still contributes); b bids 20, c bids 0 ----
    for m in &members {
        client.contribute(&id, m);
    }
    // a already won -> cannot bid
    assert_eq!(
        client.try_place_bid(&id, &a, &5),
        Err(Ok(Error::AlreadyWon))
    );
    client.place_bid(&id, &b, &20);
    let bal_a = tok.balance(&a);
    let bal_b = tok.balance(&b);
    let bal_c = tok.balance(&c);
    let w2 = client.close_round(&id);
    assert_eq!(w2, b);
    // b gets 280; a & c share 20/2 = 10 each
    assert_eq!(tok.balance(&b), bal_b + 280);
    assert_eq!(tok.balance(&a), bal_a + 10);
    assert_eq!(tok.balance(&c), bal_c + 10);
    assert_eq!(contract_balance(&tok, &contract_id), 0);

    // ---- Round 3: only c eligible, bids 0 -> gets full pot ----
    for m in &members {
        client.contribute(&id, m);
    }
    let bal_c = tok.balance(&c);
    let w3 = client.close_round(&id);
    assert_eq!(w3, c);
    assert_eq!(tok.balance(&c), bal_c + 300);
    assert_eq!(client.get_hoi(&id).status, Status::Completed);
    for m in &members {
        assert!(client.has_won(&id, m));
    }
    assert_eq!(contract_balance(&tok, &contract_id), 0);
}

#[test]
fn bid_must_be_below_pot_and_after_funding() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, mint, _) = make_token(&env, &admin);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    for m in [&a, &b] {
        mint.mint(m, &1_000);
    }
    let id = client.create_hoi(&a, &token, &100, &2, &String::from_str(&env, "auc"), &true);
    client.join_hoi(&id, &a);
    client.join_hoi(&id, &b);
    // bidding before full funding fails
    client.contribute(&id, &a);
    assert_eq!(
        client.try_place_bid(&id, &a, &10),
        Err(Ok(Error::RoundNotFunded))
    );
    client.contribute(&id, &b); // pot = 200
    // bid >= pot fails
    assert_eq!(
        client.try_place_bid(&id, &a, &200),
        Err(Ok(Error::InvalidBid))
    );
    client.place_bid(&id, &a, &199); // ok
}

#[test]
fn events_are_emitted() {
    let (env, client) = setup();
    let admin = Address::generate(&env);
    let (token, mint, _) = make_token(&env, &admin);
    let a = Address::generate(&env);
    let b = Address::generate(&env);
    for m in [&a, &b] {
        mint.mint(m, &1_000);
    }
    let id = client.create_hoi(&a, &token, &100, &2, &String::from_str(&env, "ev"), &false);
    client.join_hoi(&id, &a);
    client.join_hoi(&id, &b);
    client.contribute(&id, &a);
    client.contribute(&id, &b);
    client.payout(&id);
    // At least the create/join/active/contrib/payout events exist.
    assert!(env.events().all().len() >= 5);
}
