# InnoWear IEMS Firestore Security Specification

## Data Invariants
1. Every document in `/products/{productId}` must contain strictly the allowed schema fields (`name`, `category`, `size`, `color`, `priceZmw`, `stockLevel`, `ownerId`, `createdAt`, `updatedAt`).
2. `ownerId` must match `request.auth.uid` on creation and remain immutable on updates.
3. `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on both create and update.
4. `priceZmw` must be a positive number (`> 0`) and `stockLevel` must be a non-negative integer (`>= 0`).
5. Unverified emails (`email_verified != true`) and unauthenticated callers cannot read or write `/products` or `/admins`.

## Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated `create` on `/products/prod1` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) `create` on `/products/prod1` -> `PERMISSION_DENIED`
3. Spoofed `ownerId` (`ownerId != request.auth.uid`) -> `PERMISSION_DENIED`
4. Shadow field injection (`isAdmin: true`) on `create` -> `PERMISSION_DENIED`
5. Shadow field injection (`ownerId` mutated) on `update` -> `PERMISSION_DENIED`
6. Negative `priceZmw` (`-50`) -> `PERMISSION_DENIED`
7. Negative `stockLevel` (`-3`) -> `PERMISSION_DENIED`
8. Non-integer `stockLevel` (`2.5`) -> `PERMISSION_DENIED`
9. Oversized `name` string (`> 120` chars) -> `PERMISSION_DENIED`
10. Invalid `category` (`"electronics"`) -> `PERMISSION_DENIED`
11. Client-forged `createdAt` / `updatedAt` timestamp (`!= request.time`) -> `PERMISSION_DENIED`
12. Poisoned document ID (`"bad/id$123"` or `> 128` chars) -> `PERMISSION_DENIED`
