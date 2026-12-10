"""Unit tests for tools/stand-agent/agent.py."""
from __future__ import annotations

import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import agent  # noqa: E402


def _make_http_response(payload: dict | list | None, status: int = 200):
    raw = b"" if payload is None else json.dumps(payload).encode("utf-8")
    resp = mock.MagicMock()
    resp.status = status
    resp.read.return_value = raw
    resp.__enter__.return_value = resp
    resp.__exit__.return_value = False
    return resp


def _sample_job(hf_id: str = "meta-llama/Llama-3.3-70B-Instruct", rate: float | None = 2.5) -> dict:
    return {
        "id": 42,
        "variant": {
            "model": {
                "hfId": hf_id,
            }
        },
        "load": {
            "concurrency": 8,
            "requestRate": rate,
            "inputTokens": 512,
            "outputTokens": 128,
        },
    }


class LoadConfigTests(unittest.TestCase):
    def test_engine_url_mode_defaults_without_simulators_file(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api/",
                "AGENT_TOKEN": "stnd_secret",
                "ENGINE_URL": "http://127.0.0.1:8000/",
            }
        )
        self.assertEqual(cfg.api_url, "http://backend:8080/api")
        self.assertEqual(cfg.agent_token, "stnd_secret")
        self.assertEqual(cfg.engine_url, "http://127.0.0.1:8000")
        self.assertEqual(cfg.simulators, {})
        self.assertIsNone(cfg.tokenizer)
        self.assertTrue(cfg.sync_models)
        self.assertEqual(cfg.agent_version, "1.1.0")
        self.assertEqual(cfg.runtime, "vLLM")
        self.assertEqual(cfg.runtime_version, "")

    def test_simulators_file_mode_defaults_and_overrides(self):
        sim_data = {
            "meta-llama/Llama-3.1-8B-Instruct": {
                "baseUrl": "http://localhost:8000",
                "tokenizer": "/tokenizers/qwen3",
            }
        }
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tmp:
            json.dump(sim_data, tmp)
            tmp_path = tmp.name
        try:
            cfg = agent.load_config(
                {
                    "API_URL": "http://backend:8080/api",
                    "AGENT_TOKEN": "legacy-tok",
                    "SIMULATORS_FILE": tmp_path,
                }
            )
        finally:
            os.unlink(tmp_path)

        self.assertIsNone(cfg.engine_url)
        self.assertEqual(cfg.simulators, sim_data)
        self.assertFalse(cfg.sync_models)
        self.assertEqual(cfg.agent_version, "1.1.0")
        self.assertEqual(cfg.runtime, "llm-d-inference-sim")
        self.assertEqual(cfg.runtime_version, "v1.2.0")

    def test_explicit_env_overrides(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "tok",
                "ENGINE_URL": "http://127.0.0.1:8000",
                "SYNC_MODELS": "false",
                "AGENT_VERSION": "2.0.0",
                "RUNTIME": "SGLang",
                "RUNTIME_VERSION": "0.4.5",
                "HEARTBEAT_SECONDS": "15",
                "POLL_SECONDS": "5",
            }
        )
        self.assertFalse(cfg.sync_models)
        self.assertEqual(cfg.agent_version, "2.0.0")
        self.assertEqual(cfg.runtime, "SGLang")
        self.assertEqual(cfg.runtime_version, "0.4.5")
        self.assertEqual(cfg.heartbeat_seconds, 15)
        self.assertEqual(cfg.poll_seconds, 5)

    def test_blank_env_vars_fall_back_to_defaults(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "tok",
                "ENGINE_URL": "http://127.0.0.1:8000",
                "SYNC_MODELS": "",
                "POLL_SECONDS": "",
                "HEARTBEAT_SECONDS": "   ",
                "RUN_TIMEOUT": "",
                "NUM_WARMUPS": "  ",
                "METRICS_PORT": "",
            }
        )
        self.assertTrue(cfg.sync_models)
        self.assertEqual(cfg.poll_seconds, 10)
        self.assertEqual(cfg.heartbeat_seconds, 10)
        self.assertEqual(cfg.run_timeout, 900)
        self.assertEqual(cfg.num_warmups, 16)
        self.assertEqual(cfg.metrics_port, 9100)


