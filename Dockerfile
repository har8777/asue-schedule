# ── 1) Կայքի կառուցում ─────────────────────────────────────────────────
FROM node:24-alpine AS build
WORKDIR /app

# Կախվածությունները՝ ըստ package.json-ի (lock-ը կարող է հին լինել, ուստի install)
COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund

# Կայքի կոդը
COPY tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src

RUN npm run build

# ── 2) Սերվեր + կառուցված կայք ────────────────────────────────────────
FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=4000 \
    HOST=0.0.0.0 \
    DATABASE_FILE=/data/schedule.db \
    CLIENT_DIST_DIR=/app/dist

WORKDIR /app

# Սերվերը արտաքին կախվածություններ չունի՝ բավական է կոդը
COPY --from=build /app/dist ./dist
COPY server ./server

RUN mkdir -p /data \
 && addgroup -S asue \
 && adduser -S asue -G asue \
 && chown -R asue:asue /app /data

USER asue
WORKDIR /app/server
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/v1/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Node-ը ուղղակի աշխատեցնում է TypeScript-ը (node:sqlite, առանց build-ի)
CMD ["node", "--disable-warning=ExperimentalWarning", "src/main.ts"]
