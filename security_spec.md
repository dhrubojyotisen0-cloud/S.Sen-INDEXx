# Aupna Auto Security Specification (3-Tier RBAC)

## 1. Data Invariants
1. **Verified Identity**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
2. **Master Gate Membership**: Every subcollection under `/fleets/{fleetId}` verifies parent workspace membership via `/fleets/{fleetId}/members/$(request.auth.uid)` or verified owner privilege (`dhrubojyoti.sen2003@gmail.com`).
3. **3-Tier Role-Based Access Control (RBAC)**:
   - **`viewer` (General — View Only)**: Read-only across Dashboard, Income, Revenue, Maintenance, Due List, and mParivahan. Cannot create, edit, or delete anywhere (including Quick Entry).
   - **`manager` (Manager)**: Read-only across ledgers, PLUS append-only new entries in `incomeMonths` (Quick Entry) and full read/create/update/delete access in `vehicleDocs` (mParivahan). Cannot add/edit/delete Maintenance, Due List, or existing Income cells.
   - **`owner` (Owner / Admin)**: Full control over all workspace config, ledgers, Maintenance, Due List, mParivahan, Admin Panel, and the `Users` access panel.
4. **No Self-Privilege Escalation**: New members joining `/fleets/{fleetId}/members/{uid}` default to `role == 'viewer'` (except primary owner `dhrubojyoti.sen2003@gmail.com` who bootstraps as `owner`). Users can update their own `displayName`, `email`, `lastActiveAt`, and `lastAction`, but can NEVER modify their own `role`.
5. **Admin-Only PII Listing**: Listing `/fleets/{fleetId}/members` (containing Gmail names, emails, and activity logs) is strictly restricted to `isAdmin()`; non-admin members can only read their own document.
6. **Maintenance & Due Ledger Admin Lock**: Creating, editing, approving, or deleting Maintenance and Due List records is strictly restricted to `isAdmin()`.
7. **mParivahan Manager & Owner Access**: Verified Managers and Owners (`isManagerOrAdmin`) can create, update, and delete `/fleets/{fleetId}/vehicleDocs/{plateKey}`; Viewers are strictly read-only.
8. **Strict Temporal & ID Integrity**: `createdAt`/`updatedAt`/`lastActiveAt` (when modified) must match `request.time`, `createdAt`/`createdBy`/`fleetId` are immutable after creation, and all doc IDs match `^[a-zA-Z0-9_\-]+$`.
9. **Immutable Member Activity Logs**: `/fleets/{fleetId}/members/{memberId}/activities/{activityId}` records every sign-in, sign-out, page visit, and Manager/Owner action (`entry`, `doc`, `visit`, `auth`, `admin`). Only the owning user can create entries for their own UID (`uid == request.auth.uid`, `createdAt == request.time`), only that user or `isAdmin()` can read/list them, and logs are append-only (`update`/`delete: false`).

## 2. Adversarial Payloads
1. **Unauthenticated read** of `/fleets/main/incomeMonths/2026-10` -> `PERMISSION_DENIED`.
2. **Unverified email write** (`email_verified: false`, spoofed admin email) creating `/fleets/main` -> `PERMISSION_DENIED`.
3. **Self-promotion** creating or updating `/fleets/main/members/{uid}` with `role: 'owner'` or `'manager'` -> `PERMISSION_DENIED`.
4. **Shadow ghost field** (`isVerified: true`) on `/fleets/main/maintenance/{id}` -> `PERMISSION_DENIED`.
5. **Viewer income write or Manager overwrite** updating existing `"1|4532"` in `/fleets/main/incomeMonths/2026-10` -> `PERMISSION_DENIED`.
6. **Non-admin due entry create/approve** on `/fleets/main/dueEntries/{id}` -> `PERMISSION_DENIED`.
7. **Orphan subcollection write** creating `/fleets/nonexistent/maintenance/{id}` -> `PERMISSION_DENIED`.
8. **Non-admin member listing** of `/fleets/main/members` -> `PERMISSION_DENIED`.
9. **Client timestamp spoofing** creating `/fleets/main/maintenance/{id}` with past `createdAt` -> `PERMISSION_DENIED`.
10. **Viewer deletion/write of mParivahan vehicle document** `/fleets/main/vehicleDocs/WB16BG9234` -> `PERMISSION_DENIED`.
11. **Oversized base64 poisoning** (> 200KB `ph` or > 128 byte doc ID) -> `PERMISSION_DENIED`.
12. **Blanket list query without `fleetId` filter** on `/fleets/main/dueEntries` by non-member -> `PERMISSION_DENIED`.
13. **Cross-user activity log tampering** updating or deleting `/fleets/main/members/{uid}/activities/{id}` -> `PERMISSION_DENIED`.

