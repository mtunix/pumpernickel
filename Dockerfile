# Build and test the React app, then run the API. Node runs the TypeScript server directly (type stripping).
FROM node:24.20.0-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run typecheck && npm run build

FROM node:24.20.0-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY LICENSE NOTICE.md ./
COPY server ./server
COPY --from=build /app/dist ./dist
# The version More → About shows: a release build passes it (--build-arg APP_VERSION=0.1.0); without it APP_VERSION
# is empty and the server says package.json's version with "-dev" (server/version.ts). Set after the steps above, so
# a new version doesn't redo them.
ARG APP_VERSION
ENV APP_VERSION=${APP_VERSION}
LABEL org.opencontainers.image.title="Pumpernickel" \
      org.opencontainers.image.description="Training log and nutrition tracker, self-hosted" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.source="https://github.com/mtunix/pumpernickel" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
USER node
EXPOSE 3000
CMD ["node", "server/main.ts"]
