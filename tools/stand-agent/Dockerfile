# Агент стенда. Основа — vLLM для CPU: в нём есть vllm bench serve и prometheus_client.
FROM vllm/vllm-openai-cpu:v0.33.0

# Токенизатор скачиваем при сборке: в работе агент в интернет не ходит.
# Для симулятора подходит один токенизатор на все модели — vllm bench сам подгоняет длину запросов.
RUN python3 -c "from huggingface_hub import snapshot_download; \
snapshot_download('Qwen/Qwen3-30B-A3B', local_dir='/tokenizers/qwen3', \
allow_patterns=['tokenizer*', 'vocab.json', 'merges.txt', 'config.json', 'generation_config.json'])"

# HF_HUB_OFFLINE — не обращаться к Hugging Face во время работы;
# PYTHONUNBUFFERED — печать сразу в лог, без буфера.
ENV HF_HUB_OFFLINE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app

COPY stand_common /app/stand_common
COPY stand-agent/agent.py /app/agent.py

ENTRYPOINT ["python3", "/app/agent.py"]
