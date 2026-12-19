# Guia de Publicação no Google Cloud Platform (GCP) e Configuração no Registro.br

Este guia detalha o procedimento completo para colocar o sistema do **Hospital e Maternidade Nova Olímpia (HMNO)** em produção na nuvem da Google (**Google Cloud Run**) e conectar o subdomínio oficial **`hospitalnovaolimpia.kytto.com.br`** através do **Registro.br**.

---

## 1. Arquitetura de Produção

A arquitetura escolhida utiliza serviços modernos e gerenciados para garantir alta disponibilidade, segurança e baixo custo operacional:

* **Computação Serverless:** Google Cloud Run (executa o container Docker em ambiente gerenciado, escalando automaticamente de zero a dezenas de instâncias conforme a demanda).
* **Camada de Aplicação:** Node.js 22 LTS Express (com suporte nativo ao driver node:sqlite) servindo a API REST, o robô de WhatsApp e as páginas estáticas/PWA.
* **Persistência de Dados:**
  * Modo Padrão / Cloud: Banco de dados relacional PostgreSQL gerenciado (Google Cloud SQL ou provedores compatíveis como Neon, Supabase ou Render).
  * Modo Standalone / Fallback: Banco SQLite persistente com driver nativo do Node.js 22.
* **Certificado Digital SSL/TLS:** Certificado HTTPS gratuito provisionado e renovado de forma totalmente automática pelo Google Trust Services.
* **Resolução de Nomes (DNS):** Zona DNS do domínio principal `kytto.com.br` gerenciada no Registro.br.

---

## 2. Passo a Passo: Publicação no Google Cloud Run

### 2.1. Pré-requisitos
Antes de iniciar, certifique-se de possuir:
1. Uma conta no Google Cloud Platform com faturação (billing) ativa.
2. O utilitário `gcloud CLI` instalado na sua máquina local ou uso do Cloud Shell no navegador.
3. Permissões de administrador de projeto (`roles/owner` ou `roles/run.admin`).

### 2.2. Publicação Automatizada via Script
No terminal da raiz do projeto, execute o script pronto de deploy:

```bash
chmod +x deploy-gcp.sh
./deploy-gcp.sh
```

O script realizará automaticamente:
1. Verificação do login e seleção do ID do projeto no GCP.
2. Habilitação das APIs necessárias (`run.googleapis.com`, `cloudbuild.googleapis.com`, `artifactregistry.googleapis.com`).
3. Build da imagem Docker diretamente nos servidores da Google via Cloud Build.
4. Criação do serviço no Cloud Run com 512MB de memória na região de São Paulo (`southamerica-east1`).
5. Exibição da URL final gerada pelo Cloud Run (exemplo: `https://hmno-xyz-rj.a.run.app`).

### 2.3. Publicação Manual via Comando Direto
Caso prefira executar o comando manualmente:

```bash
# 1. Login no Google Cloud
gcloud auth login

# 2. Definir o projeto
gcloud config set project SEU_PROJECT_ID

# 3. Publicar diretamente a partir do código-fonte
gcloud run deploy hmno \
  --source . \
  --region southamerica-east1 \
  --platform managed \
  --allow-unauthenticated \
  --memory 512Mi \
  --cpu 1 \
  --port 8080 \
  --set-env-vars NODE_ENV=production,SERVIR_SITE=1,PAINEL_TOKEN=hmno-segredo-recepcao-2026,PAINEL_SENHA=recepcao@hmno
```

---

## 3. Configuração do Domínio no Registro.br (`hospitalnovaolimpia.kytto.com.br`)

O objetivo é fazer com que o endereço **`hospitalnovaolimpia.kytto.com.br`** aponte de forma transparente e segura (com cadeado HTTPS) para a sua aplicação no Cloud Run.

### Passo 1: Criar o Mapeamento no Google Cloud Run

No terminal com o `gcloud` configurado, execute:

```bash
gcloud beta run domain-mappings create \
  --service hmno \
  --domain hospitalnovaolimpia.kytto.com.br \
  --region southamerica-east1
```

