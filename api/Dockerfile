FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY api/package.json ./api/
COPY packages/shared/package.json ./packages/shared/

RUN npm ci --workspace @url-shortener/api --include-workspace-root

COPY packages/shared ./packages/shared
COPY api ./api

RUN npm run build -w @url-shortener/shared && npm run build -w api

FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY api/package.json ./api/
COPY packages/shared/package.json ./packages/shared/

RUN npm ci --workspace @url-shortener/api --omit=dev --include-workspace-root --ignore-scripts

COPY --from=build /app/api/dist ./api/dist
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY api/docs ./api/docs

WORKDIR /app/api

EXPOSE 3000

CMD ["node", "dist/server.js"]
