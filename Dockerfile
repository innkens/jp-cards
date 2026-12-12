FROM node:24.22.3-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY CHANGELOG.md ./
COPY scripts/ ./scripts/
COPY src/ ./src/
RUN npm run build

FROM node:24.22.3-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173
COPY --from=build /app/dist ./dist
COPY scripts/serve.mjs ./scripts/serve.mjs
COPY server/ ./server/
COPY --from=build /app/src/tegaki-data/animcjk-shapes.mjs ./src/tegaki-data/animcjk-shapes.mjs
USER node
EXPOSE 4173
CMD ["node", "scripts/serve.mjs"]
