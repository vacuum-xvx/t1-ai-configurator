# Единый образ Benchmark Worker для Docker Compose и Kubernetes (без GPU, DinD и docker.sock)
FROM vllm/vllm-openai-cpu:v0.33.0

# Токенизатор скачиваем при сборке (совпадает со слоем stand-agent для переиспользования кэша)
RUN python3 -c "from huggingface_hub import snapshot_download; \
snapshot_download('Qwen/Qwen3-30B-A3B', local_dir='/tokenizers/qwen3', \
allow_patterns=['tokenizer*', 'vocab.json', 'merges.txt', 'config.json', 'generation_config.json'])"

# Только openssh-client (ssh, ssh-keyscan, ssh-keygen) без sshd и sshpass
RUN apt-get update && apt-get install -y --no-install-recommends openssh-client \
    && rm -rf /var/lib/apt/lists/*

# SSH_ASKPASS для входа по паролю: /tmp в контейнере смонтирован с noexec, поэтому скрипт —
# в образе, только для чтения. Пароль приходит через переменную окружения, не через argv.
RUN printf '#!/bin/sh\nprintf "%%s\\n" "$STAND_SSH_PASS"\n' > /usr/local/bin/stand-ssh-askpass \
    && chmod 0755 /usr/local/bin/stand-ssh-askpass

# GuideLLM – второй инструмент замера, в своём venv: его зависимости (click, datasets…) не меняют
# версии, на которых работает vllm bench. torch и transformers берём из venv образа vLLM (/opt/venv)
# через .pth – иначе pip ставит свой torch с CUDA (~6 ГБ), а GPU воркеру не нужен.
# --system-site-packages тут не помогает: он смотрит в базовый Python, а не в /opt/venv
RUN python3 -m venv /opt/guidellm \
    && python3 -c "import sysconfig; print(sysconfig.get_paths()['purelib'])" \
       > "$(/opt/guidellm/bin/python -c "import sysconfig; print(sysconfig.get_paths()['purelib'])")/vllm-venv.pth" \
    && /opt/guidellm/bin/pip install --no-cache-dir guidellm==0.9.0

WORKDIR /app
COPY stand_common /app/stand_common
COPY benchmark-worker/worker.py benchmark-worker/http_executor.py benchmark-worker/ssh_executor.py benchmark-worker/model_storage.py /app/

RUN (id -u 10001 >/dev/null 2>&1 || useradd -u 10001 -r -s /usr/sbin/nologin worker) \
    && mkdir -p /tmp /app/.cache \
    && chown -R 10001:10001 /app /tokenizers

ENV PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    HOME=/tmp \
    XDG_CACHE_HOME=/tmp/.cache \
    VLLM_CONFIG_ROOT=/tmp/.config/vllm \
    HF_HOME=/tmp/hf_cache \
    HF_HUB_OFFLINE=0 \
    HF_HUB_DOWNLOAD_TIMEOUT=20 \
    DEFAULT_TOKENIZER=/tokenizers/qwen3 \
    GUIDELLM_BIN=/opt/guidellm/bin/guidellm \
    METRICS_PORT=9101

USER 10001:10001
EXPOSE 9101

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:9101/health/live', timeout=2)" || exit 1

ENTRYPOINT ["python3", "/app/worker.py"]
