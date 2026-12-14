FROM node:24-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY desktop/package.json desktop/package.json
RUN npm ci

COPY server server
COPY desktop desktop
RUN npm run build:server && npm run build
RUN npm prune --omit=dev

FROM node:24-slim AS runtime
ENV NODE_ENV=production \
    PORT=4000 \
    HOST=0.0.0.0
WORKDIR /app

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/desktop/dist ./desktop/dist

WORKDIR /app/server
EXPOSE 4000
VOLUME ["/app/server/data", "/app/server/uploads"]
CMD ["node", "dist/index.js"]
