# Catalyst V7 — AI File Analyser & Executive Intelligence Platform

Catalyst V7 is an enterprise-grade AI data analysis platform that converts raw CSV/Excel datasets into McKinsey-style 6-section executive business reports, interactive dashboards, dynamic RAG QA chat, and board-ready PDF exports.

---

## 🤖 AI Model & Compute Engine Specification

> [!IMPORTANT]
> **LLM PROVIDER:** **Groq Cloud API** (`groq` Python SDK)  
> **LLM MODEL:** **`llama-3.3-70b-versatile`** (Meta's LLaMA 3.3 70-Billion Parameter Model)  
> **OLLAMA STATUS:** **NOT USED** — The codebase uses Groq's LPU (Language Processing Unit) infrastructure directly via HTTP REST/SDK calls, NOT local Ollama instances.

### Why Groq API?
* **Sub-Second Latency:** Ultra-fast inference powered by Groq LPU hardware acceleration.
* **Complex Reasoning:** Handles multi-step statistical summaries, strategic business recommendations, and code/SQL generation using `llama-3.3-70b-versatile`.
* **Zero Infrastructure Overhead:** Eliminates local GPU/Ollama hardware requirements, making the app 100% serverless-ready (deployed on Vercel).

---

## 🏗️ System Architecture

```
[User Browser] 
    │
    ├── 1. Upload CSV/Excel ──────────► [Flask Server (Python 3.12 / server.py)]
    │                                          │
    ├── 2. Data Cleaning & Stats ──────────────┼──► [analytics.py (Pandas)]
    │                                          │
    ├── 3. RAG Chunking & Encryption ──────────┼──► [Stateless URLSafeSerializer RAG]
    │                                          │
    ├── 4. Executive Report Generation ────────┼──► [Groq API: llama-3.3-70b-versatile]
    │                                          │
    ├── 5. PDF Export Generation ──────────────┼──► [ReportLab Engine]
    │                                          │
    └── 6. Interactive RAG Q&A ───────────────┴──► [Groq API: llama-3.3-70b-versatile]
```

---

## ⚡ Key Features

1. **Automated McKinsey 6-Section Synthesis:**
   - Section 1: Executive Summary & Strategic Narrative
   - Section 2: Data Hygiene, Anomaly & Quality Audit
   - Section 3: Core Statistical & Numerical Breakdown
   - Section 4: Key Insights, Anomalies & Strategic Trends
   - Section 5: Recommended Action Items & ROI Roadmap
   - Section 6: Dashboard, Reporting & Technical Appendix

2. **Stateless Vector RAG Q&A:**
   - Text chunking with overlapping windows (800 chars, 100 overlap).
   - Jaccard similarity keyword matching for fast retrieval without external vector DB dependencies.
   - Encrypted token state passed securely to prevent client tamper.

3. **Enterprise Google Authentication:**
   - Google Identity Services (GIS) popup flow with ID token OIDC verification.
   - Server-side Flask session management with session fixation defense.

4. **Multi-Format PDF Export:**
   - Formatted PDF reports generated dynamically via ReportLab with table visual formatting.

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| **AI LLM Engine** | **Groq Cloud API** (`llama-3.3-70b-versatile`) |
| **Backend Framework** | Python 3.12 + Flask |
| **Data Processing** | Pandas |
| **PDF Generation** | ReportLab |
| **Authentication** | Google Identity Services (GIS) OAuth 2.0 |
| **Frontend** | HTML5, Vanilla CSS3, JavaScript (ES6+) |
| **Charts & Parsers** | Chart.js, SheetJS (`xlsx`) |
| **Deployment** | Vercel (Serverless Python Runtime) |

---

## ⚙️ Environment Variables

Set the following environment variables in your local `.env` or Vercel dashboard:

```bash
# 🔑 Required for AI Engine (Groq Cloud)
GROQ_API_KEY=gsk_your_groq_api_key_here

# 🔐 Optional: Google Authentication
ENABLE_GOOGLE_AUTH=true
GOOGLE_CLIENT_ID=your_google_client_id_here
GOOGLE_CLIENT_SECRET=your_google_client_secret_here

# 🛡️ Session Security
FLASK_SECRET_KEY=your_random_secret_key_here
```

---

## 🚀 Running Locally

1. **Clone the repository:**
   ```bash
   git clone <repo-url>
   cd "AI file analyser"
   ```

2. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Set your Groq API Key:**
   ```bash
   export GROQ_API_KEY="gsk_your_groq_api_key_here"   # Linux/macOS
   $env:GROQ_API_KEY="gsk_your_groq_api_key_here"    # PowerShell
   ```

4. **Start the Flask server:**
   ```bash
   python server.py
   ```

5. **Access the web application:**
   - Landing Page: `http://localhost:5000/`
   - Application Dashboard: `http://localhost:5000/app`

---

## 🛡️ License & Credits

- Built with **Groq LPUs** & **Meta LLaMA 3.3 70B Versatile**.
