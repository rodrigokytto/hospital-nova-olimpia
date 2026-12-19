# =============================================================
# Dockerfile HMNO — Hospital e Maternidade Nova Olímpia
# Multi-stage build otimizado para Google Cloud Run e Docker
# Node.js 22 LTS (necessário para suporte nativo a node:sqlite)
# =============================================================

# Estágio 1: Dependências
FROM node:22-alpine AS deps
WORKDIR /app
COPY server/package.json server/package-lock.json* ./server/
RUN cd server && (npm ci --omit=dev || npm install --omit=dev)

# Estágio 2: Imagem final de Produção
FROM node:22-alpine AS runner
WORKDIR /app

# Variáveis de ambiente padrão
ENV NODE_ENV=production
ENV PORT=8080
ENV SERVIR_SITE=1

# Cria usuário não-root por segurança
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 hmno

# Cria pasta de dados para o SQLite local caso PG não seja configurado
RUN mkdir -p /app/server/data && chown -R hmno:nodejs /app

# Copia dependências e código-fonte
COPY --from=deps --chown=hmno:nodejs /app/server/node_modules ./server/node_modules
COPY --from=deps --chown=hmno:nodejs /app/server/node_modules ./node_modules
COPY --chown=hmno:nodejs server ./server
COPY --chown=hmno:nodejs site ./site
COPY --chown=hmno:nodejs package.json* ./

USER hmno

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:8080/healthz || exit 1

CMD ["node", "server/server.js"]
