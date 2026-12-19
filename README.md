# Hospital e Maternidade Nova Olímpia (HMNO Digital & Gestão Hospitalar)
## Plataforma Integrada de Atendimento, Recepção, TV, Consultório, Farmácia ERP e CMS (v2.6.0-PRD)

Sistema web hospitalar completo e aplicativo PWA para o **Hospital e Maternidade Nova Olímpia** (CNES 2472716, Nova Olímpia – MT), incluindo portal institucional, aplicativo do paciente, painel em tempo real da recepção, painel digital de chamada na TV da sala de espera, painel de consultório médico com prontuário/evolução clínica, gestão de leitos hospitalares, módulo corporativo de farmácia e estoque (ERP), administração central (CMS, Ouvidoria, RH e Bloqueios de Agenda) e robô de agendamentos por WhatsApp via Evolution API.

Pronto para produção no **Google Cloud Platform (Cloud Run)** com domínio oficial **`hospitalnovaolimpia.kytto.com.br`** gerenciado no **Registro.br**.

---

## 🚀 Módulos da Plataforma

| URL / Rota | Módulo | Descrição |
|---|---|---|
| `/` (`site/index.html`) | **Portal Institucional** | Apresentação oficial, 40 anos de história, corpo clínico, especialidades, convênios, exames, ouvidoria e formulário de trabalhe conosco. |
| `/app` (`site/app.html`) | **Aplicativo do Paciente (PWA)** | Autoatendimento para consultas e exames, acompanhamento de status em tempo real por protocolo/telefone, checklist da maternidade e sincronização iCal (`.ics`). |
| `/painel` (`site/painel.html`) | **Painel da Recepção** | Atualização em tempo real via Server-Sent Events (SSE), controle de sala de espera, confirmação de pacientes, reagendamento e impressão de folhas de presença. |
| `/tv` (`site/tv.html`) | **TV da Sala de Espera** | Painel em tela cheia com alarme sonoro agradável sintetizado via Web Audio API, chamada destacada do paciente e consultório, e lista de próximos da fila. |
| `/medico` (`site/medico.html`) | **Consultório Médico** | Fila do dia por profissional, botão de acionamento imediato de chamada na TV da sala de espera e prontuário para registro da evolução clínica. |
| `/farmacia` (`site/farmacia.html`) | **Farmácia Hospitalar & Almoxarifado (ERP)** | Cadastro mestre ANVISA (13 dígitos, EAN, NCM), entrada de NF-e (44 dígitos/XML), dispensação FEFO para pacientes e leitos, inventário físico, Curva ABC e tributação (PIS/COFINS Lei 10.147, Convênio ICMS 87/02, Reforma CBS/IBS LC 214/2025). |
| `/admin` (`site/admin.html`) | **Administração & CMS** | Gestão central: edição de dados do site (CMS), corpo clínico, convênios, comunicados/notícias, bloqueios de feriados na agenda, ouvidoria, candidaturas de RH e auditoria. |
| `/healthz` | **Verificação de Saúde** | Endpoint de monitoramento para o Cloud Run e Kubernetes, verificando status da API e conectividade do banco de dados. |

---

## 🔑 Credenciais de Acesso Rápido

* **Recepção e Consultório:** Senha: `recepcao@hmno` (ou Token: `hmno-segredo-recepcao-2026`)
* **Administrador Central (CMS Total):** Senha: `admin@hmno2026`

---

## 🛠️ Como Executar Localmente

### 1. Instalação e Execução com Node.js 20+
O sistema utiliza persistência SQLite nativa de alto desempenho se o PostgreSQL não estiver configurado, funcionando imediatamente sem necessidade de instalar bancos externos:

```bash
cd server
npm install
npm run seed   # Popula o banco com agendamentos, corpo clínico, convênios e comunicados
npm start      # Inicia o servidor na porta 8080
```

Acesse no navegador:
* **Site:** [http://localhost:8080](http://localhost:8080)
* **App do Paciente:** [http://localhost:8080/app](http://localhost:8080/app)
* **TV da Sala de Espera:** [http://localhost:8080/tv](http://localhost:8080/tv)
* **Consultório Médico:** [http://localhost:8080/medico](http://localhost:8080/medico)
* **Painel da Recepção:** [http://localhost:8080/painel](http://localhost:8080/painel)
* **Farmácia Hospitalar & Estoque:** [http://localhost:8080/farmacia](http://localhost:8080/farmacia)
* **Administração & CMS:** [http://localhost:8080/admin](http://localhost:8080/admin)
* **Status do Sistema:** [http://localhost:8080/healthz](http://localhost:8080/healthz)

### 2. Executar os Testes Automatizados (22 Testes de Produção)
### 2. Executar os Testes Automatizados (35 Testes de Produção)
```bash
cd server
npm test
```
*Todos os 35 testes passam com 100% de sucesso e zero erros.*

### 3. Execução com Docker Compose (Node.js + PostgreSQL)
```bash
docker compose up --build
```

---

## ☁️ Como Publicar no Google Cloud Platform (GCP)

Para publicar no **Google Cloud Run**:

```bash
chmod +x deploy-gcp.sh
./deploy-gcp.sh
```

Ou execute diretamente via `gcloud`:
```bash
gcloud run deploy hmno \
  --source . \
  --region southamerica-east1 \
  --platform managed \
  --allow-unauthenticated \
  --memory 512Mi \
  --cpu 1 \
  --port 8080 \
  --set-env-vars NODE_ENV=production,SERVIR_SITE=1
```

---

## 🌐 Configuração de DNS no Registro.br (`hospitalnovaolimpia.kytto.com.br`)

1. **No Google Cloud Run:**
   Adicione o mapeamento de domínio para `hospitalnovaolimpia.kytto.com.br`.

2. **No Painel do Registro.br:**
   Acesse a zona de DNS do domínio `kytto.com.br` e adicione o registro CNAME:
   * **Nome / Entrada:** `hospitalnovaolimpia`
   * **Tipo:** `CNAME`
   * **Dados / Destino:** `ghs.googlehosted.com.`

Consulte o documento completo em **`GUIA_PUBLICACAO_GCP_REGISTRO_BR.md`** ou **`GUIA_PUBLICACAO_GCP_REGISTRO_BR.pdf`** para obter instruções detalhadas com capturas de tela e resolução de problemas.

---

## 📄 Documentação Completa
* **`PRD.md`** e **`PRD_HOSPITAL_MATERNIDADE_NOVA_OLIMPIA.pdf`**: Documento de Requisitos de Produto executivo.
* **`GUIA_PUBLICACAO_GCP_REGISTRO_BR.md`** e **`GUIA_PUBLICACAO_GCP_REGISTRO_BR.pdf`**: Passo a passo de deploy e DNS.
