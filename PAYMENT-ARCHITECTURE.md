# UPI Payment Architecture

## Implemented MVP: UPI QR + manual merchant verification

1. Customer uploads a PDF and selects print settings.
2. Backend validates the PDF, calculates the price in paise, stores it in private Supabase Storage, and creates a `payment_pending` order.
3. Backend generates a UPI deep link (`upi://pay`) and QR using the configured merchant VPA, payee name, exact amount, INR currency and order reference.
4. Customer pays using a UPI app.
5. Customer submits the UTR/reference from their app.
6. The order moves to `payment_review`; it is not printable yet.
7. Admin checks the merchant bank/UPI statement and approves or rejects the payment.
8. Only approval changes the order to `queued`. The existing authenticated Python print agent handles it.

A QR/deep link does not prove that funds reached the merchant account. A user-entered UTR is not proof either. Never print based on a screenshot, app success screen, or submitted reference alone.

## API
- `POST /api/orders` — upload PDF and create UPI QR response.
- `POST /api/payments/submit-reference` — submit UTR; review only.
- `GET /api/admin/payment-reviews` — list pending reviews (`x-admin-token`).
- `POST /api/admin/orders/:id/verify-payment` — approve/reject (`x-admin-token`).
- `POST /api/agent/claim` — agent claims only queued orders.
- `POST /api/agent/jobs/:id/result` — agent reports print submission.

## Automatic verification later
Automatic confirmation requires a merchant UPI integration from your acquiring bank or an authorised UPI PSP that provides server-to-server status APIs/callbacks and reconciliation. Add a provider adapter that verifies callback signatures, merchant account, amount, currency, unique transaction ID and final success status; handle duplicate callbacks idempotently and reconcile missed callbacks. Queue only after verified settlement. Do not scrape consumer apps or request UPI PIN/banking credentials.

## Production hardening
Use HTTPS; protect Supabase service-role key, admin token and agent token; implement proper admin login/roles/audit logs, duplicate UTR checks, rate limits, refunds, retention policy and a separate customer tracking token. The shared admin token is only a controlled MVP mechanism.
