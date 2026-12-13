FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run db:reset
EXPOSE 3000
CMD ["npm", "run", "server"]
