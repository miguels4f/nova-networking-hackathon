# Railway image for caminos (Routes). Built from the repo root (see railway.json), so it can
# unzip the organisers' synthetic kit, which the app reads from data/ (git-ignored locally).
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY resources/kit_hackathon_networking.zip /tmp/kit.zip
RUN mkdir -p data && unzip -q /tmp/kit.zip 'kit_hackathon_networking/json/*' -d data && rm /tmp/kit.zip
COPY caminos/package.json caminos/package-lock.json caminos/
RUN cd caminos && npm ci
COPY caminos caminos
WORKDIR /app/caminos
# Public bind; Railway sets PORT. Seekers go to MySQL when DATABASE_URL is set.
ENV HOST=0.0.0.0
CMD ["npx", "tsx", "src/server.ts"]
