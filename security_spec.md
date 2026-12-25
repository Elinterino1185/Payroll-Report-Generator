# Security Specification — Online Serial Number Licensing

## 1. Data Invariants
1. **Unique Secret Serial Key ID**: Every document in `/serial_keys/{serialId}` MUST have document ID and `code` strictly matching `^PRG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$` (18 chars).
2. **One-Time Activation State Machine**:
   - Newly generated keys MUST start with `status: 'available'`, `activationCount: 0`, `usedMachine: ''`, and `createdBy == request.auth.uid`.
   - Unauthenticated installer activation (`isOneTimeInstallerActivation`) is permitted ONLY when `existing().status == 'available'` and MUST transition to `incoming().status == 'used'` while incrementing `activationCount` by `+1` and setting `usedAt = request.time`, `updatedAt = request.time`.
   - Once `status` is `'used'` or `'revoked'`, non-admin clients can NEVER mutate, reactivate, or reuse the key.
3. **Admin-Only Generation, Listing & Reactivation**:
   - Only the verified owner (`lino.interino3rd@gmail.com`, `email_verified == true`) or an entry in `/admins/{uid}` can `list`, `create`, `delete`, or `reactivate` (`'used' -> 'available'`) serial keys.
4. **No PII in License Collection**: `/serial_keys` stores zero emails, phone numbers, or personal names.
5. **Immutable Audit Fields**: `code`, `createdBy`, and `createdAt` can never be changed after creation; `createdAt`, `updatedAt`, and `usedAt` must equal server `request.time`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Collection Enumeration (`list`)**: Unauthenticated or non-admin user attempts `GET /serial_keys` list query -> `PERMISSION_DENIED`.
2. **Double Activation Replay**: Installer attempts to activate an already `'used'` serial key -> `PERMISSION_DENIED` (`existing().status != 'available'`).
3. **Self-Reactivation Spoof**: Non-admin attempts `PATCH /serial_keys/{id}` setting `status: 'available'` -> `PERMISSION_DENIED`.
4. **Revoked Key Bypass**: Installer attempts to activate a `'revoked'` key -> `PERMISSION_DENIED`.
5. **Unauthorized Key Minting**: Non-admin user attempts `create` on `/serial_keys/PRG-AAAA-BBBB-CCCC` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: Payload adds `isFree: true` or `unlimited: true` -> `PERMISSION_DENIED` (`hasOnly` rejects unknown keys).
7. **ID Poisoning**: Document ID `../../admin` or 1.5KB string -> `PERMISSION_DENIED` (`isValidSerialId` rejects).
8. **Counter Tampering**: Installer sets `activationCount: 0` during activation -> `PERMISSION_DENIED` (`activationCount == existing().activationCount + 1`).
9. **Client Clock Forgery**: Payload passes forged past/future timestamp for `usedAt` or `updatedAt` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Field Overwrite**: Update tries to alter `createdBy` or `createdAt` or `note` during activation -> `PERMISSION_DENIED`.
11. **Unverified Admin Email Spoof**: Signed-in account with `email_verified: false` tries to list/create keys -> `PERMISSION_DENIED`.
12. **PII / Size Exhaustion**: Client sends `usedMachine` > 80 chars or `note` > 120 chars -> `PERMISSION_DENIED`.
