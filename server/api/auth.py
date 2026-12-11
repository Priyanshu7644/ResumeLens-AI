"""Token authentication, email verification, and password reset HTTP views."""

from __future__ import annotations

import json
import logging
import secrets
from datetime import timedelta
from functools import wraps

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db.models import Q
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from .models import AuthToken, SecurityCode, UserProfile

logger = logging.getLogger(__name__)
User = get_user_model()

CODE_EXPIRY_MINUTES = 15
MAX_CODE_ATTEMPTS = 5


def _parse_json_body(request) -> tuple[dict | None, JsonResponse | None]:
    """Parse a JSON request body or return an HTTP 400 JsonResponse."""
    try:
        data = json.loads(request.body.decode("utf-8") or "{}")
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, JsonResponse({"error": "Invalid JSON payload."}, status=400)
    if not isinstance(data, dict):
        return None, JsonResponse({"error": "Expected a JSON object."}, status=400)
    return data, None


def _get_or_create_profile(user) -> UserProfile:
    profile, _ = UserProfile.objects.get_or_create(user=user)
    return profile


def _serialize_user(user) -> dict:
    profile = _get_or_create_profile(user)
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "emailVerified": profile.is_email_verified,
    }


def _extract_bearer_token(request) -> str:
    """Extract token from Authorization: Token <key> or Bearer <key> header."""
    header = (request.headers.get("Authorization") or "").strip()
    if not header:
        return ""
    parts = header.split(None, 1)
    if len(parts) != 2 or parts[0].lower() not in ("token", "bearer"):
        return ""
    return parts[1].strip()


def resolve_auth_token(request) -> AuthToken | None:
    """Return the active AuthToken from the request header, or None if missing/invalid."""
    key = _extract_bearer_token(request)
    if not key:
        return None
    return (
        AuthToken.objects.select_related("user")
        .filter(key=key, user__is_active=True)
        .first()
    )


def require_token_auth(view_func):
    """Authenticate a view via AuthToken and attach request.auth_user / request.auth_token."""

    @wraps(view_func)
    def wrapped(request, *args, **kwargs):
        key = _extract_bearer_token(request)
        if not key:
            return JsonResponse(
                {"error": "Authentication credentials were not provided."},
                status=401,
            )

        token_obj = resolve_auth_token(request)
        if token_obj is None:
            return JsonResponse(
                {"error": "Invalid or expired authentication token."},
                status=401,
            )

        request.auth_user = token_obj.user
        request.auth_token = token_obj
        return view_func(request, *args, **kwargs)

    return wrapped


def _find_user_by_identifier(identifier: str):
    """Look up an active user by case-insensitive username or email."""
    cleaned = (identifier or "").strip()
    if not cleaned:
        return None
    return User.objects.filter(
        Q(username__iexact=cleaned) | Q(email__iexact=cleaned),
        is_active=True,
    ).first()


def _is_dev_console_email() -> bool:
    return bool(
        settings.DEBUG
        and settings.EMAIL_BACKEND == "django.core.mail.backends.console.EmailBackend"
    )


def _issue_security_code(user, purpose: str) -> str | None:
    """Create a 6-digit OTP, email it, and return raw code only for local dev console mode."""
    now = timezone.now()
    SecurityCode.objects.filter(
        user=user,
        purpose=purpose,
        used_at__isnull=True,
    ).update(used_at=now)

    raw_code = f"{secrets.randbelow(1_000_000):06d}"
    SecurityCode.objects.create(
        user=user,
        purpose=purpose,
        code_hash=make_password(raw_code),
        expires_at=now + timedelta(minutes=CODE_EXPIRY_MINUTES),
    )

    if purpose == SecurityCode.PURPOSE_EMAIL_VERIFY:
        subject = "ResumeLens AI — Verify your email address"
        body = (
            f"Hi {user.username},\n\n"
            f"Your ResumeLens AI email verification code is: {raw_code}\n\n"
            f"This code expires in {CODE_EXPIRY_MINUTES} minutes."
        )
    else:
        subject = "ResumeLens AI — Password reset code"
        body = (
            f"Hi {user.username},\n\n"
            f"Your ResumeLens AI password reset code is: {raw_code}\n\n"
            f"This code expires in {CODE_EXPIRY_MINUTES} minutes. "
            "If you did not request a password reset, you can safely ignore this email."
        )

    send_mail(
        subject=subject,
        message=body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )

    return raw_code if _is_dev_console_email() else None


