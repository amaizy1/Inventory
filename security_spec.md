# Security Spec — Cloud Orders & Store Payment Settings

## Data Invariants
1. Only the verified store owner (`amaizy1@gmail.com` with `email_verified == true`) can read, list, update, or delete `/orders/{orderId}`.
2. Any customer can submit a new order (`create`) at `/orders/{orderId}` ONLY when:
   - `orderId` matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars)
   - Required fields exist, no shadow/extra fields are allowed (`hasOnly`)
   - `status == 'pending_confirmation'`
   - `paymentStatus` is `'cod_pending'` (for COD) or `'awaiting_verification'` (for online) — never `'verified'`
   - For `paymentMode == 'online'`, `transactionId` is present and length 6..100
   - `createdAt == request.time` and `updatedAt == request.time`
   - `pinCode` matches `^[0-9]{6}$`
   - `quantity >= 1 && quantity <= 999`, `unitPrice >= 0`, `totalAmount >= 0`
3. Only the verified store owner (`amaizy1@gmail.com` with `email_verified == true`) can create, update, or delete `/store/public_config`.
4. `/store/public_config` is publicly readable (`get` only; no `list` query) so customers opening any order link receive the latest UPI/Bank payment accounts.
5. `paymentMethods` array on `/store/public_config` is bounded to `<= 20` items.
6. Every unmatched document path defaults to deny (`allow read, write: if false`).

## Dirty Dozen Adversarial Payloads
1. Anonymous user attempts `get` on `/orders/order_1` → **DENY**
2. Anonymous user attempts `list` on `/orders` → **DENY**
3. Non-owner authenticated user (different email) attempts `list` on `/orders` → **DENY**
4. Spoofed user with `email: 'amaizy1@gmail.com'` and `email_verified: false` attempts `list` on `/orders` → **DENY**
5. Customer submits order with `status: 'confirmed'` → **DENY**
6. Customer submits order with `paymentStatus: 'verified'` → **DENY**
7. Customer submits online order without `transactionId` (or `< 6` chars) → **DENY**
8. Customer submits order with shadow field `isAdmin: true` → **DENY**
9. Customer submits order with client-forged `createdAt` timestamp != `request.time` → **DENY**
10. Customer submits order with invalid `pinCode: '123'` or oversized `productName` (500 chars) → **DENY**
11. Customer attempts `update` on `/store/public_config` to swap seller UPI ID → **DENY**
12. Owner submits `/store/public_config` with `paymentMethods.size() == 25` or invalid `currency` → **DENY**
