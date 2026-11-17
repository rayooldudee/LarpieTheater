FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node railway.mjs ./
USER node
EXPOSE 8080
CMD ["node", "/app/railway.mjs"]
