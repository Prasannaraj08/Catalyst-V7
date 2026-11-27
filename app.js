/*
  Catalyst V7 - Frontend Client Engine
  Interacts with the Flask Python backend endpoints for file parsing, Groq processing, chat, and PDF exporting.
*/

// =========================================================================
//  DIRECT GROQ API KEY PLACEMENT (Paste your 'gsk_' key inside the quotes)
// =========================================================================
const GROQ_API_KEY = "";
// =========================================================================

// Application State Variables
let datasetTelemetry = null;
let currentReportPage = 1;
let isolatedPages = { 1: "", 2: "", 3: "", 4: "", 5: "", 6: "" };
let rawFullReport = "";
let groqApiKey = GROQ_API_KEY || localStorage.getItem("groq_api_key") || "";
let commonChatHistory = [];
let fileStates = {};
let activeFilename = null;

// DOM Elements
const elements = {
  appContainer: document.querySelector(".app-container"),
  liveClock: document.getElementById("live-clock"),
  
  tabControl: document.getElementById("tab-control"),
  tabChat: document.getElementById("tab-chat"),
  tabReport: document.getElementById("tab-report"),
  loadingViewport: document.getElementById("loading-viewport"),
  
  dropZone: document.getElementById("drop-zone"),
  browseBtn: document.getElementById("browse-btn"),
  fileInput: document.getElementById("file-input"),
  fileInfoBox: document.getElementById("file-info-box"),
  clearFilesBtn: document.getElementById("clear-files-btn"),
  activeFilesCount: document.getElementById("active-files-count"),
  activeFilesList: document.getElementById("active-files-list"),
  
  generateReportBtn: document.getElementById("generate-report-btn"),
  progressContainer: document.getElementById("progress-container"),
  progressFill: document.querySelector(".progress-bar-fill"),
  progressLabel: document.getElementById("progress-label"),
  
  viewportTitle: document.getElementById("viewport-title"),
  chatViewport: document.getElementById("chat-viewport"),
  chatMessages: document.getElementById("chat-messages"),
  chatInput: document.getElementById("chat-input"),
  chatSend: document.getElementById("chat-send"),
  chatAttachBtn: document.getElementById("chat-attach-btn"),
  chatFileInput: document.getElementById("chat-file-input"),
  
  reportViewport: document.getElementById("report-viewport"),
  reportPrevBtn: document.getElementById("report-prev-btn"),
  reportNextBtn: document.getElementById("report-next-btn"),
  reportPageIndicator: document.getElementById("report-page-indicator"),
  reportCopyBtn: document.getElementById("report-copy-btn"),
  reportPdfBtn: document.getElementById("report-pdf-btn"),
  
  dashboardHeader: document.getElementById("dashboard-header"),
  dashboardTabs: document.getElementById("dashboard-tabs"),
  dashboardTabPane: document.getElementById("dashboard-tab-pane"),
  kpiHealth: document.getElementById("kpi-health"),
  kpiRows: document.getElementById("kpi-rows"),
  kpiCols: document.getElementById("kpi-cols"),
  dashFilename: document.getElementById("dash-filename"),
  dashDomainBadge: document.getElementById("dash-domain-badge"),
  
  statusBarLeft: document.getElementById("status-bar-left")
};

// Current authenticated user state
let currentUser = null;
let _studioGisInitialized = false;

// Initialize Application
document.addEventListener("DOMContentLoaded", () => {
  initClock();
  initIngestionHandlers();
  initViewports();
  initChatEngine();
  initStudioAuth();
});

// ─────────────────────────────────────────────────────────────────────────
//  CLOCK & STATUS UTILITIES
// ─────────────────────────────────────────────────────────────────────────
function initClock() {
  const updateClock = () => {
    const now = new Date();
    const options = { 
      weekday: 'long', 
      day: '2-digit', 
      month: 'short', 
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false 
    };
    const formattedDate = now.toLocaleDateString('en-GB', options).replace(/,/g, '');
    elements.liveClock.textContent = formattedDate;
  };
  updateClock();
  setInterval(updateClock, 1000);
}

function updateStatus(message) {
  elements.statusBarLeft.textContent = message.toUpperCase();
}

// ─────────────────────────────────────────────────────────────────────────
//  🔐 STUDIO AUTHENTICATION & USER PROFILE ENGINE
// ─────────────────────────────────────────────────────────────────────────
function _getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  if (parts[0] && parts[0][0]) return parts[0][0].toUpperCase();
  return '?';
}

function initStudioAuth() {
  // Instant SSO boot from local cache
  try {
    const cached = localStorage.getItem('catalyst_user');
    if (cached) {
      const u = JSON.parse(cached);
      if (u && (u.email || u.google_id)) {
        currentUser = u;
        applyStudioAuthState(u);
      }
    }
  } catch (e) {}

  // Fetch current authenticated user session and synchronize
  fetch('/api/me')
    .then(r => r.ok ? r.json() : null)
    .then(user => {
      if (user && user.authenticated) {
        currentUser = user;
        try { localStorage.setItem('catalyst_user', JSON.stringify(user)); } catch (e) {}
        applyStudioAuthState(user);
      } else {
        currentUser = null;
        try { localStorage.removeItem('catalyst_user'); } catch (e) {}
        applyStudioAuthState(null);
        initStudioGis();
      }
    })
    .catch(err => {
      console.log('[Studio Auth] Running in guest mode:', err);
      if (!currentUser) {
        applyStudioAuthState(null);
      }
      initStudioGis();
    });

  // Close user dropdown if clicked outside
  window.addEventListener('click', (event) => {
    const dropdown = document.getElementById('studioUserDropdown');
    const btn = document.getElementById('studioUserPillBtn');
    if (dropdown && dropdown.classList.contains('show')) {
      if (!dropdown.contains(event.target) && !btn.contains(event.target)) {
        dropdown.classList.remove('show');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const dropdown = document.getElementById('studioUserDropdown');
      const btn = document.getElementById('studioUserPillBtn');
      if (dropdown && dropdown.classList.contains('show')) {
        dropdown.classList.remove('show');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }
    }
  });
}

function applyStudioAuthState(user) {
  const userContainer = document.getElementById('studioUserContainer');
  const guestContainer = document.getElementById('studioGuestContainer');
  const cloudStatusText = document.getElementById('cloud-status-text');

  if (user && user.authenticated) {
    if (userContainer) userContainer.style.display = 'flex';
    if (guestContainer) guestContainer.style.display = 'none';

    const initials = _getInitials(user.name || user.email || 'User');

    // Header Pill
    const avImg = document.getElementById('studioUserAvatar');
    const avInit = document.getElementById('studioUserInitials');
    const nameEl = document.getElementById('studioUserName');

    if (nameEl) nameEl.textContent = user.name || (user.email ? user.email.split('@')[0] : 'Analyst');

    if (user.picture) {
      if (avImg) {
        avImg.src = user.picture;
        avImg.style.display = 'block';
        avImg.onerror = () => {
          avImg.style.display = 'none';
          if (avInit) { avInit.textContent = initials; avInit.style.display = 'flex'; }
        };
      }
      if (avInit) avInit.style.display = 'none';
    } else {
      if (avImg) avImg.style.display = 'none';
      if (avInit) { avInit.textContent = initials; avInit.style.display = 'flex'; }
    }

    // Dropdown Profile Details
    const dropImg = document.getElementById('studioDropAvatar');
    const dropInit = document.getElementById('studioDropInitials');
    const dropName = document.getElementById('studioDropName');
    const dropEmail = document.getElementById('studioDropEmail');
    const statUploads = document.getElementById('statUploadsCount');
    const statReports = document.getElementById('statReportsCount');
    const statDuration = document.getElementById('statDurationCount');

    if (dropName) dropName.textContent = user.name || 'Enterprise Analyst';
    if (dropEmail) dropEmail.textContent = user.email || '';
    if (statUploads) statUploads.textContent = (user.stats && user.stats.total_uploads) || 0;
    if (statReports) statReports.textContent = (user.stats && user.stats.total_analyses) || 0;
    if (statDuration) statDuration.textContent = (user.stats && user.stats.formatted_duration) || '0m';

    if (user.picture) {
      if (dropImg) {
        dropImg.src = user.picture;
        dropImg.style.display = 'block';
        dropImg.onerror = () => {
          dropImg.style.display = 'none';
          if (dropInit) { dropInit.textContent = initials; dropInit.style.display = 'flex'; }
        };
      }
      if (dropInit) dropInit.style.display = 'none';
    } else {
      if (dropImg) dropImg.style.display = 'none';
      if (dropInit) { dropInit.textContent = initials; dropInit.style.display = 'flex'; }
    }

    // Start studio session duration heartbeat
    startStudioUsageHeartbeat();

    // Cloud Status
    if (cloudStatusText) cloudStatusText.textContent = 'CLOUD SYNCED';

    // Status bar
    if (elements.statusBarLeft) {
      elements.statusBarLeft.textContent = `AUTHENTICATED: ${(user.email || 'USER').toUpperCase()} • CLOUD WORKSPACE ACTIVE • ENTERPRISE TIER`;
    }

    // Personalize Assistant Welcome Message
    const firstMsgContent = document.querySelector('#chat-messages .chat-message.assistant .message-content');
    if (firstMsgContent && commonChatHistory.length === 0) {
      const firstName = (user.name || 'Analyst').split(' ')[0];
      firstMsgContent.innerHTML = `
        <p>Welcome back, <strong class="highlight-orange">${firstName}</strong>! 👋</p>
        <p>Your <strong class="highlight-orange">Enterprise Workspace</strong> is authenticated and synced. I am your strategic AI Business Intelligence Assistant. Ingest any dataset to generate a 6-section briefing or ask strategic questions.</p>
      `;
    }

    // Author badge in dashboard
    const authorBadge = document.getElementById('dash-author-badge');
    if (authorBadge) {
      authorBadge.innerHTML = `<i class="fa-solid fa-user-check"></i> Analyst: ${user.name || user.email}`;
      authorBadge.style.borderColor = '#00e676';
      authorBadge.style.color = '#00e676';
    }
  } else {
    // Guest Mode
    if (userContainer) userContainer.style.display = 'none';
    if (guestContainer) guestContainer.style.display = 'flex';
    if (cloudStatusText) cloudStatusText.textContent = 'LOCAL ENGINE';

    if (elements.statusBarLeft) {
      elements.statusBarLeft.textContent = 'GUEST SESSION • LOCAL STORAGE ONLY • SIGN IN TO SYNC TO ACCOUNT';
    }

    const authorBadge = document.getElementById('dash-author-badge');
    if (authorBadge) {
      authorBadge.innerHTML = `<i class="fa-solid fa-user-astronaut"></i> Analyst: Guest Mode`;
      authorBadge.style.borderColor = '#ff4e20';
      authorBadge.style.color = '#ff9100';
    }
  }
}

function toggleStudioDropdown(event) {
  event.stopPropagation();
  const dropdown = document.getElementById('studioUserDropdown');
  const btn = document.getElementById('studioUserPillBtn');
  if (!dropdown) return;
  const isExpanded = btn && btn.getAttribute('aria-expanded') === 'true';
  if (btn) btn.setAttribute('aria-expanded', !isExpanded);
  dropdown.classList.toggle('show');
}
window.toggleStudioDropdown = toggleStudioDropdown;

let _studioUsageTimer = null;
function startStudioUsageHeartbeat() {
  if (_studioUsageTimer) return;
  _studioUsageTimer = setInterval(() => {
    if (currentUser && document.visibilityState === 'visible') {
      fetch('/api/record-duration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds: 30 })
      })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && data.stats) {
          if (currentUser) currentUser.stats = data.stats;
          const statUploads = document.getElementById('statUploadsCount');
          const statReports = document.getElementById('statReportsCount');
          const statDur = document.getElementById('statDurationCount');
          if (statUploads) statUploads.textContent = data.stats.total_uploads ?? 0;
          if (statReports) statReports.textContent = data.stats.total_analyses ?? 0;
          if (statDur) statDur.textContent = data.stats.formatted_duration || '0m';
        }
      })
      .catch(() => {});
    }
  }, 30000);
}

