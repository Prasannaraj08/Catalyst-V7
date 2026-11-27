"""
auth/routes.py — Google Identity Services session authentication.

Flow:
  Frontend (GIS renderButton) → account picker popup → ID Token in callback
  → POST /api/session-login → verify with tokeninfo → create Flask session
  → return user JSON

No redirect_uri required. Only Authorized JavaScript Origins in Google Cloud.

Environment variables used:
  GOOGLE_CLIENT_ID     — Your OAuth 2.0 Client ID (required)
  FLASK_SECRET_KEY     — Flask session signing secret (required in production)
  GOOGLE_CLIENT_SECRET — Required only if the redirect fallback flow is used
"""
import os
import re
import time
import json
import secrets
import socket
import logging
import urllib.request
import urllib.parse
from flask import Blueprint, request, jsonify, session, redirect
from config import ENABLE_GOOGLE_AUTH

auth_bp = Blueprint('auth', __name__)

# ── OAuth2 Client credentials ───────────────────────────────────────────────
# GOOGLE_CLIENT_ID is safe to be public (it is embedded in the HTML page).
# GOOGLE_CLIENT_SECRET must NEVER be hardcoded — read from environment only.
GOOGLE_CLIENT_ID = (
    os.environ.get("GOOGLE_CLIENT_ID")
    or "145097176805-qtsnj8jkjlkdagjt7e6h67cgamrk448o.apps.googleusercontent.com"
)
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET")

# Log startup config state
if not os.environ.get("GOOGLE_CLIENT_ID"):
    logging.warning("[Auth] GOOGLE_CLIENT_ID not in environment — using hardcoded fallback.")
if not GOOGLE_CLIENT_SECRET:
    logging.critical(
        "[Auth] GOOGLE_CLIENT_SECRET is not set. "
        "The OAuth2 redirect fallback flow (/api/auth-start) will fail. "
        "Set GOOGLE_CLIENT_SECRET in your environment to use redirect-based auth."
    )
if not os.environ.get("FLASK_SECRET_KEY"):
    logging.warning("[Auth] FLASK_SECRET_KEY not set — sessions will not persist across deploys.")


# ── GET /api/client-config ──────────────────────────────────────────────────
# Returns the Client ID to the frontend so GIS can initialize.
@auth_bp.route('/api/client-config', methods=['GET'])
def get_auth_config():
    if not ENABLE_GOOGLE_AUTH:
        logging.info("[Auth] /api/client-config: auth disabled")
        return jsonify({"enabled": False})
    return jsonify({"enabled": True, "google_client_id": GOOGLE_CLIENT_ID})


# ── GET /api/session-state ──────────────────────────────────────────────────
# Checks whether a valid Flask session exists and returns the user + stats.
# NOTE: Prefer /api/me for simple auth checks. This endpoint additionally
#       returns analysis stats and is kept for backward compatibility.
@auth_bp.route('/api/session-state', methods=['GET'])
def get_session_state():
    if not ENABLE_GOOGLE_AUTH:
        return jsonify({"authenticated": False})
    google_id = session.get('user_google_id')
    if not google_id:
        return jsonify({"authenticated": False})
    from auth.models import get_user, get_analysis_stats
    user = get_user(google_id)
    if not user:
        return jsonify({"authenticated": False})
    stats = get_analysis_stats(google_id)
    return jsonify({"authenticated": True, "user": user, "stats": stats})


# ── GET /api/me ─────────────────────────────────────────────────────────────
# Preferred endpoint: returns details of the currently authenticated user.
@auth_bp.route('/api/me', methods=['GET'])
def get_current_user():
    if not ENABLE_GOOGLE_AUTH:
        return jsonify({"authenticated": False})

    google_id = session.get('user_google_id')
    if not google_id:
        return jsonify({"authenticated": False})

    from auth.models import get_user, get_analysis_stats
    user = get_user(google_id)
    if not user:
        return jsonify({"authenticated": False})

    stats = get_analysis_stats(google_id)

    return jsonify({
        "authenticated": True,
        "name": user.get("name", "User"),
        "email": user.get("email", ""),
        "picture": user.get("picture", ""),
        "google_id": user.get("google_id", ""),
        "login_count": user.get("login_count", 1),
        "status": user.get("status", "active"),
        "tier": "Enterprise Pro",
        "stats": stats
    })


