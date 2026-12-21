FROM node:26.15.1-alpine3.25

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY server.js ./

HEALTHCHECK --interval=5s --retries=5 --timeout=5s \
    CMD wget --no-verbose --spider --tries=1 http://localhost:7002/certs || \
    exit 1

USER node

EXPOSE 7002

CMD ["node", "server.js"]
