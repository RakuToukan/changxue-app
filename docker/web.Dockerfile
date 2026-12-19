# Konteks build = root repo. Alamat API ditanam saat build:
#   docker build -f docker/web.Dockerfile --build-arg API_URL=http://localhost/api -t changxue/web:dev .
FROM node:22-slim AS build
WORKDIR /app
COPY app/package*.json ./
RUN npm ci --legacy-peer-deps
COPY app/ ./
ARG API_URL=http://localhost:5000
ENV EXPO_PUBLIC_API_URL=$API_URL
RUN npx expo export --platform web

FROM nginxinc/nginx-unprivileged:alpine
ARG VERSION=dev
LABEL org.opencontainers.image.title="changxue-web" org.opencontainers.image.version="$VERSION"
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
