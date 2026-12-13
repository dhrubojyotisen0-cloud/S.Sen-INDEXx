# Vehicle Accounts Security Specification (Phase 0)

## 1. Data Invariants
1. **Verified Identity**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
2. **Master Gate Membership**: Every subcollection under `/fleets/{fleetId}` verifies parent workspace membership via `/fleets/{fleetId}/members/$(request.auth.uid)` or verified admin privilege (`dhrubojyoti.sen2003@gmail.com`).
3. **No Self-Privilege Escalation**: Operators joining `/fleets/{fleetId}/members/{uid}` can only create a doc for their own `uid` with `role == 'operator'`.
4. **Income Append-Only for Operators**: Non-admin members can only add previously unset `day|vehicle` entries to `/incomeMonths/{ym}`; editing or clearing existing cells is restricted to `isAdmin()`.
5. **Maintenance & Due Ledger Protection**: Non-admin members can log new maintenance entries or pending (`ok: false`) due entries, while editing/deleting maintenance or approving/deleting due entries is strictly restricted to `isAdmin()`.
6. **mParivahan Delete Protection**: Verified fleet members can upload/update scanned mParivahan vehicle records, while deleting a vehicle record is strictly restricted to `isAdmin()`.
7. **PII Isolation & Bounded Payloads**: No email/phone PII is stored in shared fleet or member documents. All strings, arrays, maps, and base64 thumbnails are strictly size-bounded.
8. **Strict Temporal & ID Integrity**: `createdAt`/`updatedAt` must match `request.time`, `createdAt`/`createdBy`/`fleetId` are immutable after creation, and all doc IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated read** of `/fleets/main/incomeMonths/2026-10` -> `PERMISSION_DENIED`.
2. **Unverified email write** (`email_verified: false`, spoofed admin email) creating `/fleets/main` -> `PERMISSION_DENIED`.
3. **Self-promotion** creating `/fleets/main/members/{uid}` with `role: 'admin'` -> `PERMISSION_DENIED`.
4. **Shadow ghost field** (`isVerified: true`) on `/fleets/main/maintenance/{id}` -> `PERMISSION_DENIED`.
5. **Income cell overwrite by non-admin** updating existing `"1|4532"` in `/fleets/main/incomeMonths/2026-10` -> `PERMISSION_DENIED`.
6. **Pre-approved due entry by non-admin** creating `/fleets/main/dueEntries/{id}` with `ok: true` -> `PERMISSION_DENIED`.
7. **Orphan subcollection write** creating `/fleets/nonexistent/maintenance/{id}` -> `PERMISSION_DENIED`.
8. **Cross-user author spoofing** creating `/fleets/main/dueEntries/{id}` with `createdBy: 'other-uid'` -> `PERMISSION_DENIED`.
9. **Client timestamp spoofing** creating `/fleets/main/maintenance/{id}` with past `createdAt` -> `PERMISSION_DENIED`.
10. **Non-admin mParivahan deletion** deleting `/fleets/main/vehicleDocs/WB16BG9234` -> `PERMISSION_DENIED`.
11. **Oversized base64 poisoning** (> 200KB `ph` or > 128 byte doc ID) -> `PERMISSION_DENIED`.
12. **Blanket list query without `fleetId` filter** on `/fleets/main/dueEntries` by non-member -> `PERMISSION_DENIED`.
