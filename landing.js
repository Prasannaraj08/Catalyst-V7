/**
 * Catalyst V7 — Landing Page JavaScript
 * Handles: navbar scroll, particles, scroll reveals,
 * stat counters, FAQ accordion, mobile menu, smooth scroll.
 */

'use strict';

// ════════════════════════════════════════════ NAVBAR SCROLL ══
const navbar = document.getElementById('navbar');
window.addEventListener('scroll', () => {
  navbar.classList.toggle('scrolled', window.scrollY > 60);
}, { passive: true });

// ════════════════════════════════════════════ MOBILE MENU ══
const hamburger     = document.getElementById('hamburger');
const mobileOverlay = document.getElementById('mobileOverlay');
const overlayClose  = document.getElementById('overlayClose');
const mobileLinks   = document.querySelectorAll('.mobile-nav-link, .mobile-cta');

hamburger.addEventListener('click', () => {
  mobileOverlay.classList.add('open');
  document.body.style.overflow = 'hidden';
});

function closeMobileMenu() {
  mobileOverlay.classList.remove('open');
  document.body.style.overflow = '';
}

overlayClose.addEventListener('click', closeMobileMenu);
mobileLinks.forEach(link => link.addEventListener('click', closeMobileMenu));

// ════════════════════════════════════════ SMOOTH SCROLL ══
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', (e) => {
    const href = anchor.getAttribute('href');
    if (href === '#') return;
    const target = document.querySelector(href);
    if (target) {
      e.preventDefault();
      const offset = 80;
      const top = target.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  });
});

// ════════════════════════════════════ INTERSECTION OBSERVER ══
const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('revealed');
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

document.querySelectorAll('.reveal-fade, .reveal-up, .reveal-card, .reveal-step').forEach(el => {
  revealObserver.observe(el);
});

// ════════════════════════════════════════ STAT COUNTERS ══
function animateCounter(el) {
  const target  = parseInt(el.dataset.target, 10);
  const suffix  = el.dataset.suffix || '';
  const duration = 1800;
  const step    = 16;
  const steps   = Math.ceil(duration / step);
  let current   = 0;

  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  let i = 0;
  const timer = setInterval(() => {
    i++;
    const progress = easeOut(i / steps);
    current = Math.round(progress * target);
    el.textContent = current.toLocaleString() + suffix;
    if (i >= steps) {
      clearInterval(timer);
      el.textContent = target.toLocaleString() + suffix;
    }
  }, step);
}

const statsObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.querySelectorAll('.stat-number').forEach(animateCounter);
      statsObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.3 });

const statsBar = document.querySelector('.stats-bar');
if (statsBar) statsObserver.observe(statsBar);

// ════════════════════════════════════════ FAQ ACCORDION ══
document.querySelectorAll('.faq-question').forEach(btn => {
  btn.addEventListener('click', () => {
    const item = btn.closest('.faq-item');
    const isOpen = item.classList.contains('open');

    // Close all
    document.querySelectorAll('.faq-item.open').forEach(openItem => {
      openItem.classList.remove('open');
    });

    // Open clicked if it was closed
    if (!isOpen) item.classList.add('open');
  });
});

// Open first FAQ item by default
const firstFaq = document.querySelector('.faq-item');
if (firstFaq) firstFaq.classList.add('open');

// ════════════════════════════════════ PARTICLE CANVAS ══
const canvas = document.getElementById('heroCanvas');
const ctx    = canvas.getContext('2d');

let W, H, particles = [], animFrameId;

function resize() {
  W = canvas.width  = canvas.offsetWidth;
  H = canvas.height = canvas.offsetHeight;
}

function Particle() {
  this.x  = Math.random() * W;
  this.y  = Math.random() * H;
  this.vx = (Math.random() - 0.5) * 0.35;
  this.vy = (Math.random() - 0.5) * 0.35;
  this.r  = Math.random() * 1.5 + 0.4;
  this.alpha = Math.random() * 0.5 + 0.1;
  const palette = ['rgba(255,78,32,', 'rgba(41,98,255,', 'rgba(124,58,237,', 'rgba(255,145,0,'];
  this.color = palette[Math.floor(Math.random() * palette.length)];
}

