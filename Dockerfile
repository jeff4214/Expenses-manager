FROM node:22-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm install

# Copy source code and build frontend bundle
COPY . .
RUN npm run build

ENV PORT=3000
ENV NODE_ENV=production
ENV RENDER=true
ENV HOST_ENVIRONMENT=render

EXPOSE 3000

CMD ["npm", "start"]
