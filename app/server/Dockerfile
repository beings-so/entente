# The Atrium probe: one container serving the MCP endpoint, the OAuth server,
# the admin API and the built web app. Build from the repository root, since
# the server and the web app share one pnpm workspace and lockfile:
#
#   docker build -f app/server/Dockerfile .
#
# On Railway, railway.json at the root points here.

FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@11.13.1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY app/server/package.json app/server/
COPY app/web/package.json app/web/
RUN pnpm install --frozen-lockfile
COPY app/server app/server
COPY app/web app/web
RUN pnpm build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /repo
RUN npm install -g pnpm@11.13.1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY app/server/package.json app/server/
COPY app/web/package.json app/web/
RUN pnpm install --frozen-lockfile --prod --filter @atrium/server
COPY --from=build /repo/app/server/dist app/server/dist
COPY --from=build /repo/app/web/dist app/web/dist
WORKDIR /repo/app/server
USER node
EXPOSE 8787
CMD ["node", "dist/main.js"]
