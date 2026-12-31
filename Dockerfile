# Build the React app, then run the API. Node runs the TypeScript server directly (type stripping).
FROM node:26.15.1-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build

# The tests and the type check, on the build stage. The image doesn't need this stage, so a plain build (docker build .,
# docker compose up --build) skips it: CI has run them on the commit. By hand: docker build --target test . The Image
# workflow builds it on each platform before a release, so arm64 is tested on arm64. The tests of the commit check, the
# red check and the spec's citations make git repositories of their own; the slim image has no git.
FROM build AS test
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
RUN npm test && npm run typecheck

# The production dependencies, installed with npm here: the image the app runs in has no npm (and no shell).
FROM node:26.15.1-slim AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev
# The data folder, empty, to be copied with its owner: the image below can't run mkdir or chown.
RUN mkdir /data

# Distroless: node and the libraries it needs (libc, libstdc++, OpenSSL, tzdata, CA certificates), no shell, apt, npm
# or other tools. The slim image's own packages (util-linux, perl, tar, SQLite, login…) were nearly all of the image's
# known vulnerabilities, most with no fix in Debian; the app uses none of them (its SQLite is node:sqlite, the food
# import forks node, see server/food-data/import-runner.ts). Pinned by digest: Dependabot updates it. Same node major as
# the build stage; the patch versions may differ for a week. The digest is the multi-platform index's, not one
# platform's: 0.2.1 and 0.3.0 pinned the amd64 image's, so their arm64 images had an x86-64 node and didn't start.
FROM gcr.io/distroless/nodejs26-debian13@sha256:351a33934f885827006929ac6195ad0b6dacd860f039285affa9ff7f23daa578
WORKDIR /app
# "node" on the PATH, for the command below and those run in the container (the healthcheck, server/cli.ts); the
# image's own entrypoint (node itself) goes, so a command names node as with the earlier image.
ENV PATH=/nodejs/bin:/usr/local/bin:/usr/bin:/bin
# The image's node runs, built for the platform the image is for: else the build fails here, not the container later.
# (Nothing else runs in this stage: the tests run in the build stage's node.)
ARG TARGETARCH
RUN ["node", "-e", "const want = { amd64: 'x64' }[process.env.TARGETARCH] ?? process.env.TARGETARCH; if (process.arch !== want) { console.error(`node is built for ${process.arch}, the image for ${process.env.TARGETARCH}`); process.exit(1) }"]
ENTRYPOINT []
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY LICENSE NOTICE.md ./
COPY server ./server
COPY shared ./shared
COPY --from=build /app/dist ./dist
# The data lives in /data, also when the image is started without the compose file's environment (docker run):
# training.db there, and foods.db next to it. The folder belongs to uid 1000 (the node user of earlier images; this
# image has no user of that name), so the app can write to it even before a volume is mounted, and a data folder of
# an earlier version stays writable; mount one, or the data goes with the container.
COPY --from=deps --chown=1000:1000 /data /data
ENV DB_PATH=/data/training.db
# The version More → About shows: a release build passes it (--build-arg APP_VERSION=0.1.0); without it APP_VERSION
# is empty and the server says package.json's version with "-dev" (server/platform/version.ts). Set after the steps above, so
# a new version doesn't redo them.
ARG APP_VERSION
ENV APP_VERSION=${APP_VERSION}
LABEL org.opencontainers.image.title="Pumpernickel" \
      org.opencontainers.image.description="Self-hosted training log and nutrition tracker" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.source="https://github.com/mtunix/pumpernickel" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
USER 1000:1000
EXPOSE 3000
CMD ["node", "server/main.ts"]
