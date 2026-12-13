# Taskroom – ein Image, dreistufig (Vorlage: Life OS b9da192).
# Basis-Images per Digest gepinnt. Enthalten: Binary und gebaute Web-App. Nicht enthalten:
# Geheimnisse, pb_data, Quellcode, node_modules.
# Die Laufzeit laeuft als eigener Benutzer taskroom (10001) ohne Root-Rechte; /app/pb_data gehoert
# ihm, Binary und pb_public bleiben bei root.

# --- Stufe 1: Web-App --------------------------------------------------------
FROM node:24.18.0-alpine3.24@sha256:a0b9bf06e4e6193cf7a0f58816cc935ff8c2a908f81e6f1a95432d679c54fbfd AS web

WORKDIR /src
RUN corepack --version

# Der projektweite Versionsanker bestimmt die pnpm-Version.
COPY package.json ./
RUN corepack enable pnpm
RUN test "$(pnpm --version)" = "10.33.4" \
    || (echo "ABBRUCH: pnpm $(pnpm --version) statt 10.33.4" >&2; exit 1)

COPY web/package.json web/pnpm-lock.yaml ./web/
RUN pnpm -C web install --frozen-lockfile

COPY web/ ./web/
RUN pnpm -C web build

# --- Stufe 2: Go-Binary ------------------------------------------------------
FROM golang:1.26.5-alpine3.24@sha256:0178a641fbb4858c5f1b48e34bdaabe0350a330a1b1149aabd498d0699ff5fb2 AS build

WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download

COPY server/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/taskroom .

# --- Stufe 3: Laufzeit -------------------------------------------------------
FROM alpine:3.24.1@sha256:28bd5fe8b56d1bd048e5babf5b10710ebe0bae67db86916198a6eec434943f8b AS runtime

RUN apk add --no-cache ca-certificates tzdata

RUN addgroup -g 10001 taskroom \
    && adduser -D -H -s /sbin/nologin -G taskroom -u 10001 taskroom

WORKDIR /app

COPY --from=build /out/taskroom /app/taskroom
COPY --from=web /src/server/pb_public /app/pb_public

# pb_data leer, Eigentuemer 10001, Modus 0700. Ein leeres benanntes Volume uebernimmt beim ersten
# Einhaengen Eigentuemer und Rechte von hier.
RUN mkdir -m 0700 /app/pb_data \
    && chown 10001:10001 /app/pb_data

# Herkunft fuer die Registry und fuer "Welcher Stand laeuft?" (docs/betrieb.md).
ARG REVISION=unbekannt
LABEL org.opencontainers.image.source="https://github.com/0le-292/taskroom" \
      org.opencontainers.image.revision="$REVISION" \
      org.opencontainers.image.title="Taskroom"

ENV TZ=Europe/Berlin
EXPOSE 8090
VOLUME ["/app/pb_data"]

USER 10001:10001
ENTRYPOINT ["/app/taskroom"]
CMD ["serve", "--http=0.0.0.0:8090"]
