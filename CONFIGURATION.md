# Configuration — UPI version

## `backend/.env`
- `SUPABASE_URL`: Supabase Project URL.
- `SUPABASE_SERVICE_ROLE_KEY`: service-role secret; backend only.
- `SUPABASE_STORAGE_BUCKET`: `print-files`.
- `UPI_VPA`: your authorised merchant UPI ID (not an example value).
- `UPI_PAYEE_NAME`: merchant name shown to payer.
- `UPI_MERCHANT_CODE`: optional code only if your bank provides one.
- `UPI_TRANSACTION_NOTE`: short payment description.
- `ADMIN_TOKEN`: long random secret for manual payment review.
- `AGENT_TOKEN`: different long random secret for the print agent.
- `PRICE_BW_PER_SIDE_PAISE`: ₹2 = `200`.
- `PRICE_COLOR_PER_SIDE_PAISE`: color rate in paise.
- `MAX_UPLOAD_MB`: upload limit.

## Frontend
Set `API_BASE_URL` in `frontend/js/config.js`. No payment secrets belong in frontend code.

## Agent
Set `API_BASE_URL`, unique `AGENT_ID`, and `AGENT_TOKEN` matching backend.

## Manual verification
The QR requests payment but does not confirm settlement. Admin must match the UTR and amount against the merchant bank/UPI statement. API calls require `x-admin-token`:
- `GET /api/admin/payment-reviews`
- `POST /api/admin/orders/:id/verify-payment` with `{"approved":true}` or `{"approved":false,"note":"..."}`.

Automatic verification requires an acquiring-bank/authorised UPI PSP merchant API and signed callbacks/reconciliation. Never trust a customer screenshot or UTR alone.
