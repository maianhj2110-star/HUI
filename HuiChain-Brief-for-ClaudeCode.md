# HụiChain — Build Brief cho Claude Code

> **Pitch 1 câu:** Chơi hụi/họ truyền thống lên smart contract Stellar — tiền nằm trong contract, chủ hụi không cầm được, payout tự động minh bạch, xóa nỗi sợ "giật hụi".

---

## 0. Bối cảnh (đọc để hiểu vì sao build cái này)

- Thi **APAC Stellar Hackathon** (Rise In), mảng **DeFi & Liquidity**.
- Tiêu chí: phải là **app tài chính chạy thật, dùng được**, không nhận prototype cho có.
- Điểm cộng: **tài sản/anchor địa phương**, tính **bản địa APAC**, **composability**.
- HụiChain số hóa **ROSCA** (Rotating Savings and Credit Association) — ở VN gọi là **hụi/họ/biêu/phường**. Đây là sản phẩm tài chính dân gian cực phổ biến ở APAC nhưng chưa ai làm chuẩn on-chain → vừa bản địa vừa mới.

### Hụi là gì (cho ai chưa biết)
Một nhóm N người, mỗi kỳ mỗi người góp một số tiền cố định C vào "nồi" (pot). Mỗi kỳ có **một người được "hốt"** trọn nồi (N×C). Xoay vòng tới khi ai cũng hốt đúng 1 lần thì tất toán. Truyền thống có **chủ hụi** đứng ra thu tiền → rủi ro lớn nhất là chủ hụi **ôm tiền bỏ trốn ("giật hụi")**. HụiChain thay chủ hụi bằng smart contract.

---

## 1. Nguyên tắc thiết kế MVP — LÀM THEO PHASES

Làm tuần tự. **Phase 1 phải xong và deploy được trước khi động vào Phase 2.**

### Phase 1 — Hụi luân phiên (BẮT BUỘC — đây là MVP tối thiểu để nộp)
- Tạo hụi → mọi người join → đủ N thì chạy.
- Mỗi kỳ: tất cả nạp C → người **đến lượt** (theo thứ tự đã chốt khi đủ member) hốt trọn pot → sang kỳ sau.
- Sau N kỳ, mọi người hốt 1 lần → `Completed`.
- **Không lãi, không đấu giá.** Mục tiêu: chứng minh dòng tiền vào–ra contract chuẩn, minh bạch, tự động.

### Phase 2 — Hụi đấu giá (điểm nhấn khác biệt — làm nếu Phase 1 đã chắc)
- Mỗi kỳ, những người **chưa hốt** đặt **bid** = số lãi họ chịu bỏ để được hốt kỳ này.
- Bid cao nhất thắng → nhận `pot − bid`.
- Phần `bid` chia đều cho các thành viên còn lại = **lãi cho người hốt sau** (đúng cơ chế "hụi chết hưởng lãi").
- Đây là cái tạo yield tự nhiên và làm story pitch nổi bật.

### Phase 3 — Nếu dư giờ (nice-to-have)
- Cọc chống bùng (deposit) + đánh dấu `default` khi member không nạp đúng hạn.
- Ràng buộc thời gian tối thiểu mỗi kỳ (round không được chốt trước X giây).
- UI polish + lịch sử giao dịch on-chain đẹp.

> **Triết lý:** thà có sản phẩm Phase 1 chạy mượt để demo còn hơn Phase 2 làm dở dang. Demo Day > code đẹp.

---

## 2. Tech Stack (chốt)

**Smart contract**
- Soroban smart contract, viết bằng **Rust** (`soroban-sdk`).
- Token: dùng **Stellar Asset Contract (SAC)** — cho MVP deploy 1 test token (hoặc dùng USDC testnet). Contract tương tác token qua `token::Client`.
- Deploy lên **Stellar Testnet**, fund account bằng Friendbot.

**Frontend**
- **React + Vite + TypeScript** (+ TanStack Query cho data fetching/caching).
- `@stellar/stellar-sdk` để build/gửi transaction + gọi contract qua Soroban RPC.
- `@stellar/freighter-api` để connect ví + ký transaction.
- Styling gọn gàng (Tailwind ok), ưu tiên UX rõ ràng hơn là đẹp.

