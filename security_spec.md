# Security Specification — Online Serial Number Licensing

## 1. Data Invariants
1. **Unique Secret Serial Key ID**: Every document in `/serial_keys/{serialId}` MUST have document ID and `code` strictly matching `^PRG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$` (18 chars).
2. **School Name & School ID Binding**:
   - Every newly created serial key MUST bind a non-empty `schoolName` (1..150 chars) and `schoolId` (1..30 chars, strictly matching `^[A-Za-z0-9\-]+$`).
   - Installer activation (`isOneTimeInstallerActivation`) requires the existing document to already contain non-empty `schoolName` and `schoolId`, and BOTH fields are strictly immutable during non-admin activation (`incoming().schoolName == existing().schoolName && incoming().schoolId == existing().schoolId`).
   - Note: `schoolName` and `schoolId` remain optional in `isValidSerialKey` only so admins can still revoke, reactivate, or delete legacy keys issued before school binding was introduced.
3. **One-Time Activation State Machine**:
   - Newly generated keys MUST start with `status: 'available'`, `activationCount: 0`, `usedMachine: ''`, and `createdBy == request.auth.uid`.
   - Unauthenticated installer activation (`isOneTimeInstallerActivation`) is permitted ONLY when `existing().status == 'available'` and MUST transition to `incoming().status == 'used'` while incrementing `activationCount` by `+1` and setting `usedAt = request.time`, `updatedAt = request.time`.
   - Once `status` is `'used'` or `'revoked'`, non-admin clients can NEVER mutate, reactivate, or reuse the key.
4. **Admin-Only Generation, Listing & Reactivation**:
   - Only the verified owner (`lino.interino3rd@gmail.com`, `email_verified == true`) or an entry in `/admins/{uid}` can `list`, `create`, `delete`, update school binding metadata, or `reactivate` (`'used' -> 'available'`) serial keys.
5. **No PII in License Collection**: `/serial_keys` stores zero emails, phone numbers, or personal names.
6. **Immutable Audit Fields**: `code`, `createdBy`, and `createdAt` can never be changed after creation; `createdAt`, `updatedAt`, and `usedAt` must equal server `request.time`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Collection Enumeration (`list`)**: Unauthenticated or non-admin user attempts `GET /serial_keys` list query -> `PERMISSION_DENIED`.
2. **Double Activation Replay**: Installer attempts to activate an already `'used'` serial key -> `PERMISSION_DENIED` (`existing().status != 'available'`).
3. **Self-Reactivation Spoof**: Non-admin attempts `PATCH /serial_keys/{id}` setting `status: 'available'` -> `PERMISSION_DENIED`.
4. **Revoked Key Bypass**: Installer attempts to activate a `'revoked'` key -> `PERMISSION_DENIED`.
5. **Unauthorized Key Minting**: Non-admin user attempts `create` on `/serial_keys/PRG-AAAA-BBBB-CCCC` -> `PERMISSION_DENIED`.
6. **Missing School Binding on Create**: Admin attempts `create` with empty or missing `schoolName` or `schoolId` -> `PERMISSION_DENIED`.
7. **School Binding Hijack on Activation**: Installer tries to overwrite `schoolName` or `schoolId` during activation -> `PERMISSION_DENIED` (not in `affectedKeys().hasOnly(...)` and immutable check fails).
8. **Legacy Unbound Key Activation Bypass**: Installer attempts to activate a key missing `schoolName` or `schoolId` -> `PERMISSION_DENIED`.
9. **Shadow Field Injection**: Payload adds `isFree: true` or `unlimited: true` -> `PERMISSION_DENIED` (`hasOnly` rejects unknown keys).
10. **ID Poisoning & Invalid School ID**: Document ID `../../admin` or `schoolId: "301982; DROP"` -> `PERMISSION_DENIED` (`isValidSerialId` / `matches('^[A-Za-z0-9\\-]+$')` rejects).
11. **Counter Tampering & Client Clock Forgery**: Installer sets `activationCount: 0` or forged past timestamp for `usedAt`/`updatedAt` -> `PERMISSION_DENIED`.
12. **Unverified Admin Email Spoof & Size Exhaustion**: `email_verified: false` admin attempt or `schoolName` > 150 chars / `usedMachine` > 80 chars -> `PERMISSION_DENIED`.
