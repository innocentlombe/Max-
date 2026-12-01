# InnoWear IEMS Firestore Security Specification

## Data Invariants
1. Every document in `/products/{productId}` must contain strictly the allowed schema fields (`name`, `category`, `size`, `color`, `priceZmw`, `stockLevel`, `ownerId`, `createdAt`, `updatedAt`).
2. `ownerId` must match `request.auth.uid` on creation and remain immutable on updates.
3. `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on both create and update.
4. `priceZmw` must be a positive number (`> 0`) and `stockLevel` must be a non-negative integer (`>= 0`).
5. Unverified emails (`email_verified != true`) and unauthenticated callers cannot read or write `/products`, `/admins`, or `/customer_feedback`.
6. Every document in `/customer_feedback/{feedbackId}` must contain strictly the allowed schema fields (`customerName`, `rating`, `message`, `orderRef`, `status`, `adminReply`, `authorId`, `createdAt`, `updatedAt`).
7. On `/customer_feedback/{feedbackId}` creation, `authorId` must equal `request.auth.uid`, `status` must equal `'new'`, `adminReply` must be `''`, `rating` must be an integer between `1` and `5`, and `createdAt == updatedAt == request.time`.
8. Only the Admin (`isAdmin()` / `isCeoBootstrap()`) may list all feedback, update `status`/`adminReply`, or delete feedback records; customers can only read/list their own submitted feedback (`authorId == request.auth.uid`).
9. Every document in `/staff_attendance/{attendanceId}` must contain strictly the allowed schema fields (`staffUid`, `staffName`, `staffRole`, `shiftDate`, `status`, `checkInNote`, `checkOutNote`, `checkInAt`, `checkOutAt`, `createdAt`, `updatedAt`).
10. On `/staff_attendance/{attendanceId}` creation, `staffUid` must equal `request.auth.uid`, `status` must equal `'checked_in'`, `checkOutAt` must be `null`, `checkOutNote` must be `''`, and `checkInAt == createdAt == updatedAt == request.time`.
11. Staff may only update their own `/staff_attendance/{attendanceId}` document while `status == 'checked_in'` to transition once to `status == 'checked_out'` with `checkOutAt == updatedAt == request.time` (`affectedKeys().hasOnly(['status', 'checkOutAt', 'checkOutNote', 'updatedAt'])`). Once `'checked_out'`, non-admins cannot mutate the record.
12. Only `isAdmin()` may list all attendance records, override/force check-out, or delete attendance entries; regular staff may only read/list their own (`staffUid == request.auth.uid`).

## Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated `create` on `/products/prod1`, `/customer_feedback/fb1`, or `/staff_attendance/att1` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) `create` on `/customer_feedback/fb1` or `/staff_attendance/att1` -> `PERMISSION_DENIED`
3. Spoofed `authorId` / `staffUid` (`!= request.auth.uid`) on `create` -> `PERMISSION_DENIED`
4. Shadow field injection (`isAdmin: true` or `overtimeApproved: true`) on `create` -> `PERMISSION_DENIED`
5. Self-approved `status: "reviewed"` on feedback or pre-closed `status: "checked_out"` / non-null `checkOutAt` on attendance `create` -> `PERMISSION_DENIED`
6. Out-of-range `rating` (`0` or `6`), invalid `staffRole` (`"superadmin"`), or malformed `shiftDate` (`"2026/11/29"`) -> `PERMISSION_DENIED`
7. Empty or oversized text fields (`message > 1000` chars, `checkInNote > 240` chars, `staffName` empty) -> `PERMISSION_DENIED`
8. Non-admin staff attempting to check out or read another user's `/staff_attendance/att_other` -> `PERMISSION_DENIED`
9. Staff attempting to re-edit `checkInAt` or alter a terminal `'checked_out'` attendance record -> `PERMISSION_DENIED`
10. Non-admin attempting blanket `list` on `/customer_feedback` or `/staff_attendance` without ownership filter -> `PERMISSION_DENIED`
11. Client-forged `checkInAt`, `checkOutAt`, `createdAt`, or `updatedAt` timestamp (`!= request.time`) -> `PERMISSION_DENIED`
12. Poisoned document ID (`"bad/id$123"` or `> 128` chars) -> `PERMISSION_DENIED`