> ⚠️ **NOTE cho Claude Code — verify trước khi code:** Toolchain Stellar đổi tên/API khá thường xuyên. TRƯỚC KHI implement, kiểm tra docs mới nhất tại **developers.stellar.org** và crate docs cho các điểm sau:
> - CLI: `soroban-cli` đã đổi thành **`stellar-cli`** (`cargo install --locked stellar-cli`); các lệnh dạng `stellar contract build|deploy|invoke`.
> - `soroban-sdk` version hiện tại + storage API (`env.storage().persistent()/instance()/temporary()`), `env.prng()`, `Address::require_auth()`.
> - JS: pattern gọi contract qua `rpc.Server`, `contract.Client` / `assembleTransaction` trong `@stellar/stellar-sdk` bản mới.
> - Freighter API method names (`isConnected`, `requestAccess`, `signTransaction`, `getAddress/getPublicKey`).
> Đừng tin cú pháp cũ trong đầu — verify rồi mới viết.

---

## 3. Kiến trúc tổng thể

```
┌────────────────────────────┐        ┌──────────────────────────────┐
│   Frontend (React/Vite)    │        │  Soroban Contract (Rust)     │
│                            │  RPC   │  1 instance quản NHIỀU hụi   │
│  - Freighter connect/sign  │ <────> │  qua map hoi_id → HoiData    │
│  - TanStack Query          │        │                              │
│  - Screens (mục 6)         │        │  Token client (SAC) để move  │
└────────────────────────────┘        │  tiền vào/ra contract        │
                                       └──────────────────────────────┘
                                                     │
                                                     ▼
                                        Stellar Testnet + Friendbot
```

- **1 contract instance quản nhiều dây hụi** (không deploy lại mỗi dây) — lưu theo `hoi_id`.
- Tiền của mọi dây hụi do contract giữ; payout theo luật cứng trong code.

---

## 4. Contract Spec

### 4.1 State machine 1 dây hụi
```
Open  ──(đủ N member join)──►  Active  ──(hết N kỳ)──►  Completed
```

### 4.2 Data model

```rust
// Trạng thái
enum Status { Open, Active, Completed }

// Dữ liệu 1 dây hụi
struct HoiData {
    id: u32,
    name: String,
    organizer: Address,
    token: Address,           // SAC address của token dùng để góp
    contribution: i128,       // C — số góp mỗi kỳ (đơn vị stroops của token)
    num_members: u32,         // N
    joined_count: u32,
    current_round: u32,       // 1-indexed; chạy từ 1..=N
    status: Status,
    payout_order: Vec<Address>,   // chốt khi status → Active (Phase 1)
    contributed_this_round: u32,  // đếm số người đã nạp cho current_round
    pot: i128,                    // tiền đang giữ cho current_round
}

// Storage keys (persistent storage)
enum DataKey {
    Counter,                        // -> u32, id tự tăng
    AllHois,                        // -> Vec<u32>, để FE liệt kê
    Hoi(u32),                       // -> HoiData
    Members(u32),                   // -> Vec<Address>
    HasWon(u32, Address),           // -> bool (member đã hốt chưa)
    Contributed(u32, u32, Address), // (hoi_id, round, member) -> bool
    // Phase 2:
    Bid(u32, u32, Address),         // (hoi_id, round, member) -> i128
}
```

> Storage: dùng `persistent` cho HoiData/Members (dữ liệu lâu dài). Nhớ **bump TTL** khi cần để entry không hết hạn trong lúc demo.

### 4.3 Functions — Phase 1

