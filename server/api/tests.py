"""Unit and integration tests for ResumeLens AI backend."""

from __future__ import annotations

import io
import json
import re
from types import SimpleNamespace
from unittest.mock import MagicMock, call, patch

from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from google.genai import errors as genai_errors

from .rag_engine import (
    DEFAULT_GEN_MODEL,
    chunk_text,
    cosine_similarity,
    evaluate_candidate_fit,
    retrieve_top_chunks,
)


class ChunkTextTests(TestCase):
    def test_empty_and_whitespace_text(self):
        self.assertEqual(chunk_text(""), [])
        self.assertEqual(chunk_text("   \n\t  "), [])

    def test_short_text_single_chunk(self):
        text = "Python Django React developer with 5 years experience."
        self.assertEqual(chunk_text(text, chunk_size=500, overlap=100), [text])

    def test_overlapping_chunks_avoid_mid_word_splits(self):
        words = [f"skill{i:03d}" for i in range(150)]
        text = " ".join(words)
        chunks = chunk_text(text, chunk_size=200, overlap=40)

        self.assertGreater(len(chunks), 3)
        for chunk in chunks:
            self.assertLessEqual(len(chunk), 200)
            for token in chunk.split():
                self.assertIn(token, words)

        # Ensure overlap exists between adjacent chunks
        for i in range(len(chunks) - 1):
            prev_tokens = set(chunks[i].split())
            next_tokens = set(chunks[i + 1].split())
            self.assertTrue(prev_tokens & next_tokens)

    def test_invalid_chunk_parameters_raise(self):
        with self.assertRaises(ValueError):
            chunk_text("hello", chunk_size=0, overlap=0)
        with self.assertRaises(ValueError):
            chunk_text("hello", chunk_size=100, overlap=100)
        with self.assertRaises(ValueError):
            chunk_text("hello", chunk_size=100, overlap=-1)


class CosineSimilarityTests(TestCase):
    def test_identical_and_orthogonal_vectors(self):
        self.assertAlmostEqual(cosine_similarity([1.0, 2.0, 3.0], [1.0, 2.0, 3.0]), 1.0)
        self.assertAlmostEqual(cosine_similarity([1.0, 0.0], [0.0, 1.0]), 0.0)

    def test_zero_norm_and_empty_vectors_return_zero(self):
        self.assertEqual(cosine_similarity([0.0, 0.0], [1.0, 2.0]), 0.0)
        self.assertEqual(cosine_similarity([1.0, 2.0], [0.0, 0.0]), 0.0)
        self.assertEqual(cosine_similarity([], []), 0.0)

    def test_mismatched_dimensions_raise(self):
        with self.assertRaises(ValueError):
            cosine_similarity([1.0, 2.0], [1.0, 2.0, 3.0])


