# Security Specification — OpenManga Studio Firestore Rules

## 1. Data Invariants
1. **Strict Ownership (`/users/{userId}`)**: A user profile document can only be read (`get`), created, or updated by its authenticated verified owner (`request.auth.uid == userId`), or read/updated by a verified admin. Listing `/users` is disabled (`allow list: if false`).
2. **Identity & Anti-Promotion**:
   - On creation, `uid` MUST match `request.auth.uid`, `email` MUST match `request.auth.token.email`, `role` MUST be `'user'` (admins cannot be self-assigned via client creation), and `createdAt == request.time && updatedAt == request.time`.
   - On update by owner, `uid`, `email`, `role`, and `createdAt` are immutable, `updatedAt == request.time`, and only profile/preference fields (`displayName`, `photoURL`, `bio`, `studioName`, `preferredLanguage`, `defaultNarrationLanguage`, `defaultVoiceId`, `updatedAt`) may change.
3. **Verified Identity**: All writes verify `request.auth.token.email_verified == true`.
4. **Admin Isolation (`/admins/{adminId}`)**: Only verified admins (verified via `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` or verified bootstrap admin email `valdiviant@gmail.com`) may read or write `/admins/{adminId}`. Listing is disabled.
5. **Bounded Types & Strict Keys**: Every string enforces `is string && val.size() <= MAX`, every doc ID enforces `^[a-zA-Z0-9_\-]+$` (`size() <= 128`), and every create/update enforces strict allowlists via `keys().hasAll(...) && keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/users/u1`.
2. **Cross-user profile read (`get`)** by `u2` targeting `/users/u1`.
3. **Collection list scraping** (`list /users`) by an authenticated user.
4. **Cross-user profile hijack (`create`)** where `u2` writes `/users/u1` or sets `data.uid = 'u1'`.
5. **Self-promotion on create** where `u1` creates `/users/u1` with `role: 'admin'`.
6. **Self-promotion on update** where `u1` updates `/users/u1` adding/changing `role: 'admin'`.
7. **Shadow / ghost field injection** (`isVerified: true`, `credits: 9999`) on `/users/u1` create or update.
8. **Unverified email spoofing** (`email: 'valdiviant@gmail.com'`, `email_verified: false`) writing to `/admins/u2` or `/users/u2`.
9. **Client-forged timestamps** (`createdAt` or `updatedAt` != `request.time`).
10. **Immutable field tampering** (changing `email`, `uid`, or `createdAt` on `/users/u1` update).
11. **Denial-of-Wallet oversized string / ID poisoning** (`bio` > 500 chars or `userId` > 128 chars or invalid chars `../u1`).
12. **Type confusion** (sending `preferredLanguage: 123` or invalid enum `"fr"` instead of `"ru"`/`"en"`).
