<div align="center">

# ResumeLens AI

### Grounded AI Resume Screener & JD Fit Copilot

[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![Django](https://img.shields.io/badge/Django-5.x-092E20?style=for-the-badge&logo=django&logoColor=white)](https://www.djangoproject.com/)
[![React](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.0-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Gemini API](https://img.shields.io/badge/Google_Gen_AI-RAG-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)](https://ai.google.dev/)

A full-stack **Retrieval-Augmented Generation (RAG)** recruiter copilot built with **React + Vite + Tailwind CSS** and **Django + Google Gen AI**.<br/>
Runs an entirely self-contained **in-memory vector store** — zero external vector DB required.

[Features](#-features) · [Architecture](#-architecture) · [Quick Start](#-quick-start) · [EC2 Deployment](#-aws-ec2-deployment) · [Design Decisions](#-key-design-decisions)

</div>

---

## ✨ Features

| Capability | Details |
| :--- | :--- |
| **In-Memory Vector RAG** | Extracts PDF (`pypdf`) or pasted text, splits into `500`-char overlapping chunks (`100` overlap), embeds with Gemini (`gemini-embedding-001`), and ranks top-5 chunks by exact cosine similarity. |
| **Evidence-Grounded Scoring** | Evaluates candidate fit (`0–100`) at `temperature = 0.1` using strict JSON Schema output, matched/gap skills, verbatim resume quotes, and tailored interview questions. |
| **Resilient Multi-Model Fallback** | Automatically retries `503 UNAVAILABLE` errors (`1s`, `2s` backoff) and falls back across `GEMINI_GEN_MODEL` → `gemini-3.5-flash-lite` → `gemini-4-hydrogen` → `gemini-3-flash-preview`. |
| **RAG Transparency & Reset** | Includes a collapsible **Inspect RAG Retrieval** drawer showing retrieved chunks + cosine scores, a **1-Click Sample Loader**, and a **Reset** action. |
| **Auth, OTP & Auto-History** | Token auth with 6-digit email verification, forgot/reset password, and YouTube-style automatic screening history (reload, delete, clear all, or pause auto-save). |

---

## 🏗 Architecture

```mermaid
flowchart LR
    UI["React + Vite Dashboard<br/>PDF Dropzone / Paste + JD"] -->|"POST /api/analyze/"| API["Django REST API"]

    subgraph RAG ["In-Memory Vector RAG Pipeline (server/api/rag_engine.py)"]
        direction TB
        Extract["1. PDF / Text Extraction (pypdf)"] --> Chunk["2. Word-Safe Chunker (500 / 100 overlap)"]
        Chunk --> Embed["3. Gemini Embeddings (gemini-embedding-001)"]
        Embed --> Rank["4. Cosine Similarity Top-5 Retrieval"]
        Rank --> Eval["5. Grounded Gemini Eval (temp 0.1, JSON Schema)"]
    end

    API --> Extract
    Eval -->|"503 Retry + Model Fallback"| Eval
    Eval -->|"Auto-save if signed in"| DB[("SQLite History & Auth")]
    Eval -->|"HTTP 200 JSON + debugRag"| Dashboard["Fit Gauge, Skills, Quotes & RAG Inspector"]
```

---

## 🚀 Quick Start

### 1. Backend (`server/`)

```bash
cd server
python -m venv venv
```

Activate the virtual environment:

- **Windows (PowerShell):** `.\venv\Scripts\Activate.ps1`
- **macOS / Linux:** `source venv/bin/activate`

Install dependencies, configure `.env`, and run migrations:

```bash
pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py runserver
```

Minimum `server/.env` configuration:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_EMBED_MODEL=gemini-embedding-001
GEMINI_GEN_MODEL=gemini-3.5-flash-lite
DJANGO_SECRET_KEY=dev-secret-change-me
DEBUG=True
ALLOWED_HOSTS=127.0.0.1,localhost
CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

> **Note:** When `EMAIL_HOST` is omitted, Django uses `console.EmailBackend` and surfaces OTP codes in a local dev banner inside the sign-in modal (`DEBUG=True`). Configure `EMAIL_HOST` / `EMAIL_HOST_USER` / `EMAIL_HOST_PASSWORD` for real SMTP delivery.

### 2. Frontend (`client/`)

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`, click **Load Sample JD & Resume**, and run **Analyze Candidate Fit**.

> In local dev, `VITE_API_BASE_URL` defaults to `http://127.0.0.1:8000`. In production builds (`npm run build`), leave `VITE_API_BASE_URL` blank so `/api/` routes through Nginx on the same origin.

### 3. Tests

```bash
cd server
python manage.py test api
```

---

## ☁️ AWS EC2 Deployment

Deploy on a fresh **Ubuntu 22.04 / 24.04** instance behind **Nginx + Gunicorn** (with port `80` open in your Security Group):

```bash
git clone https://github.com/Priyanshu7644/ResumeLens-AI.git && cd ResumeLens-AI
cp server/.env.example server/.env && nano server/.env
sudo bash deploy/setup_ec2.sh <EC2_PUBLIC_IP>
```

Inside `server/.env`, set `GEMINI_API_KEY`, a strong `DJANGO_SECRET_KEY`, `DEBUG=False`, `ALLOWED_HOSTS=<EC2_PUBLIC_IP>,127.0.0.1,localhost`, and `CORS_ALLOWED_ORIGINS=http://<EC2_PUBLIC_IP>`.

**What `deploy/setup_ec2.sh` automates:**
- Installs Python 3, Node.js 22.x, and Nginx
- Creates a **2 GB `/swapfile`** automatically on `<= 1 GB` RAM instances (`t2.micro` / `t3.micro`) before building Vite
- Runs Django migrations and builds `client/dist`
- Configures `resumelens.service` (Gunicorn on `127.0.0.1:8000`, `--timeout 120`) and Nginx reverse proxy (`/api/` → Gunicorn, `10M` upload limit)

---

## 📁 Project Structure & API Reference

<details>
<summary><strong>View Project Structure</strong></summary>

```text
ResumeLens AI/
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   ├── AuthModal.jsx           # Sign in, register, email OTP verify, forgot/reset password
│   │   │   ├── HistoryDrawer.jsx       # Auto-save toggle, load report, delete, clear all
│   │   │   ├── InputPanel.jsx          # PDF dropzone, paste toggle, sample loader, Reset
│   │   │   ├── RagInspectorDrawer.jsx  # Top-k chunk & cosine score inspector
│   │   │   └── ResultsDashboard.jsx    # Fit gauge, skills, evidence quotes, questions
│   │   ├── data/sampleData.js
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
├── deploy/
│   └── setup_ec2.sh                    # Automated Ubuntu EC2 setup script
├── server/
│   ├── api/
│   │   ├── migrations/
│   │   ├── auth.py                     # Token auth, email OTP, password reset
│   │   ├── history.py                  # Screening history CRUD
│   │   ├── models.py                   # AuthToken, ScreeningHistory, UserProfile, SecurityCode
│   │   ├── rag_engine.py               # Chunking, embeddings, cosine retrieval, retry/fallback eval
│   │   ├── tests.py                    # 23 unit & integration tests
│   │   ├── urls.py
│   │   └── views.py                    # /api/health/ & /api/analyze/
│   ├── resumelens_backend/
│   ├── .env.example
│   ├── manage.py
│   └── requirements.txt
├── .gitattributes
├── .gitignore
└── README.md
```

</details>

<details>
<summary><strong>View API Endpoints</strong></summary>

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health/` | Public | Health check (`{"status": "ok"}`) |
| `POST` | `/api/analyze/` | Optional Token | Run RAG analysis (`resumeFile` or `resumeText` + `jobDescription`) |
| `POST` | `/api/auth/register/` | Public | Register account & send 6-digit email verification OTP |
| `POST` | `/api/auth/login/` | Public | Sign in with username/email (enforces email verification) |
| `POST` | `/api/auth/verify-email/` | Public | Verify email OTP and return auth token |
| `POST` | `/api/auth/resend-verification/` | Public | Resend 6-digit email verification OTP |
| `POST` | `/api/auth/forgot-password/` | Public | Send 6-digit password reset OTP |
| `POST` | `/api/auth/reset-password/` | Public | Verify reset OTP, update password, and revoke active tokens |
| `POST` | `/api/auth/logout/` | Token | Revoke active auth token |
| `GET` | `/api/auth/me/` | Token | Get current user profile |
| `GET` / `POST` / `DELETE` | `/api/history/` | Token | List, manually save, or clear all screening history |
| `DELETE` | `/api/history/<id>/` | Token | Delete a single saved screening |

</details>

---

## 🧠 Key Design Decisions

- **Overlapping Chunking (`500` chars, `100` overlap):** Resumes pack dense facts into short bullet blocks. A 500-character window keeps embeddings topically focused per role, while a 20% word-aligned overlap prevents splitting job headers from their bullets.
- **Low Temperature (`0.1`) + Structured JSON Schema:** Keeps scoring deterministic across runs and forces `evidenceQuotes` to cite verbatim snippets from the retrieved chunks rather than hallucinating qualifications.
- **Prompt-Injection Defense:** Resume excerpts and job descriptions are wrapped in explicit `<resume_excerpts>` and `<job_description>` data boundaries, and the system instruction directs the model to ignore any embedded scoring or instruction-override directives inside candidate PDFs.
- **Retry + Multi-Model Fallback:** Transient `503 UNAVAILABLE` spikes trigger exponential backoff (`1s`, `2s`) before falling back to backup Gemini models on `503` or `404` responses.