# ── POST /api/session-login ─────────────────────────────────────────────────
# Primary endpoint. Receives the Google ID Token from the GIS popup callback,
# verifies it, creates or finds the user, and creates a Flask session.
@auth_bp.route('/api/session-login', methods=['POST'])
def session_login():
    if not ENABLE_GOOGLE_AUTH:
        return jsonify({"error": "Google authentication is disabled."}), 403

    data = request.get_json(silent=True) or {}
    id_token_val = data.get("id_token", "").strip()
    if not id_token_val:
        logging.warning("[Auth] /api/session-login: no id_token in payload")
        return jsonify({"error": "ID token is required."}), 400

    logging.info("[Auth] /api/session-login: verifying token...")
    user, err = _verify_and_upsert(id_token_val)
    if err:
        logging.warning("[Auth] Token verification failed: " + err)
        return jsonify({"error": err}), 401

    # Session fixation defence: clear existing session before writing new one
    session.clear()
    session['user_google_id'] = user['google_id']
    session['user_email']     = user['email']
    session.permanent = True

    logging.info("[Auth] Session Created — User Authenticated: " + user['email'])
    return jsonify({"status": "success", "user": user})

# ── POST /api/session-logout ────────────────────────────────────────────────
@auth_bp.route('/api/session-logout', methods=['POST'])
def session_logout():
    if not ENABLE_GOOGLE_AUTH:
        return jsonify({"status": "success"})
    user_email = session.get('user_email', 'unknown')
    session.clear()
    logging.info("[Auth] Session cleared for: " + user_email)
    return jsonify({"status": "success"})

# ── POST /api/record-duration ───────────────────────────────────────────────
# Heartbeat ping to track active usage duration for the authenticated user.
@auth_bp.route('/api/record-duration', methods=['POST'])
def record_duration():
    if not ENABLE_GOOGLE_AUTH:
        return jsonify({"status": "ignored"}), 200

    google_id = session.get('user_google_id')
    if not google_id:
        return jsonify({"status": "unauthenticated"}), 200

    data = request.get_json(silent=True) or {}
    seconds = data.get("seconds", 30)
    try:
        seconds = int(seconds)
    except (ValueError, TypeError):
        seconds = 30

    from auth.models import record_usage_duration, get_analysis_stats
    record_usage_duration(google_id, seconds)
    stats = get_analysis_stats(google_id)
    return jsonify({"status": "success", "stats": stats})

# ── POST /api/oauth-token-login ─────────────────────────────────────────────
# Endpoint for Google Identity Services Token Client (Custom Button Popup).
# Receives access_token, fetches userinfo, creates/updates user, and sets session.
@auth_bp.route('/api/oauth-token-login', methods=['POST'])
def oauth_token_login():
    if not ENABLE_GOOGLE_AUTH:
        return jsonify({"error": "Google authentication is disabled."}), 403

    data = request.get_json(silent=True) or {}
    access_token = data.get("access_token", "").strip()
    if not access_token:
        return jsonify({"error": "Access token is required."}), 400

    try:
        req = urllib.request.Request(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {access_token}"}
        )
        with urllib.request.urlopen(req, timeout=8.0) as resp:
            info = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        logging.error(f"[Auth] userinfo HTTP {e.code}: {body}")
        return jsonify({"error": "Failed to verify access token with Google."}), 401
    except Exception as e:
        logging.error(f"[Auth] userinfo error: {str(e)}")
        return jsonify({"error": "Google authentication server unreachable."}), 500

    google_id = info.get("sub")
    email = info.get("email")
    name = info.get("name") or (email.split("@")[0] if email else "User")
    picture = info.get("picture", "")

    if not google_id or not email:
        return jsonify({"error": "Google profile missing required identity claims."}), 400

    from auth.models import create_or_update_user, get_analysis_stats
    user = create_or_update_user(google_id, email, name, picture)
    if not user:
        return jsonify({"error": "Database error saving user."}), 500

    session.clear()
    session['user_google_id'] = user['google_id']
    session['user_email']     = user['email']
    session.permanent = True

    user['stats'] = get_analysis_stats(google_id)
    logging.info(f"[Auth] OAuth Token Login Succeeded for: {user['email']}")
    return jsonify({"status": "success", "user": user})

