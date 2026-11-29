# Keep the version in sync with .nvmrc
FROM node:24.22.3-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4

WORKDIR /app

# Dependencies first: Docker reuses this layer until the lock file changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Only what the server needs: new files never get into the image by accident
COPY LICENSE ./
COPY src ./src

# The server needs no root rights; app files stay read-only for it
USER node

# Mount point for the PKI volume; created as node so the volume is writable
RUN mkdir -p /home/node/.config/node-opcua-default-nodejs

# Documents the OPC UA port; Compose publishes it
EXPOSE 26543

# Exec form: node itself gets SIGTERM from docker stop and shuts down cleanly
CMD ["node", "src/main.js"]
