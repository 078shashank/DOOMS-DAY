# Firestore Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants

1. **Public Catalog Integrity**: Only verified admins (`isAdmin()`) may create, update, or delete documents in `/titles/{titleId}`. Public clients may read only documents where `visibility == 'public'`.
2. **No Self-Assigned Admin Privileges**: Non-admin users cannot read other users' admin docs, cannot create `/admins/{uid}` records, and cannot forge unverified email claims (`request.auth.token.email_verified == true` is mandatory).
3. **Private User Ownership & Master Gate**: `/users/{userId}` and its subcollections (`progress`, `battle_plans`) are private to `userId` and admins. Every progress record must reference an existing `/titles/{titleId}` document and an existing parent `/users/{userId}` document.
4. **Immutable Audit Trail**: `/audit_logs/{logId}` documents are strictly append-only by verified admins (`actorUid == request.auth.uid`, `createdAt == request.time`) and can never be updated or deleted.
5. **Terminal State Locking**: `/replan_jobs/{jobId}` documents can only transition while `existing().status == 'running'`; once `completed` or `failed`, no further mutations are permitted.
6. **Strict Schema & Size Bounds**: Every string field has an explicit `.size()` limit, every array is bounded, every document ID is validated via `isValidId()`, and every `create`/`update` enforces strict key allowlists (`hasAll`/`hasOnly` and `affectedKeys().hasOnly`).

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Class | Target Path | Adversarial Payload / Condition | Expected Result |
|---|--------------|-------------|---------------------------------|-----------------|
| 1 | Shadow Field Injection | `/titles/iron-man` | Valid title + extra `"isFeaturedSuperAdmin": true` | `PERMISSION_DENIED` |
| 2 | Email Spoofing (Unverified) | `/titles/iron-man` | `email: "isaaq.2889@gmail.com"`, `email_verified: false` | `PERMISSION_DENIED` |
| 3 | Privilege Escalation | `/admins/attacker-uid` | Signed-in regular user writes `{ uid: "attacker-uid", role: "admin" }` | `PERMISSION_DENIED` |
| 4 | PII Cross-User Read | `/users/victim-uid` | Non-admin user `attacker-uid` reads `/users/victim-uid` | `PERMISSION_DENIED` |
| 5 | Identity Spoofing in Progress | `/users/u1/progress/iron-man` | User `u1` sets `userId: "victim-uid"` | `PERMISSION_DENIED` |
| 6 | Orphaned Progress Write | `/users/u1/progress/nonexistent-slug` | Progress referencing a title ID that does not exist in `/titles` | `PERMISSION_DENIED` |
| 7 | Path ID Poisoning | `/titles/` + 200-char ID or `bad$id` | Create/get with invalid ID characters or length > 128 | `PERMISSION_DENIED` |
| 8 | Client Timestamp Forgery | `/audit_logs/log1` | Admin passes backdated `createdAt` != `request.time` | `PERMISSION_DENIED` |
| 9 | Audit Log Tampering | `/audit_logs/log1` | Even an admin attempts `update` or `delete` on an audit log | `PERMISSION_DENIED` |
| 10 | Terminal State Reopen | `/replan_jobs/job1` | Admin attempts to mutate a `completed` replan job back to `running` | `PERMISSION_DENIED` |
| 11 | Value Poisoning (Oversized String) | `/titles/iron-man` | Admin updates `tagline` with 5000-character string (> 400 max) | `PERMISSION_DENIED` |
| 12 | Draft Catalog Leak via List | `/titles` | Unauthenticated client lists titles without filtering `visibility == 'public'` | `PERMISSION_DENIED` |
