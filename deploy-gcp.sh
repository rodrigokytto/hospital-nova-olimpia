#!/usr/bin/env bash
# =============================================================
# Script de Publicação Automática no Google Cloud Platform (GCP)
# Hospital e Maternidade Nova Olímpia
# Alvo: Google Cloud Run + Domínio hospitalnovaolimpia.kytto.com.br
# =============================================================

set -e

echo "🏥 ========================================================="
echo "   Hospital e Maternidade Nova Olímpia — Deploy GCP"
echo "========================================================="

# 1. Verifica gcloud CLI
if ! command -v gcloud &> /dev/null; then
  echo "❌ O Google Cloud SDK (gcloud) não foi encontrado no seu terminal."
  echo "👉 Instale com: curl https://sdk.cloud.google.com | bash"
  echo "   Ou consulte: https://cloud.google.com/sdk/docs/install"
  exit 1
fi

# 1.1 Verifica se há conta autenticada
ACTIVE_ACCOUNT=$(gcloud auth list --filter=status:ACTIVE --format="value(account)" 2>/dev/null || true)
if [ -z "$ACTIVE_ACCOUNT" ]; then
  echo "⚠️ Nenhuma conta ativa encontrada no Google Cloud SDK."
  echo "👉 Execute o comando de login abaixo antes de prosseguir:"
  echo "   gcloud auth login"
  echo ""
  read -rp "Pressione ENTER após autenticar sua conta Google ou Ctrl+C para sair..."
fi

# 2. Verifica projeto GCP ativo
PROJECT_ID=$(gcloud config get-value project 2>/dev/null || true)
if [ -z "$PROJECT_ID" ] || [ "$PROJECT_ID" = "(unset)" ]; then
  echo "⚠️ Nenhum projeto GCP selecionado."
  echo "Liste seus projetos disponíveis com: gcloud projects list"
  read -rp "Digite o ID do seu projeto no Google Cloud: " PROJECT_ID
  gcloud config set project "$PROJECT_ID"
fi

echo "✅ Utilizando projeto GCP: $PROJECT_ID"

# 3. Define a região (São Paulo por padrão para menor latência no Brasil)
REGION=${REGION:-"southamerica-east1"}
echo "📍 Região de publicação: $REGION (São Paulo)"

# 4. Habilita APIs necessárias no Google Cloud
echo "⚙️ Habilitando APIs do Cloud Run, Cloud Build e Artifact Registry..."
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project="$PROJECT_ID"

# 5. Variáveis de ambiente de produção
PAINEL_TOKEN=${PAINEL_TOKEN:-"hmno-segredo-recepcao-2026"}
PAINEL_SENHA=${PAINEL_SENHA:-"recepcao@hmno"}
ADMIN_SENHA=${ADMIN_SENHA:-"admin@hmno2026"}

ENV_VARS="NODE_ENV=production,SERVIR_SITE=1,PAINEL_TOKEN=$PAINEL_TOKEN,PAINEL_SENHA=$PAINEL_SENHA,ADMIN_SENHA=$ADMIN_SENHA"
if [ -n "$DATABASE_URL" ]; then
  ENV_VARS="$ENV_VARS,DATABASE_URL=$DATABASE_URL"
fi

echo "🚀 Iniciando build e deploy no Google Cloud Run (Node 22 LTS)..."
gcloud run deploy hmno \
  --source . \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 10 \
  --port 8080 \
  --set-env-vars "$ENV_VARS" \
  --project "$PROJECT_ID"

# 6. Obtém a URL do serviço no Cloud Run
SERVICE_URL=$(gcloud run services describe hmno --platform managed --region "$REGION" --format 'value(status.url)' --project "$PROJECT_ID")

echo ""
echo "========================================================="
echo "🎉 DEPLOY CONCLUÍDO COM SUCESSO NO GOOGLE CLOUD RUN!"
echo "========================================================="
echo "🔗 URL Direta do Cloud Run: $SERVICE_URL"
echo ""
echo "🌐 CONFIGURAÇÃO DO DOMÍNIO NO REGISTRO.BR:"
echo "Subdomínio solicitado: hospitalnovaolimpia.kytto.com.br"
echo ""
echo "Passo 1: Criar mapeamento de domínio no Cloud Run:"
echo "  gcloud beta run domain-mappings create \\"
echo "    --service hmno \\"
echo "    --domain hospitalnovaolimpia.kytto.com.br \\"
echo "    --region $REGION"
echo ""
echo "Passo 2: Entrar no painel do Registro.br (zona do domínio kytto.com.br):"
echo "  - Adicione um novo registro CNAME:"
echo "    • Nome: hospitalnovaolimpia"
echo "    • Tipo: CNAME"
echo "    • Destino / Conteúdo: ghs.googlehosted.com."
echo ""
echo "Após salvar no Registro.br, o certificado SSL (HTTPS) será gerado"
echo "automaticamente pelo Google em até 60 minutos."
echo "========================================================="