Particle.prototype.update = function () {
  this.x += this.vx;
  this.y += this.vy;
  if (this.x < 0 || this.x > W) this.vx *= -1;
  if (this.y < 0 || this.y > H) this.vy *= -1;
};

Particle.prototype.draw = function () {
  ctx.beginPath();
  ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
  ctx.fillStyle = this.color + this.alpha + ')';
  ctx.fill();
};

function initParticles() {
  const count = Math.min(Math.floor((W * H) / 12000), 90);
  particles = Array.from({ length: count }, () => new Particle());
}

function drawConnections() {
  const maxDist = 130;
  for (let i = 0; i < particles.length; i++) {
    for (let j = i + 1; j < particles.length; j++) {
      const dx   = particles[i].x - particles[j].x;
      const dy   = particles[i].y - particles[j].y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < maxDist) {
        const alpha = (1 - dist / maxDist) * 0.12;
        ctx.beginPath();
        ctx.moveTo(particles[i].x, particles[i].y);
        ctx.lineTo(particles[j].x, particles[j].y);
        ctx.strokeStyle = `rgba(255,78,32,${alpha})`;
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
    }
  }
}

function animate() {
  ctx.clearRect(0, 0, W, H);
  particles.forEach(p => { p.update(); p.draw(); });
  drawConnections();
  animFrameId = requestAnimationFrame(animate);
}

function startParticles() {
  resize();
  initParticles();
  animate();
}

window.addEventListener('resize', () => {
  cancelAnimationFrame(animFrameId);
  resize();
  initParticles();
  animate();
}, { passive: true });

// ══════════════════════════════ HERO PREVIEW TAB CYCLE ══
const prevTabs = document.querySelectorAll('.prev-tab');
let tabIndex = 0;
if (prevTabs.length > 0) {
  setInterval(() => {
    prevTabs[tabIndex].classList.remove('active');
    tabIndex = (tabIndex + 1) % prevTabs.length;
    prevTabs[tabIndex].classList.add('active');
  }, 2400);
}

// ══════════════════════════════════════ GOOGLE SIGN IN ══

// Module-level variable for Google Identity Services.
let _gisClientId = "145097176805-qtsnj8jkjlkdagjt7e6h67cgamrk448o.apps.googleusercontent.com";
let _tokenClient = null;

function _initGoogleTokenClient(clientId) {
  if (_tokenClient) return;
  const cId = clientId || _gisClientId;
  if (!cId || !window.google || !google.accounts || !google.accounts.oauth2) return;

  try {
    _tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: cId,
      scope: 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile',
      callback: (tokenResp) => {
        if (tokenResp.error) {
          console.warn('[Auth] Token error:', tokenResp.error);
          if (tokenResp.error !== 'popup_closed_by_user') {
            showToast('Sign-in cancelled or interrupted: ' + tokenResp.error, 'info');
          }
          return;
        }
        if (tokenResp.access_token) {
          showToast('Authenticating with Catalyst...', 'info');
          fetch('/api/oauth-token-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ access_token: tokenResp.access_token })
          })
          .then(r => r.ok ? r.json() : r.json().then(e => Promise.reject(e.error || 'Login failed')))
          .then(data => {
            if (data.status === 'success' && data.user) {
              console.log('[Auth] Login successful for:', data.user.email);
              try { localStorage.setItem('catalyst_user', JSON.stringify(data.user)); } catch (e) {}
              showToast('Welcome, ' + (data.user.name || data.user.email) + '!', 'success');
              _showSignedInState(data.user);
            }
          })
          .catch(err => {
            console.error('[Auth] Sign-in error:', err);
            showToast('Sign-in failed: ' + err, 'error');
          });
        }
      }
    });
    console.log('[Auth] Google OAuth2 Token Client initialized successfully.');
  } catch (err) {
    console.error('[Auth] Token client init exception:', err);
  }
}

window.onGsiLoaded = function() {
  console.log('[Auth] GIS SDK loaded from Google CDN.');
  _initGoogleTokenClient(_gisClientId);
};

