# Atrium: one container serving the MCP endpoint, the OAuth server, the app
# API and the built web app. Build from the repository root, since the
# server, the web app and the Entente SDK share one pnpm workspace and
# lockfile:
#
#   docker build -f atrium/server/Dockerfile .
#
# On Railway, railway.json at the root points here.

FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@11.13.1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY atrium/server/package.json atrium/server/
COPY atrium/web/package.json atrium/web/
COPY protocol/schema/package.json protocol/schema/
COPY protocol/sdk/typescript/package.json protocol/sdk/typescript/
COPY protocol/conformance/package.json protocol/conformance/
RUN pnpm install --frozen-lockfile
COPY protocol/sdk/typescript protocol/sdk/typescript
COPY atrium/server atrium/server
COPY atrium/web atrium/web
RUN pnpm build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /repo
RUN npm install -g pnpm@11.13.1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY atrium/server/package.json atrium/server/
COPY atrium/web/package.json atrium/web/
COPY protocol/schema/package.json protocol/schema/
COPY protocol/sdk/typescript/package.json protocol/sdk/typescript/
COPY protocol/conformance/package.json protocol/conformance/
RUN pnpm install --frozen-lockfile --prod --filter "@atrium/server..."
COPY --from=build /repo/protocol/sdk/typescript/dist protocol/sdk/typescript/dist
COPY --from=build /repo/atrium/server/dist atrium/server/dist
COPY --from=build /repo/atrium/web/dist atrium/web/dist
WORKDIR /repo/atrium/server
USER node
EXPOSE 8787
CMD ["node", "dist/main.js"]
