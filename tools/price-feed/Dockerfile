# Сервис цен. Из сторонних библиотек — только pdfplumber для PDF-прайса ServerFlow
FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt /app/
RUN pip install --no-cache-dir -r requirements.txt
COPY price_feed /app/price_feed

RUN useradd -u 10001 -r -s /usr/sbin/nologin pricefeed \
    && mkdir -p /data && chown 10001:10001 /data

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    CACHE_DIR=/data \
    PRICE_FEED_PORT=8090

USER 10001
EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD python -c "import urllib.request,os; urllib.request.urlopen('http://127.0.0.1:' + os.environ['PRICE_FEED_PORT'] + '/health', timeout=3)"

CMD ["python", "-m", "price_feed.service"]
