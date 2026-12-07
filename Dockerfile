# Build the browser client without shipping Electron tooling in the runtime image.
FROM node:22-alpine AS build
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY src/renderer/package.json src/renderer/package-lock.json ./src/renderer/
RUN npm ci --prefix src/renderer
COPY . .
RUN npm rebuild better-sqlite3 sqlite3
RUN npm run build:app

FROM node:22-alpine AS runtime
RUN apk add --no-cache libstdc++ python3 make g++
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts \
 && npm rebuild better-sqlite3 sqlite3 \
 && npm cache clean --force \
 && apk del python3 make g++
COPY --from=build /app/public ./public
COPY src/server ./src/server
COPY src/shared ./src/shared
RUN mkdir -p /var/lib/hearth \
 && chown -R node:node /app /var/lib/hearth
USER node
VOLUME ["/var/lib/hearth"]
EXPOSE 4000
CMD ["node", "src/server/index.js"]
