# Printora — Complete Project Documentation

**Project:** Printora (UI brand: PrintHub) — Pay-to-Print platform
**Version:** MVP — UPI QR payment + manual merchant verification + Python print agent
**Last updated:** 4 December 2026

---

## Table of Contents

1. [What This Project Is](#1-what-this-project-is)
2. [Technology Stack](#2-technology-stack)
3. [High-Level Architecture](#3-high-level-architecture)
4. [Directory Structure](#4-directory-structure)
5. [End-to-End Workflow](#5-end-to-end-workflow)
6. [Feature Breakdown](#6-feature-breakdown)
7. [API Reference](#7-api-reference)
8. [Database and Storage](#8-database-and-storage)
9. [Configuration Reference](#9-configuration-reference)
10. [Running the Project](#10-running-the-project)
11. [Admin Operations](#11-admin-operations)
12. [Security Model](#12-security-model)
13. [Pricing Logic](#13-pricing-logic)
14. [Order Status Reference](#14-order-status-reference)
15. [Known Limitations](#15-known-limitations)
16. [Troubleshooting](#16-troubleshooting)
17. [Testing Checklist](#17-testing-checklist)
18. [Production Hardening Checklist](#18-production-hardening-checklist)
19. [Detailed Operations Manual](#19-detailed-operations-manual)
20. [Command Cookbook](#20-command-cookbook)
21. [File-by-File Code Walkthrough](#21-file-by-file-code-walkthrough)
22. [Frontend Element and Behavior Map](#22-frontend-element-and-behavior-map)
23. [Database Queries and Data Dictionary](#23-database-queries-and-data-dictionary)
24. [Print Settings Support Matrix](#24-print-settings-support-matrix)
25. [Error Message Catalog](#25-error-message-catalog)
26. [Maintenance, Recovery, and Secret Rotation](#26-maintenance-recovery-and-secret-rotation)
27. [Production Deployment Guide](#27-production-deployment-guide)
28. [Glossary](#28-glossary)
29. [Related Documents](#29-related-documents)

---

## 1. What This Project Is

Printora is a self-service print shop application. A customer uploads a PDF, chooses print settings, pays through a UPI QR code, and submits the UPI transaction reference (UTR). A shop administrator verifies the payment against the merchant bank/UPI statement and approves the order. Only then does a print agent running on the printer computer download the file and send it to the operating system's print queue.

### Current payment model

This version **does not verify payments automatically**. It generates a UPI payment request and collects a UTR claim. A UTR is **not proof of settlement** — an administrator must check that the exact amount was actually credited to the merchant account before approving the order.

Automatic verification would require a merchant API or signed callback/reconciliation feed from an acquiring bank or authorised UPI PSP.

### Scope of the MVP

- PDF upload only
- UPI QR / deep link payment request
- Manual payment verification by an administrator
- Private file storage in Supabase
- Queue-based print agent
- Customer order status tracking
- No customer accounts, no admin UI, no automatic refunds

---

## 2. Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | Vanilla HTML, CSS, JavaScript | Customer upload, settings, UPI QR, UTR submission, status tracking |
| Backend | Node.js + Express 4 | Validation, pricing, Supabase access, UPI QR generation, admin and agent APIs |
| Database | Supabase Postgres | Order records and status workflow |
| File storage | Supabase Storage (private bucket) | Original PDF files |
| Payments | UPI deep link + QR code | Customer pays the merchant VPA directly |
| Print agent | Python 3 + requests + python-dotenv | Polls for queued jobs, downloads PDFs, prints them |
| PDF handling | pdf-lib (backend), browser regex (frontend page estimate) | PDF validation and page counting |
| Security middleware | helmet, cors | HTTP headers and origin restriction |

### Backend dependencies

- `express` — HTTP server
- `cors` — CORS with a single allowed frontend origin
- `helmet` — security headers
- `multer` — multipart upload handling
- `pdf-lib` — server-side PDF parsing
- `qrcode` — UPI QR data URL generation
- `@supabase/supabase-js` — database and storage client
- `dotenv` — environment configuration

### Agent dependencies

- `requests` — HTTP calls to the backend
- `python-dotenv` — loads `agent/.env`

---

## 3. High-Level Architecture

```text
┌─────────────────────┐
│  Customer Browser   │
│  frontend/          │
│  HTML + CSS + JS    │
└──────────┬──────────┘
           │ HTTPS / JSON / multipart
           ▼
┌─────────────────────┐         ┌─────────────────────────┐
│  Backend API        │────────▶│  Supabase Postgres      │
│  backend/src/       │         │  public.print_orders    │
│  Express on :4000   │         └─────────────────────────┘
│                     │         ┌─────────────────────────┐
│                     │────────▶│  Supabase Storage       │
└──────────┬──────────┘         │  private print-files    │
           │                    └─────────────────────────┘
           │ signed download URL
           ▼
┌─────────────────────┐
│  Print Agent        │────────▶ Windows default printer
│  agent/agent.py     │          or Microsoft Print to PDF
│  polls every N sec  │          or Linux/macOS `lp`
└─────────────────────┘
```

### Component responsibilities

| Component | Responsibility |
|---|---|
| Frontend | Collects PDF and settings, displays UPI QR, submits UTR, shows order status |
| Backend | Validates files, calculates price, creates orders, stores files, generates UPI QR, enforces admin/agent tokens, manages status transitions |
| Supabase Postgres | Stores order metadata and status history fields |
| Supabase Storage | Stores private PDFs under `orders/<order-id>/original.pdf` |
| Admin (human) | Checks the bank/UPI statement, then approves or rejects the payment through the API |
| Print Agent | Claims queued orders, downloads PDFs with short-lived signed URLs, submits them to the printer, reports result |
| UPI app / bank | Handles the actual money transfer outside this application |

---

## 4. Directory Structure

```text
Printora - pay to print/
├── agent/
│   ├── .env.example          # Agent configuration template (ignored by git)
│   ├── .env                  # Local agent secret/config (ignored)
│   ├── .venv/                # Python virtual environment (ignored)
│   ├── printed/              # Auto-saved Microsoft Print to PDF output (ignored)
│   ├── agent.py              # Polling print agent
│   └── requirements.txt      # Python dependencies
├── backend/
│   ├── .env.example          # Backend config template (ignored by git)
│   ├── .env                  # Local backend secrets/config (ignored)
│   ├── .gitignore            # Ignores .env files
│   ├── node_modules/         # Installed Node dependencies (ignored)
│   ├── package.json          # Scripts and dependencies
│   ├── package-lock.json
│   └── src/
│       ├── config.js         # Reads/validates environment variables
│       ├── server.js         # Express routes and middleware
│       ├── services.js       # Supabase client and QR generator
│       └── utils.js          # Order number, pricing, page range helpers
├── frontend/
│   ├── css/style.css         # Customer UI styling
│   ├── js/app.js             # Customer flow logic
│   ├── js/config.js          # API base URL
│   └── index.html            # Single-page customer UI
├── supabase/
│   ├── migrations/
│   │   └── 001_upi_payment_review.sql
│   └── schema.sql            # Full schema for a fresh database
├── .gitignore
├── package-lock.json
├── CONFIGURATION.md          # Short configuration notes
├── DOCUMENTATION.md          # This file
├── PAYMENT-ARCHITECTURE.md   # Payment design notes
└── README.md                 # Quick setup guide
```

---

## 5. End-to-End Workflow

### 5.1 Customer flow

1. Customer opens the frontend (`http://localhost:5173` locally).
2. Selects a PDF. The browser checks the MIME type and `.pdf` extension.
3. The browser estimates the page count by reading the PDF as text. This is only a preview heuristic; the backend independently parses the PDF.
4. Customer chooses:
   - Paper size
   - Color or black & white
   - Single- or double-sided
   - Orientation
   - Number of copies
   - Pages per sheet
   - Page range
5. Customer confirms they checked the document and settings.
6. The frontend sends a multipart `POST /api/orders` request containing the PDF and a JSON string of settings.
7. The backend:
   - Validates the file type, size, and PDF structure.
   - Parses the real page count with `pdf-lib`.
   - Normalizes all print settings.
   - Calculates the amount in paise.
   - Uploads the PDF to the private Supabase bucket.
   - Inserts a `payment_pending` order.
   - Builds a UPI deep link and QR code.
   - Returns the order ID, order number, amount, UPI details, and QR image.
8. The frontend displays the QR code, payee, UPI ID, amount, and "Open UPI app" link.
9. Customer pays through a UPI app and enters the UTR/reference.
10. The frontend sends `POST /api/payments/submit-reference`.
11. The backend moves the order from `payment_pending` to `payment_review`.
12. The customer sees "Payment under verification". Printing has not started.
13. The customer can refresh the order status at any time using the order UUID.

### 5.2 Admin flow

1. Admin receives a pending-review list from `GET /api/admin/payment-reviews`.
2. Admin compares the UTR, amount, and timestamp with the actual credit in the merchant bank/UPI statement.
3. Admin approves with `POST /api/admin/orders/:id/verify-payment` and `{"approved": true}`.
   - The order moves to `queued`.
   - Payment timestamps and the queue timestamp are recorded.
4. Or admin rejects with `{"approved": false, "note": "Reason"}`.
   - The order moves to `payment_rejected`.
   - The reason is shown to the customer.

### 5.3 Print agent flow

1. The agent polls `POST /api/agent/claim` every `POLL_SECONDS`.
2. The backend finds the oldest `queued` order and atomically claims it by changing its status to `printing`.
3. The backend returns a signed download URL valid for 180 seconds.
4. The agent downloads the PDF into a temporary directory.
5. The agent prints it:
   - Windows with a real default printer: submits a Windows print command.
   - Windows with Microsoft Print to PDF as default: saves the PDF to `agent/printed/<order-number>.pdf`.
   - Linux/macOS: uses `lp`, optionally with a named printer and copies.
6. The agent reports success or failure to `POST /api/agent/jobs/:id/result`.
7. Success moves the order to `submitted`; failure moves it to `failed`.

### 5.4 Status lifecycle

```text
payment_pending
      │ customer submits UTR
      ▼
payment_review
   │          │
   │ approve  │ reject
   ▼          ▼
 queued   payment_rejected
   │
   │ agent claims
   ▼
 printing
   │          │
   │ success  │ failure
   ▼          ▼
submitted   failed
```

Additional statuses exist in the database (`paid`, `completed`, `cancelled`) but are not set by the current application code.

---

## 6. Feature Breakdown

### 6.1 Frontend features

#### PDF selection and basic validation
- Click the upload area to choose a PDF.
- Rejects files whose MIME type is not `application/pdf` or whose name does not end in `.pdf`.
- Shows file name and size in MB.
- The UI text mentions dropping a file, but there is no custom drag-and-drop handler in the current JavaScript; use the file picker.

#### Client-side page count
- Reads the PDF file as text and counts occurrences of `/Type /Page`.
- Used only to show an estimated page count and enable the payment button.
- Can be inaccurate for unusual PDFs; the backend re-parses the PDF and its count is authoritative.

#### Print settings
| Setting | Options / rules |
|---|---|
| Paper size | A4, A3, Letter |
| Color mode | Black & white, Color |
| Sides | Single-sided, Double-sided |
| Orientation | Portrait, Landscape |
| Copies | Integer 1–100 |
| Pages per sheet | 1, 2, 4 |
| Page range | `all` or comma-separated ranges like `1-5,8,10-12` |

#### Confirmation and summary
- The "I have checked my document and print settings" checkbox is required.
- The client shows page count and copies.
- Final price is deliberately calculated by the server, not the browser.

#### UPI payment panel
- Displays the QR code returned by the backend.
- Displays payee name, UPI ID, and amount in INR.
- Provides a `upi://pay` deep link to open a UPI app.
- Includes a UTR input form with a minimum length of 8 characters.

#### Order status tracking
- Shows the public order number.
- Displays human-readable status labels.
- "Refresh order status" re-fetches `GET /api/orders/:id`.
- Shows agent messages or payment rejection reasons when available.

#### API configuration
- `frontend/js/config.js` sets `window.APP_CONFIG.API_BASE_URL`.
- Default local value: `http://localhost:4000`.

#### Error handling
- Uses browser `alert()` for API errors.
- Shows inline errors for invalid PDFs.
- Disables the payment button while a request is in progress.

#### Missing frontend features
- No admin dashboard.
- No customer login or order history.
- No automatic polling; status updates require clicking "Refresh order status".
- No payment retry flow after rejection.

---

### 6.2 Backend features

#### HTTP server and middleware
- Express server on `PORT` (default `4000`).
- `helmet()` adds security headers.
- `cors()` allows only `FRONTEND_ORIGIN`.
- JSON body limit is 1 MB.
- Multipart uploads are handled by `multer` using memory storage.

#### Health check
- `GET /api/health` returns `{"ok":true}`.
- Does not check Supabase connectivity; useful only as a process liveness check.

#### PDF upload and order creation
`POST /api/orders`:
- Accepts a multipart field named `document` plus a `settings` JSON string.
- File filter requires PDF MIME type and `.pdf` extension.
- Upload limit is `MAX_UPLOAD_MB` (default 20 MB).
- `pdf-lib` parses the file to confirm it is valid and not encrypted.
- Page count must be between 1 and 1000.
- Settings are normalized to safe values.
- Price is calculated server-side.
- File is uploaded to `orders/<uuid>/original.pdf`.
- Order is inserted with status `payment_pending`.
- If the database insert fails, the uploaded storage object is removed.
- UPI QR is generated and returned.

#### Print settings normalization
- Invalid paper size falls back to A4.
- Anything other than `color` becomes black & white.
- Anything other than `double` becomes single-sided.
- Anything other than `landscape` becomes portrait.
- Copies are clamped to 1–100.
- Pages-per-sheet is limited to 1, 2, or 4.
- Page ranges are parsed and validated against the real page count.

#### Pricing
- Amount is stored as an integer number of paise.
- Formula: `page count × copies × per-page rate`.
- Black & white default rate: 200 paise (₹2) per page.
- Color default rate: 500 paise (₹5) per page.
- Currency is INR.
- Page range, duplex, N-up, paper size, and orientation do not affect the price in this MVP.

#### Private storage
- PDFs are stored in a private Supabase Storage bucket.
- Object key format: `orders/<order-uuid>/original.pdf`.
- No public URL is exposed.
- The agent receives a signed URL valid for 180 seconds.

#### UPI QR generation
- Builds a `upi://pay` URI with:
  - `pa` — merchant VPA
  - `pn` — payee name
  - `am` — amount with two decimals
  - `cu` — `INR`
  - `tn` — transaction note + order number
  - `tr` — transaction reference derived from the order number
  - `mc` — optional merchant code
- Generates a PNG data URL (320 px wide, error correction level M).
- Returns the URI and QR image to the frontend.

#### UTR submission
`POST /api/payments/submit-reference`:
- Requires a reference of 8–40 letters, numbers, or hyphens.
- Updates only orders currently in `payment_pending`.
- Stores the UTR and moves the order to `payment_review`.
- Returns `409` if the order is missing or no longer pending.
- A UTR is a claim only; it does not prove payment.

#### Admin review
- `GET /api/admin/payment-reviews` lists up to 100 orders in `payment_review`, oldest first.
- `POST /api/admin/orders/:id/verify-payment` approves or rejects.
- Approval requires JSON boolean `true`; any other value is treated as rejection.
- Approval sets `queued`, `paid_at`, `payment_verified_at`, `payment_verified_by`, and `queued_at`.
- Rejection sets `payment_rejected` and stores the reason.
- Status transitions use conditional updates to avoid double-processing.

#### Public status endpoint
`GET /api/orders/:id`:
- Returns order number, status, filename, amount, currency, settings, agent message, and rejection reason.
- Does **not** return the storage object key, UTR, or any secret.
- The order UUID acts as an unguessable access token.

#### Print queue
- `POST /api/agent/claim` selects the oldest `queued` order.
- The claim update requires the order to still be `queued`, preventing two agents from taking the same job.
- The order becomes `printing` and records the agent ID.
- A signed download URL is generated for 180 seconds.

#### Agent result reporting
- `POST /api/agent/jobs/:id/result` accepts only orders in `printing`.
- Success sets `submitted`.
- Failure sets `failed`.
- The agent message is stored and shown to the customer.

#### Error handling
- Multer errors return HTTP 400.
- Other unhandled errors are logged and return a generic HTTP 500.
- A malformed page range currently surfaces as a generic 500 rather than a 400.

---

### 6.3 Payment features

#### UPI deep link and QR
- Works with UPI apps that accept standard `upi://pay` URIs.
- Amount is fixed in the URI.
- The transaction note includes the order number.
- The QR is generated by the backend, so the frontend never sees payment secrets.

#### Manual verification
- The administrator must match:
  - UTR/reference
  - Exact amount
  - Merchant VPA/account
  - Credit in the bank/UPI statement
- Only then should the order be approved.
- Do not rely on a customer screenshot or a success screen.

#### Why automatic verification is not implemented
- A QR code only requests payment; it does not confirm settlement.
- Automatic confirmation requires a bank/PSP API or signed callback with reconciliation.
- Any future integration must verify merchant account, amount, currency, unique transaction ID, and final success status, and must handle duplicate callbacks idempotently.

---

### 6.4 Print agent features

#### Configuration
Reads from `agent/.env`:
- `API_BASE_URL`
- `AGENT_ID`
- `AGENT_TOKEN`
- `PRINTER_NAME`
- `POLL_SECONDS`
- `PRINT_OUTPUT_DIR` (optional)

#### Polling loop
- Calls `POST /api/agent/claim` continuously.
- Sleeps `POLL_SECONDS` when no job is available.
- Retries after connection errors.

#### Job download
- Downloads the PDF from the short-lived signed URL.
- Writes it to a temporary directory.
- Deletes the temporary directory after the print call.

#### Windows printing
- Detects the current default printer with PowerShell:
  `Get-CimInstance Win32_Printer | Where-Object { $_.Default }`
- If the default is **Microsoft Print to PDF**:
  - Creates `agent/printed/` if needed.
  - Sanitizes the order number into a filename.
  - Copies the PDF to `agent/printed/<order-number>.pdf`.
  - Reports success with the saved path.
  - This avoids the interactive "Save As" dialog and works unattended.
- If a real printer is the default:
  - Uses `os.startfile(pdf_path, "print")`.
  - Prints to the default Windows printer.
  - Reports success once the print command is launched.
- If no default printer exists, reports a failure.
- Named printer selection on Windows is not implemented; set the desired printer as the Windows default.

#### Linux/macOS printing
- Uses `lp`.
- Supports `PRINTER_NAME` with `-d`.
- Passes copies with `-n`.
- Other print settings are not applied.

#### What the agent does not do
- It does not confirm physical page output.
- It does not apply color, duplex, paper size, orientation, page range, or pages-per-sheet settings.
- It does not retry a failed print automatically.
- It does not keep a local queue if the backend is offline.

#### Output folder
- Default: `agent/printed/`
- Can be overridden with `PRINT_OUTPUT_DIR`.
- Ignored by git via `agent/.gitignore`.

---

## 7. API Reference

Base URL locally: `http://localhost:4000`

### Authentication headers

| Header | Used by | Value |
|---|---|---|
| `x-admin-token` | Admin endpoints | `ADMIN_TOKEN` from `backend/.env` |
| `x-agent-token` | Agent endpoints | `AGENT_TOKEN` from `backend/.env` |

There is no user login. Customer endpoints are public.

---

### 7.1 Health check

```http
GET /api/health
```

Response:

```json
{ "ok": true }
```

---

### 7.2 Create order / upload PDF

```http
POST /api/orders
Content-Type: multipart/form-data
```

Form fields:

| Field | Type | Required | Notes |
|---|---|---|---|
| `document` | file | Yes | PDF only, max `MAX_UPLOAD_MB` |
| `settings` | string | No | JSON string of print settings |

Example `settings`:

```json
{
  "paper_size": "A4",
  "color_mode": "bw",
  "sides": "single",
  "orientation": "portrait",
  "copies": 1,
  "pages": "all",
  "pages_per_sheet": 1
}
```

Example request:

```bash
curl -X POST http://localhost:4000/api/orders \
  -F "document=@my-document.pdf;type=application/pdf" \
  -F 'settings={"paper_size":"A4","color_mode":"bw","sides":"single","orientation":"portrait","copies":1,"pages":"all","pages_per_sheet":1}'
```

Success response (`201`):

```json
{
  "orderId": "uuid",
  "orderNumber": "PR-XXXX-XXXX",
  "amountPaise": 200,
  "currency": "INR",
  "paymentMethod": "upi",
  "upiVpa": "merchant@upi",
  "payeeName": "Printora",
  "upiUri": "upi://pay?...",
  "upiQrDataUrl": "data:image/png;base64,...",
  "settings": {
    "paper_size": "A4",
    "color_mode": "bw",
    "sides": "single",
    "orientation": "portrait",
    "copies": 1,
    "pages": "all",
    "pages_per_sheet": 1
  }
}
```

Common errors:

| Status | Meaning |
|---|---|
| 400 | Missing file, invalid PDF, invalid settings, encrypted PDF, too many/few pages |
| 500 | Storage or database failure |

---

### 7.3 Submit payment reference

```http
POST /api/payments/submit-reference
Content-Type: application/json
```

Request:

```json
{
  "orderId": "order-uuid",
  "transactionRef": "123456789012"
}
```

Success response:

```json
{
  "submitted": true,
  "id": "order-uuid",
  "order_number": "PR-XXXX-XXXX",
  "status": "payment_review"
}
```

Errors:

| Status | Meaning |
|---|---|
| 400 | Reference not 8–40 letters/numbers/hyphens |
| 409 | Order not found or not in `payment_pending` |

---

### 7.4 List pending payment reviews

```http
GET /api/admin/payment-reviews
x-admin-token: YOUR_ADMIN_TOKEN
```

Response:

```json
{
  "orders": [
    {
      "id": "order-uuid",
      "order_number": "PR-XXXX-XXXX",
      "original_filename": "document.pdf",
      "amount_paise": 200,
      "upi_transaction_ref": "123456789012",
      "created_at": "2026-12-04T10:24:21.878639+00:00"
    }
  ]
}
```

Returns at most 100 orders in `payment_review`, oldest first.

---

### 7.5 Approve or reject payment

```http
POST /api/admin/orders/:id/verify-payment
Content-Type: application/json
x-admin-token: YOUR_ADMIN_TOKEN
```

Approve:

```json
{ "approved": true }
```

Reject:

```json
{
  "approved": false,
  "note": "UTR not found in merchant statement"
}
```

Approval response:

```json
{
  "ok": true,
  "order": {
    "id": "order-uuid",
    "order_number": "PR-XXXX-XXXX",
    "status": "queued"
  }
}
```

Rejection response has `status: "payment_rejected"`.

Errors:

| Status | Meaning |
|---|---|
| 401 | Missing or wrong admin token |
| 409 | Order is not in `payment_review`, or status changed concurrently |

Note: approval requires the JSON boolean `true`. A string such as `"true"` is treated as rejection.

---

### 7.6 Public order status

```http
GET /api/orders/:id
```

Response:

```json
{
  "orderId": "order-uuid",
  "orderNumber": "PR-XXXX-XXXX",
  "status": "queued",
  "filename": "document.pdf",
  "amountPaise": 200,
  "currency": "INR",
  "settings": { "...": "..." },
  "agentMessage": "UPI payment manually verified. Added to print queue.",
  "paymentRejectionReason": null
}
```

This endpoint does not expose the storage key or payment secrets. The order UUID is the access token, so treat it as private.

---

### 7.7 Agent claim job

```http
POST /api/agent/claim
Content-Type: application/json
x-agent-token: YOUR_AGENT_TOKEN
```

Request:

```json
{ "agent_id": "local-printer-01" }
```

No job:

```json
{ "job": null }
```

Job available:

```json
{
  "job": {
    "id": "order-uuid",
    "orderNumber": "PR-XXXX-XXXX",
    "filename": "document.pdf",
    "downloadUrl": "https://...signed-url...",
    "settings": { "...": "..." }
  }
}
```

The signed URL expires after 180 seconds.

---

### 7.8 Agent report result

```http
POST /api/agent/jobs/:id/result
Content-Type: application/json
x-agent-token: YOUR_AGENT_TOKEN
```

Success:

```json
{
  "success": true,
  "message": "Print command submitted to the default Windows printer (HP LaserJet)."
}
```

Failure:

```json
{
  "success": false,
  "message": "No default Windows printer is installed."
}
```

Response:

```json
{ "ok": true, "status": "submitted" }
```

Errors:

| Status | Meaning |
|---|---|
| 401 | Missing or wrong agent token |
| 409 | Job is not in `printing` state |

---

## 8. Database and Storage

### 8.1 Table: `public.print_orders`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | Primary key, generated with `gen_random_uuid()` |
| `order_number` | text | Unique, human-readable order number |
| `original_filename` | text | Truncated to 180 characters |
| `object_key` | text | Storage path `orders/<uuid>/original.pdf` |
| `mime_type` | text | Default `application/pdf` |
| `file_size_bytes` | bigint | Uploaded file size |
| `page_count` | integer | Server-parsed page count |
| `print_settings` | jsonb | Normalized settings |
| `amount_paise` | integer | Amount in paise, must be > 0 |
| `currency` | text | Default `INR` |
| `status` | text | Default `payment_pending`, constrained |
| `upi_transaction_ref` | text | Customer-submitted UTR |
| `payment_verified_by` | text | Set to `admin` on approval |
| `payment_verified_at` | timestamptz | Approval time |
| `payment_rejection_reason` | text | Rejection reason |
| `agent_id` | text | Agent that claimed the job |
| `agent_message` | text | Latest agent/admin message |
| `created_at` | timestamptz | Default `now()` |
| `paid_at` | timestamptz | Set on approval |
| `queued_at` | timestamptz | Set on approval |
| `updated_at` | timestamptz | Default `now()`, updated by backend |

Older databases may also contain unused `razorpay_order_id` and `razorpay_payment_id` columns. They are nullable and ignored by this version.

### 8.2 Indexes

- `print_orders_status_created_idx` on `(status, created_at)`
- `print_orders_payment_review_idx` on `(status, created_at) WHERE status = 'payment_review'`
- Unique constraint on `order_number`

### 8.3 Row Level Security and grants

- RLS is enabled on `print_orders`.
- There are no public policies.
- The backend uses a Supabase secret key, which maps to the `service_role` Postgres role.
- Postgres checks table grants before RLS, so the schema explicitly grants:
  - `usage` on schema `public`
  - `select, insert, update, delete` on `print_orders` to `service_role`

If these grants are missing, the API fails with:
`permission denied for table print_orders`.

### 8.4 Storage

- Bucket: `print-files` (must be private)
- Object path: `orders/<order-uuid>/original.pdf`
- No public bucket policy
- The backend uploads with the service-role key
- The agent receives a signed URL valid for 180 seconds
- Files are not automatically deleted after printing in this MVP

---

## 9. Configuration Reference

### 9.1 Backend `backend/.env`

Required:

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side Supabase secret key; never expose to browsers |
| `SUPABASE_STORAGE_BUCKET` | Bucket name, normally `print-files` |
| `UPI_VPA` | Merchant UPI ID that receives payments |
| `UPI_PAYEE_NAME` | Name shown to the payer |
| `ADMIN_TOKEN` | Shared secret for admin review endpoints |
| `AGENT_TOKEN` | Shared secret for print-agent endpoints |

Optional:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | Backend port |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `UPI_MERCHANT_CODE` | empty | Optional merchant code |
| `UPI_TRANSACTION_NOTE` | `Print order payment` | UPI note prefix |
| `PRICE_BW_PER_SIDE_PAISE` | `200` | B&W rate in paise |
| `PRICE_COLOR_PER_SIDE_PAISE` | `500` | Color rate in paise |
| `MAX_UPLOAD_MB` | `20` | Upload size limit |

Example:

```env
PORT=4000
FRONTEND_ORIGIN=http://localhost:5173

SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-secret
SUPABASE_STORAGE_BUCKET=print-files

UPI_VPA=your-merchant@upi
UPI_PAYEE_NAME=Your Print Shop
UPI_MERCHANT_CODE=
UPI_TRANSACTION_NOTE=Print order payment

ADMIN_TOKEN=replace-with-a-long-random-secret
AGENT_TOKEN=replace-with-a-different-long-random-secret

PRICE_BW_PER_SIDE_PAISE=200
PRICE_COLOR_PER_SIDE_PAISE=500
MAX_UPLOAD_MB=20
```

The backend refuses to start if any required variable is missing.

### 9.2 Frontend `frontend/js/config.js`

```js
window.APP_CONFIG = {
  API_BASE_URL: "http://localhost:4000"
};
```

Set this to the deployed backend URL in production.

### 9.3 Agent `agent/.env`

| Variable | Default | Purpose |
|---|---|---|
| `API_BASE_URL` | `http://localhost:4000` | Backend URL |
| `AGENT_ID` | `printer-agent` | Identifier recorded on claimed jobs |
| `AGENT_TOKEN` | none (required) | Must match backend `AGENT_TOKEN` |
| `PRINTER_NAME` | empty | Optional named printer on Linux/macOS; unsupported on Windows |
| `POLL_SECONDS` | `5` | Poll interval, minimum 2 seconds |
| `PRINT_OUTPUT_DIR` | `agent/printed` | Where Microsoft Print to PDF output is saved |

Example:

```env
API_BASE_URL=http://localhost:4000
AGENT_ID=local-printer-01
AGENT_TOKEN=replace-with-the-same-secret-as-backend
PRINTER_NAME=
POLL_SECONDS=5
```

---

## 10. Running the Project

### 10.1 Prerequisites

- Node.js 18+ (Node 20+ recommended)
- npm
- Python 3.10+ (3.14 tested)
- A Supabase project
- A UPI merchant VPA you are authorised to receive payments on
- Windows printer (optional for testing; Microsoft Print to PDF works for simulation)

### 10.2 Supabase setup

1. Create a project at <https://supabase.com/dashboard>.
2. Open **SQL Editor**.
3. For a fresh database, run `supabase/schema.sql`.
4. For an older database that already has `print_orders`, run `supabase/migrations/001_upi_payment_review.sql`.
5. Create a **private** Storage bucket named `print-files`.
6. Copy the project URL and service-role secret into `backend/.env`.
7. Ensure the `service_role` grants from the SQL file were applied.

### 10.3 Backend

```powershell
cd backend
Copy-Item .env.example .env
npm install
npm run dev
```

Or for a production-style start:

```powershell
npm start
```

Expected output:

```text
Pay-to-Print API listening on port 4000
```

Check:

```powershell
Invoke-RestMethod http://localhost:4000/api/health
```

### 10.4 Frontend

From the project root:

```powershell
npx serve frontend -l 5173
```

Or with Python:

```powershell
cd frontend
python -m http.server 5173
```

Open <http://localhost:5173>.

If you change the frontend port, update `FRONTEND_ORIGIN` in `backend/.env`.

### 10.5 Print agent

```powershell
cd agent
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Edit `agent/.env` so `AGENT_TOKEN` matches the backend. Then run:

```powershell
.\.venv\Scripts\python.exe agent.py
```

Expected output:

```text
Print agent local-printer-01 connected to http://localhost:4000
```

### 10.6 Quick end-to-end test

1. Upload a PDF.
2. Confirm the UPI QR appears.
3. Pay the exact amount.
4. Submit the UTR.
5. Approve the order through the admin API.
6. Start the agent and confirm the status becomes `submitted`.
7. If Microsoft Print to PDF is the default, check `agent/printed/<order-number>.pdf`.

---

## 11. Admin Operations

There is no admin web UI in this MVP. Use the API from PowerShell.

Run these commands from the project root.

### List pending reviews

```powershell
$t = (Get-Content backend\.env | Where-Object { $_ -match '^ADMIN_TOKEN=' }) -replace '^ADMIN_TOKEN=',''
Invoke-RestMethod http://localhost:4000/api/admin/payment-reviews `
  -Headers @{ 'x-admin-token' = $t } | ConvertTo-Json -Depth 5
```

### Approve an order

```powershell
$id = "ORDER_UUID_HERE"
$t = (Get-Content backend\.env | Where-Object { $_ -match '^ADMIN_TOKEN=' }) -replace '^ADMIN_TOKEN=',''
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/admin/orders/$id/verify-payment" `
  -Headers @{ 'x-admin-token' = $t } `
  -ContentType 'application/json' `
  -Body '{"approved":true}'
```

### Reject an order

```powershell
$id = "ORDER_UUID_HERE"
$t = (Get-Content backend\.env | Where-Object { $_ -match '^ADMIN_TOKEN=' }) -replace '^ADMIN_TOKEN=',''
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/admin/orders/$id/verify-payment" `
  -Headers @{ 'x-admin-token' = $t } `
  -ContentType 'application/json' `
  -Body '{"approved":false,"note":"UTR not found in statement"}'
```

### Verification rule

Before approving, match **all** of the following in the merchant bank/UPI statement:

- The customer's UTR/reference
- The exact amount
- The merchant VPA/account
- A successful credit

Do not approve based only on a screenshot or the customer's claim.

---

## 12. Security Model

### Implemented protections

- Supabase service-role key stays on the backend.
- Private storage bucket; no public file URLs.
- Short-lived signed URLs for agent downloads (180 seconds).
- RLS enabled on the order table with no public policies.
- Explicit `service_role` grants, because Postgres checks grants before RLS.
- Admin and agent endpoints require separate shared secrets.
- Token comparisons use `crypto.timingSafeEqual`.
- Helmet security headers.
- CORS restricted to one frontend origin.
- Server-side PDF validation and page limits.
- Server-side pricing; the client cannot set the amount.
- Public status endpoint omits storage keys and payment secrets.
- Upload rollback if database insertion fails.
- Conditional status updates prevent double approval and double claiming.

### Operational rules

- Never commit `backend/.env` or `agent/.env`.
- Never expose the Supabase service-role/secret key in frontend code.
- Use different long random values for `ADMIN_TOKEN` and `AGENT_TOKEN`.
- Rotate secrets if they are ever pasted into chat, logs, or source control.
- Use HTTPS in production.
- Keep the print agent on a trusted printer computer.

### Known security gaps

- Shared static admin token; no user accounts, roles, or audit logs.
- No rate limiting or CAPTCHA on uploads.
- No UTR uniqueness check; the same reference can be submitted on multiple orders.
- No malware scanning of uploaded PDFs.
- No customer authentication; the order UUID is the only status access token.
- No automatic retention/deletion of stored PDFs.
- No CSRF protection beyond the custom header token model.
- No structured audit trail for approvals/rejections.
- No refund or dispute workflow.

---

## 13. Pricing Logic

### Formula

```text
amount_paise = page_count × copies × rate_paise
```

Where `rate_paise` is:

- `PRICE_BW_PER_SIDE_PAISE` for black & white
- `PRICE_COLOR_PER_SIDE_PAISE` for color

### Examples

| Pages | Copies | Mode | Rate | Amount |
|---|---|---|---|---|
| 1 | 1 | B&W | ₹2 | ₹2 |
| 10 | 1 | B&W | ₹2 | ₹20 |
| 10 | 2 | B&W | ₹2 | ₹40 |
| 5 | 1 | Color | ₹5 | ₹25 |
| 5 | 3 | Color | ₹5 | ₹75 |

### What the price does not account for

- Selected page range (the whole document's page count is charged)
- Duplex printing
- Pages per sheet / N-up
- Paper size
- Orientation
- Ink coverage or finishing

This is intentionally a simple MVP estimate. A production shop should define a pricing policy and apply it consistently in both the backend and the agent.

---

## 14. Order Status Reference

| Status | Meaning | Set by |
|---|---|---|
| `payment_pending` | Order created; waiting for UPI payment and UTR | Backend on upload |
| `payment_review` | UTR submitted; waiting for manual verification | Backend on UTR submission |
| `payment_rejected` | Admin could not verify the payment | Admin reject endpoint |
| `paid` | Reserved; not used by current flow | — |
| `queued` | Payment approved; waiting for print agent | Admin approve endpoint |
| `printing` | Agent claimed the job | Agent claim endpoint |
| `submitted` | Agent launched/saved the print job | Agent result endpoint |
| `completed` | Reserved; not used by current flow | — |
| `failed` | Agent reported a print failure | Agent result endpoint |
| `cancelled` | Reserved; not used by current flow | — |

---

## 15. Known Limitations

### Payment

- No automatic UPI settlement verification.
- Manual approval is required for every order.
- No duplicate UTR detection.
- No refunds, disputes, or reconciliation reports.
- No payment expiry or automatic cancellation.

### Admin

- No admin dashboard; API only.
- Shared token instead of individual accounts.
- No audit log of who approved or rejected an order.

### Pricing

- Page range is not deducted from the price.
- Duplex and N-up do not change the price.
- Paper size and orientation do not change the price.

### Print agent

- Windows printing uses the default printer only.
- Named printer selection is not implemented on Windows.
- Copies, color, duplex, paper size, orientation, page range, and pages-per-sheet are not applied on Windows.
- Linux/macOS applies copies and optional printer name; other settings are not applied.
- Physical completion is not confirmed.
- A crash after claiming but before reporting can leave an order stuck in `printing`.
- Microsoft Print to PDF saves a copy of the PDF; it is a simulation of printing, not physical output.

### Frontend

- No admin UI.
- No drag-and-drop handler despite the UI text.
- Status does not auto-refresh; the customer must click the refresh button.
- No order history or customer accounts.
- No retry flow after a rejected payment.
- Client page count is a heuristic and may be wrong for unusual PDFs.

### Storage and operations

- Uploaded PDFs are kept indefinitely; no automatic cleanup.
- No virus/malware scanning.
- No rate limiting.
- No automated backup or restore procedure in this repository.
- No automated test suite.

---

## 16. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `column print_orders.upi_transaction_ref does not exist` | Old database schema | Run `supabase/migrations/001_upi_payment_review.sql` |
| `permission denied for table print_orders` | Missing `service_role` grants | Run the `GRANT` statements in the migration/schema |
| Backend exits with `Missing required environment variable` | Incomplete `backend/.env` | Fill every required variable |
| `401 Unauthorized admin request` | Wrong `x-admin-token` | Use the exact `ADMIN_TOKEN` from `backend/.env` |
| `401 Unauthorized print agent` | Wrong `x-agent-token` | Make `agent/.env` `AGENT_TOKEN` match the backend |
| Browser CORS error | `FRONTEND_ORIGIN` does not match the frontend URL | Update `FRONTEND_ORIGIN` and restart backend |
| `Invalid print settings` | Malformed JSON in the multipart `settings` field | Send valid JSON with quoted keys |
| `The uploaded PDF is invalid, encrypted, or cannot be parsed` | Corrupt or password-protected PDF | Re-export a normal PDF |
| `Only PDF files are supported in this MVP` | Wrong MIME type or extension | Upload a `.pdf` file |
| Upload returns 500 | Storage/database issue | Check backend logs and Supabase setup |
| `Bucket not found` | Missing `print-files` bucket | Create a private bucket with that name |
| Agent prints nothing | No default printer, printer offline, or job not queued | Set a default printer, verify order status is `queued`, restart agent |
| Agent saves to `agent/printed/` instead of paper | Default printer is Microsoft Print to PDF | Set a real printer as the Windows default |
| Agent reports `Named printer selection is not implemented` | `PRINTER_NAME` is set on Windows | Clear `PRINTER_NAME` and set the desired default printer |
| Order stuck in `printing` | Agent crashed after claiming | Investigate agent logs; reset the order to `queued` manually if appropriate |
| `Could not detect` page count in browser | Unusual PDF structure | Try a normal PDF; the server will parse the real count |
| Payment approved but no print | Agent not running or no printer | Start the agent and check its output |
| Print quality/settings wrong | Agent ignores most settings | Configure printer defaults or extend the agent adapter |

### Resetting a stuck order

Only after confirming the agent is not still working on it:

```sql
update public.print_orders
set status = 'queued', agent_id = null, updated_at = now()
where id = 'ORDER_UUID' and status = 'printing';
```

Use this carefully; resetting a job that is still printing can cause duplicate output.

---

## 17. Testing Checklist

### Backend

- [ ] `GET /api/health` returns `{"ok":true}`
- [ ] Upload a valid PDF → 201 + QR
- [ ] Upload a non-PDF → 400
- [ ] Upload an encrypted PDF → 400
- [ ] Upload over the size limit → 400
- [ ] Invalid page range → error
- [ ] Missing settings → defaults applied
- [ ] Supabase storage object exists at `orders/<id>/original.pdf`
- [ ] Database row exists with `payment_pending`
- [ ] Submit valid UTR → `payment_review`
- [ ] Submit UTR twice → second request rejected
- [ ] Admin list requires token
- [ ] Admin approve → `queued`
- [ ] Admin reject → `payment_rejected`
- [ ] Public status hides storage key and UTR
- [ ] Agent claim requires token
- [ ] Agent claim is atomic
- [ ] Agent result success → `submitted`
- [ ] Agent result failure → `failed`

### Frontend

- [ ] PDF picker shows filename and size
- [ ] Page count appears
- [ ] Payment button disabled until a readable PDF is selected
- [ ] Confirmation checkbox is required
- [ ] QR, payee, UPI ID, amount, and deep link display correctly
- [ ] UTR form submits and hides
- [ ] Status refresh updates the label
- [ ] Rejection reason displays
- [ ] Error messages are understandable

### Agent

- [ ] Connects to backend
- [ ] Claims a queued job
- [ ] Downloads the PDF
- [ ] Windows real printer path launches a print
- [ ] Microsoft Print to PDF path saves to `agent/printed/`
- [ ] Reports success
- [ ] Reports failure when no printer/server is available
- [ ] Polls again after success or failure

---

## 18. Production Hardening Checklist

### Payments

- [ ] Integrate a bank/PSP merchant API or signed callback
- [ ] Verify merchant account, amount, currency, transaction ID, and final status
- [ ] Handle duplicate callbacks idempotently
- [ ] Reconcile missed callbacks
- [ ] Add payment expiry and cancellation
- [ ] Add refunds and dispute handling
- [ ] Enforce UTR uniqueness

### Authentication and audit

- [ ] Replace static admin token with user accounts and roles
- [ ] Add audit logs for approvals/rejections
- [ ] Add per-agent credentials and revocation
- [ ] Add rate limiting and abuse protection
- [ ] Add CAPTCHA or another upload gate
- [ ] Use HTTPS everywhere

### Privacy and storage

- [ ] Add a retention policy and scheduled deletion
- [ ] Encrypt sensitive configuration at rest
- [ ] Add malware scanning for uploads
- [ ] Add customer data deletion requests
- [ ] Restrict Supabase keys and rotate them periodically

### Reliability

- [ ] Run backend under a process manager (PM2, systemd, NSSM)
- [ ] Run the agent as a Windows service or systemd unit
- [ ] Add health/readiness checks that include Supabase
- [ ] Add structured logging and alerting
- [ ] Add automated backups and restore tests
- [ ] Add duplicate-claim and stuck-job recovery
- [ ] Add automated tests and CI

### Printing

- [ ] Implement a Windows print adapter that applies copies/color/duplex/paper
- [ ] Support named printers on Windows
- [ ] Confirm physical completion where the driver supports it
- [ ] Add job retry and failure recovery
- [ ] Add printer status monitoring

---

## 19. Detailed Operations Manual

This is the complete operator manual: what to install, what to start, what to click, what to check in the database, how to verify a payment, how to approve it, how to confirm printing, and how to recover from common failures.

### 19.1 What must be running

| Component | Where it runs | Why it is needed |
|---|---|---|
| Supabase project | Cloud | Database and private PDF storage |
| Backend API | Your PC or server, port 4000 | Uploads, pricing, QR generation, admin/agent APIs |
| Frontend | Your PC or any static host, port 5173 | Customer-facing page |
| Print agent | The printer PC | Claims jobs and prints them |
| UPI app / bank | Customer's phone and merchant account | Actual money transfer and verification |

If any one of these is missing, the flow stops at a different point:

- No Supabase → uploads and orders fail.
- No backend → frontend cannot create orders.
- No frontend → customer has no page to use.
- No agent → approved orders stay `queued`.
- No UPI payment → admin cannot verify; order stays `payment_review`.

### 19.2 Zero-to-first-print quick start

Use this when everything is already installed and configured. For first-time setup, read sections 19.3–19.6.

Open three PowerShell windows.

**Window 1 — backend**

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location "$PROJECT\backend"
npm start
```

Expected:

```text
Pay-to-Print API listening on port 4000
```

**Window 2 — frontend**

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location "$PROJECT\frontend"
python -m http.server 5173
```

Expected:

```text
Serving HTTP on :: port 5173 ...
```

Open <http://localhost:5173>.

**Window 3 — print agent**

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location "$PROJECT\agent"
.\.venv\Scripts\python.exe agent.py
```

Expected:

```text
Print agent local-printer-01 connected to http://localhost:4000
```

**Then perform one order:**

1. Upload a PDF in the browser.
2. Choose settings and confirm the checkbox.
3. Click **Generate UPI payment QR**.
4. Pay the exact amount with a UPI app.
5. Enter the UTR and submit it.
6. Verify the credit in your bank/UPI statement.
7. Approve the order with the admin command in section 19.8.
8. Watch the agent window for a submitted job message.
9. Check the order status in the browser; it should become `queued`, then `printing`, then `submitted`.

### 19.3 Supabase setup — every step

#### 19.3.1 Create the project

1. Go to <https://supabase.com/dashboard>.
2. Sign in or create an account.
3. Click **New project**.
4. Choose an organization.
5. Enter a project name, for example `printora`.
6. Set a strong database password and store it safely.
7. Choose the region closest to your customers.
8. Click **Create new project** and wait until provisioning finishes.

#### 19.3.2 Create the database schema

For a **new** database:

1. Open your project.
2. Click **SQL Editor** in the left sidebar.
3. Click **New query**.
4. Open `supabase/schema.sql` from this repository.
5. Copy the entire file into the editor.
6. Click **Run**.
7. You should see **“Success. No rows returned.”**

For an **existing older database** that already has `print_orders`:

1. Open **SQL Editor → New query**.
2. Copy the entire contents of `supabase/migrations/001_upi_payment_review.sql`.
3. Click **Run**.

That migration does four things:

- Adds `upi_transaction_ref`, `payment_verified_by`, `payment_verified_at`, and `payment_rejection_reason`.
- Replaces the status check constraint with the full status list.
- Creates the partial index for pending reviews.
- Grants `service_role` access to the table.

> The grant is essential. Supabase secret keys map to the `service_role` Postgres role, and Postgres checks table grants before RLS. Without the grant, the API returns `permission denied for table print_orders`.

#### 19.3.3 Create the private storage bucket

1. In Supabase, click **Storage**.
2. Click **New bucket**.
3. Name it exactly `print-files` unless you changed `SUPABASE_STORAGE_BUCKET`.
4. Leave **Public bucket** **off**.
5. Click **Create bucket**.

The backend stores files at:

```text
print-files/orders/<order-uuid>/original.pdf
```

No public URL is created for these files.

#### 19.3.4 Get the project URL and secret key

1. Open **Project Settings**.
2. Open **API Keys** (or **API** depending on dashboard version).
3. Copy the **Project URL**, for example:

```text
https://your-project.supabase.co
```

4. Reveal and copy the **secret key** that starts with `sb_secret_...` (or the legacy `service_role` JWT if your project still uses legacy keys).

Do **not** use the publishable/anon key in the backend. The backend needs the secret/service-role key to bypass RLS and write orders.

#### 19.3.5 Put the values into `backend/.env`

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sb_secret_your_real_secret
SUPABASE_STORAGE_BUCKET=print-files
```

Never put these values in `frontend/js/config.js` or any browser code.

#### 19.3.6 Verify the database setup

Run these queries in the SQL Editor.

**Check the columns:**

```sql
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'print_orders'
order by ordinal_position;
```

You should see all columns listed in section 8, including `upi_transaction_ref`, `payment_verified_at`, and `payment_rejection_reason`.

**Check the service-role grants:**

```sql
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'print_orders'
order by grantee, privilege_type;
```

You should see `service_role` with `SELECT`, `INSERT`, `UPDATE`, and `DELETE`.

**Check RLS:**

```sql
select relrowsecurity
from pg_class
where oid = 'public.print_orders'::regclass;
```

Expected: `true`.

**Check the status constraint:**

```sql
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.print_orders'::regclass;
```

The status check should include `payment_pending`, `payment_review`, `payment_rejected`, `paid`, `queued`, `printing`, `submitted`, `completed`, `failed`, and `cancelled`.

### 19.4 Backend setup — every step

#### 19.4.1 Check prerequisites

```powershell
node --version
npm --version
```

Use Node.js 18 or newer; Node 20+ is recommended. If `node` is not recognized, install Node.js from <https://nodejs.org/> and reopen PowerShell.

#### 19.4.2 Open the backend folder

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location "$PROJECT\backend"
```

#### 19.4.3 Create `backend/.env`

If `backend\.env.example` exists:

```powershell
Copy-Item .env.example .env
```

If it does not exist, create `backend\.env` and fill in every required value from section 9.1.

Required values:

```env
PORT=4000
FRONTEND_ORIGIN=http://localhost:5173
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sb_secret_your_real_secret
SUPABASE_STORAGE_BUCKET=print-files
UPI_VPA=your-merchant@upi
UPI_PAYEE_NAME=Your Print Shop
UPI_MERCHANT_CODE=
UPI_TRANSACTION_NOTE=Print order payment
ADMIN_TOKEN=replace-with-a-long-random-secret
AGENT_TOKEN=replace-with-a-different-long-random-secret
PRICE_BW_PER_SIDE_PAISE=200
PRICE_COLOR_PER_SIDE_PAISE=500
MAX_UPLOAD_MB=20
```

#### 19.4.4 Generate secure admin and agent tokens

Do not use short or guessable tokens. Generate two different values:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
```

Put the first value in `ADMIN_TOKEN` and the second in `AGENT_TOKEN`.

The agent must use the **same** `AGENT_TOKEN` as the backend.

#### 19.4.5 Install dependencies

```powershell
npm install
```

This installs Express, Supabase client, multer, pdf-lib, qrcode, and the other backend packages.

#### 19.4.6 Start the backend

Development mode (auto-restarts when source files change):

```powershell
npm run dev
```

Production-style mode (no auto-restart):

```powershell
npm start
```

Expected output:

```text
Pay-to-Print API listening on port 4000
```

Keep this window open. Closing it stops the API.

#### 19.4.7 Verify the backend

```powershell
Invoke-RestMethod http://localhost:4000/api/health
```

Expected:

```text
ok
---
True
```

Or in JSON form:

```powershell
Invoke-RestMethod http://localhost:4000/api/health | ConvertTo-Json -Compress
```

Expected:

```json
{"ok":true}
```

#### 19.4.8 Verify the admin token

```powershell
$t = (Get-Content .env | Where-Object { $_ -match '^ADMIN_TOKEN=' }) -replace '^ADMIN_TOKEN=',''
Invoke-RestMethod http://localhost:4000/api/admin/payment-reviews -Headers @{ 'x-admin-token' = $t }
```

If the token is correct and the database is set up, this returns a list (possibly empty).

- `401` means the token does not match.
- `500` means the database schema, grant, or Supabase configuration is wrong. Check the backend window for the exact error.

#### 19.4.9 Common backend startup errors

| Error | Cause | Fix |
|---|---|---|
| `Missing required environment variable: SUPABASE_URL` | `.env` is missing or incomplete | Fill every required variable |
| `EADDRINUSE: address already in use :::4000` | Another process is using port 4000 | Stop it or change `PORT` |
| `Cannot find module 'express'` | Dependencies not installed | Run `npm install` |
| `Invalid API key` / `401` from Supabase | Wrong or revoked key | Copy the secret key again |
| `Bucket not found` | Bucket name mismatch | Create `print-files` or fix `SUPABASE_STORAGE_BUCKET` |

#### 19.4.10 Stop and restart the backend

- Stop: press `Ctrl+C` in the backend window.
- Restart: run `npm start` or `npm run dev` again.
- Restart after changing `.env`, `FRONTEND_ORIGIN`, Supabase keys, or pricing variables.

### 19.5 Frontend setup — every step

#### 19.5.1 Set the API URL

Open `frontend/js/config.js`:

```js
window.APP_CONFIG = {
  API_BASE_URL: "http://localhost:4000"
};
```

For local development this is correct. For production, change it to the public HTTPS backend URL.

#### 19.5.2 Serve the frontend

Option A — Node `serve`:

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location $PROJECT
npx serve frontend -l 5173
```

Option B — Python:

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location "$PROJECT\frontend"
python -m http.server 5173
```

#### 19.5.3 Open the page

Open <http://localhost:5173>.

If the backend runs on a different port, update both:

- `frontend/js/config.js` → `API_BASE_URL`
- `backend/.env` → `FRONTEND_ORIGIN`

The CORS origin must match exactly, including `http://` and the port. `localhost` and `127.0.0.1` are different origins.

#### 19.5.4 Verify the page

- The page title is **PrintHub — Pay to Print**.
- The upload section is visible.
- The payment button is disabled until a readable PDF is selected.
- Submitting without checking the confirmation box shows an alert.
- Invalid file types show an inline error.

#### 19.5.5 Stop and restart the frontend

- Stop: press `Ctrl+C` in the frontend window.
- Restart: run the serve command again.
- If you change `config.js`, refresh the browser (hard refresh with `Ctrl+F5` if needed).

### 19.6 Print agent setup — every step

#### 19.6.1 Check Python

```powershell
python --version
```

Use Python 3.10 or newer. The agent was tested with Python 3.14.

#### 19.6.2 Open the agent folder

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location "$PROJECT\agent"
```

#### 19.6.3 Create the virtual environment and install dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Expected packages:

- `requests`
- `python-dotenv`

#### 19.6.4 Create `agent/.env`

If `agent\.env.example` exists:

```powershell
Copy-Item .env.example .env
```

Then edit it:

```env
API_BASE_URL=http://localhost:4000
AGENT_ID=local-printer-01
AGENT_TOKEN=the-same-value-as-backend-AGENT_TOKEN
PRINTER_NAME=
POLL_SECONDS=5
```

Rules:

- `API_BASE_URL` must point to the running backend.
- `AGENT_ID` is a label; it is stored on claimed orders.
- `AGENT_TOKEN` must match `backend/.env` exactly.
- Leave `PRINTER_NAME` blank on Windows. Named printer selection is not implemented there.
- `POLL_SECONDS` minimum is 2.

Optional:

```env
PRINT_OUTPUT_DIR=C:\path\to\printed
```

If omitted, output goes to `agent/printed/`.

#### 19.6.5 Check the default Windows printer

```powershell
Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object Name, Default
```

Two supported outcomes:

1. **Microsoft Print to PDF** — the agent saves jobs to `agent/printed/` automatically.
2. **A real printer** — the agent launches a Windows print command to the default printer.

If no printer is returned, install a printer or set one as default before starting the agent.

#### 19.6.6 Start the agent

```powershell
.\.venv\Scripts\python.exe agent.py
```

Expected:

```text
Print agent local-printer-01 connected to http://localhost:4000
```

Leave this window open. The agent polls continuously.

#### 19.6.7 Verify the agent is connected

There is no dedicated agent health endpoint. The best checks are:

- The agent window shows the connected message.
- The backend receives `POST /api/agent/claim` requests.
- A queued order moves to `printing` and then `submitted` or `failed`.

If you see repeated `Agent connection error`, the backend is down, the URL is wrong, or the token/network is failing.

#### 19.6.8 Stop and restart the agent

- Stop: press `Ctrl+C`.
- Restart: run the agent command again.
- Restart after changing `agent/.env`, the token, or the default printer.

### 19.7 Customer walkthrough — every step

#### Step 1 — open the page

Open <http://localhost:5173>.

#### Step 2 — choose a PDF

- Click the upload area.
- Select a normal, non-encrypted `.pdf` file.
- The file name and size appear.
- The page count is estimated.
- If the file is not a PDF or cannot be read, an error appears and the payment button stays disabled.

The browser checks:

- MIME type is `application/pdf`
- File name ends with `.pdf`

The backend later checks:

- The file is a real parseable PDF.
- It is not encrypted.
- It has 1–1000 pages.
- It is within `MAX_UPLOAD_MB`.

#### Step 3 — choose print settings

- Paper size: A4, A3, or Letter.
- Color mode: black & white or color.
- Sides: single or double.
- Orientation: portrait or landscape.
- Copies: 1–100.
- Pages per sheet: 1, 2, or 4.
- Page range: `all` or a range like `1-5,8,10-12`.

Important: the backend currently prices the **whole document page count × copies × rate**, regardless of the selected page range. The settings are stored and sent to the agent, but the agent does not apply most of them. See section 24.

#### Step 4 — confirm and generate payment

- Tick **“I have checked my document and print settings.”**
- Click **Generate UPI payment QR**.

The frontend sends:

- `document` — the PDF
- `settings` — the JSON settings
- `page_count` — the browser estimate (the backend ignores it and parses the PDF itself)

The backend returns:

- `orderId`
- `orderNumber`
- `amountPaise`
- `upiUri`
- `upiQrDataUrl`
- `upiVpa`
- `payeeName`

#### Step 5 — pay

- Scan the QR with a UPI app, or click **Open UPI app** on a phone.
- Pay the exact amount shown.
- Keep the UPI transaction reference/UTR.

The QR encodes a standard `upi://pay` URI. The payment happens entirely in the customer's UPI app and bank; the website does not receive money directly.

#### Step 6 — submit the UTR

- Enter the UPI transaction reference/UTR from the payment app.
- It must be 8–40 letters, numbers, or hyphens.
- Click **Submit payment reference**.

The order moves to `payment_review`. Printing has **not** started.

#### Step 7 — wait for approval

- The page shows **Payment under verification**.
- The customer can click **Refresh order status** at any time.
- The order number is shown; keep it for support.

#### Step 8 — after approval

Status becomes:

- `queued` — approved, waiting for the agent
- `printing` — agent claimed it
- `submitted` — agent launched the print/save
- `failed` — agent reported a problem
- `payment_rejected` — admin could not verify the payment

The page shows `agentMessage` or `paymentRejectionReason` when available.

#### Common customer mistakes

| Mistake | Result | Fix |
|---|---|---|
| Paying a different amount | Admin cannot match the credit | Pay the exact amount; reject/re-pay |
| Submitting a fake/incorrect UTR | Order stays in review or is rejected | Copy the real UTR from the UPI app |
| Closing the page before noting the order number | Harder to track | Use the order number from the status panel |
| Uploading an encrypted PDF | 400 error | Re-export without a password |
| Uploading a non-PDF | 400 error | Convert to PDF first |
| Selecting a page range expecting a lower price | Full document price still applies | Current MVP limitation |

### 19.8 Admin verification — every step

This is the most important operational procedure: **do not approve based only on the customer's UTR**.

#### Step 1 — list pending reviews

From the project root:

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location $PROJECT
$t = (Get-Content backend\.env | Where-Object { $_ -match '^ADMIN_TOKEN=' }) -replace '^ADMIN_TOKEN=',''
Invoke-RestMethod http://localhost:4000/api/admin/payment-reviews `
  -Headers @{ 'x-admin-token' = $t } | ConvertTo-Json -Depth 5
```

Each result contains:

- `id` — the order UUID used for approval
- `order_number` — the customer-facing number
- `original_filename`
- `amount_paise` — 200 means ₹2
- `upi_transaction_ref` — the submitted UTR
- `created_at` — UTC timestamp

#### Step 2 — open the merchant bank/UPI statement

Open the app or statement for the merchant VPA configured in `UPI_VPA`.

Find a credit that matches:

- **UTR/reference** exactly
- **Amount** exactly (for example, ₹2.00)
- **Time** close to the order creation time
- **Payee/merchant account** is your merchant VPA

The UTR may appear under names such as:

- UPI reference number
- Transaction ID
- RRN
- UPI txn ID

#### Step 3 — decide

Approve only if all of these are true:

- The money is actually credited.
- The amount matches.
- The UTR matches.
- The credit belongs to the merchant account.

Reject if:

- No matching credit exists.
- The amount is different.
- The UTR belongs to a different transaction.
- The payment was reversed or failed.

#### Step 4 — approve

```powershell
$id = "PASTE_ORDER_UUID_HERE"
$t = (Get-Content backend\.env | Where-Object { $_ -match '^ADMIN_TOKEN=' }) -replace '^ADMIN_TOKEN=',''
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/admin/orders/$id/verify-payment" `
  -Headers @{ 'x-admin-token' = $t } `
  -ContentType 'application/json' `
  -Body '{"approved":true}'
```

Expected:

```json
{
  "ok": true,
  "order": {
    "id": "...",
    "order_number": "PR-...",
    "status": "queued"
  }
}
```

#### Step 5 — reject

```powershell
$id = "PASTE_ORDER_UUID_HERE"
$t = (Get-Content backend\.env | Where-Object { $_ -match '^ADMIN_TOKEN=' }) -replace '^ADMIN_TOKEN=',''
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/admin/orders/$id/verify-payment" `
  -Headers @{ 'x-admin-token' = $t } `
  -ContentType 'application/json' `
  -Body '{"approved":false,"note":"UTR not found in merchant statement"}'
```

The customer sees the rejection reason in the status panel.

#### Step 6 — verify the result

```powershell
Invoke-RestMethod "http://localhost:4000/api/orders/$id" | ConvertTo-Json -Depth 5
```

Look for:

- `status: "queued"` after approval
- `status: "payment_rejected"` after rejection
- `agentMessage` explaining the current state

#### Time zones

Database timestamps are stored in UTC. If you compare them with an Indian bank statement, convert to IST (UTC+5:30). The customer's page shows relative status text, not raw timestamps.

#### Duplicate UTR warning

The current schema does not enforce UTR uniqueness. Check for duplicates before approving:

```sql
select upi_transaction_ref, count(*) as uses
from public.print_orders
where upi_transaction_ref is not null
group by upi_transaction_ref
having count(*) > 1;
```

If the same UTR appears on multiple orders, investigate before approving any of them.

#### If you approved the wrong order

There is no undo button. If the agent has not claimed the job yet:

```sql
update public.print_orders
set status = 'payment_review',
    paid_at = null,
    payment_verified_at = null,
    payment_verified_by = null,
    queued_at = null,
    updated_at = now()
where id = 'ORDER_UUID'
  and status = 'queued';
```

Stop the agent before doing this. If the order is already `printing` or `submitted`, do not reset blindly — the document may already be printing. Handle it as an incident and check the printer.

#### If the payment is not in the statement

- Reject with a clear note.
- Ask the customer to check their UPI app.
- Do not ask for UPI PIN, OTP, or banking credentials.
- Do not print until a matching credit is confirmed.

### 19.9 Print verification — every step

#### Step 1 — confirm the order is queued

```powershell
$id = "ORDER_UUID"
Invoke-RestMethod "http://localhost:4000/api/orders/$id" | ConvertTo-Json -Depth 5
```

Expected: `"status": "queued"`.

#### Step 2 — confirm the agent is running

The agent window should show:

```text
Print agent local-printer-01 connected to http://localhost:4000
```

#### Step 3 — watch the agent claim the job

Expected log lines:

```text
Submitted job PR-XXXX-XXXX: Default printer is Microsoft Print to PDF. Saved output to C:\...\agent\printed\PR-XXXX-XXXX.pdf
```

or, for a real printer:

```text
Submitted job PR-XXXX-XXXX: Print command submitted to the default Windows printer (Printer Name).
```

#### Step 4 — verify the Microsoft Print to PDF output

```powershell
Get-ChildItem "$PROJECT\agent\printed"
Start-Process "$PROJECT\agent\printed\PR-XXXX-XXXX.pdf"
```

Check that the PDF:

- Opens correctly.
- Has the expected content.
- Has the expected page count.

The agent copies the downloaded PDF byte-for-byte, so it should match the uploaded document.

#### Step 5 — verify a real printer

Check the default printer:

```powershell
Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object Name, Default
```

If it is a real printer:

- Confirm the printer is online and has paper.
- Check the print queue in Windows.
- Confirm pages come out.
- Check that the number of copies is what you expect (the agent does not apply copies on Windows; the printer default applies).

#### Step 6 — verify the order status

```powershell
Invoke-RestMethod "http://localhost:4000/api/orders/$id" | ConvertTo-Json -Depth 5
```

Expected after a successful agent report: `"status": "submitted"`.

If it is `printing` for a long time, the agent may have crashed before reporting. See section 26.

If it is `failed`, read `agentMessage` for the reason.

### 19.10 Starting, stopping, and restarting services

#### Start all services manually

Use three separate PowerShell windows:

1. Backend — `npm start` in `backend/`
2. Frontend — `python -m http.server 5173` in `frontend/`
3. Agent — `.\.venv\Scripts\python.exe agent.py` in `agent/`

#### Stop a service

Press `Ctrl+C` in its window.

#### Check which process is using a port

```powershell
Get-NetTCPConnection -LocalPort 4000 -State Listen |
  Select-Object LocalAddress, LocalPort, OwningProcess
```

To see the process:

```powershell
Get-Process -Id <OwningProcess>
```

To stop it:

```powershell
Stop-Process -Id <OwningProcess>
```

Use the same pattern for port 5173.

#### Restart rules

| Change | Restart needed |
|---|---|
| `backend/.env` | Backend |
| `backend/src/*` | Backend (`npm run dev` restarts automatically) |
| `frontend/js/config.js` | Browser refresh |
| `frontend/index.html` | Browser refresh |
| `agent/.env` | Agent |
| `agent/agent.py` | Agent |
| Supabase schema/grants | No app restart; retry the request |
| Default Windows printer | No agent restart; the agent checks per job |

### 19.11 Switching between Microsoft Print to PDF and a real printer

The agent checks the current default printer for every job, so it can switch automatically.

#### Use Microsoft Print to PDF (simulation)

1. Open **Settings → Bluetooth & devices → Printers & scanners**.
2. Select **Microsoft Print to PDF**.
3. Click **Set as default**.
4. Start or keep the agent running.

Result: each job is saved to `agent/printed/<order-number>.pdf`, and the order becomes `submitted`.

#### Use a real printer

1. Connect/install the printer.
2. Open **Settings → Bluetooth & devices → Printers & scanners**.
3. Select the real printer.
4. Click **Set as default**.
5. Turn off **Let Windows manage my default printer** if Windows keeps switching it back.
6. Confirm:

```powershell
Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object Name
```

Result: the next claimed job is launched to that printer.

#### Notes

- The agent does not need a restart when the default printer changes.
- `PRINTER_NAME` is only used on Linux/macOS.
- On Windows, leave `PRINTER_NAME` blank.
- Microsoft Print to PDF is a virtual printer. It does not produce paper.
- The saved PDF is ignored by git via `agent/.gitignore`.

---

## 20. Command Cookbook

Set these variables first in PowerShell:

```powershell
$PROJECT = "C:\MinGW\hedb\Printora - pay to print"
Set-Location $PROJECT
$ADMIN = (Get-Content backend\.env | Where-Object { $_ -match '^ADMIN_TOKEN=' }) -replace '^ADMIN_TOKEN=',''
$AGENT = (Get-Content backend\.env | Where-Object { $_ -match '^AGENT_TOKEN=' }) -replace '^AGENT_TOKEN=',''
```

### 20.1 Health check

```powershell
Invoke-RestMethod http://localhost:4000/api/health | ConvertTo-Json -Compress
```

### 20.2 Upload a PDF from PowerShell

Create a settings file to avoid quoting problems:

```powershell
$settings = "$env:TEMP\printora-settings.json"
'{"paper_size":"A4","color_mode":"bw","sides":"single","orientation":"portrait","copies":1,"pages":"all","pages_per_sheet":1}' |
  Set-Content $settings -Encoding ascii
```

Upload:

```powershell
$response = curl.exe -s -X POST http://localhost:4000/api/orders `
  -F "document=@C:\path\to\your.pdf;type=application/pdf" `
  -F "settings=<$settings" | ConvertFrom-Json

$response | Select-Object orderId, orderNumber, amountPaise, upiVpa, payeeName
```

The full response also contains `upiUri` and `upiQrDataUrl`.

### 20.3 Submit a UTR

```powershell
$orderId = $response.orderId
$body = @{ orderId = $orderId; transactionRef = "123456789012" } | ConvertTo-Json
Invoke-RestMethod -Method Post `
  -Uri http://localhost:4000/api/payments/submit-reference `
  -ContentType 'application/json' `
  -Body $body
```

### 20.4 List pending reviews

```powershell
Invoke-RestMethod http://localhost:4000/api/admin/payment-reviews `
  -Headers @{ 'x-admin-token' = $ADMIN } | ConvertTo-Json -Depth 5
```

### 20.5 Approve an order

```powershell
$id = "ORDER_UUID"
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/admin/orders/$id/verify-payment" `
  -Headers @{ 'x-admin-token' = $ADMIN } `
  -ContentType 'application/json' `
  -Body '{"approved":true}'
```

### 20.6 Reject an order

```powershell
$id = "ORDER_UUID"
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/admin/orders/$id/verify-payment" `
  -Headers @{ 'x-admin-token' = $ADMIN } `
  -ContentType 'application/json' `
  -Body '{"approved":false,"note":"Payment not found in statement"}'
```

### 20.7 Check public order status

```powershell
$id = "ORDER_UUID"
Invoke-RestMethod "http://localhost:4000/api/orders/$id" | ConvertTo-Json -Depth 5
```

### 20.8 Manually claim a job as an agent

```powershell
Invoke-RestMethod -Method Post `
  -Uri http://localhost:4000/api/agent/claim `
  -Headers @{ 'x-agent-token' = $AGENT } `
  -ContentType 'application/json' `
  -Body '{"agent_id":"manual-test"}'
```

### 20.9 Manually report a job result

Only use this if you are testing; do not mark a real job successful without printing it.

```powershell
$jobId = "ORDER_UUID"
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/agent/jobs/$jobId/result" `
  -Headers @{ 'x-agent-token' = $AGENT } `
  -ContentType 'application/json' `
  -Body '{"success":true,"message":"Manual test"}'
```

### 20.10 Open the frontend

```powershell
Start-Process "http://localhost:5173"
```

### 20.11 Check the default printer

```powershell
Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object Name, Default
```

### 20.12 List saved PDF outputs

```powershell
Get-ChildItem "$PROJECT\agent\printed" | Select-Object Name, Length, LastWriteTime
```

### 20.13 Clean up a test order and its file

First find its object key:

```sql
select id, order_number, object_key
from public.print_orders
where order_number = 'PR-XXXX-XXXX';
```

Delete the database row only when the agent is not processing it:

```sql
delete from public.print_orders
where order_number = 'PR-XXXX-XXXX';
```

Then delete the storage object in **Supabase → Storage → print-files → orders → `<uuid>` → original.pdf**.

Alternatively, use the Supabase dashboard for both. Never delete a real customer order accidentally.

---

## 21. File-by-File Code Walkthrough

### 21.1 `backend/src/config.js`

- Loads `.env` with `dotenv/config`.
- Checks that all required variables exist.
- Throws immediately on startup if one is missing.
- Exports a single `config` object with port, frontend origin, Supabase values, UPI values, tokens, rates, and upload limit.

### 21.2 `backend/src/services.js`

- Creates the Supabase client with the service-role/secret key.
- Disables session persistence and automatic token refresh because this is a server client.
- `makeUpiQr(upiUri)` generates a PNG data URL:
  - error correction level M
  - margin 2
  - width 320 px

### 21.3 `backend/src/utils.js`

- `safeEqualHex(a, b)` — timing-safe comparison for hex strings; currently unused.
- `makeOrderNumber()` — returns `PR-<base36 timestamp>-<6 hex characters>`.
- `calculatePrice(settings, pageCount, config)` — `pageCount × copies × rate`.
- `parsePageRange(value, pageCount)` — accepts `all`, comma-separated numbers, and ranges; returns a sorted comma-separated string or throws.

### 21.4 `backend/src/server.js`

Middleware:

- `helmet()`
- `cors({ origin: config.frontendOrigin })`
- `express.json({ limit: '1mb' })`
- `multer` memory storage with a PDF-only filter and size limit

Helpers:

- `requireAdmin` — checks `x-admin-token` with `timingSafeEqual`.
- `requireAgent` — checks `x-agent-token` with `timingSafeEqual`.
- `getOrder(id)` — selects a single order by UUID.

Routes:

| Route | What it does |
|---|---|
| `GET /api/health` | Liveness response |
| `POST /api/orders` | Upload, validate, price, store, insert, generate QR |
| `POST /api/payments/submit-reference` | Validate UTR and move to `payment_review` |
| `GET /api/admin/payment-reviews` | List pending reviews |
| `POST /api/admin/orders/:id/verify-payment` | Approve/reject |
| `GET /api/orders/:id` | Public status |
| `POST /api/agent/claim` | Atomically claim the oldest queued job |
| `POST /api/agent/jobs/:id/result` | Record success/failure |

The server ends with a generic error handler and `app.listen`.

### 21.5 `frontend/index.html`

Sections:

1. Header/brand
2. Intro
3. Print form:
   - Upload
   - Print settings
   - Review/payment
4. UPI payment panel
5. UTR form
6. Order status panel
7. Footer
8. Script includes for `config.js` and `app.js`

### 21.6 `frontend/js/config.js`

- Sets `window.APP_CONFIG.API_BASE_URL`.
- This is the only frontend configuration file.

### 21.7 `frontend/js/app.js`

State:

- `selectedFile`
- `detectedPages`
- `currentOrderId`

Functions:

- `formatINR(paise)` — Indian currency formatting.
- `countPdfPages(file)` — regex page count estimate.
- `readSettings()` — reads all form fields.
- `updateSummary()` — updates copies and price text.
- `api(path, options)` — fetch wrapper with JSON error handling.
- `showStatus(id, number, description)` — reveals the status panel.
- `refreshStatus()` — fetches the public order status and maps status labels.

Event listeners:

- File input change
- Setting changes
- Form submit (create order)
- UTR form submit
- Refresh status button

Status labels:

| Backend status | UI label |
|---|---|
| `payment_pending` | Awaiting UPI payment |
| `payment_review` | Payment under verification |
| `payment_rejected` | Payment not verified |
| `paid` | Payment confirmed |
| `queued` | Waiting in print queue |
| `printing` | Printing |
| `submitted` | Sent to printer |
| `completed` | Completed |
| `failed` | Printing needs attention |
| `cancelled` | Cancelled |

### 21.8 `frontend/css/style.css`

- Dark theme.
- Responsive grid for settings.
- Styling for panels, dropzone, buttons, QR panel, status panel, and error text.
- No JavaScript behavior lives here.

### 21.9 `agent/agent.py`

Top-level:

- Loads `.env`.
- Reads API URL, agent ID, token, printer name, poll interval, output directory.
- Exits if `AGENT_TOKEN` is missing.
- Builds the `x-agent-token` header.

Functions:

- `report(job_id, success, message)` — posts the result and raises on HTTP errors.
- `default_printer_name()` — Windows-only PowerShell query.
- `print_pdf(pdf_path, settings, job_name)` — chooses the print path.
- `main()` — infinite claim/download/print/report loop.

### 21.10 `supabase/schema.sql`

- Creates the table.
- Adds status and amount constraints.
- Creates indexes.
- Enables RLS.
- Grants `service_role` access.

### 21.11 `supabase/migrations/001_upi_payment_review.sql`

- Adds UPI/payment-review columns to an older table.
- Replaces the status constraint.
- Creates the partial review index.
- Grants `service_role` access.

### 21.12 `backend/package.json`

Scripts:

- `npm run dev` → `node --watch src/server.js`
- `npm start` → `node src/server.js`

Dependencies are listed in section 2.

### 21.13 `agent/requirements.txt`

- `requests==2.32.3`
- `python-dotenv==1.0.1`

---

## 22. Frontend Element and Behavior Map

| Element ID | Type | Purpose | Behavior |
|---|---|---|---|
| `print-form` | form | Main upload/settings form | Submit creates the order |
| `document` | file input | PDF picker | Change triggers validation/page count |
| `file-label` | strong | Upload label | Shows selected filename |
| `file-meta` | div | File details | Shows filename and size |
| `file-error` | p | Inline error | Shows PDF validation errors |
| `paper-size` | select | Paper size | A4/A3/Letter |
| `color-mode` | select | Color mode | `bw` or `color` |
| `sides` | select | Duplex | `single` or `double` |
| `orientation` | select | Orientation | `portrait` or `landscape` |
| `copies` | number | Copies | 1–100 |
| `pages-per-sheet` | select | N-up | 1, 2, 4 |
| `pages` | text | Page range | `all` or ranges |
| `confirm-preview` | checkbox | Confirmation | Required before submit |
| `pay-button` | button | Create order | Disabled until readable PDF |
| `upi-panel` | section | Payment panel | Revealed after order creation |
| `upi-qr` | img | QR image | Data URL from backend |
| `upi-payee` | strong | Payee name | From backend config |
| `upi-vpa` | strong | UPI ID | From backend config |
| `upi-amount` | strong | Amount | Formatted INR |
| `upi-open` | anchor | Open UPI app | `upi://pay` deep link |
| `utr-form` | form | UTR submission | Posts reference to backend |
| `utr-input` | input | UTR field | 8–40 chars, required |
| `status-panel` | section | Order status | Revealed after order creation |
| `status-title` | h2 | Status label | Human-readable mapping |
| `status-description` | p | Status detail | Agent message or rejection reason |
| `order-number` | div | Order number | Customer-facing number |
| `check-status` | button | Refresh status | Calls public status endpoint |

Behavior notes:

- The form does not auto-poll.
- Alerts are used for API errors.
- The page count is only a preview; the server recalculates it.
- The payment button text changes while creating an order.
- The UTR form is hidden after successful submission.

---

## 23. Database Queries and Data Dictionary

Use these in **Supabase → SQL Editor**.

### 23.1 Count orders by status

```sql
select status, count(*) as orders
from public.print_orders
group by status
order by status;
```

### 23.2 List pending reviews

```sql
select id, order_number, original_filename, amount_paise,
       upi_transaction_ref, created_at
from public.print_orders
where status = 'payment_review'
order by created_at asc;
```

### 23.3 Find an order by order number

```sql
select *
from public.print_orders
where order_number = 'PR-XXXX-XXXX';
```

### 23.4 Find an order by UTR

```sql
select id, order_number, status, amount_paise, upi_transaction_ref, created_at
from public.print_orders
where upi_transaction_ref = '123456789012';
```

### 23.5 List queued jobs

```sql
select id, order_number, original_filename, queued_at
from public.print_orders
where status = 'queued'
order by queued_at asc;
```

### 23.6 Find jobs stuck in printing

```sql
select id, order_number, agent_id, agent_message, updated_at
from public.print_orders
where status = 'printing'
order by updated_at asc;
```

### 23.7 Find duplicate UTRs

```sql
select upi_transaction_ref, count(*) as uses
from public.print_orders
where upi_transaction_ref is not null
group by upi_transaction_ref
having count(*) > 1;
```

### 23.8 Find failed jobs

```sql
select id, order_number, agent_id, agent_message, updated_at
from public.print_orders
where status = 'failed'
order by updated_at desc;
```

### 23.9 Verify columns

```sql
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'print_orders'
order by ordinal_position;
```

### 23.10 Verify grants

```sql
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'print_orders'
order by grantee, privilege_type;
```

### 23.11 Verify RLS

```sql
select relrowsecurity
from pg_class
where oid = 'public.print_orders'::regclass;
```

### 23.12 Verify the status constraint

```sql
select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.print_orders'::regclass;
```

### 23.13 Reset a stuck job to queued

Only after confirming the agent is not still working on it:

```sql
update public.print_orders
set status = 'queued',
    agent_id = null,
    agent_message = 'Reset to queue by admin',
    updated_at = now()
where id = 'ORDER_UUID'
  and status = 'printing';
```

### 23.14 Revert a mistaken approval

Only if the order is still `queued` and the agent has not claimed it:

```sql
update public.print_orders
set status = 'payment_review',
    paid_at = null,
    payment_verified_at = null,
    payment_verified_by = null,
    queued_at = null,
    updated_at = now()
where id = 'ORDER_UUID'
  and status = 'queued';
```

### 23.15 Delete a test order

```sql
delete from public.print_orders
where id = 'ORDER_UUID'
  and status in ('payment_pending', 'payment_review', 'payment_rejected', 'failed', 'queued');
```

Also delete the storage object from the dashboard. Do not delete real customer orders.

### 23.16 Object key lookup

```sql
select order_number, object_key
from public.print_orders
where order_number = 'PR-XXXX-XXXX';
```

Use the key to find the file in **Storage → print-files**.

### 23.17 Orders older than 24 hours

```sql
select id, order_number, status, created_at
from public.print_orders
where created_at < now() - interval '24 hours'
order by created_at asc;
```

---

## 24. Print Settings Support Matrix

| Setting | Backend validates/stores | Affects price | Windows real printer | Microsoft Print to PDF | Linux/macOS `lp` |
|---|---|---|---|---|---|
| Paper size | Yes | No | No (driver default) | No | No |
| Color mode | Yes | Yes | No (driver default) | No | No |
| Sides | Yes | No | No (driver default) | No | No |
| Orientation | Yes | No | No (driver default) | No | No |
| Copies | Yes, 1–100 | Yes | No | No | Yes (`-n`) |
| Page range | Yes | No | No (whole PDF) | No (whole PDF) | No (whole PDF) |
| Pages per sheet | Yes | No | No | No | No |

What this means:

- The backend records exactly what the customer chose.
- The price only changes with copies and color mode.
- The Windows agent does not apply print settings; it relies on the printer driver defaults.
- The Microsoft Print to PDF path saves the entire PDF.
- The Linux/macOS path applies copies and optional printer name only.
- A production print adapter is needed to honor color, duplex, paper size, orientation, range, and N-up.

---

## 25. Error Message Catalog

| Message | Where it appears | Cause | Fix |
|---|---|---|---|
| `Missing required environment variable: X` | Backend startup | Missing `.env` value | Fill the variable |
| `Only PDF files are supported in this MVP.` | Upload response | Wrong MIME/extension | Upload a PDF |
| `PDF document is required.` | Upload response | No `document` field | Attach a file |
| `Invalid print settings.` | Upload response | `settings` is not valid JSON | Send valid JSON |
| `The uploaded PDF is invalid, encrypted, or cannot be parsed.` | Upload response | Corrupt/encrypted PDF | Re-export the PDF |
| `PDF must contain between 1 and 1000 pages.` | Upload response | Empty or too-large PDF | Use a valid PDF |
| `Invalid page range. Use e.g. 1-5,8,10-12.` | Backend | Bad range syntax | Fix the range |
| `Page range is outside this document.` | Backend | Range exceeds page count | Use valid pages |
| `No pages selected.` | Backend | Empty range | Select pages or `all` |
| `Enter a valid UPI reference (8–40 letters/numbers).` | UTR response | UTR too short/long or invalid chars | Copy the real UTR |
| `Order not found or reference already submitted.` | UTR response | Wrong order or not pending | Check the order ID/status |
| `Unauthorized admin request` | Admin response | Missing/wrong admin token | Use `ADMIN_TOKEN` |
| `Unauthorized print agent` | Agent response | Missing/wrong agent token | Match `AGENT_TOKEN` |
| `Order is not awaiting payment review.` | Approve/reject | Status is not `payment_review` | Refresh status |
| `Order status changed; refresh and retry.` | Approve/reject | Concurrent status change | Retry after refresh |
| `Job not found or no longer in printing state.` | Agent result | Job not claimed or already finished | Check status |
| `Server error. Check backend logs.` | Various | Unhandled backend error | Read backend console |
| `Set AGENT_TOKEN in agent/.env` | Agent startup | Missing token | Add it |
| `No default Windows printer is installed.` | Agent result | No default printer | Set a default printer |
| `Named printer selection is not implemented...` | Agent result | `PRINTER_NAME` set on Windows | Clear it; set default printer |
| `Unsupported operating system: ...` | Agent result | Unknown OS | Use Windows/Linux/macOS |
| `Agent connection error: ...` | Agent console | Backend down/wrong URL/network | Check backend and `API_BASE_URL` |
| `permission denied for table print_orders` | Backend log | Missing `service_role` grants | Run grants from migration |
| `column print_orders.upi_transaction_ref does not exist` | Backend log | Old schema | Run migration |
| `Bucket not found` | Backend log | Missing bucket | Create `print-files` |
| `EADDRINUSE` | Backend startup | Port already used | Stop the other process or change `PORT` |
| CORS error in browser | Browser console | `FRONTEND_ORIGIN` mismatch | Fix origin and restart backend |

---

## 26. Maintenance, Recovery, and Secret Rotation

### 26.1 Daily checks

- Backend health endpoint returns `{"ok":true}`.
- Agent window is connected.
- Pending reviews are processed.
- Failed jobs are investigated.
- Printed output folder does not grow without control.
- Supabase storage usage is reasonable.

### 26.2 Rotate the admin token

1. Generate a new token (section 19.4.4).
2. Update `ADMIN_TOKEN` in `backend/.env`.
3. Restart the backend.
4. Update any admin scripts/clients.
5. Old admin tokens stop working.

### 26.3 Rotate the agent token

1. Generate a new token.
2. Update `AGENT_TOKEN` in `backend/.env`.
3. Update `AGENT_TOKEN` in `agent/.env`.
4. Restart the backend.
5. Restart the agent.
6. Confirm a queued test order can be claimed.

### 26.4 Rotate the Supabase secret key

1. In Supabase, open **Project Settings → API Keys**.
2. Create a new secret key.
3. Put it in `backend/.env` as `SUPABASE_SERVICE_ROLE_KEY`.
4. Restart the backend.
5. Verify health, admin list, and a test upload.
6. Delete the old secret key only after the new one works.

If a secret was exposed publicly, rotate it immediately and review access logs.

### 26.5 Backups

- Enable Supabase database backups according to your plan.
- Periodically export `print_orders` metadata.
- Storage backups are separate; back up the bucket if files are business records.
- Test restoring into a staging project.
- Keep `.env` secrets in a password manager, not in the repository.

### 26.6 Clean up test data

1. Stop the agent if it might claim the order.
2. Delete the database row (section 23.15).
3. Delete the storage object in the Supabase dashboard.
4. Delete any saved PDF in `agent/printed/`.
5. Confirm counts with section 23.1.

### 26.7 Recover a stuck job

1. Check the agent window and backend log.
2. If the agent crashed, restart it.
3. If the job is still `printing` and no agent is working on it, reset it to `queued` (section 23.13).
4. Watch it print.
5. If it was partially printed, do not reprint blindly; check the printer output.

### 26.8 Clean up printed PDFs

```powershell
Get-ChildItem "$PROJECT\agent\printed" | Sort-Object LastWriteTime |
  Select-Object Name, Length, LastWriteTime
```

Delete old test outputs manually after verifying them:

```powershell
Remove-Item "$PROJECT\agent\printed\PR-XXXX-XXXX.pdf"
```

Do not delete files that are required for accounting or customer disputes.

### 26.9 Update dependencies

Backend:

```powershell
Set-Location "$PROJECT\backend"
npm outdated
npm update
npm start
```

Agent:

```powershell
Set-Location "$PROJECT\agent"
.\.venv\Scripts\python.exe -m pip install --upgrade -r requirements.txt
```

Test the full flow after any dependency update.

### 26.10 Run the backend as a Windows service

For unattended operation, use NSSM or Task Scheduler:

- Program: `node.exe`
- Arguments: `src\server.js`
- Working directory: `C:\MinGW\hedb\Printora - pay to print\backend`
- Start automatically at boot
- Restart on failure

Alternatively use PM2:

```powershell
npm install -g pm2
pm2 start src/server.js --name printora-api
pm2 save
```

### 26.11 Run the agent at startup

Use NSSM or Task Scheduler with:

- Program: `agent\.venv\Scripts\python.exe`
- Arguments: `agent.py`
- Working directory: `agent`
- Start automatically at boot
- Restart on failure

Run it under the same Windows user that has the printer configured.

### 26.12 Monitoring ideas

- Poll `GET /api/health` every minute.
- Alert if the agent has not claimed anything for a long time while queued jobs exist.
- Alert on `failed` orders.
- Alert on backend 500s.
- Monitor Supabase storage growth.
- Monitor payment-review age.

---

## 27. Production Deployment Guide

### 27.1 Local vs production

| Component | Local | Production |
|---|---|---|
| Backend | `http://localhost:4000` | HTTPS API domain |
| Frontend | `http://localhost:5173` | Static HTTPS site |
| Supabase | Cloud project | Cloud project with backups |
| Agent | Local Python process | Windows service/Task Scheduler on printer PC |
| UPI | Merchant VPA | Authorised merchant VPA/compliant setup |

### 27.2 Backend hosting

- Deploy `backend/` to a Node host (Render, Railway, Fly.io, VPS, etc.).
- Set all environment variables in the host's secret manager.
- Use `npm start` as the start command.
- Set `FRONTEND_ORIGIN` to the exact deployed frontend origin.
- Use HTTPS.
- Keep the Supabase secret key server-side only.
- Add a process manager or platform health checks.

### 27.3 Frontend hosting

- Deploy the `frontend/` folder as static files.
- Set `frontend/js/config.js` `API_BASE_URL` to the HTTPS backend.
- No build step is required.
- Configure the host to serve `index.html`.
- Use HTTPS.

### 27.4 Supabase production settings

- Private `print-files` bucket.
- RLS enabled with no public policies.
- `service_role` grants applied.
- Database backups enabled.
- Secret keys rotated periodically.
- Storage retention policy defined.
- Monitor usage/quotas.

### 27.5 Agent deployment

- Install on the printer PC.
- Use a dedicated Windows user with printer access.
- Configure `agent/.env` with the production API URL and token.
- Run as a service/Task Scheduler job.
- Ensure the PC stays on and the printer is available.
- Use a real default printer, or Microsoft Print to PDF for testing.
- Log agent output to a file for troubleshooting.

### 27.6 Payment compliance

- Use a merchant VPA you are authorised to collect payments on.
- Do not use a personal VPA for commercial collections unless your provider permits it.
- Keep bank/UPI statements for reconciliation.
- Add a proper merchant PSP integration before scaling.
- Do not ask customers for UPI PIN, OTP, or banking credentials.
- Publish refund/contact/support information.

### 27.7 Security hardening

- Replace static admin token with real admin authentication and roles.
- Add rate limiting to upload and UTR endpoints.
- Add CAPTCHA/abuse controls.
- Add UTR uniqueness enforcement.
- Add malware scanning for uploads.
- Add audit logs.
- Use HTTPS and secure headers.
- Rotate secrets after any exposure.
- Restrict Supabase network/API access where possible.

### 27.8 Scaling notes

- The agent claim uses a conditional update, so multiple agents can run safely.
- Use one `AGENT_ID` per printer/agent.
- Consider per-agent tokens instead of one shared token.
- If multiple shops are added, add a shop/location ID to orders and route agents accordingly.
- Add queue depth and printer status monitoring.

---

## 28. Glossary

| Term | Meaning |
|---|---|
| UPI | Unified Payments Interface, an Indian instant payment system |
| VPA | Virtual Payment Address, for example `shop@upi` |
| UTR | UPI Transaction Reference, the reference number from a UPI payment |
| Paise | 1/100 of an Indian rupee; `200` paise = ₹2 |
| QR | Quick Response code containing a `upi://pay` URI |
| RLS | Row Level Security in Postgres |
| `service_role` | Supabase Postgres role used by trusted backend code; bypasses RLS but still needs grants |
| Signed URL | A temporary URL that grants access to a private storage object |
| Bucket | A Supabase Storage container for files |
| Agent | The Python program that prints queued jobs |
| Claim | Atomically taking a queued job so another agent cannot process it |
| Order UUID | Internal order identifier used by the API |
| Order number | Customer-facing identifier such as `PR-XXXX-XXXX` |
| In-memory upload | Multer keeps the file in RAM instead of writing it to disk first |
| N-up | Printing multiple pages on one sheet |
| Duplex | Printing on both sides of a sheet |
| Reconciliation | Matching payments in the app with actual bank credits |

---

## 29. Related Documents

- `README.md` — quick setup and limitations
- `CONFIGURATION.md` — configuration variables
- `PAYMENT-ARCHITECTURE.md` — payment design and future automatic verification
- `supabase/schema.sql` — fresh database schema
- `supabase/migrations/001_upi_payment_review.sql` — migration and service-role grants

---

## Summary

Printora is a complete MVP for a self-service print shop:

- Customers upload PDFs and pay through a UPI QR.
- The backend validates files, prices orders, stores PDFs privately, and manages the order lifecycle.
- An administrator verifies the payment manually against the bank/UPI statement.
- A Python agent polls the queue, downloads approved jobs, and prints them.
- On Windows, if Microsoft Print to PDF is the default, the agent automatically saves the output to `agent/printed/`; when a real printer becomes the default, it prints automatically.
- The system is intentionally simple and must be hardened before public/commercial use, especially around automatic payment verification, admin authentication, pricing rules, and printer-specific settings.
