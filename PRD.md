# Documento de Requisitos de Produto (PRD)
## Plataforma Integrada de Gestão Hospitalar, Atendimento e CMS
### Hospital e Maternidade Nova Olímpia (HMNO)

---

## 1. Identificação do Produto e Contexto Institucional

| Campo | Descrição |
|---|---|
| **Nome do Produto** | HMNO Digital & Gestão Hospitalar — Plataforma Integrada de Atendimento, CMS e Prontuário |
| **Versão** | 2.5.0-PRD (Production Ready Enterprise Release) |
| **Instituição** | Hospital e Maternidade de Nova Olímpia Ltda |
| **CNES / CNPJ** | CNES: **2472716** · CNPJ: **00.873.794/0001-06** |
| **Localização** | Rua Minas Gerais, 831 – Jardim Shangri-lá, Nova Olímpia – MT |
| **Direção Clínica / RT** | Dr. Carlos Silva da Cruz (CRM-MT) |
| **Domínio Oficial de Produção** | `hospitalnovaolimpia.kytto.com.br` |
| **Ambiente de Hospedagem** | Google Cloud Platform (GCP) — Cloud Run (Containers Gerenciados) |
| **Gestão de DNS** | Registro.br (zona de DNS do domínio raiz `kytto.com.br`) |
| **Status de Homologação** | **Aprovado em 22 de 22 testes automatizados (100% de sucesso · Zero Erros)** |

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

### 2.2. A Solução Unificada
A plataforma HMNO Digital integra toda a operação hospitalar em um ecossistema coeso:
1. **Portal Web Institucional e Responsivo (`/index.html`):** CMS público dinâmico, história de 40 anos, especialidades, corpo clínico, convênios e ouvidoria direta.
2. **Aplicativo do Paciente (PWA `/app.html`):** Autoatendimento, consulta de agendamento por protocolo, checklist interativo da maternidade e sincronização com Google/Apple Calendar.
3. **Painel Unificado da Recepção (`/painel.html`):** Atualização instantânea via Server-Sent Events (SSE), controle de sala de espera, confirmação de pacientes e impressão de lista de presença.
4. **Painel de Chamada da Sala de Espera na TV (`/tv.html`):** Interface em tela cheia com chime sonoro sintetizado via Web Audio API, chamada destacada do paciente e consultório, e lista de próximos da fila.
5. **Módulo do Consultório Médico (`/medico.html`):** Visualização da fila do dia pelo profissional, acionador de chamada na TV e prontuário para registro da evolução clínica do paciente.
6. **Administração Central & CMS (`/admin.html`):** Gestão total de especialidades, corpo clínico, convênios, comunicados, ouvidoria, banco de talentos (RH), bloqueios de agenda e trilha de auditoria.
7. **Robô Conversacional de WhatsApp:** Autoatendimento via Evolution API para agendamento direto pelo chat.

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

### Persona 4: Dr. Carlos Silva da Cruz — Médico Atendente
* **Necessidade:** Atender pacientes com pontualidade e acionar chamadas sem gritar no corredor.
* **Jornada:** Acessa `/medico.html` no consultório, clica em "Chamar Paciente na TV", atende o paciente e digita a evolução clínica antes de concluir o atendimento.

### Persona 5: Roberto — Gerente Administrativo e de RH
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
  · tv.html (TV Sala Espera)    · /api/admin/* (CMS Total)   · Trilha de Auditoria
  · medico.html (Consultório)   · SSE (/api/eventos)
  · admin.html (Gestão Geral)   · Webhook Evolution API
```

---

## 5. Módulos Funcionais Detalhados

### 5.1. TV da Sala de Espera (`site/tv.html`)
* **Design:** Alto contraste (fundo azul hospitalar escuro, tipografia Fraunces + Nunito Sans em tamanho grande visível a distância).
* **Alarme Sonoro:** Implementação nativa via Web Audio API (acorde de dois tons: 587Hz Ré5 -> 880Hz Lá5), sem arquivos externos de áudio.
* **Sincronização:** Escuta contínua de eventos Server-Sent Events (`chamada_tv`).
* **Informações:** Nome do paciente, consultório de destino, médico responsável, horário e fila de próximos em espera.

### 5.2. Consultório Médico (`site/medico.html`)
* **Seleção de Perfil:** Escolha do médico e consultório de atendimento.
* **Fila do Dia:** Lista dinâmica dos pacientes agendados ordenados por horário e status de presença.
* **Acionamento da TV:** Disparo imediato da chamada com notificação em tempo real.
* **Evolução Clínica:** Campo de anotações médicas protegido por token, gravado diretamente no banco.

### 5.3. Painel Administrativo Geral & CMS (`site/admin.html`)
* **CMS de Informações:** Edição em tempo real de Razão Social, CNES, telefones, WhatsApp de plantão, e-mails e banner de aviso de emergência.
* **Corpo Clínico:** Cadastro e alteração de médicos, CRM, especialidades e dias de atendimento.
* **Convênios:** Gestão de planos de saúde credenciados e regras de atendimento.
* **Bloqueios de Agenda:** Bloqueio de feriados, recessos ou ausências médicas com bloqueio automático de novos agendamentos na grade.
* **Ouvidoria:** Painel de recebimento de elogios, sugestões e reclamações com emissão de protocolo.
* **Trabalhe Conosco:** Triagem de candidaturas de emprego e currículos cadastrados por área profissional.
* **Auditoria:** Registro cronológico de todas as ações de usuários, alterações de status e cancelamentos.

---

## 6. Modelo de Banco de Dados Relacional (Schema)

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

---

## 7. Homologação e Resultados dos Testes Automatizados

O sistema foi submetido a uma suíte de 22 testes de ponta a ponta (`server/test.js`), cobrindo todos os cenários operacionais:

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

**Resultado: 22 de 22 testes aprovados com 100% de sucesso. ZERO ERROS.**

---

## 8. Procedimento de Publicação no Google Cloud e Registro.br

Para publicação imediata sob o domínio oficial `hospitalnovaolimpia.kytto.com.br`, consulte o documento de engenharia complementar:
* **[Guia de Publicação no GCP e Registro.br](GUIA_PUBLICACAO_GCP_REGISTRO_BR.md)** (versão executiva disponível também em PDF).
