"""HTTP endpoints for ResumeLens AI."""

from __future__ import annotations

import logging
import os

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST
from google import genai
from pypdf import PdfReader

from .auth import resolve_auth_token
from .history import create_history_entry, serialize_history
from .rag_engine import chunk_text, evaluate_candidate_fit, retrieve_top_chunks

logger = logging.getLogger(__name__)


def _extract_pdf_text(uploaded_file) -> str:
    """Extract text from all pages of an uploaded PDF using pypdf."""
    reader = PdfReader(uploaded_file)
    page_texts: list[str] = []
    for page in reader.pages:
        extracted = page.extract_text() or ""
        if extracted.strip():
            page_texts.append(extracted)
    return "\n\n".join(page_texts).strip()


@require_GET
def health_check(request):
    """Lightweight readiness probe."""
    return JsonResponse({"status": "ok"}, status=200)


@csrf_exempt
@require_POST
def analyze_resume(request):
    """Run PDF/text extraction, in-memory vector retrieval, and grounded Gemini scoring."""
    job_description = (request.POST.get("jobDescription") or "").strip()
    if not job_description:
        return JsonResponse(
            {"error": "Job description is required."},
            status=400,
        )

    resume_file = request.FILES.get("resumeFile")
    resume_text = (request.POST.get("resumeText") or "").strip()

    if resume_file is not None:
        filename = (resume_file.name or "").lower()
        if filename and not filename.endswith(".pdf"):
            return JsonResponse(
                {"error": "Only PDF files (.pdf) are supported for resumeFile."},
                status=400,
            )
        try:
            extracted_resume_text = _extract_pdf_text(resume_file)
        except Exception as exc:
            logger.warning("Failed to parse uploaded PDF: %s", exc)
            return JsonResponse(
                {"error": "Unable to read the uploaded PDF. Ensure it is a valid, unencrypted PDF file."},
                status=400,
            )

        if not extracted_resume_text:
            return JsonResponse(
                {
                    "error": (
                        "The uploaded PDF contains no extractable text. "
                        "It may be empty or a scanned image without an OCR text layer."
                    )
                },
                status=400,
            )
    elif resume_text:
        extracted_resume_text = resume_text
    else:
        return JsonResponse(
            {"error": "Please provide either a PDF resume (resumeFile) or pasted text (resumeText)."},
            status=400,
        )

    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key or api_key == "your_api_key_here":
        return JsonResponse(
            {
                "error": (
                    "GEMINI_API_KEY is not configured. Copy server/.env.example to server/.env "
                    "and set a valid Gemini API key."
                )
            },
            status=500,
        )

    chunks = chunk_text(extracted_resume_text, chunk_size=500, overlap=100)
    if not chunks:
        return JsonResponse(
            {"error": "Resume content is empty after text normalization."},
            status=400,
        )

    try:
        client = genai.Client(api_key=api_key)
        top_chunks = retrieve_top_chunks(chunks, job_description, client, top_k=5)
        analysis = evaluate_candidate_fit(top_chunks, job_description, client)
    except Exception as exc:
        logger.exception("Error during RAG evaluation pipeline: %s", exc)
        return JsonResponse(
            {"error": f"AI screening pipeline failed: {exc}"},
            status=502,
        )

    resume_source = resume_file.name if resume_file is not None else "Pasted Resume"

    response_payload = {
        **analysis,
        "resumeSource": resume_source,
        "extractedResumeText": extracted_resume_text,
        "debugRag": {
            "totalChunks": len(chunks),
            "topK": len(top_chunks),
            "retrievedChunks": top_chunks,
        },
    }

    auto_save = (request.POST.get("autoSave") or "true").strip().lower() != "false"
    if auto_save:
        token_obj = resolve_auth_token(request)
        if token_obj is not None:
            saved_item = create_history_entry(
                token_obj.user,
                job_description=job_description,
                result=dict(response_payload),
                resume_source=resume_source,
                resume_text=extracted_resume_text,
            )
            response_payload["historyItem"] = serialize_history(saved_item)

    return JsonResponse(response_payload, status=200)
