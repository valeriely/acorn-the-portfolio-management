# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# Hot-reloading dev server. docker-compose bind-mounts the source over /app.
FROM deps AS dev
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "-H", "0.0.0.0"]

FROM deps AS builder
COPY . .
ENV NEXT_OUTPUT=standalone
RUN npm run build

# Production image: just the standalone server and its static assets.
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
# Mount points for the portfolio store and the price cache.
RUN mkdir data .cache && chown node:node data .cache
USER node
EXPOSE 3000
CMD ["node", "server.js"]
