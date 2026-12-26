FROM python:3.11-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY voice_worker.py music_search.py session_string.py worker_runtime.py proxy_config.py ./

CMD ["python", "-u", "voice_worker.py"]
