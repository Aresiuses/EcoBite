# EcoBite USM 🌱🍱 (`v1.0`)
**Mobile Food Surplus Redistribution & Greenhouse Gas Emission Tracking for Universiti Sains Malaysia (USM)**  
**Course:** CAT304 – Group Innovation Project and Study for Sustainability (Semester I, 2026/2027)  
**Group:** Group 37 | **Supervisor:** Assoc. Prof. Dr. Cheah Yu-N

---

## 📌 Project Overview
EcoBite connects USM cafeteria vendors and event organizers with verified `@student.usm.my` students to redistribute end-of-day surplus meals at deep discounts or for free. Beyond surplus rescue, the platform enforces food safety gates, tracks avoided $\text{CO}_2\text{e}$ emissions, rewards Bring-Your-Own-Container (BYOC) habits, and analyzes overproduction trends to help stalls optimize batch preparation.

---

## 🛠️ Tech Stack
* **Frontend:** React Native (Expo SDK + TypeScript)
* **Backend & Database:** Supabase (PostgreSQL, Auth, Realtime, Atomic RPCs)
* **Push Notifications:** Firebase Cloud Messaging (FCM)
* **Maps / Geolocation:** Google Maps API / Expo Location

---

## 🚀 Local Setup Guide (For Group Members)

### 1. Clone & Install Dependencies
```bash
   git clone [https://github.com/Aresiuses/EcoBite.git](https://github.com/Aresiuses/EcoBite.git)
   cd EcoBite
   npm install
   ```

### 2. Configure environment variables:
Create a `.env` file in the root folder (copy `.env.example`) and paste the shared project keys
```
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```
### 3. Run the app:
Download the Expo Go app on your phone then run this command in your IDE/terminal:
```bash
npx expo start
```
if you get error connecting to the build use `npx expo start --tunnel` instead

your feature branch before coding:
```bash
git checkout -b feature/your-module-name
```
---

## 📁 Project Folder Structure
Work strictly inside your assigned folder under `src/modules/` to prevent merge conflict

```text
EcoBite/
├── src/
│   ├── lib/
│   │   └── supabase.ts                  # Shared Supabase client (DO NOT EDIT)
│   ├── types/
│   │   └── database.ts                  # Shared TypeScript interfaces
│   └── modules/
│       ├── auth/                        # Shared Login / Sign-Up (@student.usm.my)
│       ├── student/                     # Module 1: Student/Client Module
│       ├── vendor/                      # Module 2: Vendor Module 
│       ├── sustainability/              # Module 3: Sustainability & Rewards Module
│       └── food-safety/                 # Module 4: Food Safety & QA Module
└── App.tsx
```
---

## 🎨 Shared UI & Navigation Guidelines (`App.tsx`)

`App.tsx` now includes a polished top header bar and an elevated, divided bottom navigation bar using `@expo/vector-icons` (`Ionicons`). When integrating your Student, Sustainability, or Food Safety screens:

1. **Icons (`@expo/vector-icons`):** Use `Ionicons` directly (already bundled with Expo—no extra `npm install` needed).
2. **Safe Area & Android Insets:** `App.tsx` automatically handles Android status bar padding (`StatusBar.currentHeight`) and lifts the bottom navigation bar (`paddingBottom: 18`) above gesture navigation bars. Do **not** add duplicate outer `SafeAreaView` top padding inside your module screens.
3. **Bottom Tab Labels:** Keep bottom tab labels to **1 short word** (e.g., `Feed`, `Pass`, `Impact`, `Profile`) with `numberOfLines={1}` so icons and pill highlights stay aligned without wrapping on smaller phone screens.
4. **Role-Based Routing (Next Integration Step):** `App.tsx` currently displays the 5 Vendor tabs (`Drop`, `Stock`, `Scan QR`, `Stats`, `Stall`). Once Module 1 & Module 3 screens are pushed, we will fetch `profiles.role` on login in `App.tsx` to render Student tabs for `role === 'student'` and Vendor tabs for `role === 'vendor'`.

---

## 📊 Development Progress & Task Breakdown
### ✅ Completed Foundation (On `main`)
* [x] Expo TypeScript project initialized & connected to shared Supabase PostgreSQL database
* [x] Core relational schema deployed (`profiles`, `vendors`, `menu_presets`, `listings`, `reservations`)
* [x] Row-Level Security (RLS) policies & automatic `handle_new_user` profile trigger configured
* [x] Atomic SQL RPC functions deployed (`reserve_surplus_food` & `verify_qr_claim`)
* [x] Shared Login & Sign-Up screen (`AuthScreen.tsx`) with `@student.usm.my` validation and Desasiswa selection
* [x] Polished `App.tsx` navigation shell with branded header, pill-highlighted bottom tabs, dividers, and Android safe-area spacing

---

### 📋 Module Deliverables

#### Module 1: Student / Client Module (`src/modules/student/`) — *Arunpillai*
* [x] **Profile & Dietary Preferences (`UC-S02`):** Allow students to configure Halal, Vegetarian, Allergies, and preferred campus hubs.
* [x] **Surplus Feed & Filters (`UC-S04`):** Fetch `active` listings from `listings` table (with Supabase Realtime updates) and filter by price (free/discounted), dietary tags, and hub.
* [x] **Atomic Reservation & QR Pass (`UC-S05`):** Call `supabase.rpc('reserve_surplus_food', ...)` and render the returned `qr_token` using `react-native-qrcode-svg`.
* [x] **Claim History & Feedback (`UC-S09`):** Display past `claimed` reservations and allow rating the pickup experience.

