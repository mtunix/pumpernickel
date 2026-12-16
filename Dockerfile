# Build and test the React app, then run the API. Node runs the TypeScript server directly (type stripping).
FROM node:24.20.0-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run typecheck && npm run build

FROM node:24.20.0-slim
LABEL org.opencontainers.image.title="Pumpernickel" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY LICENSE NOTICE.md ./
COPY server ./server
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "server/main.ts"]