class ApiTests(unittest.TestCase):
    def test_api_returns_none_body_on_non_json_2xx_response(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "tok",
                "ENGINE_URL": "http://127.0.0.1:8000",
            }
        )
        for raw_body in (b"<html><body>502 Proxy</body></html>", b'{"truncated": '):
            resp = mock.MagicMock()
            resp.status = 200
            resp.read.return_value = raw_body
            resp.__enter__.return_value = resp
            resp.__exit__.return_value = False
            with mock.patch("urllib.request.urlopen", return_value=resp):
                code, body = agent.api("GET", "/stand/jobs/next", config=cfg)
            self.assertEqual(code, 200)
            self.assertIsNone(body)


class DiscoverEngineModelsTests(unittest.TestCase):
    def test_parses_openai_v1_models_response(self):
        payload = {
            "object": "list",
            "data": [
                {"id": "meta-llama/Llama-3.3-70B-Instruct", "object": "model"},
                {"id": "Qwen/Qwen3-32B", "object": "model"},
            ],
        }
        with mock.patch("urllib.request.urlopen", return_value=_make_http_response(payload)) as urlopen_mock:
            models = agent.discover_engine_models("http://127.0.0.1:8000/")

        self.assertEqual(models, ["meta-llama/Llama-3.3-70B-Instruct", "Qwen/Qwen3-32B"])
        req = urlopen_mock.call_args[0][0]
        self.assertEqual(req.full_url, "http://127.0.0.1:8000/v1/models")
        self.assertEqual(req.get_method(), "GET")

    def test_returns_empty_list_on_connection_error(self):
        with mock.patch(
            "urllib.request.urlopen",
            side_effect=urllib.error.URLError("connection refused"),
        ):
            models = agent.discover_engine_models("http://127.0.0.1:8000")
        self.assertEqual(models, [])

    def test_returns_empty_list_on_http_error_or_bad_json(self):
        with mock.patch(
            "urllib.request.urlopen",
            side_effect=urllib.error.HTTPError(
                url="http://127.0.0.1:8000/v1/models",
                code=503,
                msg="Unavailable",
                hdrs=None,
                fp=io.BytesIO(b""),
            ),
        ):
            self.assertEqual(agent.discover_engine_models("http://127.0.0.1:8000"), [])

        bad_resp = mock.MagicMock()
        bad_resp.status = 200
        bad_resp.read.return_value = b"{not-json"
        bad_resp.__enter__.return_value = bad_resp
        bad_resp.__exit__.return_value = False
        with mock.patch("urllib.request.urlopen", return_value=bad_resp):
            self.assertEqual(agent.discover_engine_models("http://127.0.0.1:8000"), [])


