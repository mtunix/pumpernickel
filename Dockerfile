# Build and test the React app, then run the API. Node runs the TypeScript server directly (type stripping).
FROM node:26.15.0-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run typecheck && npm run build

FROM node:26.15.0-slim
# Debian's security updates that came out after the base image was built. (A build that reuses its layer cache keeps
# the ones of that earlier build; a new base image always gets them fresh.)
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# npm is only needed to install the dependencies: the app runs on node alone (the food import forks node, see
# server/foods/import-runner.ts). npm's own bundled packages were most of the image's known vulnerabilities, so it
# goes, with its cache.
RUN npm ci --omit=dev && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm
COPY LICENSE NOTICE.md ./
COPY server ./server
COPY --from=build /app/dist ./dist
# The data lives in /data, also when the image is started without the compose file's environment (docker run):
# training.db there, and foods.db next to it. The folder belongs to the node user, so the app can write to it even
# before a volume is mounted; mount one, or the data goes with the container.
RUN mkdir /data && chown node:node /data
ENV DB_PATH=/data/training.db
# The version More → About shows: a release build passes it (--build-arg APP_VERSION=0.1.0); without it APP_VERSION
# is empty and the server says package.json's version with "-dev" (server/version.ts). Set after the steps above, so
# a new version doesn't redo them.
ARG APP_VERSION
ENV APP_VERSION=${APP_VERSION}
LABEL org.opencontainers.image.title="Pumpernickel" \
      org.opencontainers.image.description="Self-hosted training log and nutrition tracker" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.source="https://github.com/mtunix/pumpernickel" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
USER node
EXPOSE 3000
CMD ["node", "server/main.ts"]
