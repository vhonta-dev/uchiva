FROM node:26.13.1-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY apps/backend/ apps/backend/
COPY apps/web/ apps/web/
RUN npm run build && npm run build:about -w @uchiva/web

FROM node:26.13.1-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --workspace @uchiva/backend --no-audit --no-fund
COPY --from=build /app/apps/backend/dist apps/backend/dist
COPY --from=build /app/apps/web/dist apps/web/dist
COPY --from=build /app/apps/web/dist-about apps/web/dist-about
COPY deploy/migration-data.mjs deploy/migration-data.mjs
USER node
EXPOSE 8080
CMD ["node", "apps/backend/dist/index.js"]
