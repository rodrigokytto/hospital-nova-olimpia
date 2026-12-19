# Documento de Requisitos de Produto (PRD)
## Plataforma Integrada de Gestão Hospitalar, Atendimento, Farmácia ERP, Segurança Clínica e Auditoria CFT
### Hospital e Maternidade Nova Olímpia (HMNO)

---

## 1. Identificação do Produto e Contexto Institucional

| Campo | Descrição |
|---|---|
| **Nome do Produto** | HMNO Digital & Gestão Hospitalar — Plataforma Integrada de Atendimento, CMS, Prontuário, Farmácia ERP, Segurança Clínica e Auditoria CFT |
| **Versão** | 2.9.0-PRD (Clinical Governance, CFT Critical Notifications & Patient Safety Release) |
| **Instituição** | Hospital e Maternidade de Nova Olímpia Ltda |
| **CNES / CNPJ** | CNES: **2472716** · CNPJ: **00.873.794/0001-06** |
| **Localização** | Rua Minas Gerais, 831 – Jardim Shangri-lá, Nova Olímpia – MT |
| **Direção Clínica / RT** | Dr. Carlos Silva da Cruz (CRM-MT) |
| **Domínio Oficial de Produção** | `hospitalnovaolimpia.kytto.com.br` |
| **Ambiente de Hospedagem** | Google Cloud Platform (GCP) — Cloud Run (Containers Gerenciados) |
| **Gestão de DNS** | Registro.br (zona de DNS do domínio raiz `kytto.com.br`) |
| **Status de Homologação** | **Aprovado em 50 de 50 testes automatizados (100% de sucesso · Zero Erros)** |

---

## 2. Visão do Produto e Justificativa de Negócio

### 2.1. O Desafio
O Hospital e Maternidade Nova Olímpia atua há mais de 40 anos como centro de referência de pronto atendimento 24 horas, maternidade e suporte clínico para a população de Nova Olímpia e municípios vizinhos no médio-norte mato-grossense. O modelo operacional analógico anterior apresentava:
* Filas no balcão da recepção em horários matutinos.
* Absenteísmo (*no-show*) por falta de confirmações ativas.
* Conflitos de horários em grades médicas compartilhadas.
* Falta de orientações prévias de preparo para exames diagnósticos.
* Falta de chamada digital organizada na sala de espera.
* Gestão descentralizada do site, sem autonomia da diretoria para alterar informações de médicos, convênios e comunicados.
* Controle fragmentado de estoque hospitalar e risco de perdas de medicamentos de alta vigilância.
* Riscos clínicos severos por falta de validação em tempo real de alergias do paciente e interações medicamentosas (DDI) na prescrição médica e na dispensação farmacêutica.
* Ausência de governança clínica estruturada para monitorar prescrições com contraindicação que foram bloqueadas ou liberadas sob justificativa médica/farmacêutica.