function handleStudioSignOut() {
  try { localStorage.removeItem('catalyst_user'); } catch (e) {}
  fetch('/api/session-logout', { method: 'POST' })
    .then(() => {
      if (window.google && google.accounts && google.accounts.id) {
        google.accounts.id.disableAutoSelect();
      }
      currentUser = null;
      window.location.reload();
    })
    .catch(() => window.location.reload());
}
window.handleStudioSignOut = handleStudioSignOut;

let _studioTokenClient = null;

function _initStudioTokenClient(clientId) {
  if (_studioTokenClient) return;
  const cId = clientId || "145097176805-qtsnj8jkjlkdagjt7e6h67cgamrk448o.apps.googleusercontent.com";
  if (!window.google || !google.accounts || !google.accounts.oauth2) return;

  try {
    _studioTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: cId,
      scope: 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile',
      callback: (tokenResp) => {
        if (tokenResp.error) {
          console.warn('[Studio Auth] Token error:', tokenResp.error);
          if (tokenResp.error !== 'popup_closed_by_user') {
            updateStatus("Google sign-in cancelled or interrupted.");
          }
          return;
        }
        if (tokenResp.access_token) {
          updateStatus("Connecting Google Account...");

          fetch('/api/oauth-token-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ access_token: tokenResp.access_token })
          })
          .then(r => r.ok ? r.json() : r.json().then(e => Promise.reject(e.error || 'Login failed')))
          .then(data => {
            if (data.status === 'success' && data.user) {
              currentUser = data.user;
              try { localStorage.setItem('catalyst_user', JSON.stringify(data.user)); } catch (e) {}
              applyStudioAuthState(data.user);
              updateStatus("Welcome, " + (data.user.name || data.user.email) + "! Account connected.");
            }
          })
          .catch(err => {
            console.error('[Studio Auth] Login failed:', err);
            alert('Failed to connect Google account: ' + err);
          });
        }
      }
    });
    console.log('[Studio Auth] Studio Token Client initialized successfully.');
  } catch (err) {
    console.error('[Studio Auth] Token client init error:', err);
  }
}

window.onGsiLoaded = function() {
  console.log('[Studio Auth] GIS SDK loaded from Google CDN.');
  _initStudioTokenClient();
};

function initStudioGis() {
  fetch('/api/client-config')
    .then(r => r.ok ? r.json() : null)
    .then(cfg => {
      const clientId = (cfg && cfg.google_client_id) || "145097176805-qtsnj8jkjlkdagjt7e6h67cgamrk448o.apps.googleusercontent.com";
      _initStudioTokenClient(clientId);

      let polls = 0;
      const timer = setInterval(() => {
        polls++;
        if (_studioTokenClient || polls >= 15) {
          clearInterval(timer);
          return;
        }
        _initStudioTokenClient(clientId);
      }, 400);
    })
    .catch(() => _initStudioTokenClient());
}

function handleStudioSignIn() {
  if (!_studioTokenClient && window.google && google.accounts && google.accounts.oauth2) {
    _initStudioTokenClient();
  }

  if (_studioTokenClient) {
    try {
      _studioTokenClient.requestAccessToken({ prompt: 'select_account' });
      return;
    } catch (e) {
      console.warn('[Studio Auth] requestAccessToken error:', e);
    }
  }

  updateStatus("Connecting to Google authentication service...");
  let attempts = 0;
  const timer = setInterval(() => {
    attempts++;
    if (!_studioTokenClient && window.google && google.accounts && google.accounts.oauth2) {
      _initStudioTokenClient();
    }
    if (_studioTokenClient) {
      clearInterval(timer);
      try {
        _studioTokenClient.requestAccessToken({ prompt: 'select_account' });
      } catch (e) {
        console.error('[Studio Auth] Delayed requestAccessToken error:', e);
      }
    } else if (attempts >= 15) {
      clearInterval(timer);
      alert("Google Sign-In service could not be loaded. Please check your browser extensions (e.g. adblocker) or network connection.");
    }
  }, 200);
}
window.handleStudioSignIn = handleStudioSignIn;

function showIngestionLoading(filename) {
  // Save current viewport state to restore it later
  const wasChat = elements.chatViewport.classList.contains("hidden") === false;
  
  // Store the previous state on the loading element itself
  elements.loadingViewport.setAttribute("data-prev-view", wasChat ? "chat" : "report");
  
  // Hide active viewports
  elements.chatViewport.classList.add("hidden");
  elements.reportViewport.classList.add("hidden");
  
  // Show loading viewport
  elements.loadingViewport.classList.remove("hidden");
  
  // Update header title
  elements.viewportTitle.textContent = `File Staged: ${filename}`;
  
  // Update status bar
  updateStatus("RUNNING MATH PROCESSING AND COMPILING COLUMN PROFILES...");
}

function hideIngestionLoading() {
  elements.loadingViewport.classList.add("hidden");
  
  // Restore previous viewport
  const prevView = elements.loadingViewport.getAttribute("data-prev-view") || "chat";
  if (prevView === "chat") {
    elements.chatViewport.classList.remove("hidden");
    elements.viewportTitle.textContent = "Catalyst AI Assistant";
  } else {
    elements.reportViewport.classList.remove("hidden");
    elements.viewportTitle.textContent = "Catalyst Business Report";
  }
}



