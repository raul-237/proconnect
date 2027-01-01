FROM node:22-bookworm-slim AS admin
WORKDIR /app/admin
COPY admin/package*.json ./
RUN npm ci --no-audit --no-fund
COPY admin/ ./
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/package*.json ./
COPY backend/prisma ./prisma
RUN npm ci --no-audit --no-fund && ./node_modules/.bin/prisma generate && mkdir -p .local/products && chown -R node:node .local
COPY backend/src ./src
COPY backend/admin-role.js backend/identity-access.js ./
COPY --from=admin /app/admin/dist /app/admin/dist
ENV NODE_ENV=production PORT=5000
USER node
EXPOSE 5000
CMD ["sh","-c","./node_modules/.bin/prisma migrate deploy && exec node src/server.js"]