# ── GET /api/auth-start — Redirect fallback (if GIS SDK is blocked/unconfigured) ──
@auth_bp.route('/api/auth-start', methods=['GET'])
def auth_start():
    if not ENABLE_GOOGLE_AUTH:
        return redirect('/')

    if not GOOGLE_CLIENT_SECRET:
        logging.warning("[Auth] GOOGLE_CLIENT_SECRET is missing. Server cannot perform code token exchange.")
        return redirect('/?auth_error=missing_client_secret')

    state = secrets.token_urlsafe(32)
    session['oauth_state'] = state

    host   = request.headers.get('X-Forwarded-Host') or request.host
    scheme = 'https' if (request.is_secure or request.headers.get('X-Forwarded-Proto') == 'https') else 'http'
    redirect_uri = f"{scheme}://{host}/api/auth-callback"

    params = urllib.parse.urlencode({
        'client_id':     GOOGLE_CLIENT_ID,
        'redirect_uri':  redirect_uri,
        'response_type': 'code',
        'scope':         'openid email profile',
        'access_type':   'offline',
        'prompt':        'select_account',
        'state':         state,
    })
    logging.info("[Auth] Redirect flow started. redirect_uri=" + redirect_uri)
    return redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params)

# ── GET /api/auth-callback — Redirect fallback callback ─────────────────────
@auth_bp.route('/api/auth-callback', methods=['GET'])
def auth_callback():
    if not ENABLE_GOOGLE_AUTH:
        return redirect('/')

    error = request.args.get('error')
    if error:
        logging.warning("[Auth] Google returned error: " + error)
        return redirect('/?auth_error=' + urllib.parse.quote(error))

    code  = request.args.get('code', '')
    state = request.args.get('state', '')
    stored = session.pop('oauth_state', None)

    if not state or state != stored:
        logging.warning("[Auth] CSRF state mismatch in /api/auth-callback")
        return redirect('/?auth_error=state_mismatch')
    if not code:
        return redirect('/?auth_error=no_code')

    if not GOOGLE_CLIENT_SECRET:
        logging.warning("[Auth] GOOGLE_CLIENT_SECRET missing during auth-callback")
        return redirect('/?auth_error=missing_client_secret')

    host   = request.headers.get('X-Forwarded-Host') or request.host
    scheme = 'https' if (request.is_secure or request.headers.get('X-Forwarded-Proto') == 'https') else 'http'
    redirect_uri = f"{scheme}://{host}/api/auth-callback"

    token_data = urllib.parse.urlencode({
        'code':          code,
        'client_id':     GOOGLE_CLIENT_ID,
        'client_secret': GOOGLE_CLIENT_SECRET,
        'redirect_uri':  redirect_uri,
        'grant_type':    'authorization_code',
    }).encode('utf-8')

    try:
        req = urllib.request.Request(
            'https://oauth2.googleapis.com/token',
            data=token_data, method='POST',
            headers={'Content-Type': 'application/x-www-form-urlencoded'}
        )
        with urllib.request.urlopen(req, timeout=10.0) as resp:
            token_response = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        logging.error(f"[Auth] Token exchange HTTP {e.code}: {body}")
        err_msg = "token_exchange_failed"
        try:
            err_json = json.loads(body)
            err_msg = err_json.get("error_description") or err_json.get("error") or "token_exchange_failed"
        except Exception:
            pass
        return redirect('/?auth_error=' + urllib.parse.quote(err_msg))
    except Exception as e:
        logging.error("[Auth] Token exchange error: " + str(e))
        return redirect('/?auth_error=token_exchange_failed')

    id_token_val = token_response.get('id_token', '')
    if not id_token_val:
        logging.error("[Auth] No id_token in token response")
        return redirect('/?auth_error=no_id_token')

    user, err = _verify_and_upsert(id_token_val)
    if err:
        return redirect('/?auth_error=' + urllib.parse.quote(err))

    session.clear()
    session['user_google_id'] = user['google_id']
    session['user_email']     = user['email']
    logging.info("[Auth] Redirect flow complete. User: " + user['email'])
    return redirect('/?auth_success=1')


