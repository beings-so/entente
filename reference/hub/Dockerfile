# The reference hub in one container: the MCP endpoint, the A2A endpoints, the
# OAuth server, the app API and the built web app. Build from the repository
# root, since the hub, the web app and the Entente SDK share one pnpm
# workspace and lockfile:
#
#   docker build -f reference/hub/Dockerfile .

FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@11.13.1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY reference/hub/package.json reference/hub/
COPY reference/web/package.json reference/web/
COPY schema/package.json schema/
COPY sdk/typescript/package.json sdk/typescript/
COPY conformance/package.json conformance/
RUN pnpm install --frozen-lockfile
COPY sdk/typescript sdk/typescript
COPY reference/hub reference/hub
COPY reference/web reference/web
RUN pnpm build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /repo
RUN npm install -g pnpm@11.13.1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY reference/hub/package.json reference/hub/
COPY reference/web/package.json reference/web/
COPY schema/package.json schema/
COPY sdk/typescript/package.json sdk/typescript/
COPY conformance/package.json conformance/
RUN pnpm install --frozen-lockfile --prod --filter "@entente/reference-hub..."
COPY --from=build /repo/sdk/typescript/dist sdk/typescript/dist
COPY --from=build /repo/reference/hub/dist reference/hub/dist
COPY --from=build /repo/reference/web/dist reference/web/dist
WORKDIR /repo/reference/hub
USER node
EXPOSE 8787
CMD ["node", "dist/main.js"]