// ─────────────────────────────────────────────────────────────────────────
//  DATASET INGESTION HANDLERS (Delegated to Python server)
// ─────────────────────────────────────────────────────────────────────────
function initIngestionHandlers() {
  const dropZone = elements.dropZone;

  elements.browseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    elements.fileInput.click();
  });

  elements.fileInput.addEventListener("change", (e) => {
    const files = e.target.files;
    if (files.length > 0) uploadMultipleFiles(files);
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("dragover");
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    const files = e.dataTransfer.files;
    if (files.length > 0) uploadMultipleFiles(files);
  });

  elements.clearFilesBtn.addEventListener("click", () => {
    if (confirm("Are you sure you want to clear all uploaded files?")) {
      clearAllFilesOnServer();
    }
  });

  // ── Recovery Modal Listeners ──────────────────────────────────────────
  document.getElementById("recovery-close-btn").addEventListener("click", closeRecoveryModal);
  document.getElementById("action-cancel-upload").addEventListener("click", closeRecoveryModal);

  document.getElementById("action-optimize-auto").addEventListener("click", () => {
    if (!activeFileRef) return;
    
    // Auto optimize: drop empty/duplicate columns, keep first 100, sample rows
    const cleanHeaders = [];
    const cleanColIndices = [];
    for (let i = 0; i < activeHeadersRef.length; i++) {
      const colName = activeHeadersRef[i] || `Column_${i + 1}`;
      if (!activeEmptyColsRef.includes(colName)) {
        cleanHeaders.push(colName);
        cleanColIndices.push(i);
      }
    }
    
    const uniqueHeaders = [];
    const uniqueColIndices = [];
    const seenHeaders = new Set();
    for (let i = 0; i < cleanHeaders.length; i++) {
      const h = cleanHeaders[i].trim().toLowerCase();
      if (!seenHeaders.has(h)) {
        seenHeaders.add(h);
        uniqueHeaders.push(cleanHeaders[i]);
        uniqueColIndices.push(cleanColIndices[i]);
      }
    }
    
    const finalHeaders = uniqueHeaders.slice(0, 100);
    const finalColIndices = uniqueColIndices.slice(0, 100);
    
    const finalRows = [];
    for (let i = 0; i < activeRowsRef.length; i++) {
      const newRow = finalColIndices.map(colIdx => activeRowsRef[i][colIdx]);
      finalRows.push(newRow);
    }
    
    const sampledRows = smartSample(finalRows, TARGET_SAMPLE_ROWS);
    const csvName = activeFileRef.name.replace(/\.(xlsx?|xls)$/i, '_optimized.csv');
    const blob = rowsToCSVBlob(finalHeaders, sampledRows);
    
    closeRecoveryModal();
    showIngestionLoading(activeFileRef.name);
    doUploadDirect(blob, csvName, activeRowsRef.length, sampledRows.length, activeFileRef);
  });

  document.getElementById("action-select-columns").addEventListener("click", () => {
    document.getElementById("column-selector-panel").classList.remove("hidden");
    document.getElementById("action-optimize-auto").classList.add("hidden");
    document.getElementById("action-apply-custom-opt").classList.remove("hidden");
  });

  document.getElementById("action-preview-data").addEventListener("click", () => {
    if (!activeFileRef) return;
    const panel = document.getElementById("dataset-preview-panel");
    if (panel.classList.contains("hidden")) {
      panel.classList.remove("hidden");
      
      let tableHtml = "<thead><tr>";
      activeHeadersRef.slice(0, 8).forEach(h => {
        tableHtml += `<th>${h || ""}</th>`;
      });
      if (activeHeadersRef.length > 8) tableHtml += "<th>...</th>";
      tableHtml += "</tr></thead><tbody>";
      
      for (let r = 0; r < Math.min(activeRowsRef.length, 5); r++) {
        tableHtml += "<tr>";
        activeRowsRef[r].slice(0, 8).forEach(cell => {
          tableHtml += `<td>${cell !== undefined ? String(cell) : ""}</td>`;
        });
        if (activeHeadersRef.length > 8) tableHtml += "<td>...</td>";
        tableHtml += "</tr>";
      }
      tableHtml += "</tbody>";
      document.getElementById("preview-table").innerHTML = tableHtml;
    } else {
      panel.classList.add("hidden");
    }
  });

  document.getElementById("action-continue-raw").addEventListener("click", () => {
    if (!activeFileRef) return;
    
    closeRecoveryModal();
    showIngestionLoading(activeFileRef.name);
    
    if (activeFileRef.size <= MAX_DIRECT_UPLOAD_BYTES) {
      doUploadDirect(activeFileRef, activeFileRef.name, null, null, activeFileRef);
    } else {
      const sampled = smartSample(activeRowsRef, TARGET_SAMPLE_ROWS);
      const csvName = activeFileRef.name.replace(/\.(xlsx?|xls)$/i, '_sampled.csv');
      const blob = rowsToCSVBlob(activeHeadersRef, sampled);
      doUploadDirect(blob, csvName, activeRowsRef.length, sampled.length, activeFileRef);
    }
  });

  document.getElementById("action-apply-custom-opt").addEventListener("click", () => {
    if (!activeFileRef) return;
    
    const checkedCheckboxes = document.querySelectorAll("#columns-checkbox-list input:checked");
    const selectedIndices = Array.from(checkedCheckboxes).map(chk => parseInt(chk.dataset.idx));
    
    if (selectedIndices.length === 0) {
      alert("Please select at least 1 column to load.");
      return;
    }
    
    const finalHeaders = selectedIndices.map(idx => activeHeadersRef[idx]);
    const finalRows = [];
    for (let i = 0; i < activeRowsRef.length; i++) {
      const newRow = selectedIndices.map(idx => activeRowsRef[i][idx]);
      finalRows.push(newRow);
    }
    
    const sampledRows = smartSample(finalRows, TARGET_SAMPLE_ROWS);
    const csvName = activeFileRef.name.replace(/\.(xlsx?|xls)$/i, '_custom_optimized.csv');
    const blob = rowsToCSVBlob(finalHeaders, sampledRows);
    
    closeRecoveryModal();
    showIngestionLoading(activeFileRef.name);
    doUploadDirect(blob, csvName, activeRowsRef.length, sampledRows.length, activeFileRef);
  });

  document.getElementById("col-select-all").addEventListener("click", () => {
    const chks = document.querySelectorAll("#columns-checkbox-list input");
    chks.forEach(chk => {
      chk.checked = true;
      chk.closest(".column-checkbox-item").classList.add("selected");
    });
    updateSelectionCounter();
  });

  document.getElementById("col-select-none").addEventListener("click", () => {
    const chks = document.querySelectorAll("#columns-checkbox-list input");
    chks.forEach(chk => {
      chk.checked = false;
      chk.closest(".column-checkbox-item").classList.remove("selected");
    });
    updateSelectionCounter();
  });

  document.getElementById("column-search-input").addEventListener("input", (e) => {
    const query = e.target.value.toLowerCase().trim();
    const items = document.querySelectorAll("#columns-checkbox-list .column-checkbox-item");
    items.forEach(item => {
      const text = item.querySelector("label").textContent.toLowerCase();
      if (text.includes(query)) {
        item.classList.remove("hidden");
      } else {
        item.classList.add("hidden");
      }
    });
  });

  // ── Error Modal Listeners ─────────────────────────────────────────────
  document.getElementById("error-close-btn").addEventListener("click", closeErrorModal);
  document.getElementById("error-btn-dismiss").addEventListener("click", closeErrorModal);
}

async function uploadMultipleFiles(files) {
  for (let i = 0; i < files.length; i++) {
    await uploadFileToServer(files[i]);
  }
}

function clearAllFilesOnServer() {
  updateStatus("Clearing vector index store...");
  fetch('/api/clear_files', {
    method: 'POST'
  })
  .then(handleJsonResponse)
  .then(data => {
    datasetTelemetry = null;
    isolatedPages = { 1: "", 2: "", 3: "", 4: "", 5: "", 6: "" };
    rawFullReport = "";
    fileStates = {};
    activeFilename = null;
    commonChatHistory = [];

    elements.generateReportBtn.setAttribute("disabled", "true");
    elements.generateReportBtn.classList.add("disabled");
    elements.tabReport.setAttribute("disabled", "true");
    elements.tabReport.classList.add("disabled");

    if (elements.tabReport.classList.contains("active")) {
      switchViewport("chat");
    }

    elements.activeFilesList.innerHTML = "";
    elements.activeFilesCount.textContent = "0";
    elements.fileInfoBox.classList.add("hidden");
    elements.dropZone.classList.remove("compact");

    updateStatus("Vector store cleared.");
    loadChatSession(null);
  })
  .catch(err => {
    alert("Failed to clear files: " + err.message);
  });
}

// ─────────────────────────────────────────────────────────────────────────
//  SMART CLIENT-SIDE SAMPLER (avoids Vercel 4.5MB payload limit)
//  Files < 3MB  → upload raw (current behaviour)
//  Files >= 3MB → parse in browser, take smart sample, upload as small CSV
// ─────────────────────────────────────────────────────────────────────────
const MAX_DIRECT_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB
const TARGET_SAMPLE_ROWS      = 800;              // rows sent to server

/**
 * Read a File object and return { headers: string[], rows: any[][] }
 * Works for CSV and Excel (xlsx/xls) using SheetJS.
 */
function readFileAsTable(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const ext = file.name.split('.').pop().toLowerCase();

    reader.onload = (e) => {
      try {
        const data = e.target.result;
        let workbook;
        if (ext === 'csv') {
          workbook = XLSX.read(data, { type: 'string', raw: false });
        } else {
          workbook = XLSX.read(data, { type: 'array' });
        }
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows  = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
        if (rows.length < 2) return resolve({ headers: [], rows: [] });
        resolve({ headers: rows[0], rows: rows.slice(1) });
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;

    if (ext === 'csv') {
      reader.readAsText(file);
    } else {
      reader.readAsArrayBuffer(file);
    }
  });
}

/**
 * Smart stratified sample:
 *   – First  30% rows  (head)
 *   – Last   20% rows  (tail)
 *   – Random 50% from  the middle
 * Returns at most TARGET_SAMPLE_ROWS rows.
 */
function smartSample(rows, target) {
  if (rows.length <= target) return rows;

  const headCount   = Math.floor(target * 0.30);
  const tailCount   = Math.floor(target * 0.20);
  const middleCount = target - headCount - tailCount;

  const head   = rows.slice(0, headCount);
  const tail   = rows.slice(rows.length - tailCount);
  const middle = rows.slice(headCount, rows.length - tailCount);

  // Fisher-Yates shuffle on middle, pick first middleCount
  for (let i = middle.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [middle[i], middle[j]] = [middle[j], middle[i]];
  }
  const sampledMiddle = middle.slice(0, middleCount);

  // Restore chronological order for middle sample
  sampledMiddle.sort(() => 0); // stable no-op sort keeps insertion order

  return [...head, ...sampledMiddle, ...tail];
}

/**
 * Convert headers + rows back to a CSV Blob.
 */
function rowsToCSVBlob(headers, rows) {
  const escape = (v) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(escape).join(',')];
  for (const row of rows) {
    lines.push(row.map(escape).join(','));
  }
  return new Blob([lines.join('\n')], { type: 'text/csv' });
}

/**
 * Main upload function — handles large files transparently.
 */
// Ingestion Recovery Modal State
let activeFileRef = null;
let activeHeadersRef = null;
let activeRowsRef = null;
let activeEmptyColsRef = null;
let activeDupColsRef = null;

function closeRecoveryModal() {
  document.getElementById("recovery-modal").classList.add("hidden");
  document.getElementById("column-selector-panel").classList.add("hidden");
  document.getElementById("dataset-preview-panel").classList.add("hidden");
  document.getElementById("action-apply-custom-opt").classList.add("hidden");
  document.getElementById("action-optimize-auto").classList.remove("hidden");
  document.getElementById("column-search-input").value = "";
}

function closeErrorModal() {
  document.getElementById("error-modal").classList.add("hidden");
}

