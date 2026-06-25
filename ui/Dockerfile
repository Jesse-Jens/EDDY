FROM node:20-slim

WORKDIR /app

COPY ui/package*.json /app/
RUN npm install

COPY ui/ /app/

EXPOSE 3000

CMD ["npm", "run", "dev"]