def _verify_security_code(user, purpose: str, raw_code: str) -> JsonResponse | None:
    """Validate a 6-digit OTP code against the latest active SecurityCode."""
    cleaned_code = (raw_code or "").strip()
    if len(cleaned_code) != 6 or not cleaned_code.isdigit():
        return JsonResponse(
            {"error": "Please enter the 6-digit verification code."},
            status=400,
        )

    now = timezone.now()
    record = (
        SecurityCode.objects.filter(
            user=user,
            purpose=purpose,
            used_at__isnull=True,
        )
        .order_by("-created_at")
        .first()
    )

    if record is None or record.expires_at < now:
        return JsonResponse(
            {"error": "Verification code is invalid or expired. Please request a new code."},
            status=400,
        )

    if record.attempts >= MAX_CODE_ATTEMPTS:
        record.used_at = now
        record.save(update_fields=["used_at"])
        return JsonResponse(
            {"error": "Too many failed attempts. Please request a new code."},
            status=400,
        )

    if not check_password(cleaned_code, record.code_hash):
        record.attempts += 1
        update_fields = ["attempts"]
        if record.attempts >= MAX_CODE_ATTEMPTS:
            record.used_at = now
            update_fields.append("used_at")
        record.save(update_fields=update_fields)
        return JsonResponse(
            {"error": "Incorrect verification code."},
            status=400,
        )

    record.used_at = now
    record.save(update_fields=["used_at"])
    return None


def _validate_email_address(email: str) -> JsonResponse | None:
    if not email:
        return JsonResponse({"error": "A valid email address is required."}, status=400)
    try:
        validate_email(email)
    except ValidationError:
        return JsonResponse({"error": "Please enter a valid email address."}, status=400)
    return None