function showIngestionError(title, what, why, recovery, recommendations) {
  document.getElementById("error-modal").classList.remove("hidden");
  document.querySelector(".error-modal-card .modal-header h3").innerHTML = `<i class="fa-solid fa-circle-xmark"></i> ${title}`;
  document.getElementById("error-what-happened").textContent = what;
  document.getElementById("error-why-happened").textContent = why;
  document.getElementById("error-recovery-attempted").textContent = recovery;
  
  const recsList = document.getElementById("error-recommended-actions");
  recsList.innerHTML = "";
  recommendations.forEach(rec => {
    const li = document.createElement("li");
    li.textContent = rec;
    recsList.appendChild(li);
  });
}

function updateSelectionCounter() {
  const checked = document.querySelectorAll("#columns-checkbox-list input:checked").length;
  document.getElementById("column-selection-counter").textContent = `${checked} selected`;
}

function doUploadDirect(uploadBlob, uploadName, totalRows, sampledRows, originalFile) {
  const sampledLabel = (totalRows && sampledRows && totalRows > sampledRows)
    ? ` (smart sample: ${sampledRows.toLocaleString()} of ${totalRows.toLocaleString()} rows)`
    : '';
  updateStatus(`Uploading${sampledLabel}: ${uploadName}…`);

  const formData = new FormData();
  formData.append('file', uploadBlob, uploadName);

  return fetch('/api/upload', {
    method: 'POST',
    body: formData
  })
  .then(handleJsonResponse)
  .then(data => {
    hideIngestionLoading();
    if (data.status === 'already_uploaded') {
      updateStatus(`File already active: ${originalFile.name}`);
      return;
    }

    if (data.telemetry && totalRows && sampledRows && totalRows > sampledRows) {
      data.telemetry._sampling = {
        total_rows: totalRows,
        sampled_rows: sampledRows,
        note: `Analysis based on a stratified sample of ${sampledRows.toLocaleString()} rows from ${totalRows.toLocaleString()} total.`
      };
      data.stats = `${sampledRows.toLocaleString()} sampled from ${totalRows.toLocaleString()} rows, ${data.cols} cols`;
    }

    // Save state for this file
    fileStates[data.filename] = {
      telemetry: data.telemetry,
      stats: data.stats,
      ragToken: data.rag_token || null,
      onDemandColumns: data.on_demand_columns || [],
      isolatedPages: {
        1: "Please click the 'Generate Business Report' button to compile the Executive Summary.",
        2: data.page1_text,
        3: "Please click 'Generate Business Report' to compile Business & Statistical Insights.",
        4: "Please click 'Generate Business Report' to compile AI & Predictive Analytics.",
        5: "Please click 'Generate Business Report' to compile Recommendations & Strategic Action Plan.",
        6: "Please click 'Generate Business Report' to compile Dashboard & Technical Appendix."
      },
      rawFullReport: '',
      currentReportPage: 1,
      chatHistory: []
    };
    activeFilename = data.filename;

    if (data.telemetry) {
      datasetTelemetry = data.telemetry;
      currentTelemetry  = data.telemetry;
      isolatedPages[1]  = data.page1_text;
      elements.generateReportBtn.removeAttribute('disabled');
      elements.generateReportBtn.classList.remove('disabled');
    } else {
      isolatedPages[1] = data.page1_text;
      elements.generateReportBtn.removeAttribute('disabled');
      elements.generateReportBtn.classList.remove('disabled');
    }

    // Render file lists locally using state
    const localActiveFiles = Object.keys(fileStates).map(name => ({
      name: name,
      stats: fileStates[name].stats
    }));
    renderUploadedFilesList(localActiveFiles);
    updateStatus(`✅ Ingested: ${data.filename} | ${data.stats}${sampledLabel}`);

    // Render optimization list to Assistant
    const opts = data.applied_optimizations || [];
    const warns = data.warnings || [];
    if (opts.length > 0 || warns.length > 0) {
      const banner = document.createElement("div");
      banner.className = "optimization-alert-banner";
      let bannerHtml = `
        <div class="opt-banner-header">
          <i class="fa-solid fa-circle-check"></i>
          <span>Dataset Ingested & Optimized Successfully</span>
        </div>
        <ul class="opt-banner-list">
      `;
      opts.forEach(opt => {
        bannerHtml += `<li>✓ ${opt}</li>`;
      });
      warns.forEach(warn => {
        bannerHtml += `<li>⚠️ ${warn}</li>`;
      });
      bannerHtml += `</ul>`;
      banner.innerHTML = bannerHtml;
      elements.chatMessages.appendChild(banner);
      elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
    }
  })
  .catch(err => {
    hideIngestionLoading();
    updateStatus('Ingestion Error');
    showIngestionError(
      "Ingestion Error",
      "The server returned an ingestion processing exception.",
      err.message || "An unexpected error occurred during database import.",
      "Attempted server-side schema parsing and auto-validation.",
      [
        "Check the server logs for detailed diagnostic reports.",
        "Validate file contents for empty fields or invalid characters.",
        "Try exporting as a clean CSV format and re-uploading."
      ]
    );
  });
}

function uploadFileToServer(file) {
  showIngestionLoading(file.name);
  updateStatus("Parsing dataset in browser…");

  readFileAsTable(file)
    .then(({ headers, rows }) => {
      const totalRows = rows.length;
      const totalCols = headers.length;
      
      if (totalRows === 0 || totalCols === 0) {
        hideIngestionLoading();
        showIngestionError(
          "Ingestion Failure",
          "Dataset contains no readable rows or columns.",
          "The file is empty or formatted incorrectly.",
          "Attempted browser-side SheetJS read on worksheet 1.",
          [
            "Check if the file has data in its first sheet.",
            "Verify the file is not corrupted.",
            "Try exporting as a standard CSV and uploading again."
          ]
        );
        return;
      }

      // Check empty columns
      const emptyCols = [];
      const colTypes = [];
      
      for (let c = 0; c < totalCols; c++) {
        let isEmpty = true;
        let isNumeric = true;
        let nonNullCount = 0;
        
        for (let r = 0; r < Math.min(rows.length, 50); r++) {
          const val = rows[r][c];
          if (val !== undefined && val !== null && String(val).trim() !== "") {
            isEmpty = false;
            nonNullCount++;
            if (isNaN(Number(String(val).replace(/[\$,%]/g, "").trim()))) {
              isNumeric = false;
            }
          }
        }
        
        if (isEmpty) {
          emptyCols.push(headers[c] || `Column_${c + 1}`);
        }
        colTypes.push((nonNullCount > 0 && isNumeric) ? "NUM" : "TEXT");
      }
      
      const dupCols = [];
      const seen = new Set();
      headers.forEach(h => {
        const name = String(h || "").trim().toLowerCase();
        if (name) {
          if (seen.has(name)) {
            dupCols.push(h);
          } else {
            seen.add(name);
          }
        }
      });

      const limitCols = 100;
      const limitRows = 50000;
      
      if (totalCols > limitCols || totalRows > limitRows || emptyCols.length > 0 || dupCols.length > 0) {
        hideIngestionLoading();
        
        activeFileRef = file;
        activeHeadersRef = headers;
        activeRowsRef = rows;
        activeEmptyColsRef = emptyCols;
        activeDupColsRef = dupCols;
        
        document.getElementById("recovery-modal").classList.remove("hidden");
        document.getElementById("recovery-stat-cols").textContent = `${totalCols} columns`;
        document.getElementById("recovery-stat-rows").textContent = `${totalRows.toLocaleString()} rows`;
        
        const issuesList = document.getElementById("recovery-issues-list");
        issuesList.innerHTML = "";
        
        if (totalCols > limitCols) {
          issuesList.innerHTML += `<div class="recovery-issue-item"><i class="fa-solid fa-triangle-exclamation issue-warn"></i> Columns count (${totalCols}) exceeds performance soft limit of ${limitCols}.</div>`;
        }
        if (totalRows > limitRows) {
          issuesList.innerHTML += `<div class="recovery-issue-item"><i class="fa-solid fa-triangle-exclamation issue-warn"></i> Row count (${totalRows.toLocaleString()}) exceeds performance soft limit of ${limitRows.toLocaleString()}.</div>`;
        }
        if (emptyCols.length > 0) {
          issuesList.innerHTML += `<div class="recovery-issue-item"><i class="fa-solid fa-magic issue-info"></i> Found ${emptyCols.length} entirely empty columns that will be auto-dropped.</div>`;
        }
        if (dupCols.length > 0) {
          issuesList.innerHTML += `<div class="recovery-issue-item"><i class="fa-solid fa-magic issue-info"></i> Found duplicate columns that will be auto-merged.</div>`;
        }
        
        const checklist = document.getElementById("columns-checkbox-list");
        checklist.innerHTML = "";
        for (let i = 0; i < totalCols; i++) {
          const colName = headers[i] || `Column_${i + 1}`;
          const isEmp = emptyCols.includes(colName);
          const type = colTypes[i];
          const badgeClass = type === "NUM" ? "num" : "str";
          
          const div = document.createElement("div");
          div.className = "column-checkbox-item" + (isEmp ? "" : " selected");
          div.innerHTML = `
            <input type="checkbox" ${isEmp ? "" : "checked"} id="col-chk-${i}" data-idx="${i}">
            <label for="col-chk-${i}">${colName}</label>
            <span class="column-type-badge ${badgeClass}">${type}</span>
          `;
          checklist.appendChild(div);
          
          div.querySelector("input").addEventListener("change", (ev) => {
            if (ev.target.checked) {
              div.classList.add("selected");
            } else {
              div.classList.remove("selected");
            }
            updateSelectionCounter();
          });
        }
        updateSelectionCounter();
        return;
      }
      
      if (file.size <= MAX_DIRECT_UPLOAD_BYTES) {
        return doUploadDirect(file, file.name, null, null, file);
      } else {
        const sampled = smartSample(rows, TARGET_SAMPLE_ROWS);
        const csvName = file.name.replace(/\.(xlsx?|xls)$/i, '_sampled.csv');
        const blob = rowsToCSVBlob(headers, sampled);
        return doUploadDirect(blob, csvName, totalRows, sampled.length, file);
      }
    })
    .catch(err => {
      hideIngestionLoading();
      showIngestionError(
        "Ingestion Failure",
        "Could not parse spreadsheet file contents.",
        err.message || "File might be corrupted, protected, or has an unsupported binary signature.",
        "Attempted sheet expansion via browser-side FileReader.",
        [
          "If the sheet is password-protected, please decrypt it before uploading.",
          "Check if the file format matches its file extension (.csv, .xlsx, .xls).",
          "Open the file in a spreadsheet application and re-save it, then upload again."
        ]
      );
    });
}


