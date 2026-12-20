"""Юнит-тесты для stand_common и tools/benchmark-worker."""
from __future__ import annotations

import json
import os
from pathlib import Path
import sys
import time
import unittest
from unittest.mock import MagicMock, patch

_WORKER_DIR = Path(__file__).resolve().parent
_TOOLS_DIR = _WORKER_DIR.parent
for _p in (str(_WORKER_DIR), str(_TOOLS_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from http_executor import execute_http_job
from ssh_executor import execute_stand_task
from stand_common.bench_core import (
    bench_json_to_result_payload,
    engine_busy_reason,
    parse_engine_load,
    parse_nvidia_smi_csv,
    redact_secrets,
)
from stand_common.ssh_client import SshConfig, prepare_ssh_material, validate_ssh_config
from stand_common.tunnel_manager import TunnelManager
import worker


class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.job = {
            "id": 42,
            "clusterPlan": {"nodes": [
                {"standId": 1, "address": "10.1.1.1"},
                {"standId": 2, "address": "10.1.1.2"},
            ]},
            "clusterNodes": [{"id": n, "name": str(n), "sshHost": f"node{n}", "sshUser": "qa",
                              "sshAutoManage": True} for n in (1, 2)],
            "variant": {"tp": 2, "model": {"hfId": "Qwen/Qwen3-8B"}},
            "load": {"inputTokens": 512, "outputTokens": 128, "concurrency": 4},
        }
        self.job["stand"] = self.job["clusterNodes"][0]

    def test_pipeline_arguments(self):
        from ssh_executor import _pipeline_args
        for rank in [0, 1]:
            args = _pipeline_args(self.job, rank, "rev")
            for key, value in [("--tensor-parallel-size", "2"), ("--pipeline-parallel-size", "2"),
                               ("--nnodes", "2"), ("--master-addr", "10.1.1.1"), ("--node-rank", str(rank))]:
                self.assertEqual(args[args.index(key) + 1], value)
            self.assertEqual("--headless" in args, rank == 1)

    def test_partial_start_releases_every_node(self):
        from ssh_executor import execute_ssh_job
        def ssh(cfg, command, **kwargs):
            if command.startswith("nvidia-smi"):
                return 0, f"{cfg.host}-gpu0\n{cfg.host}-gpu1", ""
            if command.startswith("ip -o"):
                return 0, "eth1", ""
            if command.startswith("ip route"):
                return 0, "dev eth1", ""
            if command == "sh -s" and cfg.host == "node2":
                return 1, "", "start failed"
            return 0, "sha256:digest", ""

        with patch("ssh_executor._hf_get", return_value=(200, {"sha": "a" * 40})), \
                patch("ssh_executor.inspect_remote_environment", return_value={
                    "hasDocker": True, "gpus": [{"vendor": "NVIDIA"}] * 2}), \
                patch("ssh_executor.gpu_occupancy", return_value={"busy": False}), \
                patch("ssh_executor._read_engine_state", return_value=None), \
                patch("ssh_executor.run_ssh_command", side_effect=ssh), \
                patch("ssh_executor._cleanup_pipeline") as cleanup:
            with self.assertRaisesRegex(RuntimeError, "start failed"):
                execute_ssh_job(self.job, MagicMock(), lambda *_: False)
            self.assertEqual([call.args[0].host for call in cleanup.call_args_list], ["node2", "node1"])


class BenchCoreTests(unittest.TestCase):
    def test_redact_secrets_masks_tokens(self):
        out = redact_secrets("Bearer supersecret123 failed", ["supersecret123", None, "ab"])
        self.assertNotIn("supersecret123", out)
        self.assertIn("***REDACTED***", out)

    def test_parse_nvidia_smi_csv_aggregates_multi_gpu(self):
        csv_text = "10240, 80, 300.5\n10240, 90, 310.5\n"
        parsed = parse_nvidia_smi_csv(csv_text)
        self.assertIsNotNone(parsed)
        self.assertEqual(parsed["peakVramGb"], 20.0)
        self.assertEqual(parsed["gpuUtilizationPct"], 85.0)
        self.assertEqual(parsed["gpuPowerWatts"], 611.0)

    def test_result_payload_does_not_substitute_missing_telemetry_with_zeros(self):
        bench = {
            "p50_ttft_ms": 40.0,
            "p90_ttft_ms": 50.0,
            "p99_ttft_ms": 60.0,
            "p50_tpot_ms": 5.0,
            "p90_tpot_ms": 6.0,
            "p99_tpot_ms": 7.0,
            "p50_itl_ms": 4.5,
            "p99_itl_ms": 7.5,
            "p99_e2el_ms": 2100.0,
            "output_throughput": 1200.0,
            "request_throughput": 4.2,
            "completed": 190,
            "failed": 10,
            "num_prompts": 200,
            "duration": 45.0,
        }
        payload = bench_json_to_result_payload(
            bench=bench,
            command=["vllm", "bench", "serve"],
            started_at="2026-12-07T10:00:00Z",
            finished_at="2026-12-07T10:00:45Z",
            runtime="vLLM",
            runtime_version="0.11.0",
            num_warmups=16,
            execution_mode="HTTP_API",
            network_rtt_ms=12.4,
            telemetry=None,
        )
        self.assertEqual(payload["metrics"]["successRate"], 95.0)
        self.assertEqual(payload["metrics"]["itlMs"]["p50"], 4.5)
        self.assertEqual(payload["telemetry"]["networkRttMs"], 12.4)
        self.assertNotIn("peakVramGb", payload["telemetry"])
        self.assertNotIn("gpuPowerWatts", payload["telemetry"])


class SshClientSecurityTests(unittest.TestCase):
    def test_validate_rejects_option_injection(self):
        with self.assertRaises(ValueError):
            validate_ssh_config(SshConfig(host="-oProxyCommand=id", user="root"))
        with self.assertRaises(ValueError):
            validate_ssh_config(SshConfig(host="10.0.0.5", user="-root"))
        with self.assertRaises(ValueError):
            validate_ssh_config(SshConfig(host="10.0.0.5", user="root", port=70000))

    def test_prepare_ssh_material_requires_known_host_key_and_uses_askpass_for_password(self):
        with self.assertRaises(ValueError):
            with prepare_ssh_material(SshConfig(host="10.0.0.5", user="root", auth_type="KEY")):
                pass

        cfg = SshConfig(
            host="10.0.0.5",
            port=2222,
            user="gpuuser",
            auth_type="PASSWORD",
            secret="my-secret-pass",
            known_host_key="10.0.0.5 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITestKey",
        )
        with prepare_ssh_material(cfg) as (opts, env):
            joined = " ".join(opts)
            self.assertIn("StrictHostKeyChecking=yes", joined)
            self.assertNotIn("my-secret-pass", joined)
            self.assertEqual(env["SSH_ASKPASS_REQUIRE"], "force")
            self.assertEqual(env["STAND_SSH_PASS"], "my-secret-pass")
            self.assertTrue(os.path.exists(env["SSH_ASKPASS"]))


class WorkerExecutorTests(unittest.TestCase):
    def test_inspect_ssh_requests_host_key_confirmation_when_untrusted(self):
        task = {
            "id": 1,
            "taskType": "INSPECT_SSH",
            "payload": {"trustHostKey": False},
            "stand": {"sshHost": "10.0.0.10", "sshPort": 22, "sshUser": "root", "sshKnownHostKey": None},
        }
        with patch("ssh_executor.scan_ssh_host_key", return_value=("10.0.0.10 ssh-ed25519 AAAA...", "256 SHA256:abc")):
            result, _ = execute_stand_task(task, TunnelManager())
        self.assertTrue(result["hostKeyTrustRequired"])
        self.assertEqual(result["hostFingerprint"], "256 SHA256:abc")

    def test_provision_ssh_skips_docker_inside_gpu_container_without_dind(self):
        task = {
            "id": 2,
            "taskType": "PROVISION_SSH",
            "payload": {},
            "stand": {
                "sshHost": "10.0.0.11",
                "sshPort": 2222,
                "sshUser": "root",
                "sshKnownHostKey": "10.0.0.11 ssh-ed25519 AAAA",
            },
        }
        fake_env = {
            "isContainer": True,
            "hasDocker": False,
            "hasVllmCli": True,
            "gpus": [{"vendor": "NVIDIA", "name": "H100", "vramGb": 80}],
            "hardwareDescription": "1× H100 80 ГБ · NVIDIA",
            "localEngineModels": [],
        }
        with patch("ssh_executor.inspect_remote_environment", return_value=fake_env):
            result, logs = execute_stand_task(task, TunnelManager())
        self.assertTrue(result["isContainer"])
        self.assertFalse(result["hasDocker"])
        self.assertIn("без Docker daemon", logs)

    def test_http_executor_fails_cleanly_if_model_missing_on_api(self):
        job = {
            "id": 77,
            "executor": "HTTP_API",
            "variant": {"model": {"hfId": "meta-llama/Llama-3.3-70B-Instruct"}},
            "load": {"inputTokens": 512, "outputTokens": 128, "concurrency": 4, "requestRate": None},
            "stand": {"apiUrl": "http://example-vllm:8000", "apiViaSshTunnel": False, "isSimulator": False},
        }
        with patch("http_executor.discover_openai_models", return_value=["Qwen/Qwen3-30B-A3B"]):
            result, fail = execute_http_job(
                job=job,
                tunnel_manager=TunnelManager(),
                report_progress=lambda *a: False,
            )
        self.assertIsNone(result)
        self.assertIsNotNone(fail)
        self.assertIn("не запущена на API", fail["error"])

    def test_http_executor_requeues_when_engine_busy(self):
        job = {
            "id": 78,
            "executor": "HTTP_API",
            "variant": {"model": {"hfId": "Qwen/Qwen3-8B"}},
            "load": {"inputTokens": 512, "outputTokens": 128, "concurrency": 4, "requestRate": None},
            "stand": {"apiUrl": "http://example-vllm:8000", "apiViaSshTunnel": False, "isSimulator": False},
        }
        with patch("http_executor.discover_openai_models", return_value=["Qwen/Qwen3-8B"]), patch(
            "http_executor.engine_busy_reason", return_value="движок уже обрабатывает чужие запросы"
        ), patch("http_executor.run_interruptible_command") as run:
            result, fail = execute_http_job(
                job=job,
                tunnel_manager=TunnelManager(),
                report_progress=lambda *a: False,
            )
        self.assertIsNone(result)
        self.assertTrue(fail["requeue"])
        self.assertTrue(fail["standBusy"])
        run.assert_not_called()

    def test_worker_load_config_and_graceful_shutdown(self):
        cfg = worker.load_config({
            "API_URL": "http://backend:8080/api/",
            "WORKER_TOKEN": "tok-123",
            "WORKER_MAX_CONCURRENT_JOBS": "3",
        })
        self.assertEqual(cfg.api_url, "http://backend:8080/api")
        self.assertEqual(cfg.max_concurrent_jobs, 3)
        runtime = worker.WorkerRuntime(cfg)
        self.assertTrue(runtime.has_free_slot())
        runtime.request_shutdown(signum=15)
        self.assertTrue(runtime.shutdown_event.is_set())


class RunSshCommandStdinTest(unittest.TestCase):
    """Регрессия: команда со stdin не должна падать «I/O operation on closed file»."""

    def test_stdin_payload_round_trip(self):
        import subprocess as real_subprocess
        from stand_common import ssh_client

        real_popen = real_subprocess.Popen

        def fake_popen(cmd, **kwargs):
            # Вместо ssh — cat: возвращает stdin в stdout
            return real_popen(["cat"], **kwargs)

        cfg = SshConfig(host="example.com", user="root", auth_type="KEY", known_host_key="example.com ssh-ed25519 AAAA")
        with patch.object(ssh_client.subprocess, "Popen", side_effect=fake_popen):
            rc, out, err = ssh_client.run_ssh_command(cfg, "python3 -", stdin_data="print(1)\n", timeout=10)
        self.assertEqual(rc, 0, err)
        self.assertEqual(out, "print(1)\n")


class BenchProgressTest(unittest.TestCase):
    def test_parses_last_tqdm_progress(self):
        from stand_common.bench_core import bench_num_prompts, parse_bench_progress

        line = " 45%|####     | 9/20 [00:30<00:40,  3.1s/it]\r 50%|#####    | 10/20 [00:33<00:37]"
        self.assertEqual(parse_bench_progress(line), (10, 20))
        self.assertIsNone(parse_bench_progress("no progress here"))
        self.assertEqual([bench_num_prompts(c) for c in (1, 8, 32)], [20, 40, 160])


class EngineFailureSummaryTest(unittest.TestCase):
    def test_memory_error_gets_clear_hint(self):
        from ssh_executor import summarize_engine_failure

        log = (
            "INFO starting\n"
            "(EngineCore pid=5520) ERROR 12-07 17:39:15 [core.py:1510] ValueError: Free memory on device cuda:0 "
            "(2.07/23.52 GiB) on startup is less than desired GPU memory utilization (0.92, 21.64 GiB).\n"
            "RuntimeError: Engine core initialization failed.\n"
        )
        message = summarize_engine_failure(log)
        self.assertIn("Не хватает памяти GPU", message)
        self.assertIn("RuntimeError: Engine core initialization failed", message)

    def test_generic_failure_uses_last_error_line(self):
        from ssh_executor import summarize_engine_failure

        message = summarize_engine_failure("loading\nOSError: model not found\n")
        self.assertEqual(message, "Движок на стенде упал при запуске: OSError: model not found")


class ModelCacheProbeTest(unittest.TestCase):
    def test_probe_finds_existing_model_dir(self):
        from pathlib import Path
        import subprocess, tempfile
        from ssh_executor import model_cache_probe_command, remote_path_arg

        self.assertEqual(remote_path_arg("$HOME/.cache/huggingface"), '"$HOME/.cache/huggingface"')
        self.assertEqual(remote_path_arg("/a b"), "'/a b'")
        with tempfile.TemporaryDirectory() as root:
            snap = os.path.join(root, "models--Qwen--Qwen3.5-9B", "snapshots", "abc")
            os.makedirs(snap)
            open(os.path.join(snap, "model.safetensors"), "w").close()
            # Обрывок без весов в другом каталоге не должен выигрывать
            partial = os.path.join(root, "partial")
            os.makedirs(os.path.join(partial, "models--Qwen--Qwen3.5-9B"))
            root_shell = Path(root).as_posix()
            cmd = model_cache_probe_command("Qwen/Qwen3.5-9B", preferred=Path(partial).as_posix()).replace(
                "/workspace/models", remote_path_arg(root_shell)
            )
            out = subprocess.run(["sh", "-c", cmd], capture_output=True, text=True, env={"HOME": "/nonexistent"})
            self.assertEqual(out.returncode, 0, out.stderr)
            self.assertEqual(out.stdout.strip(), root_shell)
            miss = subprocess.run(
                ["sh", "-c", model_cache_probe_command("org/absent")], capture_output=True, text=True,
                env={"HOME": "/nonexistent"},
            )
            self.assertEqual(miss.stdout.strip(), "")


class EngineSizingTest(unittest.TestCase):
    def test_sizing_follows_job_load(self):
        from ssh_executor import engine_sizing_args

        job = {"load": {"inputTokens": 1024, "outputTokens": 256, "concurrency": 8}}
        self.assertEqual(engine_sizing_args(job), ["--max-model-len", "4096", "--max-num-seqs", "8"])
        big = {"load": {"inputTokens": 30000, "outputTokens": 2000, "concurrency": 32}}
        self.assertEqual(engine_sizing_args(big), ["--max-model-len", "32768", "--max-num-seqs", "32"])


class DockerPullCommandTest(unittest.TestCase):
    def test_login_uses_temp_config_and_stdin(self):
        from ssh_executor import docker_pull_command

        cmd = docker_pull_command("registry.example.com/team/vllm:1.0", "registry.example.com", "bot")
        self.assertIn("--password-stdin", cmd)
        self.assertIn('cfg=$(mktemp -d)', cmd)
        self.assertIn('rm -rf "$cfg"', cmd)
        self.assertNotIn("-p ", cmd)
        self.assertTrue(cmd.startswith("docker image inspect registry.example.com/team/vllm:1.0"))

    def test_public_image_skips_login(self):
        from ssh_executor import docker_pull_command

        cmd = docker_pull_command("vllm/vllm-openai:latest", None, None)
        self.assertNotIn("login", cmd)
        self.assertIn("pull -q vllm/vllm-openai:latest", cmd)


class ProvisionOnDockerHostTest(unittest.TestCase):
    """Раньше PROVISION_SSH на сервере с Docker падал с NameError (env_info, report_progress)."""

    def test_provision_pulls_pinned_image_without_persistent_login(self):
        task = {
            "id": 3,
            "taskType": "PROVISION_SSH",
            "payload": {},
            "stand": {
                "sshHost": "10.0.0.12",
                "sshUser": "root",
                "sshKnownHostKey": "10.0.0.12 ssh-ed25519 AAAA",
                "registryDomain": "registry.example.com",
                "registryUsername": "bot",
                "registryPassword": "s3cret",
            },
        }
        fake_env = {
            "isContainer": False,
            "hasDocker": True,
            "dockerGpuReady": True,
            "gpus": [{"vendor": "NVIDIA", "name": "H100", "vramGb": 80}],
        }
        calls = []

        def fake_ssh(cfg, command, stdin_data=None, timeout=None, **_):
            calls.append((command, stdin_data))
            return 0, "", ""

        with patch("ssh_executor.inspect_remote_environment", return_value=fake_env), patch(
            "ssh_executor.run_ssh_command", side_effect=fake_ssh
        ):
            result, logs = execute_stand_task(task, TunnelManager())

        self.assertTrue(result["hasDocker"])
        command, stdin = calls[-1]
        self.assertIn("vllm/vllm-openai:v0.33.0", command)
        self.assertIn('--config "$cfg"', command)
        self.assertEqual(stdin, "s3cret\n")
        self.assertNotIn("s3cret", logs)

    def test_provision_fails_clearly_without_image_for_metax(self):
        task = {
            "id": 4,
            "taskType": "PROVISION_SSH",
            "payload": {},
            "stand": {"sshHost": "10.0.0.13", "sshUser": "root", "sshKnownHostKey": "k"},
        }
        fake_env = {"isContainer": False, "hasDocker": True, "gpus": [{"vendor": "MetaX"}]}
        with patch("ssh_executor.inspect_remote_environment", return_value=fake_env):
            with self.assertRaisesRegex(RuntimeError, "нет образа движка"):
                execute_stand_task(task, TunnelManager())


class EngineChoiceTest(unittest.TestCase):
    def test_default_image_per_vendor(self):
        from ssh_executor import default_engine_image

        self.assertEqual(default_engine_image({"gpus": [{"vendor": "NVIDIA"}]}), "vllm/vllm-openai:v0.33.0")
        self.assertEqual(default_engine_image({"gpus": [{"vendor": "AMD"}]}), "vllm/vllm-openai-rocm:v0.33.0")
        self.assertIsNone(default_engine_image({"gpus": [{"vendor": "MetaX"}]}))

    def test_engine_kind_from_image_runtime_or_installed(self):
        from ssh_executor import engine_kind

        self.assertEqual(engine_kind({}, "lmsysorg/sglang:v0.5", {}, False), "sglang")
        self.assertEqual(engine_kind({"runtime": "SGLang"}, None, {}, True), "sglang")
        self.assertEqual(engine_kind({}, "vllm/vllm-openai:v0.33.0", {}, False), "vllm")
        self.assertEqual(engine_kind({}, None, {"hasSglang": True}, True), "sglang")
        self.assertEqual(engine_kind({}, None, {"hasVllmCli": True, "hasSglang": True}, True), "vllm")

    def test_sglang_command_uses_its_own_flags(self):
        from ssh_executor import engine_command

        cmd = engine_command(
            "sglang", "Qwen/Qwen3-8B", "0.0.0.0", 8000, "bfloat16", 2, "fp8",
            ["--max-model-len", "4096", "--max-num-seqs", "16"], None,
        )
        self.assertEqual(cmd[:3], ["python3", "-m", "sglang.launch_server"])
        self.assertIn("--model-path", cmd)
        self.assertEqual(cmd[cmd.index("--context-length") + 1], "4096")
        self.assertEqual(cmd[cmd.index("--max-running-requests") + 1], "16")
        self.assertNotIn("--max-model-len", cmd)


class GuideLlmTest(unittest.TestCase):
    JOB = {
        "id": 7,
        "benchTool": "GUIDELLM",
        "variant": {"model": {"hfId": "Qwen/Qwen3-8B"}},
        "load": {"inputTokens": 1000, "outputTokens": 200, "concurrency": 8, "requestRate": None},
    }

    def test_default_and_explicit_tool(self):
        from stand_common.bench_core import job_bench_tool

        for job in ({}, {"benchTool": None}, {"benchTool": " "}):
            self.assertEqual(job_bench_tool(job), "GUIDELLM")
        self.assertEqual(job_bench_tool({"benchTool": "VLLM_BENCH"}), "VLLM_BENCH")

    def test_command_matches_job_and_hides_api_key(self):
        import tempfile
        from stand_common.bench_core import build_bench_command

        with tempfile.TemporaryDirectory() as tmp:
            cmd = build_bench_command(self.JOB, "http://127.0.0.1:9000", "/tok", tmp, num_warmups=4, api_key="sk-1")
            joined = " ".join(cmd)
            self.assertNotIn("sk-1", joined)
            backend = json.loads(cmd[cmd.index("--backend") + 1])
            self.assertEqual(backend["model"], "Qwen/Qwen3-8B")
            with open(backend["api_key_file"], encoding="utf-8") as f:
                self.assertEqual(f.read(), "sk-1")
            profile = json.loads(cmd[cmd.index("--profile") + 1])
            self.assertEqual(profile["streams"], [8])
            self.assertEqual(profile["warmup"], {"value": 4, "mode": "requests"})
            data = json.loads(cmd[cmd.index("--data") + 1])
            self.assertEqual((data["prompt_tokens"], data["output_tokens"]), (1000, 200))

    def test_rate_uses_constant_profile_with_concurrency_cap(self):
        import tempfile
        from stand_common.bench_core import build_bench_command

        job = {**self.JOB, "load": {**self.JOB["load"], "requestRate": 2.5}}
        with tempfile.TemporaryDirectory() as tmp:
            cmd = build_bench_command(job, "http://x", "/tok", tmp, num_warmups=0)
        profile = json.loads(cmd[cmd.index("--profile") + 1])
        self.assertEqual((profile["kind"], profile["rate"], profile["max_concurrency"]), ("constant", [2.5], 8))

    def test_report_converted_to_vllm_bench_shape(self):
        from stand_common.guidellm_core import guidellm_report_to_bench
        from stand_common.bench_core import bench_json_to_result_payload

        def dist(p50, p90, p99):
            return {"successful": {"percentiles": {"p50": p50, "p90": p90, "p95": p99, "p99": p99}}}

        report = {"benchmarks": [{
            "scheduler_metrics": {"measure_start_time": 100.0, "measure_end_time": 110.0},
            "metrics": {
                "request_totals": {"successful": 40, "errored": 1, "incomplete": 1, "total": 42},
                "output_token_count": {"successful": {"total_sum": 8000}},
                "time_to_first_token_ms": dist(50, 80, 120),
                "time_per_output_token_ms": dist(10, 12, 15),
                "inter_token_latency_ms": dist(9, 11, 14),
                "request_latency": dist(2.0, 2.5, 3.0),
            },
        }]}
        bench = guidellm_report_to_bench(report, num_prompts=40)
        self.assertEqual((bench["completed"], bench["failed"]), (40, 2))
        # В тест пишется фактическое число замеренных запросов, а не расчётное
        self.assertEqual(bench["num_prompts"], 42)
        self.assertAlmostEqual(bench["output_throughput"], 800.0)
        self.assertAlmostEqual(bench["request_throughput"], 4.0)
        self.assertEqual(bench["p99_e2el_ms"], 3000.0)
        payload = bench_json_to_result_payload(
            bench=bench, command=["guidellm", "run"], started_at="a", finished_at="b",
            runtime="vLLM", runtime_version="0.33.0", num_warmups=4, tool="guidellm", tool_version="0.9.0",
        )
        self.assertEqual(payload["metrics"]["ttftMs"]["p99"], 120)
        self.assertEqual(payload["run"]["tool"], "guidellm")
        self.assertEqual(payload["run"]["toolVersion"], "0.9.0")


class GpuVendorDockerTest(unittest.TestCase):
    def test_vendor_specific_docker_args(self):
        from ssh_executor import gpu_docker_args

        self.assertEqual(gpu_docker_args({"gpus": [{"vendor": "NVIDIA"}]}), "--gpus all")
        self.assertIn("/dev/kfd", gpu_docker_args({"gpus": [{"vendor": "AMD"}]}))
        self.assertIn("/dev/mxcd", gpu_docker_args({"gpus": [{"vendor": "MetaX"}]}))
        self.assertEqual(gpu_docker_args({}), "--gpus all")

    def test_toolkit_install_respects_settings_and_rights(self):
        from ssh_executor import _prepare_docker_gpu

        cfg = SshConfig(host="h", user="root", known_host_key="h ssh-ed25519 AAAA")
        nv_missing = {"gpus": [{"vendor": "NVIDIA"}], "dockerGpuReady": False, "isRoot": False, "hasPasswordlessSudo": False}
        noop = lambda *a: False
        self.assertIn("выключена", _prepare_docker_gpu(cfg, {"sshAutoManage": False}, nv_missing, noop))
        self.assertIn("root или sudo", _prepare_docker_gpu(cfg, {"sshAutoManage": True}, nv_missing, noop))
        ready = dict(nv_missing, dockerGpuReady=True)
        self.assertIsNone(_prepare_docker_gpu(cfg, {"sshAutoManage": True}, ready, noop))
        amd = {"gpus": [{"vendor": "AMD"}], "dockerGpuReady": True}
        self.assertIsNone(_prepare_docker_gpu(cfg, {"sshAutoManage": True}, amd, noop))


class HeartbeatCheckTest(unittest.TestCase):
    def test_heartbeat_is_throttled_and_propagates_cancel(self):
        from ssh_executor import heartbeat_check

        calls = []
        check = heartbeat_check(lambda *a: calls.append(a) or len(calls) >= 2, "Скачивание", 20, every_s=0.05)
        self.assertFalse(check())          # первый пульс
        self.assertFalse(check())          # слишком рано — без запроса
        self.assertEqual(len(calls), 1)
        time.sleep(0.06)
        self.assertTrue(check())           # второй пульс вернул «отменить»
        self.assertEqual(calls[0][0], "Скачивание")


class PortWaitTest(unittest.TestCase):
    def test_reports_free_and_busy_port(self):
        import socket, subprocess
        from ssh_executor import port_wait_command

        holder = socket.socket()
        holder.bind(("0.0.0.0", 0))
        holder.listen(1)
        busy_port = holder.getsockname()[1]
        try:
            out = subprocess.run(["sh", "-c", port_wait_command(busy_port, timeout_s=1)], capture_output=True, text=True)
            self.assertTrue(out.stdout.strip().splitlines()[-1].startswith("BUSY"))
        finally:
            holder.close()
        out = subprocess.run(["sh", "-c", port_wait_command(busy_port, timeout_s=1)], capture_output=True, text=True)
        self.assertEqual(out.stdout.strip().splitlines()[-1], "FREE")


class WorkerDeliveryTest(unittest.TestCase):
    def _config(self):
        return worker.load_config({"API_URL": "http://backend/api", "WORKER_TOKEN": "t", "POLL_SECONDS": "1"})

    def test_result_retried_until_backend_answers(self):
        import urllib.error

        calls = []

        def flaky(config, method, path, body=None, timeout=30):
            calls.append(path)
            if len(calls) < 3:
                raise urllib.error.URLError("connection refused")
            return 200, {"testId": 7}

        with patch.object(worker, "api_call", side_effect=flaky), patch.object(worker.time, "sleep"):
            code, body = worker.api_call_with_retry(self._config(), "POST", "/worker/jobs/1/result", {})
        self.assertEqual((code, body, len(calls)), (200, {"testId": 7}, 3))

    def test_client_error_not_retried(self):
        with patch.object(worker, "api_call", return_value=(409, None)) as call, patch.object(worker.time, "sleep"):
            code, _ = worker.api_call_with_retry(self._config(), "POST", "/x", {})
        self.assertEqual((code, call.call_count), (409, 1))

    def test_shutdown_requeues_instead_of_cancelling(self):
        runtime = worker.WorkerRuntime(self._config())
        runtime.shutdown_event.set()
        sent = {}

        def capture(config, method, path, body=None, attempts=6):
            sent[path] = body
            return 200, None

        job = {"id": 5, "executor": "HTTP_API"}
        with patch.object(worker, "execute_http_job", return_value=(None, {"error": "Отменена", "cancelled": True})), \
                patch.object(worker, "api_call_with_retry", side_effect=capture):
            runtime.process_job(job)
        body = sent["/worker/jobs/5/fail"]
        self.assertTrue(body["requeue"])
        self.assertFalse(body["cancelled"])
        runtime.executor.shutdown(wait=False)
        runtime.task_executor.shutdown(wait=False)


class NvidiaDriverMismatchTest(unittest.TestCase):
    def test_mismatch_respects_settings_and_rights(self):
        from ssh_executor import _fix_nvidia_driver_mismatch

        cfg = SshConfig(host="h", user="root", known_host_key="h ssh-ed25519 AAAA")
        noop = lambda *a: False
        ok_env = {"nvidiaDriverMismatch": False}
        self.assertIsNone(_fix_nvidia_driver_mismatch(cfg, {"sshAutoManage": True}, ok_env, noop))
        env = {"nvidiaDriverMismatch": True, "isRoot": False, "hasPasswordlessSudo": False}
        self.assertIn("Перезагрузите стенд", _fix_nvidia_driver_mismatch(cfg, {"sshAutoManage": False}, env, noop))
        self.assertIn("root или sudo", _fix_nvidia_driver_mismatch(cfg, {"sshAutoManage": True}, env, noop))


class HfTokenTest(unittest.TestCase):
    def test_token_never_in_command_line(self):
        from ssh_executor import hf_token, summarize_engine_failure

        with patch.dict(os.environ, {"HF_TOKEN": " hf_secret "}):
            self.assertEqual(hf_token(), "hf_secret")
        with patch.dict(os.environ, {"HF_TOKEN": ""}):
            self.assertIsNone(hf_token())
        msg = summarize_engine_failure("OSError: You are trying to access a gated repo.\n401 Client Error")
        self.assertIn("токен Hugging Face", msg)

    def test_personal_token_only_inside_job(self):
        import ssh_executor

        seen = []
        with patch.dict(os.environ, {"HF_TOKEN": "hf_shared"}), patch.object(
            ssh_executor, "_execute_ssh_job", side_effect=lambda *a: seen.append(ssh_executor.hf_token()) or (None, None)
        ):
            ssh_executor.execute_ssh_job({"hfToken": "hf_personal"}, MagicMock(), MagicMock())
            ssh_executor.execute_ssh_job({}, MagicMock(), MagicMock())
            self.assertEqual(seen, ["hf_personal", "hf_shared"])
            self.assertEqual(ssh_executor.hf_token(), "hf_shared")


class CpuOffloadTest(unittest.TestCase):
    """Выгрузка весов в ОЗУ: флаг движку и перезапуск, если выгрузка другая."""

    def _job(self, offload):
        return {
            "variant": {"model": {"hfId": "m"}, "tp": 2, "weightsPrecision": "BF16",
                        "kvPrecision": "BF16", "cpuOffloadGb": offload},
            "load": {"inputTokens": 1024, "outputTokens": 256, "concurrency": 8},
        }

    def test_flag_only_when_offload_set(self):
        from ssh_executor import cpu_offload_gb, engine_command
        sizing = ["--max-model-len", "4096", "--max-num-seqs", "8"]
        with_offload = engine_command("vllm", "m", "h", 8000, "bfloat16", 2, None, sizing, None,
                                      cpu_offload_gb=cpu_offload_gb(self._job(12.5)))
        self.assertEqual(with_offload[with_offload.index("--cpu-offload-gb") + 1], "12.5")
        plain = engine_command("vllm", "m", "h", 8000, "bfloat16", 2, None, sizing, None,
                               cpu_offload_gb=cpu_offload_gb(self._job(0)))
        self.assertNotIn("--cpu-offload-gb", plain)

    def test_ram_shortage(self):
        from ssh_executor import ram_shortage
        self.assertIsNone(ram_shortage(200, 100))
        self.assertIn("свободно 50 ГБ", ram_shortage(50, 100))
        self.assertIsNone(ram_shortage(None, 100))

    def test_engine_with_other_offload_is_restarted(self):
        from ssh_executor import desired_engine_state, engine_state_compatible
        running = desired_engine_state(self._job(None), False, "img")
        self.assertTrue(engine_state_compatible(running, desired_engine_state(self._job(None), False, "img")))
        self.assertFalse(engine_state_compatible(running, desired_engine_state(self._job(8), False, "img")))


class HostKeyTrustTest(unittest.TestCase):
    """Ключ сервера закрепляется только с тем отпечатком, который человек сверил."""

    def _run(self, payload):
        task = {"taskType": "INSPECT_SSH", "stand": {"sshHost": "h", "sshPort": 22}, "payload": payload}
        with patch("ssh_executor.scan_ssh_host_key", return_value=("h ssh-ed25519 AAA", "256 SHA256:good h (ED25519)")), \
             patch("ssh_executor.inspect_remote_environment", return_value={"gpus": []}), \
             patch("ssh_executor.check_image_on_stand", return_value=None), \
             patch("ssh_executor.storage_report", return_value=None, create=True):
            try:
                return execute_stand_task(task, MagicMock())[0]
            except Exception as error:  # дальше проверки нам не нужны
                return {"reachedInspection": True, "error": str(error)}

    def test_without_trust_asks_to_confirm(self):
        self.assertTrue(self._run({"trustHostKey": False})["hostKeyTrustRequired"])

    def test_trust_without_fingerprint_is_refused(self):
        self.assertTrue(self._run({"trustHostKey": True})["hostKeyTrustRequired"])

    def test_trust_with_other_fingerprint_is_refused(self):
        self.assertTrue(self._run({"trustHostKey": True, "expectedFingerprint": "SHA256:evil"})["hostKeyTrustRequired"])

    def test_trust_with_checked_fingerprint_goes_on(self):
        result = self._run({"trustHostKey": True, "expectedFingerprint": "SHA256:good"})
        self.assertFalse(result.get("hostKeyTrustRequired", False))


if __name__ == "__main__":
    unittest.main()


class EngineLoadTest(unittest.TestCase):
    METRICS = """# HELP vllm:num_requests_running Number of requests in model execution batches.
# TYPE vllm:num_requests_running gauge
vllm:num_requests_running{model_name="Qwen/Qwen3-8B"} 4
vllm:num_requests_waiting{model_name="Qwen/Qwen3-8B"} 2
vllm:num_requests_running{model_name="other"} 1
vllm:kv_cache_usage_perc{model_name="Qwen/Qwen3-8B"} 0.3
"""

    def test_sums_running_and_waiting_over_models(self):
        self.assertEqual(parse_engine_load(self.METRICS), {"running": 5, "waiting": 2})

    def test_sglang_metrics(self):
        text = 'sglang:num_running_reqs{model_name="m"} 3.0\nsglang:num_queue_reqs{model_name="m"} 0.0\n'
        self.assertEqual(parse_engine_load(text), {"running": 3, "waiting": 0})

    def test_no_engine_metrics(self):
        self.assertIsNone(parse_engine_load("process_cpu_seconds_total 0.29\n"))

    def test_busy_only_when_every_sample_has_requests(self):
        loads = [{"running": 2, "waiting": 0}, {"running": 0, "waiting": 0}, {"running": 2, "waiting": 0}]
        with patch("stand_common.bench_core.fetch_engine_load", side_effect=loads), patch(
            "stand_common.bench_core.time.sleep"
        ):
            self.assertIsNone(engine_busy_reason("http://e:8000"))

    def test_busy_reason_uses_smallest_sample(self):
        loads = [{"running": 4, "waiting": 2}, {"running": 3, "waiting": 0}, {"running": 4, "waiting": 1}]
        with patch("stand_common.bench_core.fetch_engine_load", side_effect=loads), patch(
            "stand_common.bench_core.time.sleep"
        ):
            reason = engine_busy_reason("http://e:8000")
        self.assertIn("выполняется 3", reason)
        self.assertIn("в очереди 0", reason)

    def test_metrics_unavailable_does_not_block(self):
        with patch("stand_common.bench_core.fetch_engine_load", return_value=None):
            self.assertIsNone(engine_busy_reason("http://e:8000"))


class KvCacheDtypeTest(unittest.TestCase):
    def test_vllm_and_sglang_get_fp8_kv_flag(self):
        from ssh_executor import engine_command

        sizing = ["--max-model-len", "4096", "--max-num-seqs", "8"]
        vllm = engine_command("vllm", "m", "h", 8000, "bfloat16", 1, None, sizing, None, kv_cache_dtype="fp8")
        sglang = engine_command("sglang", "m", "h", 8000, "bfloat16", 1, None, sizing, None, kv_cache_dtype="fp8")
        plain = engine_command("vllm", "m", "h", 8000, "bfloat16", 1, None, sizing, None)
        self.assertIn("--kv-cache-dtype", vllm)
        self.assertEqual(vllm[vllm.index("--kv-cache-dtype") + 1], "fp8")
        self.assertEqual(sglang[sglang.index("--kv-cache-dtype") + 1], "fp8_e4m3")
        self.assertNotIn("--kv-cache-dtype", plain)

    def test_engine_restarts_when_kv_precision_changes(self):
        from ssh_executor import engine_state_compatible

        base = {"model": "m", "tp": 1, "precision": "BF16", "mode": "docker", "image": "i",
                "engine": "vllm", "maxModelLen": 4096, "maxNumSeqs": 8}
        self.assertFalse(engine_state_compatible({**base, "kvPrecision": "BF16"}, {**base, "kvPrecision": "FP8"}))
        self.assertTrue(engine_state_compatible({**base, "kvPrecision": "FP8"}, {**base, "kvPrecision": "FP8"}))


class HfAccessTest(unittest.TestCase):
    def check(self, responses, token=""):
        from ssh_executor import hf_access_error

        with patch.dict(os.environ, {"HF_TOKEN": token, "HF_HUB_OFFLINE": "0"}), patch(
            "ssh_executor._hf_get", side_effect=responses
        ):
            return hf_access_error("meta-llama/Llama-3.1-8B-Instruct")

    def test_open_model_passes(self):
        self.assertIsNone(self.check([(200, {"gated": False})]))

    def test_gated_without_token(self):
        self.assertIn("HF_TOKEN", self.check([(200, {"gated": "manual"})]))

    def test_gated_without_accepted_terms(self):
        error = self.check([(200, {"gated": "manual"}), (403, None)], token="hf_x")
        self.assertIn("примите условия", error)

    def test_gated_with_access(self):
        self.assertIsNone(self.check([(200, {"gated": "manual"}), (200, None)], token="hf_x"))

    def test_no_network_does_not_block(self):
        self.assertIsNone(self.check([(None, None)]))

    def test_unknown_model(self):
        self.assertIn("проверьте ID", self.check([(404, None)], token="hf_x"))

    def test_claim_reports_token_flag_only(self):
        cfg = worker.load_config({"API_URL": "http://b/api", "WORKER_TOKEN": "t"})
        runtime = worker.WorkerRuntime(cfg)
        with patch.dict(os.environ, {"HF_TOKEN": "hf_secret"}):
            body = runtime.claim_body()
        self.assertEqual(body["hfToken"], True)
        self.assertNotIn("hf_secret", json.dumps(body))


class MxSmiTelemetryTest(unittest.TestCase):
    # Таблица mx-smi в том виде, который разбирает и проверка занятости карты
    SAMPLE = """+---------------------------------------------------------------------------------+
| MX-SMI 2.1.9                        Kernel Mode Driver Version: 2.9.8           |
|------------------------------------+---------------------+----------------------+
| GPU         NAME                   | Bus-id              | GPU-Util             |
| Temp        Pwr:Usage/Cap          | Memory-Usage        |                      |
|====================================+=====================+======================|
| 0           MXC500                 | 0000:0f:00.0        | 35%                  |
| 46C         98W / 350W             | 18450/65536 MiB     |                      |
+------------------------------------+---------------------+----------------------+
| 1           MXC500                 | 0000:10:00.0        | 45%                  |
| 47C         99W / 350W             | 18000/65536 MiB     |                      |
+------------------------------------+---------------------+----------------------+
Process:
|  0  4242  python3  18000  |
"""

    def test_sums_memory_and_averages_load(self):
        from stand_common.env_inspector import parse_mx_smi_telemetry

        self.assertEqual(
            parse_mx_smi_telemetry(self.SAMPLE),
            {"peakVramGb": round((18450 + 18000) / 1024, 2), "gpuUtilizationPct": 40.0},
        )

    def test_mx_smi_used_when_no_nvidia(self):
        from stand_common import env_inspector

        out = "__MX_SMI__\n" + self.SAMPLE
        with patch.object(env_inspector, "run_ssh_command", return_value=(0, out, "")):
            sample = env_inspector.sample_remote_gpu_telemetry(MagicMock())
        self.assertEqual(sample["gpuUtilizationPct"], 40.0)


class ModelStorageTest(unittest.TestCase):
    REPORT = {
        "freeGb": 60.0,
        "path": "/root/.cache/huggingface",
        "models": [{"hfId": "meta-llama/Llama-3.3-70B-Instruct", "sizeGb": 131.4, "complete": True}],
    }

    def test_enough_space_passes(self):
        from model_storage import disk_space_error

        self.assertIsNone(disk_space_error(self.REPORT, 15.3))

    def test_not_enough_space_lists_models(self):
        from model_storage import disk_space_error

        error = disk_space_error(self.REPORT, 140.2)
        self.assertIn("140,2", error)
        self.assertIn("Llama-3.3-70B-Instruct (131,4 ГБ)", error)

    def test_unknown_size_or_free_space_does_not_block(self):
        from model_storage import disk_space_error

        self.assertIsNone(disk_space_error(self.REPORT, None))
        self.assertIsNone(disk_space_error({"freeGb": None}, 100))

    def test_weights_size_counts_root_safetensors_only(self):
        import model_storage

        info = {"siblings": [
            {"rfilename": "model-00001.safetensors", "size": 5 * 1024 ** 3},
            {"rfilename": "model-00002.safetensors", "size": 3 * 1024 ** 3},
            {"rfilename": "original/consolidated.pth", "size": 16 * 1024 ** 3},
            {"rfilename": "pytorch_model.bin", "size": 8 * 1024 ** 3},
        ]}
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps(info).encode()
        with patch("model_storage.urllib.request.urlopen", return_value=response):
            self.assertEqual(model_storage.hf_weights_gb("org/name", None), 8.0)

    def test_delete_rejects_paths(self):
        from model_storage import delete_cached_model

        for bad in ("../etc", "org/../x", "/etc/passwd", "org"):
            with self.assertRaises(ValueError):
                delete_cached_model(MagicMock(), {}, bad)


class DeleteModelTaskTest(unittest.TestCase):
    TASK = {
        "id": 9,
        "taskType": "DELETE_MODEL",
        "payload": {"hfId": "Qwen/Qwen3-8B"},
        "stand": {"sshHost": "10.0.0.5", "sshPort": 22, "sshUser": "root", "sshKnownHostKey": "k"},
    }

    def run_task(self, engine_models, engine_state):
        import ssh_executor

        with patch.object(ssh_executor, "inspect_remote_environment",
                          return_value={"localEngineModels": engine_models, "hasDocker": True}), \
                patch.object(ssh_executor, "_read_engine_state", return_value=engine_state), \
                patch.object(ssh_executor, "_stop_our_engine") as stop, \
                patch.object(ssh_executor, "delete_cached_model",
                             return_value={"deleted": ["/x/models--Qwen--Qwen3-8B"], "freedGb": 15.3}) as delete, \
                patch.object(ssh_executor, "storage_report", return_value={"freeGb": 80, "models": []}):
            result = ssh_executor.execute_stand_task(self.TASK, TunnelManager())
        return result, stop, delete

    def test_deletes_and_returns_fresh_storage(self):
        (result, _), stop, delete = self.run_task([], None)
        stop.assert_not_called()
        delete.assert_called_once()
        self.assertEqual(result["freedGb"], 15.3)
        self.assertEqual(result["storage"]["freeGb"], 80)

    def test_stops_our_idle_engine_first(self):
        _, stop, delete = self.run_task(["Qwen/Qwen3-8B"], {"model": "Qwen/Qwen3-8B"})
        stop.assert_called_once()
        delete.assert_called_once()

    def test_refuses_when_foreign_engine_serves_model(self):
        with self.assertRaises(RuntimeError):
            self.run_task(["Qwen/Qwen3-8B"], None)


class VramCheckTest(unittest.TestCase):
    """Не качаем модель, которая не влезет даже во все карты стенда."""

    def test_measured_vram_wins_over_catalog(self):
        from model_storage import stand_vram_gb

        env = {"gpus": [{"vramGb": 23.5}, {"vramGb": 23.5}]}
        self.assertEqual(stand_vram_gb(env, {"gpuCount": 8, "gpuVramGb": 80}), 47.0)

    def test_catalog_when_stand_does_not_report_memory(self):
        from model_storage import stand_vram_gb

        env = {"gpus": [{"vendor": "MetaX", "vramGb": None}]}
        self.assertEqual(stand_vram_gb(env, {"gpuCount": 2, "gpuVramGb": 64}), 128.0)
        self.assertIsNone(stand_vram_gb(env, {"gpuCount": None, "gpuVramGb": 64}))

    def test_tight_fit_is_allowed_and_too_big_is_refused(self):
        from model_storage import vram_error

        # Qwen 27B в BF16 на 64 ГБ – впритык, пробуем
        self.assertIsNone(vram_error(64.0, 50.3))
        self.assertIsNone(vram_error(None, 500.0))
        self.assertIsNone(vram_error(64.0, None))
        message = vram_error(128.0, 131.4)
        self.assertIn("не влезет в видеопамять", message)
        self.assertIn("131,4", message)


class SshDockerArgValidationTest(unittest.TestCase):
    def test_rejects_docker_container_and_volume_injection(self):
        import ssh_executor

        self.assertEqual(ssh_executor._safe_container_name(None), "ai-configurator-engine")
        self.assertEqual(ssh_executor._safe_container_name("vllm-c550_1"), "vllm-c550_1")
        with self.assertRaises(ValueError):
            ssh_executor._safe_container_name("--privileged")
        with self.assertRaises(ValueError):
            ssh_executor._safe_container_name("bad name")

        self.assertEqual(ssh_executor._safe_volume_host_path("$HOME/.cache/huggingface"), "$HOME/.cache/huggingface")
        with self.assertRaises(ValueError):
            ssh_executor._safe_volume_host_path("/tmp:/host:rw")
        with self.assertRaises(ValueError):
            ssh_executor._safe_volume_host_path("/var/../etc")
        with self.assertRaises(ValueError):
            ssh_executor._safe_volume_host_path("-v")