### 2.2. A Solução Unificada
A plataforma HMNO Digital integra toda a operação hospitalar em um ecossistema coeso:
1. **Portal Web Institucional e Responsivo (`/index.html`):** CMS público dinâmico, história de 40 anos, especialidades, corpo clínico, convênios e ouvidoria direta.
2. **Aplicativo do Paciente (PWA `/app.html`):** Autoatendimento, consulta de agendamento por protocolo, checklist interativo da maternidade e sincronização com Google/Apple Calendar.
3. **Painel Unificado da Recepção (`/painel.html`):** Atualização instantânea via Server-Sent Events (SSE), controle de sala de espera, triagem de Manchester, confirmação de pacientes e impressão de lista de presença.
4. **Painel de Chamada da Sala de Espera na TV (`/tv.html`):** Interface em tela cheia com chime sonoro sintetizado via Web Audio API, chamada destacada do paciente e consultório, e lista de próximos da fila.
5. **Módulo do Consultório Médico com Segurança Clínica (`/medico.html`):** Visualização da fila do dia pelo profissional, acionador de chamada na TV, prontuário com evolução, emissão de receituários/atestados digitais com validação pública e **motor de validação em tempo real de alergias e interações medicamentosas (DDI)** com bloqueio de segurança e chancela CFT.
6. **Administração Central & CMS (`/admin.html`):** Gestão total de especialidades, corpo clínico, convênios, comunicados, ouvidoria, banco de talentos (RH), bloqueios de agenda e trilha de auditoria.
7. **Farmácia Hospitalar, Estoque & Almoxarifado ERP (`/farmacia.html`):** Gestão de medicamentos homologados pela ANVISA, controle de lotes com critério FEFO, entrada de NF-e (chave 44 dígitos/XML), dispensação hospitalar com **bloqueio automático de segurança contra alergias e DDI no leito**, inventário físico periódico, parametrização tributária completa (PIS/COFINS Lei 10.147, ICMS Convênio 87/02, Reforma Tributária LC 214/2025) e simulador de compatibilidade farmacológica.
8. **Painel Executivo e Central de Notificações da Comissão de Farmácia e Terapêutica — CFT (`/cft.html`):** Governança clínica contínua com sistema de notificações automáticas de risco crítico em tempo real (Painel, SSE, Web Audio API, E-mail, WhatsApp de Plantão e Webhook), monitoramento de bloqueios imediatos de prescrição e dispensação, análise de overrides justificados por médicos e farmacêuticos, deliberação colegiada e homologação em ata de pareceres oficiais e exportação de relatórios para acreditação hospitalar (ONA / JCI).
9. **Robô Conversacional de WhatsApp:** Autoatendimento via Evolution API para agendamento direto pelo chat.

---

## 3. Personas e Mapeamento de Jornada

### Persona 1: Francisca, 56 anos — Paciente Ambulatorial do SUS
* **Necessidade:** Agendar consulta de retorno sem filas presenciais.
* **Jornada:** Acessa pelo celular, seleciona dia e horário livres, preenche seus dados e recebe confirmação com protocolo e orientações.

### Persona 2: Juliana, 24 anos — Gestante
* **Necessidade:** Agendar consultas de pré-natal e preparar itens do parto.
* **Jornada:** Instala o app do HMNO na tela inicial, acompanha sua data, visualiza preparo para ultrassom e utiliza o checklist da mala da maternidade.

### Persona 3: Amanda, 31 anos — Recepcionista Hospitalar
* **Necessidade:** Controlar o fluxo do balcão, confirmar guias e organizar a espera.
* **Jornada:** Acessa o `/painel.html`, ouve o alerta sonoro em novos pedidos, confirma agendamentos e marca quando o paciente chega na recepção.

### Persona 4: Dr. Carlos Silva da Cruz — Médico Atendente & Presidente da CFT
* **Necessidade:** Atender pacientes com pontualidade, prescrever com segurança clínica máxima, justificar exceções assistenciais fundamentadas e auditar a prática médica hospitalar.
* **Jornada:** Acessa `/medico.html` no consultório, é alertado visualmente se houver risco de anafilaxia ou DDI, registra a justificativa quando indispensável e, nas reuniões da CFT, acessa `/cft.html` para avaliar e homologar os eventos registrados no hospital.

### Persona 5: Dra. Fernanda — Farmacêutica Hospitalar / RT Farmácia & Secretária da CFT
* **Necessidade:** Rastreabilidade estrita do estoque FEFO, barreira ativa contra erros de medicação na dispensação e secretariar as atas da CFT.
* **Jornada:** Acessa `/farmacia.html`, efetua dispensações com validação automática, confere alertas de infusões incompatíveis no leito e emite relatórios analíticos de segurança no painel `/cft.html`.

### Persona 6: Roberto — Gerente Administrativo e de RH
* **Necessidade:** Manter o site atualizado, bloquear dias de feriado e analisar candidaturas e manifestações de ouvidoria.
* **Jornada:** Acessa `/admin.html`, bloqueia feriados no calendário, atualiza telefones de plantão, responde manifestações de ouvidoria e analisa currículos cadastrados.