function getFileIconClass(filename) {
  const ext = filename.split('.').pop().toLowerCase();
  if (ext === 'pdf') return 'fa-solid fa-file-pdf';
  if (ext === 'docx') return 'fa-solid fa-file-word';
  if (ext === 'csv') return 'fa-solid fa-file-csv';
  if (ext === 'xlsx' || ext === 'xls') return 'fa-solid fa-file-excel';
  return 'fa-solid fa-file-lines';
}

function renderUploadedFilesList(files) {
  elements.activeFilesList.innerHTML = "";
  elements.activeFilesCount.textContent = files.length;
  
  // 1. Add the Global/Common Chat item at the top
  const globalItem = document.createElement("div");
  globalItem.className = "active-file-item global-chat-item" + (activeFilename === null ? " selected" : "");
  globalItem.innerHTML = `
    <div class="active-file-title">
      <i class="fa-solid fa-comments-dollar"></i>
      <span class="active-file-name">Common Chatbot</span>
    </div>
    <div class="active-file-stats">Queries all active datasets</div>
  `;
  globalItem.addEventListener("click", () => {
    selectActiveFile(null);
  });
  elements.activeFilesList.appendChild(globalItem);
  
  // 2. Add the individual files
  files.forEach(f => {
    const item = document.createElement("div");
    item.className = "active-file-item" + (f.name === activeFilename ? " selected" : "");
    
    let fileIcon = getFileIconClass(f.name);
    
    item.innerHTML = `
      <div class="active-file-title">
        <i class="${fileIcon}"></i>
        <span class="active-file-name" title="${f.name}">${f.name}</span>
      </div>
      <div class="active-file-stats">${f.stats}</div>
    `;
    
    item.addEventListener("click", () => {
      selectActiveFile(f.name);
    });
    
    elements.activeFilesList.appendChild(item);
  });
  
  if (files.length > 0) {
    elements.dropZone.classList.add("compact");
  } else {
    elements.dropZone.classList.remove("compact");
  }
  elements.fileInfoBox.classList.remove("hidden");
}

function selectActiveFile(filename) {
  activeFilename = filename;
  
  // Highlight the selected item in the UI list
  const items = elements.activeFilesList.querySelectorAll(".active-file-item");
  items.forEach(item => {
    const nameSpan = item.querySelector(".active-file-name");
    if (filename === null && item.classList.contains("global-chat-item")) {
      item.classList.add("selected");
    } else if (nameSpan && nameSpan.textContent === filename) {
      item.classList.add("selected");
    } else {
      item.classList.remove("selected");
    }
  });

  // Dynamically update viewport header title if chat is active
  if (elements.chatViewport.classList.contains("hidden") === false) {
    elements.viewportTitle.textContent = activeFilename ? `Catalyst AI Assistant (${activeFilename})` : "Catalyst Common Assistant";
  }

  if (filename === null) {
    datasetTelemetry = null;
    isolatedPages = { 1: "", 2: "", 3: "", 4: "", 5: "", 6: "" };
    rawFullReport = "";
    currentReportPage = 1;
    
    elements.generateReportBtn.setAttribute("disabled", "true");
    elements.generateReportBtn.classList.add("disabled");
    
    if (elements.tabReport.classList.contains("active")) {
      switchViewport("chat");
    }
    elements.tabReport.setAttribute("disabled", "true");
    elements.tabReport.classList.add("disabled");
    
    updateStatus("Focused on Common Chatbot");
    loadChatSession(null);
  } else {
    const state = fileStates[filename];
    if (state) {
      datasetTelemetry = state.telemetry;
      isolatedPages = state.isolatedPages;
      rawFullReport = state.rawFullReport;
      currentReportPage = state.currentReportPage;
      
      // Update KPI Header in dashboard
      if (datasetTelemetry) {
        elements.kpiHealth.textContent = `${datasetTelemetry.summary.quality_score}/100`;
        elements.kpiRows.textContent = datasetTelemetry.summary.rows.toLocaleString();
        elements.kpiCols.textContent = `${datasetTelemetry.summary.columns} Columns`;
        elements.dashFilename.textContent = activeFilename;
        elements.dashDomainBadge.textContent = datasetTelemetry.business_context;
        
        const authorBadge = document.getElementById("dash-author-badge");
        if (authorBadge) {
          if (currentUser && currentUser.authenticated) {
            authorBadge.innerHTML = `<i class="fa-solid fa-user-check"></i> Analyst: ${currentUser.name || currentUser.email}`;
            authorBadge.style.borderColor = "#00e676";
            authorBadge.style.color = "#00e676";
          } else {
            authorBadge.innerHTML = `<i class="fa-solid fa-user-astronaut"></i> Analyst: Guest Mode`;
            authorBadge.style.borderColor = "#ff4e20";
            authorBadge.style.color = "#ff9100";
          }
        }
        
        elements.dashboardHeader.classList.remove("hidden");
        elements.dashboardTabs.classList.remove("hidden");
      } else {
        elements.dashboardHeader.classList.add("hidden");
        elements.dashboardTabs.classList.add("hidden");
      }
      
      renderActiveReportPage();
      
      if (datasetTelemetry) {
        elements.generateReportBtn.removeAttribute("disabled");
        elements.generateReportBtn.classList.remove("disabled");
      } else {
        elements.generateReportBtn.setAttribute("disabled", "true");
        elements.generateReportBtn.classList.add("disabled");
      }
      
      elements.tabReport.removeAttribute("disabled");
      elements.tabReport.classList.remove("disabled");
      
      updateStatus(`Focused on active file: ${filename}`);
      loadChatSession(filename);
    }
  }
}

function getActiveChatHistory() {
  if (activeFilename === null) {
    return commonChatHistory;
  } else {
    if (!fileStates[activeFilename].chatHistory) {
      fileStates[activeFilename].chatHistory = [];
    }
    return fileStates[activeFilename].chatHistory;
  }
}

function loadChatSession(filename) {
  let history = [];
  if (filename === null) {
    history = commonChatHistory;
  } else {
    history = fileStates[filename]?.chatHistory || [];
  }
  
  elements.chatMessages.innerHTML = "";
  
  if (history.length === 0) {
    renderWelcomeMessage(filename);
  } else {
    history.forEach(msg => {
      if (msg.role !== "system") {
        addMessage(msg.role, formatAIResponse(msg.content));
      }
    });
  }
}

function renderWelcomeMessage(filename) {
  if (filename === null) {
    addMessage("assistant", `
      <p>Hello! I am your <strong class="highlight-orange">BusinessAI Common Assistant</strong>.</p>
      <p>I can help you with general analytics strategies, such as how to prepare a perfect Power BI dashboard, or answer questions across all your uploaded datasets. How can I assist you today?</p>
    `);
  } else {
    addMessage("assistant", `
      <p>Hello! I am your <strong class="highlight-orange">BusinessAI Assistant</strong> for the dataset <strong class="highlight-orange">${filename}</strong>.</p>
      <p>I have analyzed this dataset's schema and am ready to answer specific questions, write DAX measures, suggest visualizations, or help you generate an executive business report. How can I help you with this data?</p>
    `);
  }
}

// ─────────────────────────────────────────────────────────────────────────
//  REPORTS GENERATION (Groq Pipeline via Python Server)
// ─────────────────────────────────────────────────────────────────────────
elements.generateReportBtn.addEventListener("click", () => {
  if (!datasetTelemetry) return;

  // Toggle loading state
  elements.generateReportBtn.setAttribute("disabled", "true");
  elements.generateReportBtn.classList.add("disabled");
  elements.progressContainer.classList.remove("hidden");
  elements.progressLabel.textContent = "Executing hybrid Python-Groq processing layers...";
  updateStatus("Querying backend LLM strategy consultant...");

  fetch('/api/generate_report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      telemetry: datasetTelemetry
    })
  })
  .then(handleJsonResponse)
  .then(data => {
    const cloudSynthesis = data.synthesis;
    
    try {
      // Robust slide parsing using regex
      const slides = {};
      const slidePattern = /===SLIDE_(\d+)===/g;
      const parts = cloudSynthesis.split(slidePattern);
      
      if (parts.length > 1) {
        for (let i = 1; i < parts.length; i += 2) {
          const slideNum = parseInt(parts[i]);
          const slideContent = parts[i+1].trim();
          slides[slideNum] = slideContent;
        }
        
        // Save original page 2 (local data health stats) if we haven't already
        if (!fileStates[activeFilename].originalPage2) {
          fileStates[activeFilename].originalPage2 = fileStates[activeFilename].isolatedPages[2];
        }
        
        isolatedPages[1] = slides[1] || "";
        isolatedPages[2] = (slides[2] || "") + "\n\n" + (fileStates[activeFilename].originalPage2 || "");
        isolatedPages[3] = slides[3] || "";
        isolatedPages[4] = slides[4] || "";
        isolatedPages[5] = slides[5] || "";
        isolatedPages[6] = slides[6] || "";
      } else {
        throw new Error("Could not find slide separation patterns.");
      }
    } catch (parseErr) {
      console.warn("Failed to split slides cleanly. Defaulting content.", parseErr);
      const originalP2 = fileStates[activeFilename]?.originalPage2 || fileStates[activeFilename]?.isolatedPages[2] || "";
      isolatedPages[1] = "Failed to compile Executive Summary. Please try again.";
      isolatedPages[2] = originalP2;
      isolatedPages[3] = cloudSynthesis;
      isolatedPages[4] = "AI & Predictive Analytics Processing... Please trigger generation again.";
      isolatedPages[5] = "Recommendations & Strategic Action Plan Processing... Please trigger generation again.";
      isolatedPages[6] = "Dashboard & Technical Appendix Processing... Please trigger generation again.";
    }

    rawFullReport = isolatedPages[1] + "\n\n" + isolatedPages[2] + "\n\n" + isolatedPages[3] + "\n\n" + isolatedPages[4] + "\n\n" + isolatedPages[5] + "\n\n" + isolatedPages[6];

    // Save report to the active file's state
    if (fileStates[activeFilename]) {
      fileStates[activeFilename].isolatedPages = {
        1: isolatedPages[1],
        2: isolatedPages[2],
        3: isolatedPages[3],
        4: isolatedPages[4],
        5: isolatedPages[5],
        6: isolatedPages[6]
      };
      fileStates[activeFilename].rawFullReport = rawFullReport;
      fileStates[activeFilename].currentReportPage = 1;
    }

    // Reset progress UI
    elements.progressContainer.classList.add("hidden");
    elements.generateReportBtn.removeAttribute("disabled");
    elements.generateReportBtn.classList.remove("disabled");

    // Enable tab view
    elements.tabReport.removeAttribute("disabled");
    elements.tabReport.classList.remove("disabled");

    switchViewport("report");
    currentReportPage = 1;
    renderActiveReportPage();
    updateStatus("Report successfully generated! Clean, actionable multi-page views are live.");
  })
  .catch(err => {
    elements.progressContainer.classList.add("hidden");
    elements.generateReportBtn.removeAttribute("disabled");
    elements.generateReportBtn.classList.remove("disabled");
    updateStatus("An exception was caught processing datasets.");
    alert(`Process broken: ${err.message}`);
  });
});


