FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY web/package.json ./web/
COPY packages/shared/package.json ./packages/shared/

RUN npm ci --workspace @url-shortener/web --include-workspace-root

COPY packages/shared ./packages/shared
COPY web ./web

RUN npm run build -w web

FROM nginx:1.27-alpine

COPY web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