#### Module 2: Vendor Module (`src/modules/vendor/`) — *Muhammad Adel Rahman*
* [x] **Stall Profile & Menu Presets (`UC-V01`):** Stall onboarding, campus hub selection, operating hours dropdowns, Halal toggle, and quick menu presets.
* [x] **Quick Drop Surplus Listing (`UC-V02`):** 1-tap preset auto-fill, portion stepper, free/discounted pricing, expiry window, allergen tagging, and mandatory safety checklist gate.
* [x] **Active Inventory Management (`UC-V03`):** Real-time dashboard to adjust remaining walk-in stock or close listings early.
* [x] **Camera QR Claim Verification (`UC-V04`):** Scan student QR codes via `expo-camera`, confirm BYOC (Bring Your Own Container), and call `supabase.rpc('verify_qr_claim', ...)`.
* [x] **Overproduction & Waste Analytics (`UC-V05`):** Weekly unsold portion charts and batch-reduction recommendations.

#### Module 3: Sustainability Module (`src/modules/sustainability/`) — *Herris Raj*
* [x] **Personal Impact Dashboard (`UC-SU02`):** Display student's `total_co2_saved_kg`, `eco_points`, meals rescued, and real-world $\text{CO}_2\text{e}$ equivalents.
* [x] **Points Ledger & Redemption Store (`UC-SU03` – `UC-SU06`):** Allow students to browse and redeem points for cafeteria vouchers or reusable containers.
* [x] **Desasiswa Impact Leaderboard (`UC-SU07`):** Aggregate `total_co2_saved_kg` grouped by `desasiswa` (normalized per resident; no individual student rankings).
* [x] **Vendor Reward Offers (`UC-SU08`):** Interface for vendors/admins to manage reward items and stock.

#### Module 4: Food Safety & Quality Assurance Module (`src/modules/food-safety/`) — *Matteus Betha*
* [x] **Mandatory Safe-Handling Checklist (`UC-FS02`):** Pre-publish safety modal gate integrated into Vendor Quick Drop.
* [x] **Time-to-Discard Auto-Expiry (`UC-FS01`):** Automatically filter out or mark listings `expired` once `expires_at` passes.
* [x] **Allergen Cross-Referencing (`UC-FS03`):** Compare `listings.allergens` against `profiles.allergies` and warn/block unsafe reservations.
* [x] **Quality Incident Reporting (`UC-FS04`):** Post-claim spoiled food report form that flags listings and sets `vendors.is_suspended = true` upon repeated reports.

---

## 📝 Supervisor Showcase Feedback & Roadmap (`v1.1+`)

*Items gathered from the supervisor showcase to be discussed and scoped in our next group meetup:*

* [x] **Convenient Repeated Food Listing (Templates):** Streamline recurring surplus drops so vendors can reuse saved dish/batch templates even faster than manual entry. *Done in v1.1: Saved Templates in Quick Drop remember portions, price, pickup window and allergens; "⚡ Drop again" goes straight to the safety checklist. Run `supabase/migrations/vendor_templates.sql`.*
* [x] **QR-Based Points Redemption:** Define and implement the end-to-end points redemption flow at the counter (e.g., generating a redeemable voucher QR code that vendors scan to verify). *Done in v1.1: students get a voucher QR after redeeming (and in History); vendors scan it in the Scan tab, and it can be used once. Run `supabase/migrations/reward_voucher_qr.sql`.*
* [x] **Graduated Demerit Point System for Upheld Complaints:** Instead of immediately suspending a stall after upheld quality reports, introduce a demerit point threshold before triggering suspension. *Done in v1.1: upheld reports add 1–3 points by severity, warning at 3, suspension at 6, points expire after 90 days, admins can reinstate. Run `supabase/migrations/food_safety_demerits.sql`.*
* [x] **Higher Visibility for Desasiswa Ranking:** Surface a Desasiswa leaderboard teaser/widget directly on the student front page (Feed) to encourage friendly competition and engagement. *Done in v1.1: Desasiswa Race card at the top of the Feed opens Impact → Ranks.*
* [ ] **"Wow" Features Brainstorming:** Explore high-impact differentiators to elevate the final submission and demo.

---

## 🗄️ Shared Database RPCs (Already Live in Supabase)

Teammates do **not** need to write manual multi-table updates for reservations or QR claims—call these atomic functions directly:

1. **Reserve Food (Module 1):**
   ```typescript
   const { data, error } = await supabase.rpc('reserve_surplus_food', {
     p_listing_id: listingId,
     p_student_id: userId,
     p_portions: 1,
   });
   ```

2. **Verify QR & Award $\text{CO}_2\text{e}$ / Eco-Points (Module 2 & 3):**
   ```typescript
   const { data, error } = await supabase.rpc('verify_qr_claim', {
     p_qr_token: scannedToken,
     p_vendor_id: vendorId,
     p_byoc_verified: broughtOwnContainer,
   });
   ```

---

## 👥 Group 37 Members
* **Muhammad Adel Rahman Bin Mohammad** (23303798) 
* **Arunpillai A/L Raghavan** (23305499)
* **Heriss Raj A/L Ravi** (23304758)
* **Matteus Betha Anak Maoh** (23304067)
