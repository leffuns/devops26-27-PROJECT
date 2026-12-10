FROM node:24-alpine

WORKDIR /app

# Eerst alleen de dependencies, zodat Docker deze stap kan hergebruiken (cache)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY geodata ./geodata
COPY public ./public

# Map voor mijn gegevens (het volume travel-data komt hier). Van gebruiker node,
# zodat de app erin mag schrijven: een nieuw volume neemt de eigenaar van deze map over.
RUN mkdir /data && chown node:node /data

ENV NODE_ENV=production
EXPOSE 3000

# Niet als root draaien
USER node

CMD ["node", "src/server.js"]