---

## 4. Arquitetura Técnica e Módulos do Sistema

```
                                  [ INTERNET ]
                                        │
                         hospitalnovaolimpia.kytto.com.br
                                        │
                              [ Registro.br DNS ]
                       CNAME -> ghs.googlehosted.com.
                                        │
                           [ GCP Cloud Run (HTTPS) ]
                               Docker Container
                                        │
           ┌────────────────────────────┼────────────────────────────┐
           ▼                            ▼                            ▼
  [ Módulos Frontend ]          [ Express 4.21 API ]         [ Camada de Dados ]
  · index.html (CMS Público)    · /api/agendamentos          · PostgreSQL (GCP)
  · app.html (PWA Paciente)     · /api/painel & /api/tv      · SQLite Local (Fallback)
  · painel.html (Recepção)      · /api/medico (Consultório)  · Migrações Automáticas
  · tv.html (TV Sala Espera)    · /api/clinica/* (DDI/Alerg) · Trilha de Auditoria LGPD
  · medico.html (Prontuário)    · /api/farmacia/* (ERP/FEFO) · Base ANVISA Integrada
  · farmacia.html (Farmácia)    · /api/cft/* (Auditoria CFT) · Diretrizes Clínicas DDI
  · cft.html (Painel da CFT)    · /api/admin/* (CMS Total)   · Eventos de Segurança CFT
  · admin.html (Gestão Geral)   · SSE (/api/eventos)
```

---

## 5. Módulos Funcionais Detalhados

### 5.1. TV da Sala de Espera (`site/tv.html`)
* **Design:** Alto contraste (fundo azul hospitalar escuro, tipografia Fraunces + Nunito Sans em tamanho grande visível a distância).
* **Alarme Sonoro:** Implementação nativa via Web Audio API (acorde de dois tons: 587Hz Ré5 -> 880Hz Lá5), sem dependências externas.
* **Sincronização:** Escuta contínua de eventos Server-Sent Events (`chamada_tv`).
* **Informações:** Nome do paciente, consultório de destino, médico responsável, horário e fila de próximos em espera.

### 5.2. Consultório Médico com Motor Clínico de DDI & Alergias (`site/medico.html`)
* **Seleção de Perfil:** Escolha do médico e consultório de atendimento.
* **Fila do Dia:** Lista dinâmica dos pacientes agendados ordenados por horário, gravidade Manchester e status de presença.
* **Acionamento da TV:** Disparo imediato da chamada com notificação em tempo real.
* **Evolução Clínica & Prontuário:** Anotações médicas protegidas por token e trilha de auditoria.
* **Emissão de Receituários & Atestados:** Geração de documentos com código único de validação e verificação pública.
* **Motor Clínico de Segurança (DDI & Alergias):**
  - **Banner de Alergias do Paciente:** Exibição destacada no topo da tela clínica.
  - **Validação em Tempo Real com Debounce:** Conforme o médico digita, o motor extrai substâncias e checa contraindicações.
  - **Detecção de Sensibilidade Cruzada:** Mapeamento de penicilinas, cefalosporinas, dipirona, AINEs e sulfas.
  - **Bloqueio Mandatório:** Tentativa de emitir prescrição com contraindicação grave sem justificativa médica retorna erro HTTP 400 e trava o envio.
  - **Selo de Segurança CFT:** Quando o médico fornece justificativa técnica fundamentada, o documento é emitido com tarja oficial de liberação pela CFT.

