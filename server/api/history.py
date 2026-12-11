"""Authenticated screening history endpoints."""

from __future__ import annotations

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .auth import _parse_json_body, require_token_auth
from .models import ScreeningHistory


def _derive_title(raw_title: str, job_description: str, fit_score: int) -> str:
    """Build a concise display title from user input or the first JD line."""
    cleaned = (raw_title or "").strip()
    if cleaned:
        return cleaned[:200]

    first_line = next(
        (line.strip() for line in job_description.splitlines() if line.strip()),
        "Candidate Screening",
    )
    if len(first_line) > 120:
        first_line = first_line[:117] + "..."
    return f"{first_line} ({fit_score}/100)"[:200]


def serialize_history(item: ScreeningHistory) -> dict:
    return {
        "id": item.id,
        "title": item.title,
        "resumeSource": item.resume_source,
        "resumeText": item.resume_text,
        "jobDescription": item.job_description,
        "fitScore": item.fit_score,
        "summary": item.summary,
        "result": item.analysis_json,
        "createdAt": item.created_at.isoformat(),
    }


def create_history_entry(
    user,
    *,
    job_description: str,
    result: dict,
    resume_source: str = "",
    resume_text: str = "",
    title: str = "",
) -> ScreeningHistory:
    """Persist a screening result for the given authenticated user."""
    fit_score = max(0, min(100, int(result.get("fitScore", 0))))
    summary = str(result.get("summary") or "").strip()
    resolved_title = _derive_title(title, job_description, fit_score)

    return ScreeningHistory.objects.create(
        user=user,
        title=resolved_title,
        resume_source=str(resume_source or "")[:255],
        resume_text=str(resume_text or ""),
        job_description=job_description,
        fit_score=fit_score,
        summary=summary,
        analysis_json=result,
    )


@csrf_exempt
@require_http_methods(["GET", "POST", "DELETE"])
@require_token_auth
def history_collection(request):
    """List, save, or clear all screening history for the authenticated user."""
    if request.method == "GET":
        items = ScreeningHistory.objects.filter(user=request.auth_user)
        return JsonResponse(
            {"items": [serialize_history(item) for item in items]},
            status=200,
        )

    if request.method == "DELETE":
        deleted_count, _ = ScreeningHistory.objects.filter(
            user=request.auth_user
        ).delete()
        return JsonResponse({"deletedCount": deleted_count}, status=200)

    data, error_resp = _parse_json_body(request)
    if error_resp:
        return error_resp

    job_description = (data.get("jobDescription") or "").strip()
    result = data.get("result")

    if not job_description:
        return JsonResponse(
            {"error": "jobDescription is required to save history."},
            status=400,
        )
    if not isinstance(result, dict) or "fitScore" not in result:
        return JsonResponse(
            {"error": "A valid analysis result object is required."},
            status=400,
        )

    try:
        int(result.get("fitScore", 0))
    except (TypeError, ValueError):
        return JsonResponse({"error": "Invalid fitScore in result."}, status=400)

    item = create_history_entry(
        request.auth_user,
        job_description=job_description,
        result=result,
        resume_source=data.get("resumeSource") or "",
        resume_text=data.get("resumeText") or "",
        title=data.get("title") or "",
    )
    return JsonResponse({"item": serialize_history(item)}, status=201)


@csrf_exempt
@require_http_methods(["DELETE"])
@require_token_auth
def history_detail(request, item_id: int):
    """Delete a saved screening owned by the authenticated user."""
    deleted_count, _ = ScreeningHistory.objects.filter(
        id=item_id,
        user=request.auth_user,
    ).delete()

    if deleted_count == 0:
        return JsonResponse(
            {"error": "History item not found."},
            status=404,
        )

    return JsonResponse({"deleted": item_id}, status=200)
