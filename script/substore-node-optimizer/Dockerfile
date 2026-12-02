ARG MIHOMO_IMAGE=metacubex/mihomo:latest
ARG PYTHON_IMAGE=python:3.12-alpine

FROM ${MIHOMO_IMAGE} AS mihomo

FROM ${PYTHON_IMAGE}

RUN apk add --no-cache curl ca-certificates tzdata \
    && pip install --no-cache-dir pyyaml

COPY --from=mihomo /mihomo /usr/local/bin/mihomo
RUN chmod +x /usr/local/bin/mihomo

WORKDIR /app
COPY optimize_substore_nodes.py /app/optimize_substore_nodes.py

ENV PYTHONUNBUFFERED=1 \
    TZ=Asia/Shanghai \
    RUN_INTERVAL_SECONDS=21600

ENTRYPOINT ["python3", "/app/optimize_substore_nodes.py"]
CMD ["--config", "/app/jobs.yaml"]
