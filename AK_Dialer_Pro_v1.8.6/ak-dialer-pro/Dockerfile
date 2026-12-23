FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund || true
COPY server ./server
COPY public ./public
COPY install ./install
ENV AKD_DATA=/data PORT=8080
VOLUME /data
EXPOSE 8080
CMD ["node", "server/index.js"]
