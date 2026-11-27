# Catalyst V7 — Central Configuration Settings
import os

# ⏱️ Timeouts (seconds)
GROQ_TIMEOUT = 25.0

# 📦 File Validation Limits
MAX_UPLOAD_SIZE_CSV = 25 * 1024 * 1024  # 25 MB
MAX_UPLOAD_SIZE_EXCEL = 20 * 1024 * 1024  # 20 MB

# 📊 Data Bounds (Soft triggers for auto-optimization and recovery dialog)
MAX_ROWS = 50000
MAX_COLUMNS = 100

# 💬 Chat Constraints
MAX_CHAT_INPUT_LEN = 2000
MAX_CONVERSATION_HISTORY = 15

# 🏷️ Version Details
VERSION = "Catalyst 7.1.0-trial"
BUILD_DATE = "2026-07-02"
# 🔐 Feature Flags
ENABLE_GOOGLE_AUTH = os.environ.get("ENABLE_GOOGLE_AUTH", "true").lower() == "true"
