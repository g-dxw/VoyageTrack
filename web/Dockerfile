FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS node-base

WORKDIR /app
COPY package.json package-lock.json ./

FROM node-base AS build-env
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY . .
RUN npm run build

FROM node-base

# Keep production dependencies independent of the application build. The npm
# download cache belongs to BuildKit, not the layer sent to production.
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund
RUN apk add --no-cache curl python3 py3-requests
RUN mkdir -p uploads

COPY watcher.js server.js ./
COPY scripts/2bulu ./scripts/2bulu
COPY src/lib/server/upload_body_limit.js ./src/lib/server/
COPY --from=build-env /app/build ./build

ENV \
    MEILI_URL=http://127.0.0.1:7700 \
    PUBLIC_DISABLE_SIGNUP=false \
    PUBLIC_OVERPASS_API_URL= \
    PUBLIC_POCKETBASE_URL=http://127.0.0.1:8090 \
    UPLOAD_PASSWORD= \
    UPLOAD_USER=

EXPOSE 3000

CMD ["npm", "run", "start"]
