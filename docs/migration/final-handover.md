# Final handover (Plan 20)

- Customer ordering, restaurant queue, rider delivery, admin dashboard, and notifications are implemented.
- Push notifications use Firebase Cloud Messaging through one service worker.
- Notifications are on by default; customers can opt out of promotions in Profile.
- Only OTP and order-delivered emails are sent; delivered emails include items, bill, and address.
- Home address header uses the customer's saved address and pincode.
- The customer website shows an install-only landing page; the full app runs in the installed PWA.
