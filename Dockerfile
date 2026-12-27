# Build the game and its small server, then run them together as a non-root user.
# The output is the same for every processor, so build on this machine's own.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Where finished Daily Tide runs are posted. Empty leaves posting out of the game.
ARG VITE_SCORES_URL=""
RUN npm run build && npm run build:server

FROM node:22-alpine
COPY --from=build /app/dist-server/index.mjs /app/index.mjs
COPY --from=build /app/dist /app/site
ENV SITE_DIR=/app/site
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "/app/index.mjs"]