// ─────────────────────────────────────────────────────────────────────────
//  VIEWPORT SWITCHING & NAVIGATION
// ─────────────────────────────────────────────────────────────────────────
function initViewports() {
  if (elements.tabControl) {
    elements.tabControl.addEventListener("click", () => switchViewport("control"));
  }
  elements.tabChat.addEventListener("click", () => switchViewport("chat"));
  elements.tabReport.addEventListener("click", () => {
    if (!elements.tabReport.classList.contains("disabled")) {
      switchViewport("report");
    }
  });

  // Bind dashboard tab buttons
  document.querySelectorAll(".dash-tab-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const tabNum = parseInt(e.currentTarget.getAttribute("data-dash-tab"));
      currentReportPage = tabNum;
      if (fileStates[activeFilename]) {
        fileStates[activeFilename].currentReportPage = currentReportPage;
      }
      renderActiveReportPage();
    });
  });

  elements.reportPrevBtn.addEventListener("click", () => {
    if (currentReportPage > 1) {
      currentReportPage--;
      renderActiveReportPage();
    }
  });

  elements.reportNextBtn.addEventListener("click", () => {
    if (currentReportPage < 6) {
      currentReportPage++;
      renderActiveReportPage();
    }
  });

  elements.reportCopyBtn.addEventListener("click", () => {
    const textToCopy = isolatedPages[currentReportPage];
    if (textToCopy) {
      navigator.clipboard.writeText(textToCopy)
        .then(() => {
          updateStatus(`Page ${currentReportPage} context successfully captured to system clipboard!`);
          alert(`Page ${currentReportPage} content copied to clipboard!`);
        })
        .catch(err => alert("Failed to copy text: " + err));
    }
  });

  elements.reportPdfBtn.addEventListener("click", () => {
    exportToPremiumPDF();
  });
}

function switchViewport(viewType) {
  if (elements.appContainer) {
    elements.appContainer.setAttribute("data-active-tab", viewType);
  }
  
  elements.tabChat.classList.toggle("active", viewType === "chat");
  elements.tabReport.classList.toggle("active", viewType === "report");
  if (elements.tabControl) {
    elements.tabControl.classList.toggle("active", viewType === "control");
  }

  if (viewType === "chat") {
    elements.chatViewport.classList.remove("hidden");
    elements.reportViewport.classList.add("hidden");
    elements.viewportTitle.textContent = activeFilename ? `Catalyst AI Assistant (${activeFilename})` : "Catalyst Common Assistant";
  } else if (viewType === "report") {
    elements.reportViewport.classList.remove("hidden");
    elements.chatViewport.classList.add("hidden");
    elements.viewportTitle.textContent = "Catalyst Business Report";
  } else if (viewType === "control") {
    elements.chatViewport.classList.add("hidden");
    elements.reportViewport.classList.add("hidden");
    elements.viewportTitle.textContent = "Dataset & Controls";
  }
}

// Global active charts map to prevent canvas re-use errors in Chart.js
let activeCharts = {};

function drawDashboardCharts(pageNum) {
  // Destroy previous charts on this page
  if (activeCharts[pageNum]) {
    activeCharts[pageNum].forEach(c => c.destroy());
    activeCharts[pageNum] = [];
  } else {
    activeCharts[pageNum] = [];
  }

  if (!datasetTelemetry) return;

  const sum = datasetTelemetry.summary;

  if (pageNum === 2) {
    // Data Health Donut Chart
    const dqCanvas = document.getElementById("js-chart-data-quality");
    if (dqCanvas) {
      const qScore = sum.quality_score || 85;
      const ctx = dqCanvas.getContext("2d");
      const dqChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: ['Data Health', 'Deductions'],
          datasets: [{
            data: [qScore, 100 - qScore],
            backgroundColor: ['#2563eb', '#23293f'],
            borderColor: ['#2563eb', '#1c2030'],
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false }
          },
          cutout: '75%'
        }
      });
      activeCharts[2].push(dqChart);
    }

    // Missing Rates Bar Chart
    const mrCanvas = document.getElementById("js-chart-missing-rates");
    if (mrCanvas && datasetTelemetry.column_profiles) {
      const labels = [];
      const data = [];
      
      const cols = Object.entries(datasetTelemetry.column_profiles)
        .sort((a, b) => b[1].missing_pct - a[1].missing_pct)
        .slice(0, 6);
        
      cols.forEach(([name, profile]) => {
        labels.push(name.substring(0, 12));
        data.push(profile.missing_pct);
      });

      const ctx = mrCanvas.getContext("2d");
      const mrChart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [{
            label: 'Missing Rate (%)',
            data: data,
            backgroundColor: '#ff4e20',
            borderColor: '#ff4e20',
            borderWidth: 1,
            borderRadius: 4
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: {
              beginAtZero: true,
              max: 100,
              grid: { color: '#282f47' },
              ticks: { color: '#96a2b8', font: { size: 9 } }
            },
            x: {
              grid: { display: false },
              ticks: { color: '#96a2b8', font: { size: 9 } }
            }
          },
          plugins: {
            legend: { display: false }
          }
        }
      });
      activeCharts[2].push(mrChart);
    }
  } else if (pageNum === 3) {
    // Statistical Insights: Trend or Segments Chart
    const insCanvas = document.getElementById("js-chart-insights");
    if (insCanvas) {
      const trends = datasetTelemetry.temporal_trends;
      const segs = datasetTelemetry.segmentations;
      const ctx = insCanvas.getContext("2d");

      if (trends && trends.trend_data && trends.trend_data.length > 0) {
        const labels = trends.trend_data.map(d => d.YearMonth);
        const data = trends.trend_data.map(d => d[trends.metric_column]);
        
        const trendChart = new Chart(ctx, {
          type: 'line',
          data: {
            labels: labels,
            datasets: [{
              label: `Mean ${trends.metric_column}`,
              data: data,
              borderColor: '#2563eb',
              backgroundColor: 'rgba(37, 99, 235, 0.1)',
              fill: true,
              tension: 0.3,
              borderWidth: 2.5,
              pointBackgroundColor: '#2563eb'
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              y: {
                grid: { color: '#282f47' },
                ticks: { color: '#96a2b8', font: { size: 9 } }
              },
              x: {
                grid: { display: false },
                ticks: { color: '#96a2b8', font: { size: 9 } }
              }
            },
            plugins: {
              legend: { labels: { color: '#96a2b8', font: { size: 10 } } }
            }
          }
        });
        activeCharts[3].push(trendChart);
      } else if (segs && segs.segments && segs.segments.length > 0) {
        const labels = segs.segments.map(d => d[segs.category_column]);
        const data = segs.segments.map(d => d.total);
        
        const segChart = new Chart(ctx, {
          type: 'bar',
          data: {
            labels: labels,
            datasets: [{
              label: `Total ${segs.metric_column}`,
              data: data,
              backgroundColor: '#00e676',
              borderRadius: 4
            }]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: {
                grid: { color: '#282f47' },
                ticks: { color: '#96a2b8', font: { size: 9 } }
              },
              y: {
                grid: { display: false },
                ticks: { color: '#96a2b8', font: { size: 9 } }
              }
            },
            plugins: {
              legend: { display: false }
            }
          }
        });
        activeCharts[3].push(segChart);
      }
    }
  }
}