/**
 * Unified sign-in handler for visible Google buttons.
 * Directly opens Google's standard account picker popup.
 */
function handleGoogleSignIn() {
  if (!_tokenClient && window.google && google.accounts && google.accounts.oauth2) {
    _initGoogleTokenClient(_gisClientId);
  }

  if (_tokenClient) {
    try {
      _tokenClient.requestAccessToken({ prompt: 'select_account' });
      return;
    } catch (e) {
      console.warn('[Auth] requestAccessToken failed, will retry:', e);
    }
  }

  // If token client is not yet ready (SDK script still loading), poll quickly and launch immediately
  showToast('Connecting to Google authentication...', 'info');
  let attempts = 0;
  const timer = setInterval(() => {
    attempts++;
    if (!_tokenClient && window.google && google.accounts && google.accounts.oauth2) {
      _initGoogleTokenClient(_gisClientId);
    }
    if (_tokenClient) {
      clearInterval(timer);
      try {
        _tokenClient.requestAccessToken({ prompt: 'select_account' });
      } catch (e) {
        console.error('[Auth] Delayed requestAccessToken error:', e);
      }
    } else if (attempts >= 15) {
      clearInterval(timer);
      showToast('Google Sign-In service could not be loaded. Please check adblocker or connection.', 'error');
    }
  }, 200);
}
window.handleGoogleSignIn = handleGoogleSignIn;

// Backward-compatible GIS credential response handler
function handleCredentialResponse(response) {
  if (!response || !response.credential) return;

  showToast('Authenticating with Catalyst...', 'info');

  fetch('/api/session-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id_token: response.credential })
  })
  .then(r => r.ok ? r.json() : r.json().then(e => Promise.reject(e.error || 'Login failed')))
  .then(data => {
    if (data.status === 'success' && data.user) {
      console.log('[Auth] Login successful for:', data.user.email);
      try { localStorage.setItem('catalyst_user', JSON.stringify(data.user)); } catch (e) {}
      showToast('Welcome, ' + (data.user.name || data.user.email) + '!', 'success');
      _showSignedInState(data.user);
    }
  })
  .catch(err => {
    console.error('[Auth] Sign-in error:', err);
    showToast('Sign-in failed: ' + err, 'error');
  });
}
window.handleCredentialResponse = handleCredentialResponse;

function _getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  if (parts[0] && parts[0][0]) return parts[0][0].toUpperCase();
  return '?';
}

let _usageHeartbeatTimer = null;

function _updateLiveStats(stats) {
  if (!stats) return;
  const fEl = document.getElementById('execFilesCount');
  const rEl = document.getElementById('execReportsCount');
  const dEl = document.getElementById('execDurationCount');
  if (fEl) fEl.textContent = stats.total_uploads ?? 0;
  if (rEl) rEl.textContent = stats.total_analyses ?? 0;
  if (dEl) dEl.textContent = stats.formatted_duration || '0 min';

  const nfEl = document.getElementById('navStatFiles');
  const nrEl = document.getElementById('navStatReports');
  const ndEl = document.getElementById('navStatDuration');
  if (nfEl) nfEl.textContent = stats.total_uploads ?? 0;
  if (nrEl) nrEl.textContent = stats.total_analyses ?? 0;
  if (ndEl) ndEl.textContent = stats.formatted_duration || '0m';

  const mobSummary = document.getElementById('mobileUserStatsSummary');
  if (mobSummary) {
    mobSummary.textContent = `${stats.total_uploads ?? 0} Datasets • ${stats.formatted_duration || '0 min'} active`;
  }
}

function startUsageHeartbeat() {
  if (_usageHeartbeatTimer) return;
  _usageHeartbeatTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      fetch('/api/record-duration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds: 30 })
      })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && data.stats) {
          _updateLiveStats(data.stats);
        }
      })
      .catch(() => {});
    }
  }, 30000);
}

