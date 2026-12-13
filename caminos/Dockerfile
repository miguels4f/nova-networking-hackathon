# Railway image for caminos. Build context: the repo root (see /railway.json),
# because the organisers' kit lives in resources/ and the app reads it from data/.
FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY caminos/package.json caminos/package-lock.json caminos/
RUN cd caminos && npm ci
COPY caminos caminos
# The mentor pages and the mentor pool (pool/) run inside the same server.
COPY pool/package.json pool/package-lock.json pool/
RUN cd pool && npm ci
COPY pool pool
# Javi's React community demo (community/react) -> community/dist/index.html, served at /comunidad/.
COPY community/package.json community/package-lock.json community/
RUN cd community && npm ci
COPY community community
RUN cd community && npm run build
# The seeker web (React, caminos/web-app) -> web-app/dist, served by src/server.ts at /.
RUN cd caminos && npm run web:build
COPY resources/kit_hackathon_networking.zip /tmp/kit.zip
# Kit -> data/kit_hackathon_networking; interviews and the caminos model cache are files for now
# (lost on every redeploy). The pool keeps everything it needs in MySQL.
RUN mkdir -p data/interviews data/cache/caminos && unzip -q /tmp/kit.zip -d data && rm /tmp/kit.zip
ENV HOST=0.0.0.0
WORKDIR /app/caminos
CMD ["npm", "start"]
