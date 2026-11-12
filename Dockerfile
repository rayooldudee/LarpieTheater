FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends gosu && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY railway-start.sh railway.mjs worker.mjs downloads.mjs accounts.mjs room.mjs profile.mjs friends.mjs discussion.mjs media.mjs oauth.mjs ./
COPY public/ ./public/
EXPOSE 8080
CMD ["sh", "/app/railway-start.sh"]