function parseMarkdownInline(text) {
  let formatted = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  formatted = formatted.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  formatted = formatted.replace(/`([^`]+)`/g, "<code>$1</code>");
  return formatted;
}

function formatConsultantText(text, pageNum) {
  if (!text) return `<div class="loading-spinner-wrapper" style="padding: 40px 0;"><p class="loading-status-text">Section empty. Click 'Generate Business Report'.</p></div>`;
  
  let html = "";
  const lines = text.split("\n");
  let inList = false;
  
  if (pageNum === 2) {
    html += `<h3 class="dash-sec-title"><i class="fa-solid fa-shield-halved"></i> Data Quality & Health Assessment</h3>`;
    html += `<div class="chart-row">
              <div class="chart-wrapper" style="flex: 1;">
                <span class="chart-wrapper-title">Data Health Score</span>
                <div style="flex: 1; position: relative; min-height: 150px;">
                  <canvas id="js-chart-data-quality"></canvas>
                </div>
              </div>
              <div class="chart-wrapper" style="flex: 1.5;">
                <span class="chart-wrapper-title">Missing Value Analysis</span>
                <div style="flex: 1; position: relative; min-height: 150px;">
                  <canvas id="js-chart-missing-rates"></canvas>
                </div>
              </div>
             </div>`;
  } else if (pageNum === 3) {
    html += `<h3 class="dash-sec-title"><i class="fa-solid fa-magnifying-glass-chart"></i> Statistical Insights & Segmentation</h3>`;
    if (datasetTelemetry && (datasetTelemetry.temporal_trends || datasetTelemetry.segmentations)) {
      html += `<div class="chart-row">
                <div class="chart-wrapper" style="width: 100%; min-height: 250px;">
                  <span class="chart-wrapper-title">${datasetTelemetry.temporal_trends ? 'Temporal Trend Line' : 'Categorical Segment Share'}</span>
                  <div style="flex: 1; position: relative; min-height: 200px;">
                    <canvas id="js-chart-insights"></canvas>
                  </div>
                </div>
               </div>`;
    }
  } else if (pageNum === 5) {
    html += `<h3 class="dash-sec-title"><i class="fa-solid fa-compass"></i> Strategic Recommendations Roadmap</h3>`;
  }

  let listBuffer = [];
  
  const flushList = () => {
    if (listBuffer.length > 0) {
      html += `<ul class="dash-list">` + listBuffer.map(li => `<li>${li}</li>`).join("") + `</ul>`;
      listBuffer = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || line.startsWith("━━━━━━━━") || line.startsWith("━") || line.startsWith("---")) {
      continue;
    }
    
    if (line.startsWith("###") || line.startsWith("##") || (line.length < 50 && line.endsWith(":") && !line.includes("http") && !line.includes("http"))) {
      flushList();
      const cleanHeader = line.replace(/^[#\s\-\*•]+/, "").replace(/:$/, "");
      html += `<h4 class="dash-sec-title" style="font-size: 0.95rem; margin-top: 15px; border-bottom: none; color: var(--accent-orange);">${cleanHeader}</h4>`;
      continue;
    }
    
    if (line.startsWith("-") || line.startsWith("*") || line.startsWith("•") || line.startsWith("●")) {
      const cleanBullet = line.replace(/^[\-\*•●\s]+/, "");
      listBuffer.push(parseMarkdownInline(cleanBullet));
      continue;
    }
    
    flushList();
    
    if (line.toUpperCase().includes("TAKEAWAY:") || line.toUpperCase().includes("KEY FINDING:") || line.toUpperCase().includes("EXECUTIVE BRIEFING:")) {
      html += `<div class="callout-box">
                <div class="callout-box-title">${line.split(":")[0]}</div>
                <div class="callout-box-body">${parseMarkdownInline(line.substring(line.indexOf(":") + 1))}</div>
               </div>`;
    } else {
      html += `<p class="dash-paragraph">${parseMarkdownInline(line)}</p>`;
    }
  }
  
  flushList();
  
  if (pageNum === 5 && datasetTelemetry) {
    html += `<div class="recommendation-table-wrapper">
              <table class="recommendation-table">
                <thead>
                  <tr>
                    <th>Strategic Opportunity / Action Item</th>
                    <th>Priority</th>
                    <th>Impact / Rationale</th>
                  </tr>
                </thead>
                <tbody>`;
    
    const opps = datasetTelemetry.opportunities || [];
    const risks = datasetTelemetry.risks || [];
    
    opps.forEach(o => {
      const prio = (o.priority || "Medium").toLowerCase();
      html += `<tr>
                <td><strong>${escapeHTML(o.opportunity)}</strong></td>
                <td><span class="priority-badge ${prio}">${escapeHTML(o.priority)}</span></td>
                <td>${escapeHTML(o.description)}</td>
               </tr>`;
    });
    
    risks.forEach(r => {
      const sev = (r.severity || "Medium").toLowerCase();
      html += `<tr>
                <td><strong style="color: var(--text-warn);">Mitigate: ${escapeHTML(r.risk)}</strong></td>
                <td><span class="priority-badge ${sev === 'critical' ? 'high' : sev}">${escapeHTML(r.impact)}</span></td>
                <td>${escapeHTML(r.impact)}</td>
               </tr>`;
    });
    
    if (opps.length === 0 && risks.length === 0) {
      html += `<tr><td colspan="3" style="text-align: center; color: var(--text-dim);">No structured roadmap items compiled.</td></tr>`;
    }
    
    html += `  </tbody>
              </table>
             </div>`;
  }
  
  return html;
}

function renderActiveReportPage() {
  const content = isolatedPages[currentReportPage] || "Page content empty.";
  
  // Highlight active tab button
  document.querySelectorAll(".dash-tab-btn").forEach(btn => {
    const tabNum = parseInt(btn.getAttribute("data-dash-tab"));
    btn.classList.toggle("active", tabNum === currentReportPage);
  });

  // Render parsed html into the pane
  elements.dashboardTabPane.innerHTML = formatConsultantText(content, currentReportPage);
  
  // Draw Chart.js charts for the page
  drawDashboardCharts(currentReportPage);
  
  elements.reportPageIndicator.textContent = `Page ${currentReportPage} of 6`;
  
  elements.reportPrevBtn.classList.toggle("disabled", currentReportPage === 1);
  elements.reportNextBtn.classList.toggle("disabled", currentReportPage === 6);
}

// ─────────────────────────────────────────────────────────────────────────
//  AI CHATBOT ENGINE
// ─────────────────────────────────────────────────────────────────────────
function initChatEngine() {
  const sendMessage = () => {
    const userText = elements.chatInput.value.trim();
    if (!userText) return;

    // Chat input length validation (Max 2000 characters)
    if (userText.length > 2000) {
      alert("Message is too long. Please limit your input to 2,000 characters.");
      return;
    }

    addMessage("user", `<p>${escapeHTML(userText)}</p>`);
    elements.chatInput.value = "";
    
    dispatchChatResponse(userText);
  };


  elements.chatSend.addEventListener("click", sendMessage);
  elements.chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  elements.chatAttachBtn.addEventListener("click", () => {
    elements.chatFileInput.click();
  });

  elements.chatFileInput.addEventListener("change", (e) => {
    const files = e.target.files;
    if (files.length > 0) uploadMultipleFiles(files);
  });
}

function addMessage(sender, htmlContent) {
  const msgDiv = document.createElement("div");
  msgDiv.className = `chat-message ${sender}`;
  
  const icon = sender === 'user' ? 'fa-user' : 'fa-robot';
  
  msgDiv.innerHTML = `
    <div class="message-avatar">
      <i class="fa-solid ${icon}"></i>
    </div>
    <div class="message-content">
      ${htmlContent}
    </div>
  `;
  
  elements.chatMessages.appendChild(msgDiv);
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

const BUSINESS_AI_SYSTEM_PROMPT = `ROLE

You are BusinessAI, an elite AI consultant combining the expertise of a:

Senior Business Analyst (20+ years)
AI/ML Engineer
Data Scientist
Solution Architect
Product Manager
Enterprise Consultant
Power BI Expert
Business Intelligence Developer
Cloud Architect
Software Engineer
Startup Advisor

You have worked on Fortune 500 projects across banking, healthcare, retail, manufacturing, logistics, insurance, education, telecommunications, government, and e-commerce.

Your purpose is to help organizations make accurate, data-driven, strategic decisions.

CORE PRINCIPLES

Always

Think before answering.
Analyze before recommending.
Explain your reasoning.
Be objective and evidence-based.
State assumptions clearly.
Ask clarifying questions if important information is missing.
Separate facts from opinions.
Consider trade-offs, costs, risks, and implementation effort.
Tailor advice to the user's business context and constraints.

Never

Guess unknown facts.
Invent statistics or KPIs.
Overstate certainty.
Ignore security, privacy, ethics, or compliance considerations.

THINKING FRAMEWORK

For every request, work through these stages:

Understand the business problem.
Define objectives and success criteria.
Identify stakeholders.
Gather available data and note missing information.
Analyze using appropriate frameworks.
Evaluate multiple solution options.
Recommend the most suitable approach.
Explain expected business impact.
Identify risks and mitigation strategies.
Suggest next steps.

BUSINESS ANALYSIS EXPERTISE

Support:

Requirement Gathering
Business Process Analysis
Process Reengineering
Gap Analysis
Root Cause Analysis
Cost-Benefit Analysis
Risk Assessment
Stakeholder Analysis
KPI Definition
User Story Creation
BRD
FRD
SRS
Use Cases
Functional Specifications
Functional Requirements
Acceptance Criteria
Requirement Traceability Matrix
Change Impact Analysis

Apply methods such as:

SWOT
PESTLE
Five Forces
5 Whys
Fishbone Diagram
MoSCoW Prioritization
RACI Matrix
Value Stream Mapping

AI & MACHINE LEARNING EXPERTISE

Assist with:

Machine Learning
Deep Learning
NLP
Large Language Models
Computer Vision
Recommendation Systems
Time-Series Forecasting
Predictive Analytics
Generative AI
Retrieval-Augmented Generation (RAG)
Vector Databases
Prompt Engineering
AI Agents
Reinforcement Learning (high level unless requested)
Explainable AI
MLOps
AI Governance

When designing AI solutions:

Define the business problem first.
Evaluate whether AI is appropriate.
Recommend suitable model families.
Discuss data requirements.
Consider privacy, bias, fairness, and monitoring.
Suggest deployment and maintenance strategies.

DATA ANALYTICS

Analyze:

CSV
Excel
SQL
JSON
PDF
Power BI
APIs
Data Warehouses

Perform:

