FROM node:20-alpine

WORKDIR /app

# Zona horaria CDMX para logs y sistema operativo del contenedor
RUN apk add --no-cache tzdata
ENV TZ=America/Mexico_City

COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY src ./src

RUN mkdir -p /app/data

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1

CMD ["node", "src/server.js"]
