# Image web: build statis Expo lalu disajikan nginx non-root di port 8080.
# EXPO_PUBLIC_API_URL ditanam saat build, jadi isi dengan alamat Ingress: --build-arg API_URL=http://<host>
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --legacy-peer-deps
COPY . .
ARG API_URL
ENV EXPO_PUBLIC_API_URL=$API_URL
RUN npx expo export --platform web

FROM nginxinc/nginx-unprivileged:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
