# ---------- Base ----------
FROM node:20-alpine AS base
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# ---------- Build ----------
FROM base AS build
COPY . .

ENV SKIP_ENV_VALIDATION=1

# Variabel NEXT_PUBLIC_* di-inline saat build, bukan dibaca saat runtime, jadi
# harus tersedia di stage ini. Kalau tidak, menyetelnya di runtime tidak
# berpengaruh sama sekali.
ARG NEXT_PUBLIC_BASE_URL
ENV NEXT_PUBLIC_BASE_URL=$NEXT_PUBLIC_BASE_URL

ARG NEXT_PUBLIC_GA_ID
ENV NEXT_PUBLIC_GA_ID=$NEXT_PUBLIC_GA_ID

ARG NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
ENV NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION=$NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION

# Harus di-set saat build: halaman login memilih form demo/SSO dari nilai ini.
ARG NEXT_PUBLIC_APP_ENV=production
ENV NEXT_PUBLIC_APP_ENV=$NEXT_PUBLIC_APP_ENV

# OneDrive/MSAL di Forms. Ini client-side values, jadi wajib tersedia saat
# build; mengisinya hanya sebagai runtime env tidak akan mengubah bundle.
ARG NEXT_PUBLIC_AZURE_CLIENT_ID
ENV NEXT_PUBLIC_AZURE_CLIENT_ID=$NEXT_PUBLIC_AZURE_CLIENT_ID

ARG NEXT_PUBLIC_AZURE_TENANT_ID
ENV NEXT_PUBLIC_AZURE_TENANT_ID=$NEXT_PUBLIC_AZURE_TENANT_ID

ARG NEXT_PUBLIC_FORM_FILE_PROVIDER=uploadthing
ENV NEXT_PUBLIC_FORM_FILE_PROVIDER=$NEXT_PUBLIC_FORM_FILE_PROVIDER

ARG NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID
ENV NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID

RUN npm run build

# ---------- Production ----------
FROM node:20-alpine AS production
WORKDIR /app

ENV NODE_ENV=production

COPY --from=build --chown=node:node /app ./
# ponytail: dev dependencies sengaja tetap ada di image. Entrypoint menjalankan
# drizzle-kit (devDependency) untuk migrasi. Untuk memangkas image, pindahkan
# migrasi ke job terpisah atau jadikan drizzle-kit dependency, lalu `npm prune --omit=dev`.
COPY --chown=node:node docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh && chown -R node:node /app/.next

# Jangan jalan sebagai root.
USER node

EXPOSE 3000

# Aplikasi hidup bila port 3000 menjawab; dipakai Swarm untuk restart dan rolling update.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/robots.txt >/dev/null 2>&1 || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
