# GH LEAGUES Security Specification

## 1. Data Invariants
1. **Strict Role Separation**: Users can only create their own `profiles/{uid}` with `role == 'player'`. No client may self-assign `role == 'admin'` or modify `role` on update.
2. **Admin Privilege Boundary**: Admin access is verified exclusively via `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` or the verified bootstrapped admin email (`harshmamju768@gmail.com` with `email_verified == true`).
3. **Room Credential Isolation**: Free Fire custom Room IDs and Passwords live in `matchRoomDetails/{matchId}`, completely separated from public `matches/{matchId}`. Only admins or UIDs present in `participantUids` when `published == true` can read room details.
4. **Private Financial Records**: `payments/{paymentId}` and `notifications/{notificationId}` are readable only by their owner (`payerUid` / `recipientUid`) or admins.
5. **Official Scoring Authority**: Only admins may create, modify, publish, or delete `matchResults`, `tournaments`, `matches`, `prizes`, `announcements`, `settings`, and `auditLogs`.
6. **Immutable Audit Trail**: `auditLogs` can only be created and read by admins; updates and deletes are permanently denied.
7. **ID & Size Hardening**: Every single-document operation validates `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) and every string/list field enforces strict length limits.

## 2. Adversarial Test Scenarios (Dirty Dozen)
1. **Self-assigned Admin**: Player attempts `create` on `/profiles/{uid}` with `role: "admin"` -> `PERMISSION_DENIED`.
2. **Privilege Escalation Update**: Player attempts `update` on `/profiles/{uid}` modifying `role` from `"player"` to `"admin"` -> `PERMISSION_DENIED`.
3. **Spoofed Unverified Email**: Request with `email: "harshmamju768@gmail.com"` and `email_verified: false` accesses `/auditLogs` -> `PERMISSION_DENIED`.
4. **Admin Allowlist Injection**: Player attempts `create` on `/admins/{uid}` -> `PERMISSION_DENIED`.
5. **Unauthorized Room Sneak**: Non-participating player calls `get` on `/matchRoomDetails/{matchId}` -> `PERMISSION_DENIED`.
6. **Unpublished Room Peek**: Participating player calls `get` on `/matchRoomDetails/{matchId}` while `published == false` -> `PERMISSION_DENIED`.
7. **Score Tampering**: Player attempts `create`/`update` on `/matchResults/{resultId}` -> `PERMISSION_DENIED`.
8. **Cross-User Payment Read**: Player A attempts `get` on `/payments/{paymentB}` owned by Player B -> `PERMISSION_DENIED`.
9. **Blanket Profile Scraping**: Non-admin attempts `list` on `/profiles` -> `PERMISSION_DENIED`.
10. **Shadow Field Injection**: Player updates `/teams/{teamId}` with unexpected field `isVerified: true` -> `PERMISSION_DENIED`.
11. **Oversized ID Poisoning**: Request attempts `create` with 200-char document ID -> `PERMISSION_DENIED`.
12. **Audit Log Deletion**: Admin attempts `delete` on `/auditLogs/{logId}` -> `PERMISSION_DENIED`.
