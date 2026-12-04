# Pay-to-Print — UPI + Supabase Edition

> Full setup, operations, API, payment verification, printing and troubleshooting guide: [DOCUMENTATION.md](DOCUMENTATION.md)

Vanilla HTML/CSS/JavaScript frontend, Node.js/Express API, Supabase database/private Storage, UPI QR payment request and Python print agent. **No Firebase, Cloudflare or Razorpay integration is used.**

## Payment behavior — read this
This version generates a UPI QR/deep link and collects the customer's UTR. It cannot automatically know whether money reached your account. An admin must verify the payment in the merchant bank/UPI statement and approve it. Only approval queues the print job. Automatic verification requires a merchant API/callback from your acquiring bank or authorised UPI PSP. See `PAYMENT-ARCHITECTURE.md`.

## Setup
1. Create a Supabase project: https://supabase.com/dashboard
2. Run `supabase/schema.sql` in SQL Editor. If you already ran the earlier schema, run `supabase/migrations/001_upi_payment_review.sql` instead.
3. Create a private Storage bucket named `print-files`.
4. Copy Project URL and service-role secret from Project Settings -> API.
5. In PowerShell:
   ```powershell
   cd backend
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```
6. Edit `backend/.env`: Supabase values, authorised merchant `UPI_VPA`, `UPI_PAYEE_NAME`, `ADMIN_TOKEN`, `AGENT_TOKEN`, rates.
7. From project root run frontend: `npx serve frontend -l 5173`; set API URL in `frontend/js/config.js`.
8. On printer PC, configure `agent/.env`, install Python requirements and run `python agent.py`.

## Manual payment review API
Send `x-admin-token: YOUR_ADMIN_TOKEN`:
- `GET /api/admin/payment-reviews`
- `POST /api/admin/orders/ORDER_UUID/verify-payment` with `{"approved":true}`
- Reject with `{"approved":false,"note":"Reason"}`

Match the UTR and exact amount to a credited transaction in the merchant statement. Do not trust UTR alone. Use merchant onboarding and a bank/PSP-approved VPA for commercial collections.

## Limitations
PDF only. Manual UPI verification only. The starter print agent submits to the OS print command but cannot guarantee physical output or every printer setting. Add production admin authentication, reconciliation, monitoring and recovery before public launch.