### 5.3. Farmácia Hospitalar, Estoque & Dispensação Segura (`site/farmacia.html`)
* **Cadastro Mestre ANVISA:** Base homologada contendo Registro ANVISA de 13 dígitos, EAN-13, princípio ativo, laboratório fabricante, forma farmacêutica, via de administração, termolábil (2° a 8°C), MAV (Medicamento de Alta Vigilância) e enquadramento na Portaria SVS/MS nº 344/98 e RDC nº 20/2011.
* **Legislação Fiscal & Tributária Brasileira:**
  - **PIS / COFINS Monofásico (Lei 10.147/2000):** Alíquota Zero (CST 04) nas listas positiva e negativa para consumo hospitalar.
  - **ICMS Hospitalar (Convênio ICMS 87/02 do CONFAZ):** Isenção integral (CST 40) para estabelecimentos de saúde vinculados ao SUS.
  - **NCM & CEST:** Classificação fiscal oficial Capítulo 30 da TIPI (3004.90.99, 3004.10.19, 3004.20.99, 3004.31.00, 3002.41.90) e CEST.
  - **Reforma Tributária (LC 214/2025):** CBS e IBS com Alíquota Zero para medicamentos essenciais e redução de 60%, baseada nas diretrizes e repositórios da Receita Federal (`ReceitaFederal/calculadora-rtc-regime-regular`).
* **Entrada de NF-e & Estoque:** Chave de acesso de 44 dígitos validada, CNPJ do fornecedor, CFOP 1.102/5.102, e criação de lotes ativos com dados de fabricação, validade e local físico.
* **Dispensação Hospitalar FEFO com Bloqueio de Segurança:**
  - Baixa com rastreabilidade total por paciente, leito ou prescrição pelo lote de vencimento mais próximo (First Expire, First Out).
  - **Barreira Clínica Ativa:** A dispensação checa alergias cadastradas do paciente e medicações já ativas no leito. Se houver colisão (ex: dispensar Dipirona para paciente alérgico), a dispensação é rejeitada pelo backend com HTTP 400, exigindo justificativa farmacêutica registrada.
* **Aba Alergias & Interações (DDI):** Painel executivo com catálogo de diretrizes de interações, gerenciador de alergias de pacientes com gravidade/sintomas e simulador interativo de compatibilidade farmacológica.

### 5.4. Painel Executivo da Comissão de Farmácia e Terapêutica — CFT (`site/cft.html`)
* **Monitoramento Contínuo de Barreiras Clínicas:** Rastreamento unificado de todas as tentativas de prescrição médica e dispensação farmacêutica que dispararam alertas graves no sistema hospitalar.
* **Auditoria de Prescrições Bloqueadas:** Visão detalhada de eventos onde o médico ou a enfermagem foram impedidos de prosseguir devido a risco iminente de choque anafilático, intoxicação ou interação fatal.
* **Auditoria de Overrides Justificados:** Inspeção formal de todas as liberações condicionadas a justificativa médica (ex.: dessensibilização rápida em UTI) ou farmacêutica (ex.: contato telefônico prévio com prescritor).
* **Deliberação Colegiada & Emissão de Parecer da CFT:**
  - `HOMOLOGADO_CFT`: Conduta assistencial e justificativa clínica aceitas formalmente pelo comitê.
  - `RESSALVA_EDUCATIVA`: Conduta aceita com emissão de notificação formal de recomendação e boas práticas ao prescritor.
  - `REJEITADO_CFT`: Conduta considerada inadequada com acionamento imediato da Diretoria Clínica / RT.
  - `PENDENTE`: Caso em avaliação aguardando dados complementares ou reunião ordinária.
* **Indicadores e Taxa de Retenção de Risco:** Painel com cálculo em tempo real da taxa de retenção (% de bloqueios efetivos), distribuição de riscos (Alergias vs DDI), ranking de profissionais envolvidos e contadores de pareceres.
* **Exportação Oficial e Ata de Reunião:** Emissão instantânea de planilha CSV para auditoria externa e formatação elegante para impressão de Ata Oficial da CFT com campos para assinatura da equipe multidisciplinar.