class ResolveTargetTests(unittest.TestCase):
    def test_engine_url_resolves_when_model_discovered_default_tokenizer(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "tok",
                "ENGINE_URL": "http://127.0.0.1:8000",
            }
        )
        base_url, tokenizer = agent.resolve_target(
            "meta-llama/Llama-3.3-70B-Instruct",
            cfg,
            discovered_models=["meta-llama/Llama-3.3-70B-Instruct"],
        )
        self.assertEqual(base_url, "http://127.0.0.1:8000")
        self.assertEqual(tokenizer, "meta-llama/Llama-3.3-70B-Instruct")

    def test_engine_url_uses_tokenizer_override_when_set(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "tok",
                "ENGINE_URL": "http://127.0.0.1:8000",
                "TOKENIZER": "/models/llama-tokenizer",
            }
        )
        base_url, tokenizer = agent.resolve_target(
            "meta-llama/Llama-3.3-70B-Instruct",
            cfg,
            discovered_models=["meta-llama/Llama-3.3-70B-Instruct"],
        )
        self.assertEqual(base_url, "http://127.0.0.1:8000")
        self.assertEqual(tokenizer, "/models/llama-tokenizer")

    def test_engine_url_raises_clear_error_when_model_missing(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "tok",
                "ENGINE_URL": "http://127.0.0.1:8000",
            }
        )
        with self.assertRaises(ValueError) as ctx:
            agent.resolve_target(
                "meta-llama/Llama-3.3-70B-Instruct",
                cfg,
                discovered_models=["Qwen/Qwen3-32B"],
            )
        self.assertIn("meta-llama/Llama-3.3-70B-Instruct", str(ctx.exception))

        with self.assertRaises(ValueError) as empty_ctx:
            agent.resolve_target(
                "meta-llama/Llama-3.3-70B-Instruct",
                cfg,
                discovered_models=[],
            )
        self.assertIn("meta-llama/Llama-3.3-70B-Instruct", str(empty_ctx.exception))

    def test_simulators_map_resolves_and_errors_when_missing(self):
        sim_data = {
            "meta-llama/Llama-3.1-8B-Instruct": {
                "baseUrl": "http://sim:8000",
                "tokenizer": "/tokenizers/qwen3",
            }
        }
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tmp:
            json.dump(sim_data, tmp)
            tmp_path = tmp.name
        try:
            cfg = agent.load_config(
                {
                    "API_URL": "http://backend:8080/api",
                    "AGENT_TOKEN": "tok",
                    "SIMULATORS_FILE": tmp_path,
                }
            )
        finally:
            os.unlink(tmp_path)

        base_url, tokenizer = agent.resolve_target("meta-llama/Llama-3.1-8B-Instruct", cfg)
        self.assertEqual(base_url, "http://sim:8000")
        self.assertEqual(tokenizer, "/tokenizers/qwen3")

        with self.assertRaises(ValueError) as ctx:
            agent.resolve_target("unknown/model", cfg)
        self.assertIn("unknown/model", str(ctx.exception))


class SendHeartbeatTests(unittest.TestCase):
    def test_posts_expected_heartbeat_payload_in_engine_mode(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "stnd_abc",
                "ENGINE_URL": "http://127.0.0.1:8000",
                "RUNTIME_VERSION": "0.11.0",
            }
        )
        hb_resp = _make_http_response(
            {"standId": 7, "status": "ONLINE", "acceptingJobs": True, "syncedModelsCount": 1}
        )
        models_resp = _make_http_response({"data": [{"id": "meta-llama/Llama-3.3-70B-Instruct"}]})

        with mock.patch("urllib.request.urlopen", side_effect=[models_resp, hb_resp]) as urlopen_mock:
            code, body = agent.send_heartbeat(cfg)

        self.assertEqual(code, 200)
        self.assertEqual(body["status"], "ONLINE")
        self.assertEqual(urlopen_mock.call_count, 2)

        hb_req = urlopen_mock.call_args_list[1][0][0]
        self.assertEqual(hb_req.full_url, "http://backend:8080/api/stands/agent/heartbeat")
        self.assertEqual(hb_req.get_method(), "POST")
        self.assertEqual(hb_req.get_header("Authorization"), "Bearer stnd_abc")
        self.assertEqual(hb_req.get_header("Content-type"), "application/json")

        sent = json.loads(hb_req.data.decode("utf-8"))
        self.assertEqual(
            sent,
            {
                "runtime": "vLLM",
                "runtimeVersion": "0.11.0",
                "agentVersion": "1.1.0",
                "modelHfIds": ["meta-llama/Llama-3.3-70B-Instruct"],
                "syncModels": True,
            },
        )

    def test_posts_expected_heartbeat_payload_in_simulator_mode(self):
        sim_data = {
            "meta-llama/Llama-3.1-8B-Instruct": {
                "baseUrl": "http://sim:8000",
                "tokenizer": "/tokenizers/qwen3",
            }
        }
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tmp:
            json.dump(sim_data, tmp)
            tmp_path = tmp.name
        try:
            cfg = agent.load_config(
                {
                    "API_URL": "http://backend:8080/api",
                    "AGENT_TOKEN": "legacy",
                    "SIMULATORS_FILE": tmp_path,
                }
            )
        finally:
            os.unlink(tmp_path)

        hb_resp = _make_http_response(
            {"standId": None, "status": "ONLINE", "acceptingJobs": True, "syncedModelsCount": 0}
        )
        with mock.patch("urllib.request.urlopen", return_value=hb_resp) as urlopen_mock:
            code, _ = agent.send_heartbeat(cfg)

        self.assertEqual(code, 200)
        hb_req = urlopen_mock.call_args[0][0]
        sent = json.loads(hb_req.data.decode("utf-8"))
        self.assertEqual(
            sent,
            {
                "runtime": "llm-d-inference-sim",
                "runtimeVersion": "v1.2.0",
                "agentVersion": "1.1.0",
                "modelHfIds": ["meta-llama/Llama-3.1-8B-Instruct"],
                "syncModels": False,
            },
        )

    def test_heartbeat_handles_connection_error_without_crashing(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "stnd_abc",
                "ENGINE_URL": "http://127.0.0.1:8000",
            }
        )
        with mock.patch(
            "urllib.request.urlopen",
            side_effect=urllib.error.URLError("backend unreachable"),
        ):
            code, body = agent.send_heartbeat(cfg, model_hf_ids=["meta-llama/Llama-3.3-70B-Instruct"])

        self.assertIsNone(code)
        self.assertIsNone(body)


