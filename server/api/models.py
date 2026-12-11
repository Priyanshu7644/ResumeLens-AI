"""Database models for authentication tokens and saved screening history."""

from __future__ import annotations

import secrets

from django.conf import settings
from django.db import models


def generate_token_key() -> str:
    """Return a cryptographically random 64-character hex token."""
    return secrets.token_hex(32)


class AuthToken(models.Model):
    """Bearer/Token authentication credential tied to a Django user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="auth_tokens",
    )
    key = models.CharField(
        max_length=64,
        unique=True,
        db_index=True,
        default=generate_token_key,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"AuthToken(user={self.user.username})"


class ScreeningHistory(models.Model):
    """Saved resume screening report owned by an authenticated user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="screening_histories",
    )
    title = models.CharField(max_length=200)
    resume_source = models.CharField(max_length=255, blank=True, default="")
    resume_text = models.TextField(blank=True, default="")
    job_description = models.TextField()
    fit_score = models.IntegerField()
    summary = models.TextField()
    analysis_json = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.title} ({self.fit_score}/100)"


class UserProfile(models.Model):
    """Stores email verification status for each user."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    is_email_verified = models.BooleanField(default=False)
    verified_at = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"UserProfile(user={self.user.username}, verified={self.is_email_verified})"


class SecurityCode(models.Model):
    """Short-lived 6-digit OTP code for email verification or password reset."""

    PURPOSE_EMAIL_VERIFY = "email_verify"
    PURPOSE_PASSWORD_RESET = "password_reset"
    PURPOSE_CHOICES = [
        (PURPOSE_EMAIL_VERIFY, "Email Verification"),
        (PURPOSE_PASSWORD_RESET, "Password Reset"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="security_codes",
    )
    purpose = models.CharField(max_length=32, choices=PURPOSE_CHOICES, db_index=True)
    code_hash = models.CharField(max_length=128)
    attempts = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"SecurityCode(user={self.user.username}, purpose={self.purpose})"
