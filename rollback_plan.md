# Rollback Plan — Google Sign-In Trial Integration

This document tracks all changes made during the trial integration of Google Sign-in. If you decide to **"Undo Everything"**, follow the step-by-step instructions below to restore the application to its exact pre-authentication state.

---

## 📂 Summary of Changes

### 1. Files Created
- [`auth/database.py`](file:///e:/AI%20file%20analyser/auth/database.py) — Handles connection pooling and schema initialization (SQLite/Postgres).
- [`auth/models.py`](file:///e:/AI%20file%20analyser/auth/models.py) — Database queries and operations for users and statistics.
- [`auth/routes.py`](file:///e:/AI%20file%20analyser/auth/routes.py) — Flask endpoints for Google authentication, session checks, and sign-out.
- [`auth/service.py`](file:///e:/AI%20file%20analyser/auth/service.py) — Hooks to record uploads and analyses metrics in the database.

### 2. Files Modified
- [`config.py`](file:///e:/AI%20file%20analyser/config.py) — Added `ENABLE_GOOGLE_AUTH` feature flag.
- [`server.py`](file:///e:/AI%20file%20analyser/server.py) — Registered the modular authentication blueprint and injected upload/analysis database counters.
- [`landing.html`](file:///e:/AI%20file%20analyser/landing.html) — Inserted the custom "Sign in with Google" button and overlay container in the navbar.
- [`landing.css`](file:///e:/AI%20file%20analyser/landing.css) — Added styling rules, hover states, animations, and overlay layouts for the Google button.
- [`landing.js`](file:///e:/AI%20file%20analyser/landing.js) — Fetches configuration dynamically, loads the Google GIS SDK script, and handles user login redirection.

### 3. API Routes Added
- `GET  /api/auth/config` — Checks if Google authentication is active.
- `GET  /api/auth/session` — Checks if the session is currently authenticated.
- `POST /api/auth/google` — Receives OIDC token, validates claims, updates profile, and registers session.
- `POST /api/auth/signout` — Clears server-side session cookies.

### 4. Database Tables Created
- `auth_users` — Profiles of authenticated users.
- `auth_analysis_stats` — Uploads and analyses tallies per user.
- `auth_analysis_log` — Log timestamps for compiled reports.

---

## ⏪ How to Undo Everything (Rollback Execution)

To fully revert the codebase, execute the following commands or restore backup files:

1. **Restore Modified Files to Backups**:
   ```bash
   cp config.py.resilient_ingestion.bak config.py
   cp server.py.resilient_ingestion.bak server.py
   cp landing.html.resilient_ingestion.bak landing.html (if exists, or revert manually)
   cp landing.css.resilient_ingestion.bak landing.css (if exists, or revert manually)
   cp landing.js.resilient_ingestion.bak landing.js (if exists, or revert manually)
   ```
   *(Note: Since backups for landing pages are not kept natively, simply run git revert/git checkout commands or delete the designated CSS/HTML blocks).*

2. **Remove Created Files**:
   ```bash
   rm -rf auth/
   rm -f database.db
   ```

3. **Drop Database Tables (if using production Postgres/Neon)**:
   Connect to your database and execute:
   ```sql
   DROP TABLE IF EXISTS auth_analysis_log;
   DROP TABLE IF EXISTS auth_analysis_stats;
   DROP TABLE IF EXISTS auth_users;
   ```
