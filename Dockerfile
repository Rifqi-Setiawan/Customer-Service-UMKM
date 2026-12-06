# Satu Dockerfile untuk semua service: --build-arg SERVICE=gateway|catalog|order|chat|ai
FROM node:25-alpine AS build
WORKDIR /repo
ARG SERVICE
ENV HUSKY=0
RUN npm i -g --allow-scripts=pnpm pnpm@12.23.0
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm exec turbo run build --filter="@toko/${SERVICE}..."
RUN pnpm --filter="@toko/${SERVICE}" deploy --prod --legacy /out
# Gateway sekaligus menyajikan aplikasi web.
RUN if [ "$SERVICE" = "gateway" ]; then pnpm --filter @toko/web build && cp -r apps/web/dist /out/public; fi

FROM node:25-alpine
ARG APP_VERSION=dev
ARG SERVICE
# Volume baru mewarisi pemilik folder ini, jadi user node bisa menulis sesi WhatsApp.
RUN if [ "$SERVICE" = "whatsapp" ]; then mkdir -p /data && chown node:node /data; fi
ENV NODE_ENV=production APP_VERSION=${APP_VERSION} WEB_ROOT=/app/public
WORKDIR /app
COPY --from=build /out ./
USER node
EXPOSE 3000
CMD ["node", "--import", "./dist/instrument.js", "dist/main.js"]
