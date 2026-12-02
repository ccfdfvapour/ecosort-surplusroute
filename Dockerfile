FROM node:22-alpine AS frontend
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 ECOSORT_DB=/app/data/ecosort.sqlite3
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && \
    groupadd --gid 10001 ecosort && useradd --uid 10001 --gid ecosort ecosort && \
    mkdir -p /app/data && chown -R ecosort:ecosort /app
COPY --chown=ecosort:ecosort backend/app/ ./backend/app/
COPY --chown=ecosort:ecosort frontend/public/ ./frontend/public/
COPY --from=frontend --chown=ecosort:ecosort /build/frontend/dist/ ./frontend/dist/
USER ecosort
EXPOSE 8080
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/api/health',timeout=3)"
CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8080"]