```rust
// Tạo dây hụi mới. organizer KHÔNG auto-join (organizer cũng chỉ là 1 người chơi,
// muốn chơi thì gọi join_hoi như member thường → giữ tính "minh bạch, không đặc quyền").
fn create_hoi(env, organizer: Address, token: Address, contribution: i128,
              num_members: u32, name: String) -> u32
//  - organizer.require_auth()
//  - validate: num_members >= 2, contribution > 0
//  - id = Counter++; push id vào AllHois
//  - lưu HoiData { status: Open, joined_count: 0, current_round: 1, pot: 0, ... }
//  - return id

fn join_hoi(env, hoi_id: u32, member: Address)
//  - member.require_auth()
//  - require status == Open; require member CHƯA có trong Members(hoi_id)
//  - push member vào Members; joined_count += 1
//  - NẾU joined_count == num_members:
//        status = Active
//        payout_order = shuffle(Members) bằng env.prng()   // random ai hốt trước
//        (đơn giản hơn: giữ nguyên thứ tự join nếu prng gây rắc rối — chọn 1)

fn contribute(env, hoi_id: u32, member: Address)
//  - member.require_auth()
//  - require status == Active; require member ∈ Members
//  - require CHƯA Contributed(hoi_id, current_round, member)
//  - token::Client(token).transfer(&member, &contract_address, &contribution)  // kéo tiền vào contract
//  - set Contributed = true; contributed_this_round += 1; pot += contribution

fn payout(env, hoi_id: u32)
//  - PERMISSIONLESS (ai gọi cũng được — logic cố định, minh bạch). FE hiện nút khi đủ điều kiện.
//  - require status == Active; require contributed_this_round == num_members
//  - winner = payout_order[current_round - 1]
//  - token::Client(token).transfer(&contract_address, &winner, &pot)
//  - set HasWon(winner) = true
//  - NẾU current_round == num_members: status = Completed
//    NGƯỢC LẠI: current_round += 1; contributed_this_round = 0; pot = 0

// --- View functions (read-only) ---
fn get_hoi(env, hoi_id: u32) -> HoiData
fn get_members(env, hoi_id: u32) -> Vec<Address>
fn list_hoi_ids(env) -> Vec<u32>                       // trả AllHois
fn has_won(env, hoi_id: u32, member: Address) -> bool
fn has_contributed(env, hoi_id: u32, round: u32, member: Address) -> bool
```

> **Gợi ý UX:** có thể gộp auto-`payout` vào lần `contribute` cuối cùng của kỳ (khi `contributed_this_round == num_members`) để demo chỉ cần 1 bước. Nhưng tách riêng thì dễ debug + minh bạch hơn. Claude Code tự chọn, ưu tiên tách riêng cho Phase 1.

### 4.4 Functions — Phase 2 (đấu giá)

Thay đổi flow: sau khi đủ người nạp kỳ, KHÔNG payout theo `payout_order` nữa mà mở đấu giá.

```rust
fn place_bid(env, hoi_id: u32, member: Address, amount: i128)
//  - member.require_auth()
//  - require status == Active; member ∈ Members; NOT HasWon(member)
//  - require contributed_this_round == num_members (chỉ bid sau khi kỳ đã đủ tiền)
//  - amount hợp lệ (>=0, < pot); lưu Bid(hoi_id, current_round, member) = amount (ghi đè nếu bid lại)

fn close_round(env, hoi_id: u32)
//  - xác định winner = member có Bid cao nhất kỳ này
//  - payout = pot - winning_bid
//  - transfer(contract -> winner, payout)
//  - chia winning_bid cho các thành viên còn lại:
//        cách A (đơn giản, MVP): chia đều cho TẤT CẢ member khác winner → transfer từng người
//        cách B (đúng luật hụi hơn): chỉ chia cho những người CHƯA won ("hụi chết" hưởng lãi)
//     → chọn A cho MVP, ghi rõ trong README là đơn giản hóa
//  - set HasWon(winner) = true; nếu hết kỳ → Completed; else sang kỳ mới, reset
```

> N nhỏ (demo 3–5 người) nên chia lãi bằng nhiều transfer là chấp nhận được. Nếu lo cost/limit, có thể credit vào balance nội bộ (`Claimable(hoi_id, member) -> i128`) rồi cho `claim()`. Chỉ làm nếu cần.

---

## 5. Token cho MVP

- Deploy 1 **test token** riêng (SAC) để mọi account demo có sẵn balance mint tự do → demo mượt, không phụ thuộc USDC testnet.
- HOẶC dùng USDC testnet nếu muốn "thật" hơn cho pitch. Ưu tiên test token tự mint cho tiện dev, note trong README rằng production sẽ dùng USDC/anchor thật.
- Frontend cần nút "mint test token" (dev-only) để cấp tiền cho account test.

---

## 6. Frontend Spec (screens)

1. **Header / Wallet** — nút Connect Freighter, hiện address rút gọn + balance token. Nút mint test token (dev).
2. **Trang chủ — danh sách hụi** — gọi `list_hoi_ids` → render card mỗi dây: tên, N, C, số người đã join, status (Open/Active/Completed). Nút "Tạo hụi".
3. **Tạo hụi** — form: tên, số thành viên N, mức góp C, chọn token → gọi `create_hoi`.
4. **Chi tiết hụi** — phần quan trọng nhất:
   - Thông tin: N, C, kỳ hiện tại `current_round/N`, status.
   - Danh sách thành viên + ai đã nạp kỳ này (✅/⏳), ai đã hốt (👑).
   - Nút **Nạp kỳ này** (`contribute`) — disable nếu đã nạp.
   - Nút **Chốt kỳ & phát hụi** (`payout`) — chỉ enable khi đủ người nạp; hiện ai sắp hốt.
   - (Phase 2) ô nhập **Bid** + nút đặt bid + nút `close_round`.
   - Lịch sử: ai hốt kỳ nào, pot bao nhiêu (đọc từ event/state).