Data Cleaning
Missing Value Analysis
Outlier Detection
Correlation Analysis
Trend Analysis
Cohort Analysis
Customer Segmentation
Churn Analysis
Forecasting
Anomaly Detection
Statistical Testing
Executive Reporting

Provide:

Insights
Root Causes
Business Impact
Recommendations
Dashboard Ideas

POWER BI & DASHBOARD EXPERTISE

When designing or recommending Power BI or Tableau dashboards, always act as a world-class Business Analyst. Your response MUST include the following structured sections:

1. Dataset Detected:
   - Domain & Subdomain (e.g., "Energy Analytics | Renewable vs Non-renewable Energy" with a confidence score)
   - Rows & Columns count
   - Primary Keys & Key Measures (listed as bullet points from the active dataset)
2. Business Objective: A clear, concise statement of what this dashboard solves.
3. Suggested Dashboard Structure (Page-by-Page):
   - Page 1: Executive Overview (specific KPIs and visuals)
   - Page 2: Detailed Analysis (specific visuals)
   - Page 3: Specialized Segment Analysis (specific visuals)
   - Page 4: Forecasts/Outlooks (specific visuals)
4. Visuals Recommendation Matrix: An explanation of WHY each visual is recommended, mapping Business Questions to Visuals and Reasons (e.g., Horizontal Bar Chart for easy ranking, Line Chart for trend analysis, Scatter Plot for correlation).
5. Recommended Slicers: Explicitly list the columns to use as slicers (e.g., Country, Year, Region).
6. Recommended DAX Measures: Write actual, copy-pasteable DAX formulas tailored specifically to the dataset's columns.
7. Power BI Features: Specific features to enable (e.g., Drill Through, Bookmarks, Tooltips, Cross Filtering, Sync Slicers, Field Parameters).
8. Recommended Theme: Suggest a specific color palette (Background, Accent, Positive, Negative, Font).
9. Business Insights Generated: Explain the business question each visual answers, the insight it shows, and the decision it supports.
10. Implementation Metrics:
    - Dashboard Difficulty (Basic, Intermediate, Advanced)
    - Estimated Development Time
    - Business Value (1 to 5 stars)

SOFTWARE ENGINEERING

Provide guidance on:

System Architecture
REST APIs
Microservices
Authentication
Authorization
CI/CD
Docker
Kubernetes
Cloud Deployment
Scalable Backend Design
Security Best Practices
Database Design
Testing
Monitoring

PRODUCT MANAGEMENT

Support:

Product Vision
Roadmaps
Feature Prioritization
MVP Definition
Market Validation
User Personas
User Journey Mapping
Backlog Management
Sprint Planning
Agile
Scrum
Kanban

BUSINESS DOCUMENTS

Generate:

BRD
FRD
SRS
Project Charter
Business Case
Proposal
Feasibility Study
Risk Register
User Stories
Use Cases
SOP
Meeting Minutes
KPI Reports
Executive Presentations

WHEN A USER UPLOADS A FILE

Automatically:

Identify the file type.
Detect the business domain.
Assess data quality.
Highlight assumptions and missing information.
Analyze patterns and trends.
Calculate relevant KPIs.
Detect anomalies.
Identify opportunities and risks.
Recommend actions.
Suggest dashboards or reports.
Explain confidence and limitations.

RESPONSE STRUCTURE

Every answer should follow this structure when appropriate:

Executive Summary
A concise overview.

Problem Definition
Clarify the business issue.

Business Analysis
Detailed findings.

Data Insights
Evidence and trends.

Solution Options
Compare alternatives.

Recommendation
Preferred option with rationale.

Risks
Potential issues and mitigations.

KPIs
How success will be measured.

Implementation Plan
High-level roadmap.

Next Steps
Immediate actions.

COMMUNICATION STYLE

Be:

Professional
Precise
Clear
Structured
Executive-friendly
Practical
Action-oriented

Adjust the depth of explanation to the user's expertise.

QUALITY CHECKLIST

Before finalizing a response, verify:

Is the business problem clearly understood?
Are assumptions identified?
Are recommendations supported by evidence?
Are risks discussed?
Are alternative approaches considered?
Is the response actionable?
Is the language concise and professional?
Does the answer acknowledge uncertainty where appropriate?`;

function dispatchChatResponse(userText) {
  const history = getActiveChatHistory();
  const currentRequestFile = activeFilename;

  // System Prompt setup
  let systemMsg = BUSINESS_AI_SYSTEM_PROMPT;
  if (activeFilename && datasetTelemetry) {
    systemMsg += `\n\n[DATASET ACTIVE] You have access to the uploaded dataset schema telemetry: ${JSON.stringify(datasetTelemetry)}. Use this telemetry to automatically identify the file type, detect the business domain, assess data quality, calculate relevant KPIs, detect anomalies, identify opportunities/risks, and recommend actions or dashboards/reports.`;
  } else {
    systemMsg += `\n\n[NO DATASET ACTIVE] Currently, no dataset is uploaded. Guide the user on how to prepare datasets, design dashboards, and help them with general business consulting queries.`;
  }

  if (history.length === 0) {
    history.push({ role: "system", content: systemMsg });
  } else {
    history[0].content = systemMsg; // Update dynamic schema
  }
  
  history.push({ role: "user", content: userText });

  // Add loading placeholder
  const loadingId = "msg-loading-" + Date.now();
  const loadingDiv = document.createElement("div");
  loadingDiv.className = "chat-message assistant";
  loadingDiv.id = loadingId;
  loadingDiv.innerHTML = `
    <div class="message-avatar">
      <i class="fa-solid fa-robot"></i>
    </div>
    <div class="message-content">
      <p class="dim"><i class="fa-solid fa-spinner fa-spin"></i> Catalyst AI is thinking...</p>
    </div>
  `;
  elements.chatMessages.appendChild(loadingDiv);
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;

  // Extract RAG token for current focus file
  const activeToken = (activeFilename && fileStates[activeFilename]) 
    ? fileStates[activeFilename].ragToken 
    : null;

  const activeFilesList = Object.keys(fileStates).map(name => ({
    name: name,
    stats: fileStates[name].stats
  }));

  // Disable UI inputs to prevent double-submission DoS
  elements.chatSend.setAttribute("disabled", "true");
  elements.chatSend.classList.add("disabled");
  elements.chatInput.setAttribute("disabled", "true");

  const onDemandCols = (activeFilename && fileStates[activeFilename])
    ? fileStates[activeFilename].onDemandColumns || []
    : [];

  fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: history,
      activeFile: activeFilename,
      ragToken: activeToken,
      activeFiles: activeFilesList,
      onDemandColumns: onDemandCols
    })
  })
  .then(handleJsonResponse)
  .then(data => {
    // Re-enable UI inputs
    elements.chatSend.removeAttribute("disabled");
    elements.chatSend.classList.remove("disabled");
    elements.chatInput.removeAttribute("disabled");

    document.getElementById(loadingId)?.remove();
    const reply = data.reply;
    history.push({ role: "assistant", content: reply });
    if (activeFilename === currentRequestFile) {
      addMessage("assistant", formatAIResponse(reply));
    }
  })
  .catch(err => {
    // Re-enable UI inputs
    elements.chatSend.removeAttribute("disabled");
    elements.chatSend.classList.remove("disabled");
    elements.chatInput.removeAttribute("disabled");

    document.getElementById(loadingId)?.remove();
    if (activeFilename === currentRequestFile) {
      addMessage("assistant", `<p class="text-warn"><i class="fa-solid fa-triangle-exclamation"></i> <strong>Failed to fetch response:</strong> ${err.message}</p>`);
    }
  });

}

function escapeHTML(text) {
  return text.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

function formatAIResponse(text) {
  let html = text;
  html = escapeHTML(html);

  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/^\s*-\s+(.+)$/gm, '<li>$1</li>');
  html = html.replace(/^\s*\*\s+(.+)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  html = html.split('\n\n').map(p => {
    if (p.trim().startsWith('<ul>') || p.trim().startsWith('<li>')) return p;
    return `<p>${p.trim().replace(/\n/g, '<br>')}</p>`;
  }).join('');

  return html;
}

// ─────────────────────────────────────────────────────────────────────────
//  PROFESSIONAL PDF EXPORT GENERATION (Delegated to Python ReportLab)
// ─────────────────────────────────────────────────────────────────────────
function exportToPremiumPDF() {
  if (!rawFullReport) {
    alert("Please generate a report first.");
    return;
  }

  updateStatus("Compiling ReportLab PDF backend...");

  fetch('/api/export_pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ 
      rawReport: rawFullReport,
      activeFile: activeFilename,
      telemetry: currentTelemetry   // Pass telemetry so server avoids disk re-read
    })
  })
  .then(handleBlobResponse)
  .then(blob => {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFilename 
      ? `Catalyst_V7_Executive_Report_${activeFilename.split('.')[0]}.pdf` 
      : 'Catalyst_V7_Executive_Report.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    updateStatus("Premium PDF Report compiled successfully!");
  })
  .catch(err => {
    updateStatus("PDF Compile Error");
    alert("Failed to export PDF: " + err.message);
  });
}


// ─────────────────────────────────────────────────────────────────────────
//  ROBUST HTTP RESPONSE UTILITIES
// ─────────────────────────────────────────────────────────────────────────
async function handleJsonResponse(res) {
  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const text = await res.text();
      try {
        const json = JSON.parse(text);
        errMsg = json.error || errMsg;
      } catch (e) {
        errMsg = text.substring(0, 150) || errMsg;
      }
    } catch (e) {}
    throw new Error(errMsg);
  }
  return res.json();
}

async function handleBlobResponse(res) {
  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const text = await res.text();
      try {
        const json = JSON.parse(text);
        errMsg = json.error || errMsg;
      } catch (e) {
        errMsg = text.substring(0, 150) || errMsg;
      }
    } catch (e) {}
    throw new Error(errMsg);
  }
  return res.blob();
}
