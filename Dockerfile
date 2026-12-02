# Hosted MCP endpoint at :8080/mcp that keeps its own index fresh, in the Postgres server that
# DATABASE_URL names (it refuses to start without one).
#   docker build -t openroles-india-mcp .
#   docker run -p 8080:8080 -e DATABASE_URL=postgres://... -e API_KEY=... openroles-india-mcp
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY data/companies.json data/seed.json ./data/
ENV HOST=0.0.0.0 PORT=8080 REFRESH_EVERY_HOURS=6
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "--import", "tsx", "src/main.ts", "--http"]
