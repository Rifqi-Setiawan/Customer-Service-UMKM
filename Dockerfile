# Satu Dockerfile untuk semua service: --build-arg SERVICE=gateway|catalog|order|chat|ai
FROM node:24-alpine AS build
WORKDIR /repo
ARG SERVICE
ENV HUSKY=0
RUN npm i -g --allow-scripts=pnpm pnpm@12.23.0
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm exec turbo run build --filter="@toko/${SERVICE}..."
RUN pnpm --filter="@toko/${SERVICE}" deploy --prod --legacy /out

FROM node:24-alpine
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY --from=build /out ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