class BuildCommandTests(unittest.TestCase):
    def test_builds_valid_vllm_bench_serve_args_for_both_modes(self):
        job = _sample_job("meta-llama/Llama-3.3-70B-Instruct", rate=None)
        cmd_engine = agent.build_command(
            job,
            base_url="http://127.0.0.1:8000",
            tokenizer="meta-llama/Llama-3.3-70B-Instruct",
            result_dir="/tmp/res1",
            num_warmups=16,
        )
        self.assertEqual(cmd_engine[:4], ["vllm", "bench", "serve", "--backend"])
        self.assertIn("--base-url", cmd_engine)
        self.assertEqual(cmd_engine[cmd_engine.index("--base-url") + 1], "http://127.0.0.1:8000")
        self.assertEqual(cmd_engine[cmd_engine.index("--model") + 1], "meta-llama/Llama-3.3-70B-Instruct")
        self.assertEqual(cmd_engine[cmd_engine.index("--tokenizer") + 1], "meta-llama/Llama-3.3-70B-Instruct")
        self.assertEqual(cmd_engine[cmd_engine.index("--request-rate") + 1], "inf")
        self.assertEqual(cmd_engine[cmd_engine.index("--num-warmups") + 1], "16")
        self.assertEqual(cmd_engine[cmd_engine.index("--result-dir") + 1], "/tmp/res1")
        self.assertEqual(cmd_engine[cmd_engine.index("--metadata") + 1], "job_id=42")

        sim_job = _sample_job("meta-llama/Llama-3.1-8B-Instruct", rate=4.0)
        cmd_sim = agent.build_command(
            sim_job,
            base_url="http://sim:8000",
            tokenizer="/tokenizers/qwen3",
            result_dir="/tmp/res2",
            num_warmups=8,
        )
        self.assertEqual(cmd_sim[cmd_sim.index("--base-url") + 1], "http://sim:8000")
        self.assertEqual(cmd_sim[cmd_sim.index("--model") + 1], "meta-llama/Llama-3.1-8B-Instruct")
        self.assertEqual(cmd_sim[cmd_sim.index("--tokenizer") + 1], "/tokenizers/qwen3")
        self.assertEqual(cmd_sim[cmd_sim.index("--request-rate") + 1], "4.0")
        self.assertEqual(cmd_sim[cmd_sim.index("--num-warmups") + 1], "8")


