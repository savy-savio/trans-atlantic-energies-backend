# Trans-Atlantic Energies Ltd (Shensol Oil) — Backend

Node.js + Express + TypeScript + MongoDB API for the corporate website. Scope: the **Contact Us enquiry form** and a health check. Nothing else (no admin, auth, products, CMS, payments).

```
POST /api/v1/enquiries   Submit the contact form
GET  /api/v1/health      Backend + database status
```

## Contents

1. [Run it locally](#1-run-it-locally)
2. [Environment variables](#2-environment-variables)
3. [API reference and test requests](#3-api-reference-and-test-requests)
4. [How email works](#4-how-email-works)
5. [Resend setup, Render settings and testing](#5-resend-setup-render-settings-and-testing)
6. [Connecting the frontend](#6-connecting-the-frontend)
7. [Deployment](#7-deployment)
8. [Failed emails and retries](#8-failed-emails-and-retries)
9. [Changing the email provider later](#9-changing-the-email-provider-later)
10. [Project structure and security notes](#10-project-structure-and-security-notes)

---

## 1. Run it locally

Requirements: **Node.js 22+** and a MongoDB database (local install, or a free MongoDB Atlas cluster).

```bash
cd backend
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
# edit .env: at minimum set MONGODB_URI
npm run dev                 # http://localhost:5000
```

For local development without a Resend key, set `EMAIL_PROVIDER=console` in `.env`: enquiry emails are then **printed in the terminal** instead of being sent. (The shipped `.env.example` uses `resend`, so the server asks for `RESEND_API_KEY` until you provide it or switch to `console`.)

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start with auto-reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server (production) |
| `npm test` | Run the unit tests |
| `npm run typecheck` | Type-check without emitting |
| `npm run notifications:retry` | Re-send emails that failed (see section 8) |
| `npm run email:test` (`email:test:dev`) | Send sample emails through the real provider (see section 5.3) |

**MongoDB options**
- Local: install MongoDB Community and use `MONGODB_URI=mongodb://127.0.0.1:27017/shensol_oil`.
- Atlas: create a free cluster, add a database user, allow your IP (or the host's IP) under Network Access, then copy the `mongodb+srv://...` string into `MONGODB_URI`.

## 2. Environment variables

The server validates these at startup and refuses to start, with a clear message, if something is missing or wrong. The real `.env` is git-ignored; only `.env.example` is committed.

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | no (5000) | Port to listen on |
| `NODE_ENV` | no (development) | `development`, `test` or `production` |
| `MONGODB_URI` | **yes** | MongoDB connection string |
| `FRONTEND_URL` | **yes** | Website origin(s) allowed by CORS, comma-separated, no trailing slash |
| `EMAIL_PROVIDER` | no | `resend`, `console` (prints emails) or `smtp`. Default: `resend` in production, `console` otherwise. `console` is rejected in production |
| `RESEND_API_KEY` | when provider is `resend` | Must be a real key (starts with `re_`) |
| `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` / `SMTP_PORT` / `SMTP_SECURE` | only if provider is `smtp` | Zoho SMTP alternative (465 + true = TLS) |
| `EMAIL_FROM` | **yes** | Sender, e.g. `Trans-Atlantic Energies Ltd <info@transatlanticenergiesltd-ng.com>`. Its domain must be verified in Resend |
| `COMPANY_NAME` / `EMAIL_LOGO_URL` | no | Branding in emails |
| `CONTACT_EMAIL` | **yes** | Who receives enquiries. Several addresses can be comma-separated |
| `EMAIL_TIMEZONE` | no (Africa/Lagos) | Time zone for the "Submitted" date in the email |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MINUTES` | no (5 / 15) | Enquiry submissions allowed per IP per window |
| `TRUST_PROXY` | no (0) | Number of proxies in front of the app. Use `1` on most hosts |

No email address or sender is hard-coded anywhere in the source. `EMAIL_FROM` and `CONTACT_EMAIL` are the only place they live.

## 3. API reference and test requests

### `POST /api/v1/enquiries`

JSON body:

| Field | Rules |
| --- | --- |
| `fullName` | required, 2–100 chars |
| `email` | required, valid email, max 254 |
| `phone` | optional, e.g. `+234 813 685 2193` (same pattern as the website form) |
| `companyName` | optional, max 150 |
| `subject` | required, 3–150 chars |
| `message` | required, 10–5000 chars |

All text is sanitised (control characters, invisible/bidi characters and header-injection newlines removed; whitespace normalised). It is stored as plain text and HTML-escaped wherever it is rendered.

**201 Created**
```json
{
  "success": true,
  "message": "Thank you for contacting Shensol Oil. Your enquiry has been received and our team will get back to you shortly.",
  "data": { "reference": "65f0c0ffee0000000000abcd", "receivedAt": "2026-12-05T17:20:00.000Z" }
}
```
This is returned whenever the enquiry was saved, even if the notification email could not be sent (see section 8).

**400 Validation error**
```json
{
  "success": false,
  "code": "VALIDATION_ERROR",
  "message": "Please check the highlighted fields and try again.",
  "errors": [{ "field": "email", "message": "Please enter a valid email address." }]
}
```

Other responses: `400 INVALID_JSON`, `413 PAYLOAD_TOO_LARGE` (body over 32 KB), `429 RATE_LIMITED`, `500 INTERNAL_ERROR` (generic message; details go only to the server log).

### `GET /api/v1/health`
`200 {"success":true,"status":"ok","database":"connected",...}`, or `503` with `"status":"degraded"` if MongoDB is down.

### Sample requests

(On Windows PowerShell use `curl.exe` instead of `curl`.)

```bash
# Health
curl http://localhost:5000/api/v1/health

# Valid enquiry -> 201
curl -i -X POST http://localhost:5000/api/v1/enquiries \
  -H "Content-Type: application/json" \
  -d '{
    "fullName": "Ada Okafor",
    "email": "ada@example.com",
    "phone": "+234 813 685 2193",
    "companyName": "Okafor Logistics",
    "subject": "Product enquiry",
    "message": "We would like a quotation for 20 drums of 20W-50 engine oil."
  }'

# Invalid email + empty name -> 400 with per-field errors
curl -i -X POST http://localhost:5000/api/v1/enquiries \
  -H "Content-Type: application/json" \
  -d '{"fullName":"","email":"not-an-email","subject":"Hi there","message":"A message that is long enough."}'

# Malformed JSON -> 400 INVALID_JSON
curl -i -X POST http://localhost:5000/api/v1/enquiries -H "Content-Type: application/json" -d '{bad json'

# Oversized body -> 413
curl -i -X POST http://localhost:5000/api/v1/enquiries -H "Content-Type: application/json" \
  -d "{\"fullName\":\"Ada\",\"email\":\"a@b.co\",\"subject\":\"Hello\",\"message\":\"$(head -c 40000 /dev/zero | tr '\0' 'x')\"}"

# Rate limit: the 6th request within 15 minutes returns 429
for i in 1 2 3 4 5 6; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:5000/api/v1/enquiries \
    -H "Content-Type: application/json" \
    -d '{"fullName":"Ada Okafor","email":"ada@example.com","subject":"Rate test","message":"Testing the rate limiter."}'
done

# CORS: an origin that is not FRONTEND_URL gets no Access-Control-Allow-Origin header
curl -i -X OPTIONS http://localhost:5000/api/v1/enquiries \
  -H "Origin: https://evil.example" -H "Access-Control-Request-Method: POST"
```

Check the result in MongoDB: collection `enquiries` in the database named in `MONGODB_URI`.

## 4. How email works

Every valid enquiry produces **two** emails, both sent from `EMAIL_FROM` (`Trans-Atlantic Energies Ltd <info@transatlanticenergiesltd-ng.com>`):

1. **To the company** (`CONTACT_EMAIL`): name, email, phone (if given), company (if given), subject, full message and submission date. The visitor's address is set as **Reply-To**, so pressing Reply in your inbox answers the visitor.
2. **To the visitor**: a branded confirmation that the message was received (with a reference number). It deliberately does not repeat the visitor's message, so the public form can't be used to make your domain deliver text of someone's choosing to a third party.

The flow is: **validate → save to MongoDB → send both emails → reply 201**. The emails are independent: if one fails, the other is still sent, the enquiry is still saved, and the visitor still sees the success message.

**Providers** (`EMAIL_PROVIDER`):

| Value | Use |
| --- | --- |
| `resend` | Resend over HTTPS. Production (needs `RESEND_API_KEY` and a verified domain) |
| `console` | Prints emails in the terminal, sends nothing. Local development without a key |
| `smtp` | Optional alternative: Zoho SMTP through Nodemailer (note: Render's free tier blocks SMTP ports) |

**Duplicates.** A retried request cannot send emails twice. Identical submissions (same email, subject and message) within 10 minutes are treated as one: the original enquiry is returned and nothing is saved or sent again. A client may also send an `Idempotency-Key` header (any unique string per form submission, up to 128 characters), which makes retries identical regardless of content. The check is enforced by a unique index in MongoDB, so even two simultaneous identical requests produce one enquiry.

**Branding.** All emails use one responsive layout (navy header with a red accent, matching the website). Set `COMPANY_NAME` to change the name, and `EMAIL_LOGO_URL` to show a logo (must be an absolute `https://` image URL, for example one hosted with your website; email clients can't load local files).

## 5. Resend setup, Render settings and testing

### 5.1 Resend configuration

1. **Create a Resend account** at resend.com.
2. **Add and verify your domain.** Dashboard → *Domains* → *Add Domain* → `transatlanticenergiesltd-ng.com`. Resend lists DNS records (SPF, DKIM and a return-path MX). Add each one **exactly as shown** at your DNS provider, then click *Verify* (a few minutes to a few hours). Resend puts its SPF/MX on a `send` subdomain, so they do not clash with the Zoho records on the main domain that deliver mail to `info@`. Keep both sets of records.
3. **Create an API key.** *API Keys* → *Create API Key*, permission **Sending access**, limited to your domain. It starts with `re_`. Copy it once.
4. **Keep the mailbox.** Resend only *sends*. `CONTACT_EMAIL=info@transatlanticenergiesltd-ng.com` still needs the Zoho mailbox (or forwarding) to receive the enquiries. Replies to visitors can be sent from Zoho as usual.
5. **Optional but recommended:** add a DMARC TXT record (`_dmarc`, for example `v=DMARC1; p=none;`).

Until the domain shows **Verified** in Resend, Resend rejects sends from it (HTTP 403, "domain is not verified"). While that is the case you can only test with `EMAIL_FROM=Trans-Atlantic Energies Ltd <onboarding@resend.dev>` and `CONTACT_EMAIL` set to the email you registered with Resend; Resend's test sender cannot email arbitrary visitors, so the visitor confirmation will fail in that mode.

### 5.2 Environment variables to set on Render

Render dashboard → your web service → **Environment**. Do not commit these anywhere.

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | your MongoDB Atlas connection string |
| `FRONTEND_URL` | your website's exact origin, e.g. `https://www.transatlanticenergiesltd-ng.com` |
| `TRUST_PROXY` | `1` |
| `EMAIL_PROVIDER` | `resend` |
| `RESEND_API_KEY` | `re_...` (from step 3) |
| `EMAIL_FROM` | `Trans-Atlantic Energies Ltd <info@transatlanticenergiesltd-ng.com>` |
| `CONTACT_EMAIL` | `info@transatlanticenergiesltd-ng.com` |

Optional: `COMPANY_NAME`, `EMAIL_LOGO_URL`, `EMAIL_TIMEZONE`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MINUTES`. Build command: `npm install && npm run build`; start command: `npm start`. Resend works over HTTPS, so it is not affected by Render's block on SMTP ports for free instances.

### 5.3 Testing the email functionality

**Automated tests** (no network or accounts needed: validation, templates, Resend request/response handling against a local mock, failures, duplicates, retries):

```bash
npm test
```

**Real check against Resend.** Put the real `RESEND_API_KEY` in your local `.env` with `EMAIL_PROVIDER=resend`, then:

```bash
npm run email:test:dev                            # on Render: Shell tab, then: npm run email:test
npm run email:test:dev -- yourpersonal@gmail.com  # send the visitor confirmation to a different address
```

It sends the company email to `CONTACT_EMAIL` and the visitor confirmation, and prints `OK` or `FAIL` (with the reason) for each. Then check the inboxes, the Reply-To on the company email, and *Resend → Emails* for delivery status.

**End to end through the API:**

```bash
curl -i -X POST http://localhost:5000/api/v1/enquiries \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Your Name","email":"yourpersonal@gmail.com","phone":"+234 800 000 0000","subject":"Website test","message":"Testing the contact form emails."}'
```

Expect `201`; `info@` receives the enquiry and the address you used receives the confirmation. Repeating the exact same command returns `201` again but sends nothing (duplicate protection). An invalid email returns `400` with `errors[].field = "email"` and sends nothing.

**Simulating a failure.** Use a wrong `RESEND_API_KEY` (still starting with `re_`) and submit the form. The visitor still gets `201`, the enquiry is in MongoDB, the log shows `Email failed...` with `Resend rejected the email (HTTP 401...)` (never the key), and the enquiry shows `notification.status: "FAILED"`. Fix the key and run `npm run notifications:retry`.

### 5.4 Troubleshooting

| Symptom in the log / `email:test` | Likely cause |
| --- | --- |
| `HTTP 403 ... domain is not verified` | Domain not yet verified in Resend, or `EMAIL_FROM` uses a different domain |
| `HTTP 401` / `restricted_api_key` | Wrong or revoked API key |
| `HTTP 422` on the visitor email only | The visitor typed an undeliverable address. The enquiry is safe |
| `HTTP 429` | Resend rate limit. The retry job sends it later |
| `did not respond within ...ms` / `Could not reach Resend` | Network problem; retried later |
| Emails arrive in spam | Domain records incomplete (5.1 steps 2 and 5) |

## 6. Connecting the frontend

The existing site (`site/src/lib/submitEnquiry.ts`) is a placeholder that sends nothing. Replace its body with a real request. Two details to match the API:

- the API field is `fullName` (the form's field is `name`);
- the form has no company field; that is optional on the API, so omit it.

```ts
// site/src/lib/submitEnquiry.ts
export interface Enquiry {
  name: string
  email: string
  phone: string
  subject: string
  message: string
}

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'

export async function submitEnquiry(data: Enquiry): Promise<void> {
  const response = await fetch(`${API_URL}/enquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: data.name,
      email: data.email,
      phone: data.phone,
      subject: data.subject,
      message: data.message,
    }),
  })
  if (!response.ok) throw new Error(`Enquiry failed (${response.status})`) // the form shows its error state
}
```

Then:
- Local: nothing else; Vite runs on `http://localhost:5173`, which matches `FRONTEND_URL` in `.env.example`.
- Production: set `VITE_API_URL=https://<your API address>/api/v1` when building the frontend, and set the backend's `FRONTEND_URL` to the website's exact origin (`https://www...`, no trailing slash). If both `https://example.com` and `https://www.example.com` are used, list both, comma-separated.

The form's existing honeypot and success/error states keep working unchanged. To surface per-field server errors, read `errors[]` from the 400 response.

## 7. Deployment

Any Node host works (Render, Railway, Fly.io, a VPS). Generic settings:

- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Environment:** the variables from section 5.2
- **Health check path:** `/api/v1/health`
- **MongoDB:** Atlas, with the host's outbound IP (or `0.0.0.0/0` if the host has no fixed IP, with a strong database password) allowed under Network Access
- **HTTPS:** terminate at the host. Set `TRUST_PROXY=1` so rate limiting sees each visitor's real IP

Run `npm run notifications:retry` on a schedule (every 10–15 minutes) if your host offers scheduled jobs.

## 8. Failed emails and retries

The enquiry is saved **before** any email is attempted. If sending fails (provider outage, bad API key, unverified domain, network error), then:

1. the visitor still receives the normal success response;
2. the failure is written to the server log with the enquiry's reference (never with secrets);
3. the enquiry's `notification` (company email) or `confirmation` (visitor email) field records `status: "FAILED"`, the attempt count and the error;
4. `npm run notifications:retry` re-sends only the emails that failed (the company email and the visitor confirmation are tracked separately, up to 5 attempts each). An email that was already sent is never sent again. It also picks up enquiries that were saved but never emailed because the process stopped mid-request. Enquiries stored before confirmation emails existed are never emailed retroactively.

To find failures directly in MongoDB: `db.enquiries.find({ $or: [{ "notification.status": "FAILED" }, { "confirmation.status": "FAILED" }] })`.

## 9. Changing the email provider later

The enquiry code depends only on the `EmailProvider` interface in `src/services/email/email.types.ts`. To move to another provider (SendGrid, Mailgun, ...):

1. add a class implementing `EmailProvider` (one `send()` method) in `src/services/email/`;
2. add it to the `switch` in `src/services/email/index.ts` and to the `EMAIL_PROVIDER` options in `src/config/env.schema.ts`.

Controllers, the enquiry service, the model and the email template do not change.

Resend is called through its HTTP API with Node's built-in `fetch`, so there is no `resend` package. The optional SMTP provider uses Nodemailer (`src/services/email/smtp.transport.ts` is the only file that imports it).

## 10. Project structure and security notes

```
backend/
├── src/
│   ├── config/         env.schema.ts (validation), env.ts (loads .env), database.ts
│   ├── controllers/    enquiry.controller.ts, health.controller.ts
│   ├── middlewares/    validate.ts, rateLimiter.ts, errorHandler.ts, notFound.ts
│   ├── models/         enquiry.model.ts (Mongoose), enquiry.types.ts
│   ├── routes/         index.ts, enquiry.routes.ts, health.routes.ts
│   ├── services/       enquiry.service.ts, enquiry.repository.ts, notification.service.ts
│   │   └── email/      email.types.ts, smtp.provider.ts, smtp.transport.ts, resend.provider.ts, console.provider.ts, index.ts, templates/ (layout, notification, confirmation)
│   ├── validators/     enquiry.validator.ts (Zod)
│   ├── utils/          logger, AppError, asyncHandler, sanitize, escapeHtml
│   ├── scripts/        retry-notifications.ts, test-email.ts
│   ├── app.ts          Express app (helmet, CORS, body limit, routes, errors)
│   ├── container.ts    wiring (emailTools.ts builds the email provider)
│   └── server.ts       startup and graceful shutdown
├── tests/
├── .env.example
└── package.json
```

- **Validation:** Zod on every request body; unknown fields are dropped (a visitor cannot set `status`).
- **Rate limiting:** per IP on the enquiry endpoint only.
- **Headers/CORS:** Helmet defaults; CORS limited to `FRONTEND_URL`. (CORS protects browsers; the rate limit and validation protect against direct scripts.)
- **Body limit:** 32 KB, JSON only; message capped at 5000 characters.
- **Errors:** visitors only see fixed, friendly messages. Stack traces, database errors and provider responses go to the server log only.
- **Secrets:** read from the environment, never logged, never returned. Startup errors name variables but not their values.
- **Spam:** an optional hidden `website` field is treated as a honeypot; if a bot fills it, the request gets a fake success and nothing is stored or emailed. (The current form does not send this field.)
- **No public read/update endpoints** exist. Reading enquiries is done in MongoDB (or via the notification emails) until an authenticated admin phase is built.
- Visitor message content is not written to the logs.