### 5.5. Sistema de Notificações Automáticas da CFT para Riscos Críticos (`server/server.js`, `server/db.js`, `site/cft.html`, `site/medico.html`)
* **Gatilho Automático Imediato:** Sempre que ocorrer uma tentativa de prescrição médica ou dispensação de medicamento com contraindicação clínica grave (ex.: alergia com risco de choque anafilático ou interação DDI fatal) sem justificativa clínica prévia aceita, o sistema gera instantaneamente uma notificação com nível de criticidade `CRITICA`.
* **Disparo Multicanal Simultâneo:**
  - **Painel CFT em Tempo Real (SSE):** Emissão de evento de barramento Server-Sent Events (`cft_alerta_critico`), atualizando o painel sem recarregar a página, disparando o banner vermelho pulsante de alerta crítico no topo do dashboard e incrementando o badge na sineta de notificações da topbar.
  - **Alarme Sonoro Hospitalar:** Síntese de sinal sonoro médico (880Hz -> 1046Hz) gerado via Web Audio API nativa com botão de ativação/silenciamento.
  - **E-mail Institucional:** Envio automático para a caixa corporativa da comissão (`cft@hospitalnovaolimpia.com.br`) com ficha técnica do bloqueio, identificação do paciente, medicamento envolvido e dados do prescritor.
  - **WhatsApp de Plantão:** Roteamento prioritário para o número móvel de urgência do farmacêutico/médico de plantão da CFT (`+55 (65) 99822-0400`).
  - **Webhook Integrador:** Notificação via endpoint REST para sistemas legados ou SIEM de segurança do paciente.
* **Central de Notificações Interativa (`site/cft.html`):**
  - Modal completo acessível pelo botão de sino na barra de navegação com contador em tempo real de alertas pendentes.
  - Aba de alertas críticos com detalhes do evento, gravidade, canais notificados e data/hora.
  - Ação em lote para confirmação de ciência e marcação de alertas como lidos com registro de responsável e timestamp.
  - Aba de teste de disparo multicanal para simulações e auditoria da infraestrutura de comunicação de emergência.
  - Aba de parametrização de canais de envio (e-mail, WhatsApp, webhook, alerta sonoro e gatilhos de bloqueio/override).
* **Feedback Imediato ao Médico Prescritor (`site/medico.html`):** No momento em que o bloqueio de segurança clínica é exibido em tela, o médico recebe a advertência ostensiva informando que a Comissão de Farmácia e Terapêutica (CFT) foi automaticamente notificada do evento de risco crítico em tempo real.

### 5.6. Painel Administrativo Geral & CMS (`site/admin.html`)
* **CMS de Informações:** Edição em tempo real de Razão Social, CNES, telefones, WhatsApp de plantão, e-mails e banner de aviso de emergência.
* **Corpo Clínico:** Cadastro e alteração de médicos, CRM, especialidades e dias de atendimento.
* **Convênios:** Gestão de planos de saúde credenciados e regras de atendimento.
* **Bloqueios de Agenda:** Bloqueio de feriados, recessos ou ausências médicas com bloqueio automático de novos agendamentos na grade.
* **Ouvidoria:** Painel de recebimento de elogios, sugestões e reclamações com emissão de protocolo.
* **Trabalhe Conosco:** Triagem de candidaturas de emprego e currículos cadastrados por área profissional.
* **Auditoria:** Registro cronológico de todas as ações de usuários, alterações de status e cancelamentos.

---

## 6. Diretrizes Clínicas de Interação Medicamentosa (DDI) Homologadas

O motor de segurança clínica (`server/clinica.js`) opera com base nas diretrizes da ANVISA, Micromedex, UpToDate e FDA:

