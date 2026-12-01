# Keep the version in sync with .nvmrc and opcua-server/Dockerfile
FROM node:24.22.3-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4

WORKDIR /app

# Dependencies first: Docker reuses this layer until the lock file changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Node-RED needs no root rights; installed files stay read-only for it
USER node

EXPOSE 1880

# Flows, settings and lib/ come from the repository folder, mounted at /data
CMD ["node", "node_modules/node-red/red.js", "--userDir", "/data"] 
