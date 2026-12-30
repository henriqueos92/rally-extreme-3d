# Servidor multijogador (o cliente é estático e não entra nesta imagem)
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
RUN npm ci --ignore-scripts && npm rebuild esbuild
COPY shared shared
COPY server server
RUN npm run build -w server

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=2567
COPY package.json package-lock.json ./
COPY server/package.json server/
RUN npm ci --omit=dev --ignore-scripts -w server && npm cache clean --force
COPY --from=build /app/server/dist server/dist
USER node
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=4s CMD wget -qO- http://127.0.0.1:$PORT/health || exit 1
CMD ["node", "server/dist/index.js"]
