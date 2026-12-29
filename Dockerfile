FROM node:22-bookworm-slim

WORKDIR /app

ENV COREPACK_HOME=/home/node/.cache/node/corepack
RUN mkdir -p "$COREPACK_HOME" \
    && corepack enable \
    && corepack prepare pnpm@10.28.0 --activate \
    && chown -R node:node /home/node/.cache
RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium ffmpeg ca-certificates fonts-noto-cjk fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

ENV FFPROBE_PATH=/usr/bin/ffprobe

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* ./
COPY prisma.config.ts ./
COPY prisma ./prisma

RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" pnpm install --frozen-lockfile

COPY . .

USER node
CMD ["pnpm", "video:worker"]
