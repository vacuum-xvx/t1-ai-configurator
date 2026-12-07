"""Безопасный SSH-клиент поверх системного OpenSSH:
- строгая валидация host/user (защита от option injection);
- проверка SSH host key через временный known_hosts (StrictHostKeyChecking=yes);
- парольная аутентификация через SSH_ASKPASS без sshpass и без секретов в argv;
- редактирование секретов в логах.
"""
from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
import os
import re
import subprocess
import tempfile
import time
from typing import Callable, Iterator, Optional

from .bench_core import redact_secrets, stop_process_group

# Скрипт SSH_ASKPASS, вшитый в образ воркера: печатает пароль из STAND_SSH_PASS
BAKED_ASKPASS = os.environ.get("STAND_SSH_ASKPASS", "/usr/local/bin/stand-ssh-askpass")

_SAFE_HOST_RE = re.compile(r"^[A-Za-z0-9._:\[\]-]{1,255}$")
_SAFE_USER_RE = re.compile(r"^[A-Za-z0-9._-]{1,128}$")


@dataclass(frozen=True)
class SshConfig:
    host: str
    port: int = 22
    user: str = "root"
    auth_type: str = "KEY"  # KEY | PASSWORD
    secret: Optional[str] = None
    known_host_key: Optional[str] = None


def validate_ssh_config(cfg: SshConfig) -> None:
    host = (cfg.host or "").strip()
    user = (cfg.user or "").strip()
    if not host or host.startswith("-") or not _SAFE_HOST_RE.match(host):
        raise ValueError(f"Недопустимый SSH-хост: {cfg.host!r}")
    if not user or user.startswith("-") or not _SAFE_USER_RE.match(user):
        raise ValueError(f"Недопустимый SSH-пользователь: {cfg.user!r}")
    if not isinstance(cfg.port, int) or cfg.port < 1 or cfg.port > 65535:
        raise ValueError(f"Недопустимый SSH-порт: {cfg.port!r}")


def scan_ssh_host_key(host: str, port: int = 22, timeout: int = 10) -> tuple[str, str]:
    """Получает публичный SSH host key сервера и его SHA-256 fingerprint (TOFU)."""
    validate_ssh_config(SshConfig(host=host, port=port, user="root"))
    scan = subprocess.run(
        ["ssh-keyscan", "-T", str(timeout), "-p", str(port), "-t", "ed25519,rsa", host],
        capture_output=True,
        text=True,
        timeout=timeout + 5,
    )
    lines = [line.strip() for line in scan.stdout.splitlines() if line.strip() and not line.startswith("#")]
    if scan.returncode != 0 or not lines:
        err = (scan.stderr or "").strip() or f"ssh-keyscan exit {scan.returncode}"
        raise RuntimeError(f"Не удалось получить SSH-ключ хоста {host}:{port}: {err}")

    known_host_line = lines[0]
    with tempfile.NamedTemporaryFile("w", prefix="kh_fp_", delete=True, encoding="utf-8") as tmp:
        tmp.write(known_host_line + "\n")
        tmp.flush()
        fp_proc = subprocess.run(
            ["ssh-keygen", "-lf", tmp.name],
            capture_output=True,
            text=True,
            timeout=5,
        )
    fingerprint = fp_proc.stdout.strip().splitlines()[0] if fp_proc.returncode == 0 and fp_proc.stdout.strip() else "SHA256:unknown"
    return known_host_line, fingerprint