class RunJobTests(unittest.TestCase):
    def test_run_job_sends_fail_when_model_not_in_engine_models(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "stnd_abc",
                "ENGINE_URL": "http://127.0.0.1:8000",
            }
        )
        job = _sample_job("meta-llama/Llama-3.3-70B-Instruct")
        models_resp = _make_http_response({"data": [{"id": "Qwen/Qwen3-32B"}]})
        fail_resp = _make_http_response(None, status=200)

        with mock.patch("urllib.request.urlopen", side_effect=[models_resp, fail_resp]) as urlopen_mock:
            agent.run_job(job, cfg)

        fail_req = urlopen_mock.call_args_list[1][0][0]
        self.assertEqual(fail_req.full_url, "http://backend:8080/api/stand/jobs/42/fail")
        payload = json.loads(fail_req.data.decode("utf-8"))
        self.assertIn("meta-llama/Llama-3.3-70B-Instruct", payload["error"])

    def test_run_job_executes_vllm_bench_and_posts_result(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "stnd_abc",
                "ENGINE_URL": "http://127.0.0.1:8000",
                "RUNTIME_VERSION": "0.11.0",
            }
        )
        job = _sample_job("meta-llama/Llama-3.3-70B-Instruct")
        models_resp = _make_http_response({"data": [{"id": "meta-llama/Llama-3.3-70B-Instruct"}]})
        result_resp = _make_http_response({"testId": 101}, status=200)

        bench_payload = {
            "p50_ttft_ms": 120.5,
            "p90_ttft_ms": 210.0,
            "p99_ttft_ms": 340.0,
            "p50_tpot_ms": 18.2,
            "p90_tpot_ms": 24.0,
            "p99_tpot_ms": 31.5,
            "p99_itl_ms": 35.0,
            "p99_e2el_ms": 2600.0,
            "output_throughput": 420.0,
            "request_throughput": 3.4,
            "completed": 200,
            "failed": 0,
            "duration": 58.8,
            "num_prompts": 200,
            "itls": [1.0, 2.0],
        }

        def fake_subprocess_run(command, capture_output, text, timeout):
            result_dir = command[command.index("--result-dir") + 1]
            with open(os.path.join(result_dir, "result.json"), "w", encoding="utf-8") as fh:
                json.dump(bench_payload, fh)
            proc = mock.MagicMock()
            proc.returncode = 0
            proc.stderr = ""
            return proc

        with mock.patch("urllib.request.urlopen", side_effect=[models_resp, result_resp]) as urlopen_mock:
            with mock.patch("subprocess.run", side_effect=fake_subprocess_run):
                agent.run_job(job, cfg)

        result_req = urlopen_mock.call_args_list[1][0][0]
        self.assertEqual(result_req.full_url, "http://backend:8080/api/stand/jobs/42/result")
        sent = json.loads(result_req.data.decode("utf-8"))
        self.assertEqual(sent["metrics"]["ttftMs"]["p50"], 120.5)
        self.assertEqual(sent["run"]["runtime"], "vLLM")
        self.assertEqual(sent["run"]["runtimeVersion"], "0.11.0")
        self.assertNotIn("itls", sent["raw"])

    def test_run_job_live_interruptible_aborts_on_cancel_from_heartbeat(self):
        cfg = agent.load_config(
            {
                "API_URL": "http://backend:8080/api",
                "AGENT_TOKEN": "stnd_abc",
                "ENGINE_URL": "http://127.0.0.1:8000",
                "HEARTBEAT_SECONDS": "1",
            }
        )
        job = _sample_job("meta-llama/Llama-3.3-70B-Instruct")
        outcome = agent.run_interruptible_command.__annotations__  # ensure imported
        from stand_common.bench_core import RunOutcome

        with mock.patch.object(agent, "resolve_target", return_value=("http://127.0.0.1:8000", "meta-llama/Llama-3.3-70B-Instruct")):
            with mock.patch.object(agent, "measure_http_rtt_ms", return_value=2.5):
                with mock.patch.object(
                    agent,
                    "run_interruptible_command",
                    return_value=RunOutcome(returncode=-15, stdout="", stderr="", cancelled=True, duration_s=1.2),
                ):
                    with mock.patch.object(agent, "send_fail") as fail_mock:
                        agent.run_job(job, cfg, live_interruptible=True)

        fail_mock.assert_called_once_with(42, "Тест остановлен пользователем", config=cfg)

    def test_next_job_path_encodes_available_models(self):
        self.assertEqual(agent.next_job_path(None), "/stand/jobs/next")
        self.assertEqual(agent.next_job_path(["", "  "]), "/stand/jobs/next")
        self.assertEqual(
            agent.next_job_path(["meta-llama/Llama-3.1-8B-Instruct", "Qwen/Qwen3-30B-A3B"]),
            "/stand/jobs/next?model=meta-llama%2FLlama-3.1-8B-Instruct&model=Qwen%2FQwen3-30B-A3B",
        )


if __name__ == "__main__":
    unittest.main()
