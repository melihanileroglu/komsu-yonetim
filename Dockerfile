# Komşu sunucusu: her yönetim firması için bu imajdan ayrı bir kurulum açılır.
# Kalıcı veriler (SQLite veritabanı, fotoğraflar, günlük yedekler) /data klasöründedir; bu klasör bir diske (volume) bağlanmalıdır.

# 1) Arayüzü derle
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY server ./server
COPY scripts ./scripts
RUN npm run build

# 2) Çalışan sunucu: yalnızca derlenmiş arayüz ve sunucu kodu (bağımlılık yok, Node'un yerleşik SQLite'ı kullanılır)
FROM node:22-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 DATA_DIR=/data TRUST_PROXY=1
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server ./server
COPY package.json ./
RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