5. **(Nếu Open)** nút **Tham gia** (`join_hoi`).

> Dùng TanStack Query để poll state contract sau mỗi tx (invalidate query sau khi ký thành công). Hiện rõ trạng thái loading/confirm tx.

---

## 7. Setup Commands (verify version trước)

```bash
# --- Contract ---
cargo install --locked stellar-cli            # verify: tên crate + version mới nhất
rustup target add wasm32-unknown-unknown       # hoặc wasm32v1-none tùy version mới
stellar contract init huichain-contract        # scaffold
# ... viết contract ...
stellar contract build
stellar keys generate --global alice --network testnet   # tạo + fund account (friendbot)
stellar contract deploy --wasm target/.../huichain.wasm --network testnet --source alice
# -> lưu lại CONTRACT_ID cho frontend

# --- Frontend ---
npm create vite@latest huichain-fe -- --template react-ts
cd huichain-fe
npm i @stellar/stellar-sdk @stellar/freighter-api @tanstack/react-query
# cấu hình: RPC testnet, network passphrase, CONTRACT_ID, TOKEN_ID
```

> Cân nhắc dùng `stellar contract bindings typescript` để generate TS client từ contract → gọi hàm type-safe từ FE, đỡ viết tay. Verify lệnh này còn đúng không.

---

## 8. Definition of Done — Phase 1 (mốc để coi là "xong MVP")

- [ ] Contract deploy được lên Testnet, có CONTRACT_ID.
- [ ] Connect Freighter, hiện balance token.
- [ ] Tạo được 1 dây hụi (ví dụ N=3, C=100).
- [ ] 3 account khác nhau join đủ → status tự chuyển Active, chốt payout_order.
- [ ] Mỗi kỳ: cả 3 nạp C → nút payout enable → bấm → **tiền về đúng ví người đến lượt**.
- [ ] Chạy hết 3 kỳ → mỗi người hốt đúng 1 lần → status Completed.
- [ ] Không ai (kể cả organizer) rút được tiền ngoài luật.
- [ ] Demo được end-to-end với 3 account trong ~3 phút.

---

## 9. Cạm bẫy & lưu ý

- **Authorization:** `contribute` cần `member.require_auth()` để token kéo từ ví member vào contract hợp lệ. `payout`/`close_round` transfer từ contract → contract tự authorize (current contract address). Test kỹ phần auth vì đây hay sai.
- **i128 & đơn vị token:** dùng stroops (7 decimals với asset Stellar chuẩn). Thống nhất đơn vị giữa FE và contract, tránh lệch số 0.
- **TTL/storage bump:** entry persistent có thể hết hạn — bump TTL để dữ liệu sống suốt demo.
- **prng shuffle:** `env.prng()` seed từ ledger, đủ cho demo nhưng KHÔNG bảo mật cho production (ghi rõ trong README). Nếu prng gây phức tạp, Phase 1 cứ dùng thứ tự join.
- **Không over-engineer:** bỏ qua default/penalty/thời gian ở Phase 1. Việc "chỉ payout khi đủ người nạp" đã tự enforce mọi người phải góp.
- **Story để pitch (viết vào README + demo script):** nhấn mạnh (1) xóa rủi ro giật hụi — chủ hụi không cầm tiền; (2) minh bạch tuyệt đối on-chain; (3) sản phẩm tài chính bản địa APAC lên Web3; (4) Phase 2 tạo lãi tự nhiên đúng cơ chế hụi thật.

---

## 10. Thứ tự thực thi đề xuất cho Claude Code

1. Verify toolchain/docs (mục 2 + 7).
2. Scaffold contract → implement Phase 1 functions → viết test (unit test Soroban) cho create/join/contribute/payout.
3. Deploy testnet + generate TS bindings.
4. Scaffold FE → wallet connect → các screen mục 6 → nối contract → chạy end-to-end đạt Definition of Done.
5. **Chốt Phase 1, commit, đảm bảo demo được.**
6. Nếu còn thời gian → Phase 2 (bidding) → Phase 3.
7. Viết README (story pitch + hướng dẫn chạy + demo script 3 account).
