# Dockerfile dev untuk docker-compose. Dockerfile produksi dan manifest k8s milik Aldi.
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
# tini = PID 1 yang meneruskan SIGTERM ke Node dan memanen proses zombie (yt-dlp).
RUN apk add --no-cache tini yt-dlp
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json openapi.yaml ./
USER node
EXPOSE 5000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]