| Código DDI | Fármaco A | Fármaco B | Gravidade | Efeito Adverso / Risco Clínico | Ação do Sistema |
|---|---|---|---|---|---|
| `ddi-ceftriaxona-calcio` | Ceftriaxona | Gluconato de Cálcio / Ringer Lactato | **GRAVE** | Formação de precipitado microcristalino insolúvel ceftriaxona-cálcio em pulmões e rins; choque anafilactoide e parada cardiorrespiratória. | **Bloqueio Mandatório** |
| `ddi-fentanila-midazolam` | Fentanila | Midazolam | **GRAVE** | Sinergismo depressor extremo do SNC; depressão respiratória profunda, apneia e hipotensão grave. | **Bloqueio Mandatório** |
| `ddi-fentanila-propofol` | Fentanila | Propofol | **GRAVE** | Colapso cardiorrespiratório e bradicardia severa refratária. | **Bloqueio Mandatório** |
| `ddi-ocitocina-epinefrina` | Ocitocina | Epinefrina | **GRAVE** | Crise hipertensiva maligna materno-fetal, taquissistolia e risco iminente de rotura uterina. | **Bloqueio Mandatório** |
| `ddi-tramadol-ondansetrona` | Tramadol | Ondansetrona | **MODERADA** | Antagonismo farmacodinâmico dos receptores opioides com redução da analgesia e risco de Síndrome Serotoninérgica. | Alerta Clínico Amarelo |
| `ddi-captopril-espironolactona`| Captopril | Espironolactona | **MODERADA** | Risco crítico de hipercalemia grave, arritmias ventriculares e assistolia. | Alerta Clínico Amarelo |
| `ddi-amoxicilina-clav-alopurinol`| Amoxicilina | Alopurinol | **MODERADA** | Aumento exponencial da incidência de exantema maculopapular e erupções cutâneas graves (Síndrome de Stevens-Johnson). | Alerta Clínico Amarelo |

---

## 7. Modelo de Banco de Dados Relacional (Schema)

A persistência opera de forma híbrida e resiliente, utilizando PostgreSQL gerenciado no Cloud SQL/Supabase/Neon com fallback automático para SQLite em arquivo persistente (`data/hmno.db`).

| Tabela | Finalidade Principal |
|---|---|
| `agendamentos` | Registro de consultas e exames, status, paciente e evolução médica |
| `especialidades` | Catálogo de especialidades e exames com preparos e tempos de consulta |
| `corpo_clinico` | Médicos, CRM, especialidades e agenda de atendimento |
| `convenios` | Planos de saúde e convênios assistenciais aceitos |
| `comunicados` | Notícias, campanhas de saúde e avisos institucionais do hospital |
| `bloqueios_agenda` | Feriados e indisponibilidades que travam horários na grade |
| `chamadas_tv` | Histórico e chamada ativa para os monitores da recepção |
| `ouvidoria` | Mensagens, elogios, reclamações e denúncias com status |
| `trabalhe_conosco` | Banco de talentos e candidaturas de profissionais de saúde |
| `configuracoes_site` | Conteúdo dinâmico do CMS institucional |
| `usuarios` | Controle de acesso baseado em papéis (Recepção, Médico, Administrador) |
| `logs_auditoria` | Rastreabilidade total de segurança e conformidade LGPD |
| `documentos_clinicos` | Receituários e atestados digitais emitidos com código de autenticidade e justificativa CFT |
| `leitos` | Ocupação e monitoramento de leitos em tempo real |
| `farmacia_medicamentos` | Catálogo mestre de medicamentos ANVISA, NCM, tributação e dados clínicos |
| `farmacia_lotes` | Controle de lotes, datas de fabricação, validades (FEFO), quantidades e locais |
| `farmacia_notas_fiscais` | Registro de NF-es recebidas com chave de 44 dígitos e fornecedor |
| `farmacia_movimentacoes` | Rastreabilidade de entradas por NF-e, dispensações a pacientes/leitos e perdas |
| `farmacia_inventarios` | Histórico de inventários e balanços periódicos de almoxarifado |
| `farmacia_inventario_itens` | Contagem física, confronto com sistema, apuração de divergências e justificativas |
| `pacientes_alergias` | Registro de hipersensibilidades medicamentosas com substância, gravidade, sintomas e histórico |
| `farmacia_interacoes` | Base de conhecimento e diretrizes clínicas de interações medicamentosas (DDI) |
| `cft_auditoria_eventos` | Registro oficial de intervenções da CFT, prescrições e dispensações bloqueadas, justificativas e deliberações em ata |
| `cft_notificacoes` | Histórico e fila de notificações de risco crítico com paciente, médico, medicamento, canais acionados, status de leitura e data/hora |
| `cft_config_notificacoes` | Parametrização dos canais de notificação da comissão (e-mail, WhatsApp de plantão, webhook, alerta sonoro, gatilhos de bloqueio e override) |