@csrf_exempt
@require_POST
def register_user(request):
    """Create an unverified account and send an email verification code."""
    data, error_resp = _parse_json_body(request)
    if error_resp:
        return error_resp

    username = (data.get("username") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if len(username) < 3:
        return JsonResponse(
            {"error": "Username must be at least 3 characters long."},
            status=400,
        )

    email_error = _validate_email_address(email)
    if email_error:
        return email_error

    if len(password) < 6:
        return JsonResponse(
            {"error": "Password must be at least 6 characters long."},
            status=400,
        )
    if User.objects.filter(username__iexact=username).exists():
        return JsonResponse(
            {"error": "That username is already taken."},
            status=400,
        )
    if User.objects.filter(email__iexact=email).exists():
        return JsonResponse(
            {"error": "An account with that email already exists."},
            status=400,
        )

    user = User.objects.create_user(
        username=username,
        email=email,
        password=password,
    )
    UserProfile.objects.create(user=user, is_email_verified=False)

    try:
        dev_code = _issue_security_code(user, SecurityCode.PURPOSE_EMAIL_VERIFY)
    except Exception as exc:
        logger.exception("Failed to send verification email: %s", exc)
        return JsonResponse(
            {"error": "Account created, but sending the verification email failed."},
            status=500,
        )

    payload = {
        "requiresVerification": True,
        "username": user.username,
        "email": user.email,
        "message": f"We sent a 6-digit verification code to {user.email}.",
    }
    if dev_code is not None:
        payload["devCode"] = dev_code
    return JsonResponse(payload, status=201)


@csrf_exempt
@require_POST
def login_user(request):
    """Authenticate a user by username or email, enforcing email verification."""
    data, error_resp = _parse_json_body(request)
    if error_resp:
        return error_resp

    identifier = (data.get("username") or data.get("identifier") or "").strip()
    password = data.get("password") or ""

    if not identifier or not password:
        return JsonResponse(
            {"error": "Username/email and password are required."},
            status=400,
        )

    candidate = _find_user_by_identifier(identifier)
    user = (
        authenticate(request, username=candidate.username, password=password)
        if candidate is not None
        else None
    )
    if user is None:
        return JsonResponse(
            {"error": "Invalid username/email or password."},
            status=401,
        )

    profile = _get_or_create_profile(user)
    if not profile.is_email_verified:
        if not user.email:
            return JsonResponse(
                {
                    "requiresVerification": True,
                    "needsEmail": True,
                    "username": user.username,
                    "email": "",
                    "message": "Please provide and verify your email address to sign in.",
                },
                status=200,
            )

        try:
            dev_code = _issue_security_code(user, SecurityCode.PURPOSE_EMAIL_VERIFY)
        except Exception as exc:
            logger.exception("Failed to send sign-in verification email: %s", exc)
            return JsonResponse(
                {"error": "Unable to send email verification code."},
                status=500,
            )

        payload = {
            "requiresVerification": True,
            "username": user.username,
            "email": user.email,
            "message": f"Verify your email to finish signing in. Code sent to {user.email}.",
        }
        if dev_code is not None:
            payload["devCode"] = dev_code
        return JsonResponse(payload, status=200)

    token = AuthToken.objects.create(user=user)
    return JsonResponse(
        {"token": token.key, "user": _serialize_user(user)},
        status=200,
    )


@csrf_exempt
@require_POST
def verify_email(request):
    """Verify a user's email with a 6-digit OTP and issue an auth token."""
    data, error_resp = _parse_json_body(request)
    if error_resp:
        return error_resp

    identifier = (data.get("identifier") or data.get("email") or data.get("username") or "").strip()
    code = data.get("code") or ""

    user = _find_user_by_identifier(identifier)
    if user is None:
        return JsonResponse({"error": "Account not found."}, status=404)

    code_error = _verify_security_code(user, SecurityCode.PURPOSE_EMAIL_VERIFY, code)
    if code_error:
        return code_error

    profile = _get_or_create_profile(user)
    profile.is_email_verified = True
    profile.verified_at = timezone.now()
    profile.save(update_fields=["is_email_verified", "verified_at"])

    token = AuthToken.objects.create(user=user)
    return JsonResponse(
        {"token": token.key, "user": _serialize_user(user)},
        status=200,
    )


@csrf_exempt
@require_POST
def resend_verification(request):
    """Resend a 6-digit email verification code (attaching email if legacy user had none)."""
    data, error_resp = _parse_json_body(request)
    if error_resp:
        return error_resp

    identifier = (data.get("identifier") or data.get("username") or data.get("email") or "").strip()
    supplied_email = (data.get("email") or "").strip().lower()

    user = _find_user_by_identifier(identifier)
    if user is None:
        return JsonResponse({"error": "Account not found."}, status=404)

    if not user.email:
        email_error = _validate_email_address(supplied_email)
        if email_error:
            return email_error
        if User.objects.filter(email__iexact=supplied_email).exclude(id=user.id).exists():
            return JsonResponse(
                {"error": "An account with that email already exists."},
                status=400,
            )
        user.email = supplied_email
        user.save(update_fields=["email"])

    try:
        dev_code = _issue_security_code(user, SecurityCode.PURPOSE_EMAIL_VERIFY)
    except Exception as exc:
        logger.exception("Failed to resend verification email: %s", exc)
        return JsonResponse(
            {"error": "Unable to send verification email."},
            status=500,
        )

    payload = {
        "email": user.email,
        "message": f"A new verification code was sent to {user.email}.",
    }
    if dev_code is not None:
        payload["devCode"] = dev_code
    return JsonResponse(payload, status=200)


@csrf_exempt
@require_POST
def forgot_password(request):
    """Send a 6-digit password reset code to the user's email address."""
    data, error_resp = _parse_json_body(request)
    if error_resp:
        return error_resp

    email = (data.get("email") or "").strip().lower()
    email_error = _validate_email_address(email)
    if email_error:
        return email_error

    user = User.objects.filter(email__iexact=email, is_active=True).first()
    dev_code = None
    if user is not None:
        try:
            dev_code = _issue_security_code(user, SecurityCode.PURPOSE_PASSWORD_RESET)
        except Exception as exc:
            logger.exception("Failed to send password reset email: %s", exc)
            return JsonResponse(
                {"error": "Unable to send password reset email."},
                status=500,
            )

    payload = {
        "message": (
            f"If an account exists for {email}, a 6-digit password reset code has been sent."
        ),
    }
    if dev_code is not None:
        payload["devCode"] = dev_code
    return JsonResponse(payload, status=200)


@csrf_exempt
@require_POST
def reset_password(request):
    """Verify a 6-digit password reset code and update the user's password."""
    data, error_resp = _parse_json_body(request)
    if error_resp:
        return error_resp

    email = (data.get("email") or "").strip().lower()
    code = data.get("code") or ""
    new_password = data.get("newPassword") or ""

    email_error = _validate_email_address(email)
    if email_error:
        return email_error

    if len(new_password) < 6:
        return JsonResponse(
            {"error": "New password must be at least 6 characters long."},
            status=400,
        )

    user = User.objects.filter(email__iexact=email, is_active=True).first()
    if user is None:
        return JsonResponse(
            {"error": "Verification code is invalid or expired. Please request a new code."},
            status=400,
        )

    code_error = _verify_security_code(user, SecurityCode.PURPOSE_PASSWORD_RESET, code)
    if code_error:
        return code_error

    user.set_password(new_password)
    user.save(update_fields=["password"])
    # Invalidate existing sessions after password reset
    AuthToken.objects.filter(user=user).delete()

    return JsonResponse(
        {"message": "Password reset successfully. You can now sign in with your new password."},
        status=200,
    )


@csrf_exempt
@require_POST
@require_token_auth
def logout_user(request):
    """Revoke the active authentication token."""
    request.auth_token.delete()
    return JsonResponse({"status": "logged_out"}, status=200)


@require_GET
@require_token_auth
def current_user(request):
    """Return the authenticated user's profile."""
    return JsonResponse({"user": _serialize_user(request.auth_user)}, status=200)
