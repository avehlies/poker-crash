# Build the static site, then serve it with nginx as a non-root user.
# The site is the same for every processor, so build on this machine's own.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Where finished Daily Tide runs are posted. Empty leaves posting out of the game.
ARG VITE_SCORES_URL=""
RUN npm run build

# The versus server's build, apart from the site's so that neither waits on the other.
FROM build AS build-versus
RUN npm run build:versus

# The websocket server for versus matches: `docker build --target versus`.
FROM node:22-alpine AS versus
COPY --from=build-versus /app/dist-versus/index.mjs /app/index.mjs
USER node
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8081/healthz || exit 1
CMD ["node", "/app/index.mjs"]

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