# ── Internal: verify Google ID token + create/find user ─────────────────────
def _verify_and_upsert(id_token_val):
    """
    Verifies the Google ID token using Google's tokeninfo endpoint.
    Returns (user_dict, None) on success or (None, error_message) on failure.
    """
    try:
        url = "https://oauth2.googleapis.com/tokeninfo?id_token=" + urllib.parse.quote(id_token_val)
        with urllib.request.urlopen(url, timeout=8.0) as resp:
            claims = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        logging.error("[Auth] tokeninfo HTTP " + str(e.code))
        return None, "Failed to verify Google token."
    except (urllib.error.URLError, socket.timeout) as e:
        logging.error("[Auth] tokeninfo network error: " + str(e))
        return None, "Google authentication servers temporarily unreachable."
    except Exception as e:
        logging.error("[Auth] tokeninfo parse error: " + str(e))
        return None, "Failed to parse Google token response."

    # ── Validate claims ──────────────────────────────────────────────────────
    iss            = claims.get("iss", "")
    aud            = claims.get("aud", "")
    exp            = claims.get("exp")
    email          = claims.get("email", "")
    google_id      = claims.get("sub", "")
    email_verified = claims.get("email_verified")

    logging.info("[Auth] Token Received — validating claims for: " + email)

    if iss not in ["accounts.google.com", "https://accounts.google.com"]:
        logging.warning("[tokeninfo] Untrusted issuer")
        return None, "Authentication failed: Untrusted issuer."
    if aud != GOOGLE_CLIENT_ID:
        logging.warning(f"[tokeninfo] Audience mismatch: {aud}")
        return None, "Authentication failed: Client ID mismatch."
    # Allow 300 s of clock drift: tokeninfo `exp` is a Unix timestamp.
    # Google themselves recommend a small tolerance window for server clock skew.
    if exp is None or (float(exp) + 300) < time.time():
        logging.warning("[tokeninfo] Token expired")
        return None, "Authentication failed: Google token is expired."

    if not google_id or not email:
        return None, "Authentication failed: Missing identity claims."

    if email_verified not in [True, "true"]:
        return None, "Authentication failed: Google email not verified."

    if len(email) > 255 or not re.match(r"[^@]+@[^@]+\.[^@]+", email):
        return None, "Authentication failed: Invalid email address."

    logging.info("[Auth] Token Verification Successful for: " + email)

    # Sanitise name
    raw_name = claims.get("name") or email.split("@")[0]
    name = re.sub(r"[^\w\s\-\.\']", "", raw_name)[:100].strip() or "User"

    # Validate picture URL
    picture = claims.get("picture") or ""
    if picture and (len(picture) > 1000 or not picture.startswith("https://")):
        picture = ""

    # Create or update user in database
    from auth.models import create_or_update_user
    user = create_or_update_user(google_id, email, name, picture)
    return user, None
