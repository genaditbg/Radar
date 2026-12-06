# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **PII Isolation**: User emails live exclusively in `/users/{userId}` and are readable/writable only by `request.auth.uid == userId`. Collection listing on `/users` is denied.
2. **Invite-Only Family Lookup**: `/families/{familyId}` supports exact `get` only by verified authenticated users who possess the family ID (`familyId`), never `list` (prevents enumeration of family groups).
3. **Master Gate Membership**: Access to `/families/{familyId}/members/{memberId}` requires active membership verified via `exists(/databases/$(database)/documents/families/$(familyId)/members/$(request.auth.uid))`.
4. **Identity Integrity**: A user can only create or update their own `/members/{memberId}` document (`memberId == request.auth.uid && uid == request.auth.uid`).
5. **Privilege Escalation Prevention**: A member joining an existing family can only set `role == 'member'`. Only the atomic creator of `/families/{familyId}` (where `getAfter(.../families/$(familyId)).data.ownerId == request.auth.uid`) may create their member record with `role == 'owner'`.
6. **Temporal Integrity**: `createdAt` and `updatedAt` (and `lastSeenAt` when updated) must match `request.time`.

## 2. Adversarial Payloads
1. **Unauthenticated Read/Write**: Read `/families/FAM123/members` without auth -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Attempt write with `email_verified: false` -> `PERMISSION_DENIED`.
3. **PII Scraping**: Authenticated user A attempts `get` or `list` on `/users/userB` -> `PERMISSION_DENIED`.
4. **Family Enumeration**: Authenticated user attempts `list` on `/families` -> `PERMISSION_DENIED`.
5. **Cross-Family Spy**: Non-member user C attempts `list` or `get` on `/families/FAM123/members` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: Create `FamilyMember` with extra key `{ isAdmin: true }` -> `PERMISSION_DENIED`.
7. **Identity Spoofing**: User A attempts to update `/families/FAM123/members/userB` -> `PERMISSION_DENIED`.
8. **Role Escalation**: Joining user creates member doc with `role: "owner"` on an existing family -> `PERMISSION_DENIED`.
9. **Resource Poisoning**: Path ID or `displayName` exceeding maxLength (e.g., 2000 chars) -> `PERMISSION_DENIED`.
10. **Coordinate Poisoning**: `lat: 150` or `lng: -300` out of WGS84 bounds -> `PERMISSION_DENIED`.
