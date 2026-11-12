FROM node:24-alpine
WORKDIR /app
COPY railway-preview.mjs downloads.mjs ./
COPY public/ ./public/
USER node
EXPOSE 8080
CMD ["node", "railway-preview.mjs"]