class RetrievalAndEvaluationTests(TestCase):
    def _mock_embed_client(self, vector_map: dict[str, list[float]]):
        client = MagicMock()

        def embed_side_effect(*, model, contents, config=None):
            vec = vector_map.get(contents, [0.1, 0.1, 0.1])
            return SimpleNamespace(embeddings=[SimpleNamespace(values=vec)])

        client.models.embed_content.side_effect = embed_side_effect
        return client

    def test_retrieve_top_chunks_ranks_descending(self):
        chunks = [
            "Irrelevant hobby details about baking sourdough.",
            "Built Python Django REST APIs and PostgreSQL schemas.",
            "Designed React + Tailwind dashboards and RAG pipelines.",
        ]
        jd = "Looking for Python Django and React RAG engineer"
        client = self._mock_embed_client(
            {
                jd: [1.0, 1.0, 0.0],
                chunks[0]: [0.0, 0.0, 1.0],
                chunks[1]: [0.9, 0.2, 0.0],
                chunks[2]: [0.8, 0.8, 0.0],
            }
        )

        top = retrieve_top_chunks(chunks, jd, client, top_k=2)
        self.assertEqual(len(top), 2)
        self.assertEqual(top[0]["index"], 2)
        self.assertEqual(top[1]["index"], 1)
        self.assertGreater(top[0]["score"], top[1]["score"])

    def test_evaluate_candidate_fit_uses_structured_json_and_low_temp(self):
        payload = {
            "fitScore": 84,
            "summary": "Strong alignment with Python, Django, and React requirements. Lacks explicit Kubernetes experience.",
            "matchedSkills": ["Python", "Django", "React"],
            "missingSkills": ["Kubernetes"],
            "evidenceQuotes": [
                {
                    "requirement": "Python and Django REST APIs",
                    "resumeEvidence": "Built Python Django REST APIs",
                }
            ],
            "interviewQuestions": [
                {
                    "question": "How would you deploy Django services on Kubernetes?",
                    "focusArea": "Kubernetes gap",
                }
            ],
        }
        client = MagicMock()
        client.models.generate_content.return_value = SimpleNamespace(
            parsed=None,
            text=json.dumps(payload),
        )

        result = evaluate_candidate_fit(
            [{"index": 0, "text": "Built Python Django REST APIs", "score": 0.91}],
            "Python Django Kubernetes engineer",
            client,
        )

        self.assertEqual(result["fitScore"], 84)
        self.assertEqual(result["matchedSkills"], ["Python", "Django", "React"])
        call_kwargs = client.models.generate_content.call_args.kwargs
        config = call_kwargs["config"]
        self.assertEqual(config.temperature, 0.1)
        self.assertEqual(config.response_mime_type, "application/json")
        self.assertIn("PROMPT-INJECTION", config.system_instruction)

    def test_evaluate_candidate_fit_defaults_to_gemini_3_5_flash_lite(self):
        self.assertEqual(DEFAULT_GEN_MODEL, "gemini-3.5-flash-lite")
        payload = {
            "fitScore": 75,
            "summary": "Good match. Solid backend experience.",
            "matchedSkills": ["Python"],
            "missingSkills": [],
            "evidenceQuotes": [],
            "interviewQuestions": [],
        }
        client = MagicMock()
        client.models.generate_content.return_value = SimpleNamespace(
            parsed=None,
            text=json.dumps(payload),
        )

        with patch.dict("os.environ", {"GEMINI_GEN_MODEL": ""}):
            evaluate_candidate_fit(
                [{"index": 0, "text": "Python developer", "score": 0.9}],
                "Python role",
                client,
            )
            self.assertEqual(
                client.models.generate_content.call_args.kwargs["model"],
                "gemini-3.5-flash-lite",
            )

        with patch.dict("os.environ", {"GEMINI_GEN_MODEL": "custom-gemini-model"}):
            evaluate_candidate_fit(
                [{"index": 0, "text": "Python developer", "score": 0.9}],
                "Python role",
                client,
            )
            self.assertEqual(
                client.models.generate_content.call_args.kwargs["model"],
                "custom-gemini-model",
            )

    @patch("api.rag_engine.time.sleep")
    def test_evaluate_candidate_fit_retries_503_with_backoff_then_succeeds(self, mock_sleep):
        payload = {
            "fitScore": 80,
            "summary": "Strong match. Verified Python skills.",
            "matchedSkills": ["Python"],
            "missingSkills": [],
            "evidenceQuotes": [],
            "interviewQuestions": [],
        }
        err_503 = genai_errors.APIError(
            503,
            {"error": {"code": 503, "status": "UNAVAILABLE", "message": "High demand"}},
        )
        client = MagicMock()
        client.models.generate_content.side_effect = [
            err_503,
            err_503,
            SimpleNamespace(parsed=None, text=json.dumps(payload)),
        ]

        with patch.dict("os.environ", {"GEMINI_GEN_MODEL": "gemini-3.5-flash-lite"}):
            result = evaluate_candidate_fit(
                [{"index": 0, "text": "Python developer", "score": 0.9}],
                "Python role",
                client,
            )

        self.assertEqual(result["fitScore"], 80)
        self.assertEqual(mock_sleep.call_args_list, [call(1), call(2)])
        self.assertEqual(client.models.generate_content.call_count, 3)

    @patch("api.rag_engine.time.sleep")
    def test_evaluate_candidate_fit_falls_back_across_models_on_503_and_404(self, mock_sleep):
        payload = {
            "fitScore": 78,
            "summary": "Solid backend fit. Verified via fallback model.",
            "matchedSkills": ["Django"],
            "missingSkills": [],
            "evidenceQuotes": [],
            "interviewQuestions": [],
        }
        err_503 = genai_errors.APIError(
            503,
            {"error": {"code": 503, "status": "UNAVAILABLE", "message": "Overloaded"}},
        )
        err_404 = genai_errors.APIError(
            404,
            {"error": {"code": 404, "status": "NOT_FOUND", "message": "Model not found"}},
        )
        client = MagicMock()
        client.models.generate_content.side_effect = [
            err_503,
            err_503,
            err_503,  # Exhausts gemini-3.5-flash-lite
            err_404,  # Immediate fallback from gemini-4-hydrogen
            SimpleNamespace(parsed=None, text=json.dumps(payload)),  # Succeeds on gemini-3-flash-preview
        ]

        with patch.dict("os.environ", {"GEMINI_GEN_MODEL": "gemini-3.5-flash-lite"}):
            result = evaluate_candidate_fit(
                [{"index": 0, "text": "Django developer", "score": 0.9}],
                "Django role",
                client,
            )

        self.assertEqual(result["fitScore"], 78)
        tried_models = [
            c.kwargs["model"] for c in client.models.generate_content.call_args_list
        ]
        self.assertEqual(
            tried_models,
            [
                "gemini-3.5-flash-lite",
                "gemini-3.5-flash-lite",
                "gemini-3.5-flash-lite",
                "gemini-4-hydrogen",
                "gemini-3-flash-preview",
            ],
        )
        self.assertEqual(mock_sleep.call_args_list, [call(1), call(2)])

    @patch("api.rag_engine.time.sleep")
    def test_evaluate_candidate_fit_raises_immediately_on_non_transient_error(self, mock_sleep):
        err_401 = genai_errors.APIError(
            401,
            {"error": {"code": 401, "status": "UNAUTHENTICATED", "message": "Bad key"}},
        )
        client = MagicMock()
        client.models.generate_content.side_effect = err_401

        with self.assertRaises(genai_errors.APIError):
            evaluate_candidate_fit(
                [{"index": 0, "text": "Python developer", "score": 0.9}],
                "Python role",
                client,
            )

        self.assertEqual(client.models.generate_content.call_count, 1)
        mock_sleep.assert_not_called()


