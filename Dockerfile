# ============================================================
#  SufraGreen — صورة واحدة تشغّل المشروع كله
#  build:  docker build -t sufragreen .
#  run:    docker run -d -p 3000:3000 -v sufragreen-data:/data \
#            -e SG_ADMIN_PASSWORD='كلمة-سر-قوية' -e SG_TRUST_PROXY=1 sufragreen
# ============================================================
FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    SG_DATA_DIR=/data \
    SG_TRUST_PROXY=1 \
    NODE_OPTIONS=--no-warnings

COPY package.json ./
COPY server ./server
COPY public ./public
COPY README.md ./

# مستخدم غير root — لو حد قدر ينفّذ كود جوه الحاوية، مش هيبقى root
RUN addgroup -S sg && adduser -S sg -G sg \
    && mkdir -p /data \
    && chown -R sg:sg /app /data

USER sg

# قاعدة البيانات والصور — لازم volume دائم
VOLUME ["/data"]

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>r.json()).then(j=>process.exit(j.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
