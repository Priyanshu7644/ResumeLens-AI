from django.urls import path
from . import auth, history, views

urlpatterns = [
    path("health/", views.health_check, name="health-check"),
    path("analyze/", views.analyze_resume, name="analyze-resume"),
    path("auth/register/", auth.register_user, name="auth-register"),
    path("auth/login/", auth.login_user, name="auth-login"),
    path("auth/verify-email/", auth.verify_email, name="auth-verify-email"),
    path("auth/resend-verification/", auth.resend_verification, name="auth-resend-verification"),
    path("auth/forgot-password/", auth.forgot_password, name="auth-forgot-password"),
    path("auth/reset-password/", auth.reset_password, name="auth-reset-password"),
    path("auth/logout/", auth.logout_user, name="auth-logout"),
    path("auth/me/", auth.current_user, name="auth-me"),
    path("history/", history.history_collection, name="history-collection"),
    path("history/<int:item_id>/", history.history_detail, name="history-detail"),
]
