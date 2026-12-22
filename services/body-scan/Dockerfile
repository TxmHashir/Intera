# GPU image for RunPod / Modal / any NVIDIA host.
# Build from the Roomlens repo root with the 4D-Humans repo alongside:
#   docker build -f services/body-scan/Dockerfile --build-context hmr=../4D-Humans-main -t roomlens-body-scan .
FROM pytorch/pytorch:2.3.1-cuda12.1-cudnn8-runtime

RUN apt-get update && apt-get install -y --no-install-recommends git libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY --from=hmr / /opt/4D-Humans
RUN pip install --no-cache-dir -e /opt/4D-Humans

COPY services/body-scan/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY services/body-scan/measure.py services/body-scan/server.py ./
# SMPL model: NOT included (licence). Mount it at /app/data/basicModel_neutral_lbs_10_207_0_v1.0.0.pkl
VOLUME ["/app/data", "/root/.cache/4DHumans"]

EXPOSE 8000
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