*Alternativa via Console Web do Google Cloud:*
1. Acesse o [Console do Cloud Run](https://console.cloud.google.com/run).
2. Clique no serviço **`hmno`**.
3. No topo da tela, clique no botão **Gerenciar domínios personalizados** (Custom Domains).
4. Clique em **Adicionar mapeamento**.
5. Selecione o serviço `hmno` e digite: `hospitalnovaolimpia.kytto.com.br`.
6. O Google exibirá os registros DNS que você deve inserir no Registro.br.

O registro padrão gerado pelo Google para subdomínios é:
* **Tipo de Registro:** `CNAME`
* **Nome / Host:** `hospitalnovaolimpia`
* **Destino / Apontamento:** `ghs.googlehosted.com.`

---

### Passo 2: Inserir o Registro DNS no Painel do Registro.br

1. Acesse o portal oficial: [https://registro.br](https://registro.br) e faça login com sua conta.
2. Na lista de domínios, clique sobre o domínio principal **`kytto.com.br`**.
3. Role a página até o bloco **DNS**.
4. Clique no link **Editar Zona** (se você utiliza os servidores DNS próprios do Registro.br).
5. Clique no botão **Nova Entrada**.
6. Preencha os campos exatamente como abaixo:
   * **Campo Nome:** `hospitalnovaolimpia`
   * **Campo Tipo:** selecione **`CNAME`**
   * **Campo Dados / Conteúdo:** digite `ghs.googlehosted.com.` (com o ponto no final ou sem, conforme o formulário aceitar).
7. Clique em **Salvar Alterações** e depois confirme a gravação da zona de DNS.

---

### Passo 3: Verificação da Propagação e Certificado SSL

1. **Propagação de DNS:** O Registro.br atualiza suas zonas a cada 30 a 60 minutos. Você pode verificar se o apontamento já propagou executando no seu terminal:
   ```bash
   nslookup hospitalnovaolimpia.kytto.com.br
   ```
   A resposta esperada indicará o alias para `ghs.googlehosted.com`.

2. **Emissão do Certificado HTTPS:** Assim que o Google detectar que o DNS está apontado para `ghs.googlehosted.com`, ele provisionará automaticamente o certificado SSL gerenciado.
   * Esse processo leva normalmente de 15 a 45 minutos após a propagação.
   * Não é necessário instalar certificados manuais nem renovar o Let's Encrypt: o próprio Google renova o certificado sem nenhuma intervenção.

---

## 4. Conexão do Banco de Dados PostgreSQL em Produção (Opcional)

Se você optar por utilizar uma instância gerenciada do PostgreSQL no Cloud SQL:

1. Crie a instância Cloud SQL PostgreSQL:
   ```bash
   gcloud sql instances create hmno-db \
     --database-version=POSTGRES_16 \
     --tier=db-f1-micro \
     --region=southamerica-east1
   ```
2. Crie o banco de dados e usuário:
   ```bash
   gcloud sql databases create hmno_db --instance=hmno-db
   gcloud sql users set-password postgres --instance=hmno-db --password="SuaSenhaSegura"
   ```
3. Adicione a variável `DATABASE_URL` no Cloud Run:
   ```bash
   gcloud run services update hmno \
     --region=southamerica-east1 \
     --update-env-vars "DATABASE_URL=postgres://postgres:SuaSenhaSegura@/hmno_db?host=/cloudsql/SEU_PROJECT_ID:southamerica-east1:hmno-db" \
     --add-cloudsql-instances "SEU_PROJECT_ID:southamerica-east1:hmno-db"
   ```

---

## 5. Conexão com o Robô de WhatsApp (Evolution API)

Para que o robô de WhatsApp responda automaticamente no número oficial da recepção:

1. Tenha uma instância ativa da **Evolution API** conectada ao WhatsApp do hospital.
2. No painel da Evolution API, configure o Webhook para o evento `MESSAGES_UPSERT`:
   * **URL do Webhook:** `https://hospitalnovaolimpia.kytto.com.br/webhook/whatsapp`
3. Configure as variáveis de ambiente no Cloud Run:
   ```bash
   gcloud run services update hmno \
     --region=southamerica-east1 \
     --update-env-vars "EVOLUTION_URL=https://api-sua-evolution.com,EVOLUTION_APIKEY=sua-chave,EVOLUTION_INSTANCE=hmno"
   ```

---

## 6. URLs Finais do Sistema

Após a propagação, todos os canais estarão operacionais no domínio:

| Canal | Endereço | Descrição |
|---|---|---|
| **Site Institucional** | `https://hospitalnovaolimpia.kytto.com.br` | Portal para pacientes, história, especialidades e exames |
| **App do Paciente (PWA)** | `https://hospitalnovaolimpia.kytto.com.br/app` | Aplicativo instalável no celular para agendamento |
| **Painel da Recepção** | `https://hospitalnovaolimpia.kytto.com.br/painel` | Painel de controle da equipe com atualização em tempo real |
| **Consultório Médico Digital** | `https://hospitalnovaolimpia.kytto.com.br/medico` | Prontuário, prescrição digital e validação clínica de alergias/DDI |
| **Farmácia Hospitalar & ERP** | `https://hospitalnovaolimpia.kytto.com.br/farmacia` | Entrada de NF-e 44 dígitos, dispensação FEFO, inventário e ANVISA |
| **Auditoria e Notificações CFT**| `https://hospitalnovaolimpia.kytto.com.br/cft` | Comitê de Farmácia e Terapêutica com alertas críticos e pareceres |
| **Chamada na TV (Sala de Espera)**| `https://hospitalnovaolimpia.kytto.com.br/tv` | Painel visual e sonoro em tela cheia para recepção |
| **Administração Geral CMS** | `https://hospitalnovaolimpia.kytto.com.br/admin` | Gestão de médicos, convênios, RH, ouvidoria e auditoria |
| **Verificação de Saúde** | `https://hospitalnovaolimpia.kytto.com.br/healthz` | Endpoint de monitoramento de disponibilidade e banco |
| **Webhook do WhatsApp** | `https://hospitalnovaolimpia.kytto.com.br/webhook/whatsapp` | Endpoint de integração com o robô de mensagens |


---

## 7. Solução de Problemas Comuns no Deploy (Troubleshooting)

### 7.1. Erro de Compilação: Módulo `node:sqlite` Não Encontrado
* **Causa:** O driver relacional de alto desempenho utiliza a biblioteca interna `node:sqlite` introduzida na versão **Node.js 22.5.0**. Versões anteriores (como Node 18 ou 20) falham na inicialização.
* **Solução Aplicada:** O `Dockerfile` e o `package.json` raiz foram fixados na versão oficial **Node.js 22 LTS Alpine** (`FROM node:22-alpine`), garantindo compatibilidade imediata no Cloud Run e Docker.

### 7.2. Erro "No buildpack detected" no Google Cloud Run
* **Causa:** Quando o deploy é realizado via `gcloud run deploy --source .` em ambientes sem imagem pré-construída, o Cloud Build tenta identificar o framework pelo diretório raiz.
* **Solução Aplicada:** Foi criado o arquivo `package.json` na raiz do projeto com scripts redirecionados (`"start": "node server/server.js"`, `"engines": { "node": ">=22.0.0" }`), permitindo que tanto o Dockerfile quanto os buildpacks do GCP detectem o projeto automaticamente.

### 7.3. Erro "No credentialed accounts" no gcloud CLI
* **Causa:** O terminal onde o deploy está sendo executado não possui uma sessão ativa do Google Cloud.
* **Solução:**
  1. Execute `gcloud auth login` no terminal para autenticar com sua conta Google (`rrodrigoyon@gmail.com`).
  2. Defina o projeto: `gcloud config set project SEU_PROJECT_ID`.
  3. Reexecute `./deploy-gcp.sh`.

### 7.4. Garantia Operacional dos Módulos de Farmácia, NF-e e Estoque
* **Entrada de NF-e:** Validação estrita de 44 dígitos da chave SEFAZ, extração automática via XML colado e geração instantânea de lotes com critério FEFO.
* **Dispensação Hospitalar:** Baixa de estoque automática por lote mais antigo ou lote selecionado, conferência de hipersensibilidades do paciente e bloqueio de segurança clínica caso não haja justificativa.
* **Inventário e Balanço:** Conferência física cega ou assistida com apuração de sobras/faltas e gravação de movimentações do tipo `AJUSTE_INVENTARIO`.
* **Persistência de Dados:** Arquivo de banco de dados SQLite persistente armazenado com segurança em `server/data/hmno.db` ou banco de dados gerenciado PostgreSQL configurado na variável `DATABASE_URL`.
