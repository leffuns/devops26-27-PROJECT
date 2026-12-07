FROM node:24-alpine

WORKDIR /app

# Eerst alleen de dependencies, zodat Docker deze stap kan hergebruiken (cache)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY public ./public

ENV NODE_ENV=production
EXPOSE 3000

# Niet als root draaien
USER node

CMD ["node", "src/server.js"]