function _showSignedInState(user) {
  // Hide hero CTA row (includes the Google sign-in button); show signed-in card
  const ctaRow = document.getElementById('heroCtas');
  if (ctaRow) ctaRow.style.display = 'none';

  // Also hide the standalone hero sign-in button if it's outside heroCtas
  const heroSignInBtn = document.getElementById('heroGoogleSignInBtn');
  if (heroSignInBtn) heroSignInBtn.style.display = 'none';

  const initials = _getInitials(user.name || user.email || 'User');

  const card = document.getElementById('heroUserCard');
  if (card) {
    const avatarImg = document.getElementById('heroUserAvatar');
    const avatarInitials = document.getElementById('heroUserInitials');
    if (user.picture) {
      if (avatarImg) {
        avatarImg.src = user.picture;
        avatarImg.style.display = 'block';
        avatarImg.onerror = () => {
          avatarImg.style.display = 'none';
          if (avatarInitials) { avatarInitials.textContent = initials; avatarInitials.style.display = 'flex'; }
        };
      }
      if (avatarInitials) avatarInitials.style.display = 'none';
    } else {
      if (avatarImg) avatarImg.style.display = 'none';
      if (avatarInitials) { avatarInitials.textContent = initials; avatarInitials.style.display = 'flex'; }
    }

    const nameSpan = document.getElementById('heroUserName');
    if (nameSpan) nameSpan.textContent = user.name || (user.email ? user.email.split('@')[0] : 'Analyst');

    const emailSpan = document.getElementById('heroUserEmail');
    if (emailSpan) emailSpan.textContent = user.email || '';

    // Populate the 3-Metric Analytics Grid
    if (user.stats) {
      _updateLiveStats(user.stats);
    }

    card.style.display = 'block';
  }

  // Update mobile drawer menu state
  const mobSec = document.getElementById('mobileUserSection');
  const mobSignOut = document.getElementById('mobileSignOutItem');
  if (mobSec) {
    mobSec.style.display = 'block';
    const mobName = document.getElementById('mobileUserName');
    if (mobName) mobName.textContent = user.name || user.email || 'User';
    const mobAv = document.getElementById('mobileUserAvatar');
    const mobInit = document.getElementById('mobileUserInitials');
    if (user.picture) {
      if (mobAv) {
        mobAv.src = user.picture;
        mobAv.style.display = 'block';
        mobAv.onerror = () => {
          mobAv.style.display = 'none';
          if (mobInit) { mobInit.textContent = initials; mobInit.style.display = 'flex'; }
        };
      }
      if (mobInit) mobInit.style.display = 'none';
    } else {
      if (mobAv) mobAv.style.display = 'none';
      if (mobInit) { mobInit.textContent = initials; mobInit.style.display = 'flex'; }
    }
  }
  if (mobSignOut) mobSignOut.style.display = 'block';

  // Desktop navbar — hide the entire sign-in container, show user container
  const navSignIn = document.getElementById('googleAuthContainer');
  const navUser   = document.getElementById('googleUserContainer');
  if (navSignIn) navSignIn.style.display = 'none';
  if (navUser) {
    navUser.style.display = 'block';

    const av = document.getElementById('userAvatar');
    const avInitials = document.getElementById('userAvatarInitials');
    if (user.picture) {
      if (av) {
        av.src = user.picture;
        av.style.display = 'block';
        av.onerror = () => {
          av.style.display = 'none';
          if (avInitials) { avInitials.textContent = initials; avInitials.style.display = 'flex'; }
        };
      }
      if (avInitials) avInitials.style.display = 'none';
    } else {
      if (av) av.style.display = 'none';
      if (avInitials) { avInitials.textContent = initials; avInitials.style.display = 'flex'; }
    }

    // Visible username in navbar pill
    const navName = document.getElementById('navUserName');
    if (navName) {
      navName.textContent = user.name || (user.email ? user.email.split('@')[0] : 'User');
    }

    const dpAv = document.getElementById('dropdownAvatar');
    const dpInitials = document.getElementById('dropdownAvatarInitials');
    if (user.picture) {
      if (dpAv) {
        dpAv.src = user.picture;
        dpAv.style.display = 'block';
        dpAv.onerror = () => {
          dpAv.style.display = 'none';
          if (dpInitials) { dpInitials.textContent = initials; dpInitials.style.display = 'flex'; }
        };
      }
      if (dpInitials) dpInitials.style.display = 'none';
    } else {
      if (dpAv) dpAv.style.display = 'none';
      if (dpInitials) { dpInitials.textContent = initials; dpInitials.style.display = 'flex'; }
    }

    const dpName = document.getElementById('dropdownUserName');
    const dpEmail = document.getElementById('dropdownUserEmail');
    if (dpName) dpName.textContent = user.name || 'User';
    if (dpEmail) dpEmail.textContent = user.email || '';

    const sb = document.getElementById('signOutBtn');
    if (sb) sb.onclick = handleSignOut;
  }

  // Start continuous active session usage tracking
  startUsageHeartbeat();
}