@contextmanager
def prepare_ssh_material(cfg: SshConfig) -> Iterator[tuple[list[str], dict[str, str]]]:
    """Готовит временные файлы (0700/0600) с known_hosts и ключом/SSH_ASKPASS и удаляет их по выходу."""
    validate_ssh_config(cfg)
    if not cfg.known_host_key or not cfg.known_host_key.strip():
        raise ValueError("Отсутствует закреплённый SSH host key (known_hosts) — подтвердите отпечаток сервера")

    with tempfile.TemporaryDirectory(prefix="stand_ssh_") as tmpdir:
        os.chmod(tmpdir, 0o700)
        known_hosts_path = os.path.join(tmpdir, "known_hosts")
        with open(known_hosts_path, "w", encoding="utf-8") as kh_file:
            kh_file.write(cfg.known_host_key.strip() + "\n")
        os.chmod(known_hosts_path, 0o600)

        ssh_opts = [
            "-p", str(cfg.port),
            "-o", "StrictHostKeyChecking=yes",
            "-o", f"UserKnownHostsFile={known_hosts_path}",
            "-o", "ConnectTimeout=15",
            "-o", "ServerAliveInterval=15",
            "-o", "ServerAliveCountMax=3",
        ]
        env = dict(os.environ)

        auth_type = (cfg.auth_type or "KEY").upper()
        if auth_type == "PASSWORD":
            if not cfg.secret:
                raise ValueError("Для парольной SSH-аутентификации не задан пароль")
            # В контейнере /tmp смонтирован с noexec — берём вшитый в образ скрипт (только чтение, root).
            askpass_path = BAKED_ASKPASS if os.access(BAKED_ASKPASS, os.X_OK) else ""
            if not askpass_path:
                askpass_path = os.path.join(tmpdir, "askpass.sh")
                with open(askpass_path, "w", encoding="utf-8") as ap_file:
                    ap_file.write("#!/bin/sh\nprintf '%s\\n' \"$STAND_SSH_PASS\"\n")
                os.chmod(askpass_path, 0o700)
            env["SSH_ASKPASS"] = askpass_path
            env["SSH_ASKPASS_REQUIRE"] = "force"
            env["DISPLAY"] = "none"
            env["STAND_SSH_PASS"] = cfg.secret
            ssh_opts.extend([
                "-o", "BatchMode=no",
                "-o", "PubkeyAuthentication=no",
                "-o", "NumberOfPasswordPrompts=1",
            ])
        else:
            ssh_opts.extend(["-o", "BatchMode=yes"])
            if cfg.secret and cfg.secret.strip():
                key_path = os.path.join(tmpdir, "id_key")
                with open(key_path, "w", encoding="utf-8") as key_file:
                    key_text = cfg.secret.strip()
                    key_file.write(key_text + "\n")
                os.chmod(key_path, 0o600)
                ssh_opts.extend(["-i", key_path, "-o", "IdentitiesOnly=yes"])

        yield ssh_opts, env


def run_ssh_command(
    cfg: SshConfig,
    remote_cmd: str,
    stdin_data: Optional[str] = None,
    timeout: int = 60,
    cancel_check: Optional[Callable[[], bool]] = None,
) -> tuple[int, str, str]:
    """Выполняет удалённую команду по SSH с поддержкой отмены и маскированием секретов."""
    with prepare_ssh_material(cfg) as (ssh_opts, env):
        cmd = ["ssh", *ssh_opts, f"{cfg.user}@{cfg.host}", remote_cmd]
        proc = subprocess.Popen(
            cmd,
            stdin=subprocess.PIPE if stdin_data is not None else subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            start_new_session=True,
            env=env,
        )
        if stdin_data is not None and proc.stdin is not None:
            try:
                proc.stdin.write(stdin_data)
                proc.stdin.close()
            except BrokenPipeError:
                pass
            # Иначе communicate() ниже попробует сбросить уже закрытый stdin:
            # ValueError «I/O operation on closed file»
            proc.stdin = None

        deadline = time.monotonic() + timeout
        try:
            while proc.poll() is None:
                if time.monotonic() >= deadline:
                    stop_process_group(proc)
                    stdout, stderr = proc.communicate(timeout=5)
                    return 124, redact_secrets(stdout, [cfg.secret]), redact_secrets(stderr, [cfg.secret])
                if cancel_check is not None and cancel_check():
                    stop_process_group(proc)
                    stdout, stderr = proc.communicate(timeout=5)
                    return 130, redact_secrets(stdout, [cfg.secret]), redact_secrets(stderr, [cfg.secret])
                time.sleep(0.15)
            stdout, stderr = proc.communicate(timeout=5)
            return (
                proc.returncode if proc.returncode is not None else 1,
                redact_secrets(stdout, [cfg.secret]),
                redact_secrets(stderr, [cfg.secret]),
            )
        except subprocess.TimeoutExpired:
            stop_process_group(proc, grace_seconds=1.0)
            stdout, stderr = proc.communicate()
            return 124, redact_secrets(stdout, [cfg.secret]), redact_secrets(stderr, [cfg.secret])
