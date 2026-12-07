"""TunnelManager: динамические SSH Local Forwarding туннели (127.0.0.1:<free> -> 127.0.0.1:<remote>)."""
from __future__ import annotations

from contextlib import contextmanager
import socket
import subprocess
import time
from typing import Callable, Iterator, Optional

from .bench_core import stop_process_group
from .ssh_client import SshConfig, prepare_ssh_material


def find_free_loopback_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_for_tcp_port(host: str, port: int, timeout_s: float = 10.0, proc: Optional[subprocess.Popen] = None) -> bool:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if proc is not None and proc.poll() is not None:
            return False
        try:
            with socket.create_connection((host, port), timeout=0.5):
                return True
        except OSError:
            time.sleep(0.15)
    return False


class TunnelManager:
    """Управляет жизненным циклом SSH Local Forwarding туннелей воркера."""

    def __init__(self, on_change: Optional[Callable[[int], None]] = None):
        self._active_procs: set[subprocess.Popen] = set()
        self._on_change = on_change

    def active_count(self) -> int:
        return len(self._active_procs)

    def _notify(self) -> None:
        if self._on_change is not None:
            self._on_change(len(self._active_procs))

    def close_all(self) -> None:
        for proc in list(self._active_procs):
            stop_process_group(proc, grace_seconds=2.0)
            self._active_procs.discard(proc)
        self._notify()

    @contextmanager
    def open_local_tunnel(
        self,
        ssh_cfg: SshConfig,
        remote_port: int = 8000,
        remote_host: str = "127.0.0.1",
        ready_timeout_s: float = 15.0,
    ) -> Iterator[str]:
        """Открывает ssh -N -L 127.0.0.1:<ephemeral>:<remote_host>:<remote_port> и возвращает http://127.0.0.1:<ephemeral>."""
        local_port = find_free_loopback_port()
        with prepare_ssh_material(ssh_cfg) as (ssh_opts, env):
            cmd = [
                "ssh",
                "-N",
                "-L", f"127.0.0.1:{local_port}:{remote_host}:{remote_port}",
                "-o", "ExitOnForwardFailure=yes",
                *ssh_opts,
                f"{ssh_cfg.user}@{ssh_cfg.host}",
            ]
            proc = subprocess.Popen(
                cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                start_new_session=True,
                env=env,
            )
            self._active_procs.add(proc)
            self._notify()
            try:
                if not wait_for_tcp_port("127.0.0.1", local_port, timeout_s=ready_timeout_s, proc=proc):
                    err = ""
                    if proc.poll() is not None and proc.stderr is not None:
                        err = proc.stderr.read().strip()
                    raise RuntimeError(
                        f"Не удалось открыть SSH-туннель к {ssh_cfg.host}:{remote_port}"
                        + (f": {err}" if err else "")
                    )
                yield f"http://127.0.0.1:{local_port}"
            finally:
                stop_process_group(proc, grace_seconds=2.0)
                self._active_procs.discard(proc)
                self._notify()
