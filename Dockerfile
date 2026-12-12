FROM node:20-alpine

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js ./
RUN mkdir -p public
COPY *.html *.webmanifest sw.js global-captcha.js ./public/
COPY assets/ ./public/assets/

ENV NODE_ENV=production
EXPOSE 3000

CMD ["npm", "start"]