class ApiViewsTests(TestCase):
    def setUp(self):
        self.http = Client()

    def test_health_endpoint(self):
        res = self.http.get("/api/health/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"status": "ok"})

    def test_analyze_validation_errors(self):
        res = self.http.post("/api/analyze/", data={})
        self.assertEqual(res.status_code, 400)

        res = self.http.post("/api/analyze/", data={"jobDescription": "Need Python"})
        self.assertEqual(res.status_code, 400)

        bad_txt = SimpleUploadedFile("resume.txt", b"hello", content_type="text/plain")
        res = self.http.post(
            "/api/analyze/",
            data={"jobDescription": "Need Python", "resumeFile": bad_txt},
        )
        self.assertEqual(res.status_code, 400)

    @patch("api.views._extract_pdf_text", return_value="")
    def test_empty_pdf_returns_400(self, _mock_extract):
        pdf = SimpleUploadedFile("empty.pdf", b"%PDF-1.4\n", content_type="application/pdf")
        res = self.http.post(
            "/api/analyze/",
            data={"jobDescription": "Need Python", "resumeFile": pdf},
        )
        self.assertEqual(res.status_code, 400)

    @patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"})
    @patch("api.views.genai.Client")
    @patch("api.views.evaluate_candidate_fit")
    @patch("api.views.retrieve_top_chunks")
    def test_analyze_success_with_pasted_text(
        self, mock_retrieve, mock_evaluate, _mock_client
    ):
        mock_retrieve.return_value = [
            {"index": 0, "text": "5 years Python and Django", "score": 0.8812}
        ]
        mock_evaluate.return_value = {
            "fitScore": 88,
            "summary": "Strong Django match. Verified backend expertise.",
            "matchedSkills": ["Python", "Django"],
            "missingSkills": [],
            "evidenceQuotes": [
                {
                    "requirement": "Django backend",
                    "resumeEvidence": "5 years Python and Django",
                }
            ],
            "interviewQuestions": [
                {
                    "question": "Walk through your Django scaling approach.",
                    "focusArea": "Backend architecture",
                }
            ],
        }

        res = self.http.post(
            "/api/analyze/",
            data={
                "jobDescription": "Need Python Django developer",
                "resumeText": "5 years Python and Django experience building REST APIs.",
            },
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["fitScore"], 88)
        self.assertEqual(body["resumeSource"], "Pasted Resume")
        self.assertIn("extractedResumeText", body)
        self.assertIn("debugRag", body)
        self.assertEqual(body["debugRag"]["topK"], 1)


class AuthAndHistoryTests(TestCase):
    def setUp(self):
        self.http = Client()
        self.sample_result = {
            "fitScore": 82,
            "summary": "Strong Python/Django background. Missing Kubernetes exposure.",
            "matchedSkills": ["Python", "Django"],
            "missingSkills": ["Kubernetes"],
            "evidenceQuotes": [
                {
                    "requirement": "Python backend",
                    "resumeEvidence": "5 years Python and Django",
                }
            ],
            "interviewQuestions": [
                {
                    "question": "How do you manage database migrations?",
                    "focusArea": "Django ORM",
                }
            ],
            "debugRag": {"totalChunks": 1, "topK": 1, "retrievedChunks": []},
        }

    def _extract_latest_code(self) -> str:
        self.assertGreater(len(mail.outbox), 0)
        match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
        self.assertIsNotNone(match)
        return match.group(1)

    def _register(self, username: str, password: str = "secret123") -> str:
        res = self.http.post(
            "/api/auth/register/",
            data=json.dumps({"username": username, "email": f"{username}@example.com", "password": password}),
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 201)
        self.assertTrue(res.json()["requiresVerification"])

        code = self._extract_latest_code()
        verify_res = self.http.post(
            "/api/auth/verify-email/",
            data=json.dumps({"identifier": username, "code": code}),
            content_type="application/json",
        )
        self.assertEqual(verify_res.status_code, 200)
        return verify_res.json()["token"]

    def test_register_login_me_and_logout_flow(self):
        token = self._register("recruiter1")

        # Duplicate username or email rejected
        dup_res = self.http.post(
            "/api/auth/register/",
            data=json.dumps({"username": "recruiter1", "email": "other@example.com", "password": "secret123"}),
            content_type="application/json",
        )
        self.assertEqual(dup_res.status_code, 400)

        # /me succeeds with token
        me_res = self.http.get("/api/auth/me/", HTTP_AUTHORIZATION=f"Token {token}")
        self.assertEqual(me_res.status_code, 200)
        self.assertEqual(me_res.json()["user"]["username"], "recruiter1")
        self.assertTrue(me_res.json()["user"]["emailVerified"])

        # Login with email works too
        login_res = self.http.post(
            "/api/auth/login/",
            data=json.dumps({"username": "recruiter1@example.com", "password": "secret123"}),
            content_type="application/json",
        )
        self.assertEqual(login_res.status_code, 200)
        login_token = login_res.json()["token"]

        # Logout revokes token
        logout_res = self.http.post(
            "/api/auth/logout/",
            HTTP_AUTHORIZATION=f"Token {login_token}",
        )
        self.assertEqual(logout_res.status_code, 200)

        revoked_me = self.http.get("/api/auth/me/", HTTP_AUTHORIZATION=f"Token {login_token}")
        self.assertEqual(revoked_me.status_code, 401)

    def test_signin_requires_email_verification_and_handles_wrong_codes(self):
        reg_res = self.http.post(
            "/api/auth/register/",
            data=json.dumps({"username": "unverified_user", "email": "u@example.com", "password": "secret123"}),
            content_type="application/json",
        )
        self.assertEqual(reg_res.status_code, 201)

        # Trying to sign in before verifying sends a fresh code and returns requiresVerification
        login_res = self.http.post(
            "/api/auth/login/",
            data=json.dumps({"username": "unverified_user", "password": "secret123"}),
            content_type="application/json",
        )
        self.assertEqual(login_res.status_code, 200)
        self.assertTrue(login_res.json()["requiresVerification"])
        self.assertNotIn("token", login_res.json())

        # Exhausting 5 bad attempts invalidates the code
        for _ in range(5):
            bad_res = self.http.post(
                "/api/auth/verify-email/",
                data=json.dumps({"identifier": "u@example.com", "code": "000000"}),
                content_type="application/json",
            )
            self.assertEqual(bad_res.status_code, 400)

        # Resend issues a working code
        resend_res = self.http.post(
            "/api/auth/resend-verification/",
            data=json.dumps({"identifier": "u@example.com"}),
            content_type="application/json",
        )
        self.assertEqual(resend_res.status_code, 200)
        fresh_code = self._extract_latest_code()

        verify_res = self.http.post(
            "/api/auth/verify-email/",
            data=json.dumps({"identifier": "u@example.com", "code": fresh_code}),
            content_type="application/json",
        )
        self.assertEqual(verify_res.status_code, 200)
        self.assertIn("token", verify_res.json())
        self.assertTrue(verify_res.json()["user"]["emailVerified"])

    def test_forgot_and_reset_password_flow(self):
        old_token = self._register("reset_user", password="oldpassword")

        forgot_res = self.http.post(
            "/api/auth/forgot-password/",
            data=json.dumps({"email": "reset_user@example.com"}),
            content_type="application/json",
        )
        self.assertEqual(forgot_res.status_code, 200)
        reset_code = self._extract_latest_code()

        reset_res = self.http.post(
            "/api/auth/reset-password/",
            data=json.dumps(
                {
                    "email": "reset_user@example.com",
                    "code": reset_code,
                    "newPassword": "newpassword123",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(reset_res.status_code, 200)

        # Old token must be revoked after password reset
        self.assertEqual(
            self.http.get("/api/auth/me/", HTTP_AUTHORIZATION=f"Token {old_token}").status_code,
            401,
        )

        # Old password rejected, new password succeeds
        old_login = self.http.post(
            "/api/auth/login/",
            data=json.dumps({"username": "reset_user", "password": "oldpassword"}),
            content_type="application/json",
        )
        self.assertEqual(old_login.status_code, 401)

        new_login = self.http.post(
            "/api/auth/login/",
            data=json.dumps({"username": "reset_user", "password": "newpassword123"}),
            content_type="application/json",
        )
        self.assertEqual(new_login.status_code, 200)
        self.assertIn("token", new_login.json())

    def test_history_requires_authentication(self):
        self.assertEqual(self.http.get("/api/history/").status_code, 401)
        self.assertEqual(
            self.http.post(
                "/api/history/",
                data=json.dumps({"jobDescription": "JD", "result": self.sample_result}),
                content_type="application/json",
            ).status_code,
            401,
        )

    def test_save_list_and_delete_history_scoped_to_user(self):
        token_a = self._register("alice")
        token_b = self._register("bob")

        save_res = self.http.post(
            "/api/history/",
            data=json.dumps(
                {
                    "resumeSource": "alice_candidate.pdf",
                    "resumeText": "5 years Python and Django",
                    "jobDescription": "Senior Python Engineer\nMust know Django.",
                    "result": self.sample_result,
                }
            ),
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Token {token_a}",
        )
        self.assertEqual(save_res.status_code, 201)
        item_id = save_res.json()["item"]["id"]

        # Alice sees her item
        list_a = self.http.get("/api/history/", HTTP_AUTHORIZATION=f"Token {token_a}")
        self.assertEqual(list_a.status_code, 200)
        self.assertEqual(len(list_a.json()["items"]), 1)
        self.assertEqual(list_a.json()["items"][0]["fitScore"], 82)

        # Bob cannot see or delete Alice's item
        list_b = self.http.get("/api/history/", HTTP_AUTHORIZATION=f"Token {token_b}")
        self.assertEqual(len(list_b.json()["items"]), 0)

        del_b = self.http.delete(
            f"/api/history/{item_id}/",
            HTTP_AUTHORIZATION=f"Token {token_b}",
        )
        self.assertEqual(del_b.status_code, 404)

        # Alice can delete her own item
        del_a = self.http.delete(
            f"/api/history/{item_id}/",
            HTTP_AUTHORIZATION=f"Token {token_a}",
        )
        self.assertEqual(del_a.status_code, 200)

        list_a_after = self.http.get("/api/history/", HTTP_AUTHORIZATION=f"Token {token_a}")
        self.assertEqual(len(list_a_after.json()["items"]), 0)

    @patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"})
    @patch("api.views.genai.Client")
    @patch("api.views.evaluate_candidate_fit")
    @patch("api.views.retrieve_top_chunks")
    def test_analyze_auto_saves_when_authenticated_and_supports_clear_all(
        self, mock_retrieve, mock_evaluate, _mock_client
    ):
        mock_retrieve.return_value = [
            {"index": 0, "text": "Python React developer", "score": 0.91}
        ]
        mock_evaluate.return_value = self.sample_result

        token_a = self._register("charlie")
        token_b = self._register("dana")

        # Authenticated analyze auto-saves by default
        res = self.http.post(
            "/api/analyze/",
            data={
                "jobDescription": "Python Engineer",
                "resumeText": "5 years Python and Django experience.",
            },
            HTTP_AUTHORIZATION=f"Token {token_a}",
        )
        self.assertEqual(res.status_code, 200)
        self.assertIn("historyItem", res.json())

        # autoSave=false pauses automatic saving
        paused_res = self.http.post(
            "/api/analyze/",
            data={
                "jobDescription": "Python Engineer",
                "resumeText": "5 years Python and Django experience.",
                "autoSave": "false",
            },
            HTTP_AUTHORIZATION=f"Token {token_a}",
        )
        self.assertEqual(paused_res.status_code, 200)
        self.assertNotIn("historyItem", paused_res.json())

        # Save one item for Dana so we verify Clear All is scoped to Charlie
        self.http.post(
            "/api/analyze/",
            data={
                "jobDescription": "React Engineer",
                "resumeText": "5 years React experience.",
            },
            HTTP_AUTHORIZATION=f"Token {token_b}",
        )

        self.assertEqual(
            len(self.http.get("/api/history/", HTTP_AUTHORIZATION=f"Token {token_a}").json()["items"]),
            1,
        )

        clear_res = self.http.delete("/api/history/", HTTP_AUTHORIZATION=f"Token {token_a}")
        self.assertEqual(clear_res.status_code, 200)
        self.assertEqual(clear_res.json()["deletedCount"], 1)

        self.assertEqual(
            len(self.http.get("/api/history/", HTTP_AUTHORIZATION=f"Token {token_a}").json()["items"]),
            0,
        )
        self.assertEqual(
            len(self.http.get("/api/history/", HTTP_AUTHORIZATION=f"Token {token_b}").json()["items"]),
            1,
        )