function handleSignOut() {
  try { localStorage.removeItem('catalyst_user'); } catch (e) {}
  fetch('/api/session-logout', { method: 'POST' })
    .then(() => {
      if (window.google && google.accounts && google.accounts.id)
        google.accounts.id.disableAutoSelect();
      window.location.reload();
    })
    .catch(() => window.location.reload());
}
window.handleSignOut = handleSignOut;

function toggleDropdown(event) {
  if (event) event.stopPropagation();
  const dropdown = document.getElementById('navUserDropdown');
  const btn = document.getElementById('navUserAvatarBtn');
  if (!dropdown) return;

  const isExpanded = btn && btn.getAttribute('aria-expanded') === 'true';
  if (btn) btn.setAttribute('aria-expanded', !isExpanded);
  dropdown.classList.toggle('show');
}
window.toggleDropdown = toggleDropdown;

window.addEventListener('click', (event) => {
  const dropdown = document.getElementById('navUserDropdown');
  const btn = document.getElementById('navUserAvatarBtn');
  if (dropdown && dropdown.classList.contains('show')) {
    if (!dropdown.contains(event.target) && !btn.contains(event.target)) {
      dropdown.classList.remove('show');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  }
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    const dropdown = document.getElementById('navUserDropdown');
    const btn = document.getElementById('navUserAvatarBtn');
    if (dropdown && dropdown.classList.contains('show')) {
      dropdown.classList.remove('show');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  }
});

function showToast(msg, type) {
  var t = document.getElementById('authToast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'authToast';
    t.className = 'auth-toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = 'auth-toast' + (type ? ' ' + type : '');
  void t.offsetWidth;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 4500);
}

/**
 * Initializes GIS and renders the sign-in buttons using the provided client ID.
 * Idempotent — will not re-initialize if already done.
 */
function _renderGoogleButtons(clientId) {
  if (_gisInitialized) return;
  if (!clientId) return;
  if (!window.google || !google.accounts || !google.accounts.id) return;

  try {
    google.accounts.id.initialize({
      client_id: clientId,
      callback: handleCredentialResponse
    });

    const heroEl = document.getElementById('googleSignInHeroDiv');
    if (heroEl) {
      heroEl.style.display = 'block';
      google.accounts.id.renderButton(heroEl, {
        theme: 'outline',
        size: 'large',
        type: 'standard',
        text: 'signin_with',
        shape: 'rectangular',
        width: 250
      });
    }

    const navEl = document.getElementById('googleSignInNavDiv');
    if (navEl) {
      navEl.style.display = 'block';
      google.accounts.id.renderButton(navEl, {
        theme: 'outline',
        size: 'medium',
        type: 'standard',
        text: 'signin',
        shape: 'rectangular',
        width: 130
      });
    }

    _gisInitialized = true;
    console.log('[Auth] GIS buttons rendered successfully.');
  } catch (err) {
    console.warn('[Auth] GIS render notice:', err);
  }
}

// ── INIT ON LOAD ──
window.addEventListener('load', () => {
  startParticles();

  document.querySelectorAll('.hero .reveal-fade, .hero .reveal-up')
    .forEach((el, i) => setTimeout(() => el.classList.add('revealed'), 100 + i * 130));

  // Step 0: URL Parameter Diagnostics & Clean-up
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const authErr = urlParams.get('auth_error');
    const authSuccess = urlParams.get('auth_success');

    if (authErr) {
      let userMsg = 'Sign-in incomplete. Please click "Sign in with Google" directly to authenticate.';
      if (authErr === 'token_exchange_failed' || authErr === 'missing_client_secret') {
        userMsg = 'Direct popup sign-in enabled: Click "Sign in with Google" to log in instantly.';
      } else if (authErr === 'state_mismatch') {
        userMsg = 'Session timed out. Please click "Sign in with Google" to connect.';
      } else {
        userMsg = 'Notice: ' + decodeURIComponent(authErr).replace(/_/g, ' ');
      }
      showToast(userMsg, 'info');

      // Clean query parameter from browser address bar immediately
      const cleanUrl = window.location.pathname + (window.location.hash || '');
      window.history.replaceState({}, document.title, cleanUrl);
    } else if (authSuccess) {
      showToast('Signed in successfully! Welcome to Catalyst V7.', 'success');
      const cleanUrl = window.location.pathname + (window.location.hash || '');
      window.history.replaceState({}, document.title, cleanUrl);
    }
  } catch (paramErr) {
    console.warn('[Auth] URL param check error:', paramErr);
  }

  // Step 1: Fetch client ID from backend (single source of truth).
  // Step 2: Once we have the ID, try to render GIS buttons immediately
  //         and poll until the GIS SDK script has loaded.
  fetch('/api/client-config')
    .then(r => r.ok ? r.json() : null)
    .then(cfg => {
      if (!cfg || !cfg.enabled || !cfg.google_client_id) {
        console.log('[Auth] Google auth disabled or client-config unavailable.');
        return;
      }

      _gisClientId = cfg.google_client_id;
      _initGoogleTokenClient(_gisClientId);

      // Poll until GIS SDK loads (loaded async in head)
      let polls = 0;
      const maxPolls = 20; // 20 × 300ms = 6s max wait
      const timer = setInterval(() => {
        polls++;
        if (_tokenClient || polls >= maxPolls) {
          clearInterval(timer);
          return;
        }
        _initGoogleTokenClient(_gisClientId);
      }, 300);
    })
    .catch(err => console.warn('[Auth] client-config fetch failed:', err));

  // Step 3: Instant Local SSO Boot & Continuous Server Sync
  try {
    const cached = localStorage.getItem('catalyst_user');
    if (cached) {
      const u = JSON.parse(cached);
      if (u && (u.email || u.google_id)) {
        _showSignedInState(u);
      }
    }
  } catch (e) {}

  fetch('/api/me')
    .then(r => r.ok ? r.json() : null)
    .then(state => {
      if (state && state.authenticated) {
        try { localStorage.setItem('catalyst_user', JSON.stringify(state)); } catch (e) {}
        _showSignedInState(state);
      } else {
        try { localStorage.removeItem('catalyst_user'); } catch (e) {}
        _showSignedOutState();
      }
    })
    .catch(err => console.log('[Auth] Session check silent:', err));
});

function _showSignedOutState() {
  const ctaRow = document.getElementById('heroCtas');
  if (ctaRow) ctaRow.style.display = 'flex';

  const heroSignInBtn = document.getElementById('heroGoogleSignInBtn');
  if (heroSignInBtn) heroSignInBtn.style.display = 'inline-flex';

  const card = document.getElementById('heroUserCard');
  if (card) card.style.display = 'none';

  const navSignIn = document.getElementById('googleAuthContainer');
  const navUser   = document.getElementById('googleUserContainer');
  if (navSignIn) navSignIn.style.display = 'flex';
  if (navUser) navUser.style.display = 'none';

  const mobSec = document.getElementById('mobileUserSection');
  const mobSignOut = document.getElementById('mobileSignOutItem');
  if (mobSec) mobSec.style.display = 'none';
  if (mobSignOut) mobSignOut.style.display = 'none';
}

// Early boot: attempt instant SSO render as soon as DOM is interactive
document.addEventListener('DOMContentLoaded', () => {
  try {
    const cached = localStorage.getItem('catalyst_user');
    if (cached) {
      const u = JSON.parse(cached);
      if (u && (u.email || u.google_id)) {
        _showSignedInState(u);
      }
    }
  } catch (e) {}
});
