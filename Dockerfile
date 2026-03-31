FROM node:22-alpine

WORKDIR /app

# バックエンド依存パッケージのインストール（rootで実行）
COPY backend/package.json backend/package-lock.json* ./backend/
RUN cd backend && npm install --production

# バックエンドソースのコピー
COPY backend/ ./backend/

# フロントエンド（静的ファイル）のコピー
COPY frontend/ ./frontend/dist/

# rep2と同じ www-data (uid=82) で実行し、ファイル所有者を統一する
RUN addgroup -g 82 -S www-data 2>/dev/null || true && \
    adduser -u 82 -S -G www-data -s /bin/sh www-data 2>/dev/null || true && \
    chown -R 82:82 /app

EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/ext/data

USER 82

CMD ["node", "backend/server.js"]
