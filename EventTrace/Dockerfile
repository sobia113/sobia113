FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src ./src
COPY public/index.html ./public/
COPY *.js tsconfig.json ./
RUN npm run build && npm prune --omit=dev
USER node
ENV CONTAINER=1
CMD ["node","server.js"]
