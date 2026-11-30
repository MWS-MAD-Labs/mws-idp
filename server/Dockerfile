FROM oven/bun:1.3.14-alpine AS builder

WORKDIR /app

# mws-central-auth is installed from GitHub and its prepare script uses tsup.
RUN apk add --no-cache git ca-certificates nodejs npm
RUN npm install --global tsup@8.3.0 typescript@6.0.3

# Install dependencies before copying source so source-only changes reuse this layer.
COPY --chown=bun:bun package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY --chown=bun:bun . .
RUN DATABASE_URL=postgresql://idp:idp@localhost:5432/idp bun run db:generate

FROM oven/bun:1.3.14-alpine

WORKDIR /app

COPY --from=builder --chown=bun:bun /app /app

USER bun

EXPOSE 48117

CMD ["bun", "run", "start"]
