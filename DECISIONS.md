# DECISIONS.md

---

## Part 1 — Architectural Decisions

### REST API over GraphQL
Used a standard REST API because the data model is simple (users and tasks). REST is easier to test with Postman, simpler to build, and easier to understand. GraphQL would only be worth it for much more complex data requirements.

### JWT for Authentication
Login returns a token that is sent with every request. The server does not need to store sessions — it just verifies the token. This keeps the API simple and easy to scale.

### Prisma ORM for Database Access
Prisma handles database queries with a clean, readable syntax and manages migrations automatically. It also prevents common mistakes like typos in column names. The alternative (raw SQL) gives more control but requires more code and is harder to maintain.

### PostgreSQL as the Database
PostgreSQL is a solid, production-ready relational database. It handles structured data like users and tasks well. It was chosen over MongoDB because the data has a clear, fixed structure that fits a relational model.

### Separate Frontend and Backend
The frontend (React) and backend (Node/Express) are kept as two separate projects. This means they can be deployed and updated independently. The trade-off is that CORS must be configured and they need separate deployment steps.

---

## Part 2 — Trade-offs Made

### No Refresh Tokens
The app uses a single token that lasts 7 days. This is simpler to build but means a stolen token cannot be cancelled until it expires. A proper refresh token system would be added in a production app.

### No Rate Limiting
There is no limit on how many login attempts a user can make. This is a known gap. In production, rate limiting would be added to the login and register routes to block brute-force attacks.

### Offset Pagination over Cursor Pagination
Tasks are paginated using page numbers (`page=1`, `page=2`). This is simple and works well for small datasets. For very large datasets, cursor-based pagination performs better but is more complex to implement.
do
### Validation on the Route Level
Input validation rules live in the route files rather than inside the controllers. This keeps controllers clean but means the validation and the route definition are in the same file, which can get long.

---

## Part 3 — What I Would Improve With More Time

### Backend
- Add refresh tokens with short-lived access tokens
- Add rate limiting on login and register routes
- Add soft delete for tasks (so users can restore deleted tasks)
- Add automated tests for all controllers and routes
- Replace `console.error` with a proper logger (e.g. Winston)
- Add `/api/v1/` versioning to routes for future changes

### Frontend
- Update task status without waiting for the full page to reload (optimistic updates)
- Add better error messages shown in the UI instead of browser alerts
- Save tasks to localStorage so the app still works if the API is slow or down
- Improve keyboard navigation and screen reader support

### Infrastructure
- Add a `docker-compose.yml` to run the full stack with one command
- Set up a CI/CD pipeline to run tests automatically on every code push
- Validate all required environment variables on startup and show a clear error if any are missing

---

## Part 4 — Security Considerations Implemented

### Passwords are Hashed
Passwords are never stored as plain text. They are hashed using bcrypt before saving to the database. Even if the database is leaked, passwords cannot be read directly.

### JWT Authentication on All Protected Routes
Every API request to a protected route must include a valid JWT token in the `Authorization` header as `Bearer <token>`. The token is verified by the `authenticate` middleware before the request reaches any controller. If the token is missing, expired, or tampered with, the request is rejected with a `401 Unauthorized` response.

Tokens are signed with a secret key stored in environment variables (never hardcoded) and expire after 7 days. This means even if a token is intercepted, it has a limited window of use.

### Users Can Only Access Their Own Tasks
Every task query filters by both the task ID and the logged-in user's ID. This means a user cannot read, edit, or delete another user's tasks, even if they know the task ID.

### Passwords are Never Returned in Responses
The API never includes the password field when returning user data. It is explicitly excluded from all database queries that return user objects.

### Input is Validated on Every Route
All incoming data is checked before it reaches the database. Status and priority fields are validated against an allowed list of values. Unexpected or malformed input is rejected with a clear error message.

### CORS is Restricted
The API only accepts requests from the configured frontend URL. Requests from unknown origins are blocked.

### Future Security Improvements Identified

**2FA (Two-Factor Authentication)**
After password login, send a 6-digit code via email or authenticator app. Even if a password is stolen, the attacker cannot log in without the second factor. Would use `speakeasy` for TOTP code generation and `nodemailer` for email delivery.

**Google OAuth**
Allow users to sign in with their Google account instead of a password. Google handles identity verification, reducing the risk of weak passwords. Would implement using `passport.js` with `passport-google-oauth20`.

**Access Log Table**
Record every login attempt in a `login_logs` database table storing the user ID, IP address, timestamp, and whether the attempt succeeded or failed. This enables detection of brute-force attacks and suspicious activity patterns.

**Login Location Tracking**
Resolve the IP address of each login to a country and city using `geoip-lite` (works offline, no API key required). Store the location alongside the access log and optionally alert the user by email when a login occurs from an unrecognised location.