---

## 8. Homologação e Resultados dos Testes Automatizados

O sistema foi submetido a uma suíte corporativa de **50 testes automatizados de ponta a ponta** (`server/test.js`), cobrindo 100% dos fluxos operacionais, clínicos, gerenciais, de farmácia, segurança do paciente e notificações da CFT:

1. `GET /healthz`: Verificação de saúde e conectividade do banco de dados (Status 200).
2. `GET /api/config/public`: Carga dinâmica das configurações públicas do CMS (Status 200).
3. `GET /api/ocupados`: Consulta de horários ocupados por data e especialidade (Status 200).
4. `POST /api/agendamentos`: Criação de novo agendamento com protocolo único (Status 201).
5. Bloqueio de Duplicidade: Rejeição de horário em conflito com código HTTP 409 Conflict (Status 409).
6. `GET /api/paciente/consultar`: Consulta de agendamento por protocolo (Status 200).
7. `POST /api/auth/login`: Autenticação e emissão de tokens de sessão (Status 200).
8. `GET /api/painel/agendamentos`: Listagem autenticada da recepção (Status 200).
9. `PATCH /api/agendamentos/:id`: Atualização de status para confirmado (Status 200).
10. `POST /api/agendamentos/:id/reagendar`: Reagendamento seguro com checagem de vaga (Status 200).
11. `GET /api/painel/metricas`: Cálculo de indicadores de BI e ocupação (Status 200).
12. `POST /api/painel/chamar-paciente` e `GET /api/tv/chamadas`: Acionamento da TV da recepção (Status 201/200).
13. `GET /api/medico/agenda` e `POST /api/medico/evoluir/:id`: Prontuário e evolução médica (Status 200).
14. `POST /api/ouvidoria`: Registro público de manifestações da ouvidoria (Status 201).
15. `POST /api/trabalhe-conosco`: Inclusão no banco de talentos de RH (Status 201).
16. CRUD Especialidades: Criação, listagem e exclusão de especialidades no Admin (Status 201/200).
17. CRUD Convênios: Criação e exclusão de convênios aceitos no Admin (Status 201/200).
18. CRUD Comunicados: Publicação e exclusão de comunicados no Admin (Status 201/200).
19. CRUD Bloqueios de Agenda: Cadastro e remoção de feriados no Admin (Status 201/200).
20. Painel Admin Ouvidoria & RH: Acesso aos manifestos e candidaturas no Admin (Status 200).
21. Trilha de Auditoria: Rastreabilidade cronológica de eventos no Admin (Status 200).
22. `POST /api/paciente/cancelar`: Cancelamento autônomo com justificativa pelo paciente (Status 200).
23. `PATCH /api/agendamentos/:id/risco`: Triagem de Manchester com classificação de gravidade (Status 200).
24. `GET /api/leitos` e `PATCH /api/leitos/:id`: Gestão e ocupação de leitos hospitalares (Status 200).
25. `POST /api/medico/documentos`: Emissão de receitas digitais e atestados com código de autenticidade (Status 201).
26. `GET /api/verificar-documento/:codigo`: Validação pública de autenticidade clínica (Status 200).
27. `GET /api/painel/exportar-csv`: Exportação oficial de relatórios de atendimentos em CSV (Status 200).
28. `GET /api/farmacia/medicamentos`: Base homologada ANVISA com registro de 13 dígitos, EAN e tributos (Status 200).
29. `POST /api/farmacia/medicamentos`: Cadastro e parametrização com NCM, CEST e Reforma Tributária (Status 201).
30. `GET /api/farmacia/estoque`: Posição consolidada de estoque com ordenação estrita por FEFO (Status 200).
31. `POST /api/farmacia/nfe/entrada`: Entrada de NF-e com chave de 44 dígitos e alimentação de estoque (Status 201).
32. `POST /api/farmacia/dispensar`: Dispensação hospitalar para paciente/leito com baixa FEFO e rastreabilidade (Status 200).
33. `GET /api/farmacia/movimentacoes`: Trilha de auditoria completa de movimentações de estoque (Status 200).
34. `POST /api/farmacia/inventario`: Inventário físico, cálculo de sobras/faltas e ajuste de balanço (Status 201).
35. `GET /api/farmacia/dashboard` e `/api/farmacia/tributario/parametros`: KPIs gerenciais, Curva ABC e normas fiscais (Status 200).
36. `GET /api/farmacia/interacoes` e `GET /api/pacientes/alergias`: Base de DDI e consulta de hipersensibilidades do paciente (Status 200).
37. `POST /api/clinica/validar-prescricao`: Detecção automática de alergia severa com risco de anafilaxia a beta-lactâmicos (Status 200).
38. `POST /api/clinica/validar-prescricao`: Detecção de interação grave DDI Ceftriaxona + Ringer Lactato com risco de precipitação microcristalina (Status 200).
39. `POST /api/medico/documentos`: Bloqueio mandatório (HTTP 400) sem justificativa e emissão homologada com parecer clínico CFT (Status 400/201).
40. `POST /api/farmacia/dispensar`: Bloqueio mandatório (HTTP 400) na dispensação por alergia e liberação justificada farmacêutica (Status 400/200).
41. `GET /api/cft/metricas`: KPIs executivos da Comissão de Farmácia e Terapêutica, taxa de retenção de risco e ranking (Status 200).
42. `GET /api/cft/eventos`: Consulta e filtragem avançada de eventos de auditoria clínica por status e tipo de risco (Status 200).
43. Auditoria Automática de Prescrição & Dispensação: Verificação de captura contínua e fidedigna de bloqueios e overrides no histórico da CFT (Status 200).
44. `PATCH /api/cft/eventos/:id/parecer`: Deliberação colegiada da CFT com emissão de parecer formal, relator e recomendações (Status 200).
45. `GET /api/cft/exportar-csv`: Exportação oficial de relatório de auditoria da CFT em formato CSV para ata e acreditação hospitalar (Status 200).
46. `POST /api/medico/documentos`: Disparo automático de notificação da CFT ao bloquear prescrição médica com risco crítico (Status 400 com `notificacaoCft.disparada: true`).
47. `GET /api/cft/notificacoes`: Listagem de notificações com totalizadores de alertas não lidos e filtros por status e criticidade (Status 200).
48. `PATCH /api/cft/notificacoes/:id/lida` e `POST /api/cft/notificacoes/marcar-todas-lidas`: Leitura individual e confirmação em lote de alertas com registro de responsável (Status 200).
49. `GET` e `PUT /api/cft/notificacoes/config`: Consulta e parametrização dinâmica dos canais de envio e número de plantão da CFT (Status 200).
50. `POST /api/cft/notificacoes/teste`: Simulação e disparo de teste multicanal de alerta de emergência hospitalar (Status 200).

**Resultado: 50 de 50 testes aprovados com 100% de sucesso. ZERO ERROS.**

---

## 9. Procedimento de Publicação no Google Cloud e Registro.br

Para publicação imediata sob o domínio oficial `hospitalnovaolimpia.kytto.com.br`, consulte o documento de engenharia complementar:
* **[Guia de Publicação no GCP e Registro.br](GUIA_PUBLICACAO_GCP_REGISTRO_BR.md)** (versão executiva disponível também em PDF).
