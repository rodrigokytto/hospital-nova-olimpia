// =============================================================
// Backend HMNO — Sistema Hospitalar & CMS Completo (v2.5.0-PRD)
// Hospital e Maternidade Nova Olímpia · Node 20+ · Express · PostgreSQL/SQLite
// Pronto para Produção (GCP Cloud Run / Docker)
// =============================================================
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { initDatabase, query, getDatabaseStatus } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const {
  PORT = 8080,
  DATABASE_URL,
  PAINEL_TOKEN = "hmno-segredo-recepcao-2026",
  PAINEL_SENHA = "recepcao@hmno",
  ADMIN_SENHA = "admin@hmno2026",
  EVOLUTION_URL,
  EVOLUTION_APIKEY,
  EVOLUTION_INSTANCE = "hmno",
  CORS_ORIGIN = "*",
  SERVIR_SITE = "1",
  NODE_ENV = "production"
} = process.env;

// Inicializa banco de dados resiliente (PG ou SQLite)
await initDatabase(DATABASE_URL);

// Carrega configurações padrão do config.js como base
const ctx = { window: {}, module: {}, exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../site/assets/config.js"), "utf8"), ctx);
const C_BASE = ctx.window.HMNO || ctx.module.exports;

const app = express();

// Proteção HTTP
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { erro: "Limite de requisições excedido. Aguarde um instante." }
});

app.use("/api/", apiLimiter);
app.use(express.json({ limit: "500kb" }));

// CORS
app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", CORS_ORIGIN);
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
  res.set("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
  req.method === "OPTIONS" ? res.sendStatus(204) : next();
});

// SSE (Server-Sent Events) para Tempo Real (Painel, TV e Consultórios)
const clientesSse = new Set();
function emitirEvento(evento, dados) {
  const msg = `event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`;
  for (const res of clientesSse) {
    try {
      res.write(msg);
    } catch {
      clientesSse.delete(res);
    }
  }
}

// Helpers
const paraJson = r => ({
  id: r.id,
  protocolo: r.protocolo,
  especialidade: r.especialidade,
  especialidadeNome: r.especialidade_nome,
  medicoId: r.medico_id,
  medicoNome: r.medico_nome,
  data: r.data,
  hora: r.hora,
  nome: r.nome,
  nascimento: r.nascimento,
  telefone: r.telefone,
  convenio: r.convenio,
  obs: r.obs,
  status: r.status,
  cpf: r.cpf,
  riscoManchester: r.risco_manchester,
  origem: r.origem,
  motivoCancelamento: r.motivo_cancelamento,
  evolucaoMedica: r.evolucao_medica,
  criadoEm: r.criado_em,
  atualizadoEm: r.atualizado_em
});

const br = d => (d ? d.split("-").reverse().join("/") : "");

// Autenticação
const authRecepcao = (req, res, next) => {
  const token = (req.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (token === PAINEL_TOKEN || token === ADMIN_SENHA || token === PAINEL_SENHA) {
    req.usuario = { papel: token === ADMIN_SENHA ? "admin" : "recepcao" };
    return next();
  }
  return res.status(401).json({ erro: "Não autorizado." });
};

const authAdmin = (req, res, next) => {
  const token = (req.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (token === ADMIN_SENHA || token === PAINEL_TOKEN) {
    req.usuario = { papel: "admin" };
    return next();
  }
  return res.status(403).json({ erro: "Acesso restrito à administração do hospital." });
};

// Registrar Auditoria
async function registrarLog(agId, acao, usuario, detalhes) {
  try {
    await query(
      "INSERT INTO logs_auditoria (agendamento_id, acao, usuario, detalhes) VALUES ($1, $2, $3, $4)",
      [agId || "SISTEMA", acao, usuario, typeof detalhes === "object" ? JSON.stringify(detalhes) : detalhes]
    );
  } catch (e) {
    console.warn("Falha ao registrar auditoria:", e.message);
  }
}

// =============================================================
// 1. API PÚBLICA & CMS DINÂMICO DO SITE / APP
// =============================================================

// Retorna configurações completas do portal para exibição dinâmica
app.get("/api/config/public", async (_req, res) => {
  try {
    const { rows: rowsConf } = await query("SELECT valor FROM configuracoes_site WHERE chave = 'dados_hospital'");
    const dadosHospital = rowsConf[0] ? (typeof rowsConf[0].valor === "string" ? JSON.parse(rowsConf[0].valor) : rowsConf[0].valor) : C_BASE;

    const { rows: esps } = await query("SELECT * FROM especialidades WHERE ativo = 1 OR ativo = true ORDER BY ordem, nome");
    const { rows: medicos } = await query("SELECT * FROM corpo_clinico WHERE (ativo = 1 OR ativo = true) AND (mostrar_no_site = 1 OR mostrar_no_site = true) ORDER BY nome");
    const { rows: convs } = await query("SELECT * FROM convenios WHERE ativo = 1 OR ativo = true ORDER BY ordem, nome");
    const { rows: coms } = await query("SELECT * FROM comunicados WHERE ativo = 1 OR ativo = true ORDER BY destaque DESC, data_publicacao DESC LIMIT 6");

    res.json({
      hospital: dadosHospital,
      especialidades: esps.length ? esps : C_BASE.especialidades,
      corpoClinico: medicos.length ? medicos : C_BASE.corpoClinico,
      convenios: convs.length ? convs.map(c => c.nome) : C_BASE.convenios,
      comunicados: coms,
      agenda: C_BASE.agenda
    });
  } catch (e) {
    res.json(C_BASE); // Fallback suave
  }
});

// Envio de Ouvidoria / Fale Conosco
app.post("/api/ouvidoria", async (req, res) => {
  try {
    const { tipo, nome, contato, mensagem } = req.body;
    if (!tipo || !mensagem) return res.status(400).json({ erro: "Tipo e mensagem são obrigatórios." });
    const id = crypto.randomUUID();
    await query(
      "INSERT INTO ouvidoria (id, tipo, nome, contato, mensagem) VALUES ($1, $2, $3, $4, $5)",
      [id, tipo, nome || "Anônimo", contato || "", mensagem]
    );
    emitirEvento("nova_ouvidoria", { id, tipo, nome });
    res.status(201).json({ sucesso: true, mensagem: "Manifestação recebida com sucesso pela ouvidoria do hospital." });
  } catch (e) {
    res.status(500).json({ erro: "Erro ao registrar manifestação." });
  }
});

// Envio de Trabalhe Conosco / Banco de Talentos
app.post("/api/trabalhe-conosco", async (req, res) => {
  try {
    const { nome, area, telefone, email, curriculoTexto } = req.body;
    if (!nome || !area || !telefone) return res.status(400).json({ erro: "Nome, área e telefone são obrigatórios." });
    const id = crypto.randomUUID();
    await query(
      "INSERT INTO trabalhe_conosco (id, nome, area, telefone, email, curriculo_texto) VALUES ($1, $2, $3, $4, $5, $6)",
      [id, nome, area, telefone, email || "", curriculoTexto || ""]
    );
    res.status(201).json({ sucesso: true, mensagem: "Candidatura registrada no banco de talentos do HMNO." });
  } catch (e) {
    res.status(500).json({ erro: "Erro ao registrar candidatura." });
  }
});

// =============================================================
// 2. AGENDAMENTOS (PÚBLICO & PACIENTE)
// =============================================================

// Criar Agendamento com Verificação de Bloqueios
app.post("/api/agendamentos", async (req, res) => {
  try {
    const a = req.body;
    const { rows: esps } = await query("SELECT * FROM especialidades WHERE id = $1", [a.especialidade]);
    const espNome = esps[0]?.nome || a.especialidadeNome || a.especialidade;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.data) || !a.hora || !a.nome || !a.telefone) {
      return res.status(400).json({ erro: "Dados incompletos para agendamento." });
    }

    // Verifica bloqueio de agenda
    const { rows: bloqueios } = await query(
      "SELECT motivo FROM bloqueios_agenda WHERE data = $1 AND (hora IS NULL OR hora = $2) AND (especialidade_id IS NULL OR especialidade_id = $3)",
      [a.data, a.hora, a.especialidade]
    );
    if (bloqueios.length > 0) {
      return res.status(409).json({ erro: `Atendimento indisponível nesta data: ${bloqueios[0].motivo}` });
    }

    const id = a.id || crypto.randomUUID();
    const protocolo = a.protocolo || "HMNO-" + Date.now().toString(36).toUpperCase().slice(-6);

    const { rows } = await query(
      `INSERT INTO agendamentos 
        (id, protocolo, especialidade, especialidade_nome, medico_id, medico_nome, data, hora, nome, nascimento, telefone, convenio, obs, origem, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [
        id, protocolo, a.especialidade, espNome, a.medicoId || null, a.medicoNome || null,
        a.data, a.hora, a.nome.trim().slice(0, 120), a.nascimento || null,
        a.telefone.trim().slice(0, 30), a.convenio || "Particular", (a.obs || "").trim().slice(0, 500),
        a.origem || "site", "solicitado"
      ]
    );

    const novo = paraJson(rows[0]);
    emitirEvento("novo_agendamento", novo);
    registrarLog(novo.id, "CRIACAO", a.origem || "site", { protocolo: novo.protocolo, paciente: novo.nome });
    res.status(201).json(novo);
  } catch (e) {
    if (e.code === "23505" || (e.message && e.message.includes("UNIQUE"))) {
      return res.status(409).json({ erro: "Este horário já está reservado para outro paciente." });
    }
    res.status(500).json({ erro: e.message });
  }
});

// Horários Ocupados
app.get("/api/ocupados", async (req, res) => {
  try {
    const { especialidade, data } = req.query;
    if (!especialidade || !data) return res.status(400).json({ erro: "Especialidade e data são obrigatórios." });

    const { rows: ocupAg } = await query(
      "SELECT hora FROM agendamentos WHERE especialidade = $1 AND data = $2 AND status NOT IN ('cancelado', 'faltou')",
      [especialidade, data]
    );
    const { rows: ocupBloq } = await query(
      "SELECT hora FROM bloqueios_agenda WHERE data = $1 AND (especialidade_id IS NULL OR especialidade_id = $2)",
      [data, especialidade]
    );

    const horasOcupadas = new Set(ocupAg.map(r => r.hora));
    for (const b of ocupBloq) {
      if (b.hora) horasOcupadas.add(b.hora);
      else {
        // Bloqueia dia todo retornando todos os horários padrão
        return res.json(C_BASE.agenda.horarios);
      }
    }
    res.json(Array.from(horasOcupadas));
  } catch (e) {
    res.status(500).json({ erro: "Erro ao consultar horários." });
  }
});

// Consultar Agendamento pelo Paciente
app.get("/api/paciente/consultar", async (req, res) => {
  try {
    const { telefone, protocolo } = req.query;
    if (!telefone && !protocolo) return res.status(400).json({ erro: "Informe telefone ou protocolo." });

    let sql = "SELECT * FROM agendamentos WHERE ";
    const params = [];
    if (protocolo) {
      sql += "protocolo = $1";
      params.push(protocolo.trim().toUpperCase());
    } else {
      const telLimpo = telefone.replace(/\D/g, "");
      sql += "REPLACE(REPLACE(REPLACE(REPLACE(telefone, ' ', ''), '-', ''), '(', ''), ')', '') LIKE $1";
      params.push(`%${telLimpo.slice(-8)}%`);
    }
    sql += " ORDER BY data DESC, hora DESC LIMIT 10";
    const { rows } = await query(sql, params);
    res.json(rows.map(paraJson));
  } catch (e) {
    res.status(500).json({ erro: "Erro ao consultar paciente." });
  }
});

// Cancelar pelo Paciente
app.post("/api/paciente/cancelar", async (req, res) => {
  try {
    const { id, protocolo, motivo } = req.body;
    const { rows } = await query(
      id ? "SELECT * FROM agendamentos WHERE id = $1" : "SELECT * FROM agendamentos WHERE protocolo = $1",
      [id || protocolo]
    );
    if (!rows[0]) return res.status(404).json({ erro: "Agendamento não encontrado." });

    const a = rows[0];
    const { rows: atualizados } = await query(
      "UPDATE agendamentos SET status = 'cancelado', motivo_cancelamento = $1, atualizado_em = now() WHERE id = $2 RETURNING *",
      [motivo ? `Cancelado pelo paciente: ${motivo}` : "Cancelado pelo paciente via app", a.id]
    );

    const ag = paraJson(atualizados[0]);
    emitirEvento("atualizacao_agendamento", ag);
    registrarLog(ag.id, "CANCELAMENTO_PACIENTE", "paciente", { motivo });
    res.json({ sucesso: true, agendamento: ag });
  } catch (e) {
    res.status(500).json({ erro: "Erro ao cancelar." });
  }
});

// =============================================================
// 3. PAINEL DA RECEPÇÃO & GESTÃO CLÍNICA
// =============================================================

// Autenticação / Login
app.post("/api/auth/login", async (req, res) => {
  const { senha, usuario } = req.body;
  if (senha === ADMIN_SENHA || (usuario === "admin" && senha === ADMIN_SENHA)) {
    return res.json({ sucesso: true, token: ADMIN_SENHA, papel: "admin", nome: "Administrador Geral" });
  }
  if (senha === PAINEL_SENHA || senha === PAINEL_TOKEN || (usuario === "recepcao" && senha === PAINEL_SENHA)) {
    return res.json({ sucesso: true, token: PAINEL_TOKEN, papel: "recepcao", nome: "Recepção HMNO" });
  }
  // Verifica se é médico cadastrado
  const { rows } = await query("SELECT * FROM usuarios WHERE usuario = $1 AND senha = $2 AND ativo = 1", [usuario, senha]);
  if (rows[0]) {
    return res.json({ sucesso: true, token: PAINEL_TOKEN, papel: rows[0].papel, nome: rows[0].nome, id: rows[0].id });
  }
  return res.status(401).json({ erro: "Usuário ou senha inválidos." });
});

// Listagem de Agendamentos no Painel
app.get("/api/painel/agendamentos", authRecepcao, async (req, res) => {
  try {
    const { dataInicio, dataFim, status, especialidade, busca } = req.query;
    let sql = "SELECT * FROM agendamentos WHERE 1=1";
    const params = [];
    let p = 1;

    if (dataInicio) { sql += ` AND data >= $${p++}`; params.push(dataInicio); }
    else { sql += ` AND data >= current_date - 60`; }

    if (dataFim) { sql += ` AND data <= $${p++}`; params.push(dataFim); }
    if (status) { sql += ` AND status = $${p++}`; params.push(status); }
    if (especialidade) { sql += ` AND especialidade = $${p++}`; params.push(especialidade); }
    if (busca) {
      sql += ` AND (LOWER(nome) LIKE $${p} OR LOWER(protocolo) LIKE $${p} OR telefone LIKE $${p})`;
      params.push(`%${busca.toLowerCase()}%`);
      p++;
    }

    sql += " ORDER BY data ASC, hora ASC";
    const { rows } = await query(sql, params);
    res.json(rows.map(paraJson));
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Atualização de Status
app.patch("/api/agendamentos/:id", authRecepcao, async (req, res) => {
  try {
    const { status, motivo } = req.body;
    const { rows } = await query(
      "UPDATE agendamentos SET status = $1, motivo_cancelamento = COALESCE($2, motivo_cancelamento), atualizado_em = now() WHERE id = $3 RETURNING *",
      [status, motivo || null, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ erro: "Agendamento não encontrado." });

    const a = paraJson(rows[0]);
    emitirEvento("atualizacao_agendamento", a);
    registrarLog(a.id, "MUDANCA_STATUS", req.usuario?.papel || "recepcao", { status, motivo });
    res.json(a);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Reagendamento
app.post("/api/agendamentos/:id/reagendar", authRecepcao, async (req, res) => {
  try {
    const { novaData, novaHora } = req.body;
    const { rows: existente } = await query("SELECT * FROM agendamentos WHERE id = $1", [req.params.id]);
    if (!existente[0]) return res.status(404).json({ erro: "Agendamento não encontrado." });

    const ag = existente[0];
    const { rows: conflito } = await query(
      "SELECT id FROM agendamentos WHERE especialidade = $1 AND data = $2 AND hora = $3 AND id <> $4 AND status NOT IN ('cancelado', 'faltou')",
      [ag.especialidade, novaData, novaHora, ag.id]
    );
    if (conflito.length > 0) return res.status(409).json({ erro: "O novo horário já está ocupado." });

    const { rows: atualizado } = await query(
      "UPDATE agendamentos SET data = $1, hora = $2, status = 'confirmado', atualizado_em = now() WHERE id = $3 RETURNING *",
      [novaData, novaHora, ag.id]
    );

    const a = paraJson(atualizado[0]);
    emitirEvento("atualizacao_agendamento", a);
    registrarLog(a.id, "REAGENDAMENTO", req.usuario?.papel || "recepcao", { de: `${ag.data} ${ag.hora}`, para: `${novaData} ${novaHora}` });
    res.json(a);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Métricas Gerenciais
app.get("/api/painel/metricas", authRecepcao, async (_req, res) => {
  try {
    const { rows: total } = await query("SELECT count(*) as total FROM agendamentos");
    const { rows: status } = await query("SELECT status, count(*) as qtd FROM agendamentos GROUP BY status");
    const { rows: hoje } = await query("SELECT count(*) as hoje FROM agendamentos WHERE data = current_date AND status NOT IN ('cancelado', 'faltou')");
    const { rows: pendentes } = await query("SELECT count(*) as pendentes FROM agendamentos WHERE status = 'solicitado'");
    const { rows: esp } = await query("SELECT especialidade_nome, count(*) as qtd FROM agendamentos GROUP BY especialidade_nome ORDER BY qtd DESC LIMIT 5");

    const porStatus = {};
    for (const r of status) porStatus[r.status] = parseInt(r.qtd, 10);

    res.json({
      totalGeral: parseInt(total[0]?.total || 0, 10),
      agendadosHoje: parseInt(hoje[0]?.hoje || 0, 10),
      pendentesConfirmacao: parseInt(pendentes[0]?.pendentes || 0, 10),
      porStatus,
      topEspecialidades: esp
    });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// =============================================================
// 4. PAINEL DE TV DA SALA DE ESPERA & CHAMADA DE PACIENTES
// =============================================================

// Chamar Paciente na TV (Recepcionista ou Médico)
app.post("/api/painel/chamar-paciente", authRecepcao, async (req, res) => {
  try {
    const { agendamentoId, pacienteNome, consultorio, medicoNome } = req.body;
    if (!pacienteNome || !consultorio) return res.status(400).json({ erro: "Nome e consultório são obrigatórios." });

    const { rows } = await query(
      "INSERT INTO chamadas_tv (agendamento_id, paciente_nome, consultorio, medico_nome) VALUES ($1, $2, $3, $4) RETURNING *",
      [agendamentoId || null, pacienteNome, consultorio, medicoNome || ""]
    );

    if (agendamentoId) {
      await query("UPDATE agendamentos SET status = 'em_atendimento', atualizado_em = now() WHERE id = $1", [agendamentoId]);
    }

    const chamada = rows[0];
    emitirEvento("chamada_tv", chamada);
    registrarLog(agendamentoId, "CHAMADA_TV", req.usuario?.papel || "recepcao", { consultorio, medicoNome });
    res.status(201).json(chamada);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Obter Histórico Atual de Chamadas para a TV
app.get("/api/tv/chamadas", async (_req, res) => {
  try {
    const { rows: ultimas } = await query("SELECT * FROM chamadas_tv ORDER BY chamado_em DESC LIMIT 6");
    const { rows: fila } = await query(
      "SELECT id, nome, hora, especialidade_nome FROM agendamentos WHERE data = current_date AND status = 'aguardando' ORDER BY hora ASC LIMIT 8"
    );
    res.json({
      atual: ultimas[0] || null,
      historico: ultimas.slice(1),
      filaEspera: fila
    });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// =============================================================
// 5. PAINEL DO CONSULTÓRIO MÉDICO
// =============================================================

// Agenda do Médico Logado
app.get("/api/medico/agenda", authRecepcao, async (req, res) => {
  try {
    const { data = hojeISO(), medicoNome } = req.query;
    let sql = "SELECT * FROM agendamentos WHERE data = $1";
    const params = [data];
    if (medicoNome) {
      sql += " AND medico_nome LIKE $2";
      params.push(`%${medicoNome}%`);
    }
    sql += " ORDER BY hora ASC";
    const { rows } = await query(sql, params);
    res.json(rows.map(paraJson));
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Registro de Evolução Médica / Finalização
app.post("/api/medico/evoluir/:id", authRecepcao, async (req, res) => {
  try {
    const { evolucao, finalizar } = req.body;
    const novoStatus = finalizar ? "realizado" : "em_atendimento";
    const { rows } = await query(
      "UPDATE agendamentos SET evolucao_medica = $1, status = $2, atualizado_em = now() WHERE id = $3 RETURNING *",
      [evolucao || "", novoStatus, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ erro: "Agendamento não encontrado." });

    const a = paraJson(rows[0]);
    emitirEvento("atualizacao_agendamento", a);
    registrarLog(a.id, "EVOLUCAO_MEDICA", "medico", { finalizado: !!finalizar });
    res.json(a);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});


// =============================================================
// 5.1 DOCUMENTOS CLÍNICOS (RECEITAS DIGITAIS & ATESTADOS)
// =============================================================

// Emitir Receita Médica ou Atestado com Código de Autenticidade
app.post("/api/medico/documentos", authRecepcao, async (req, res) => {
  try {
    const {
      agendamentoId,
      pacienteNome,
      pacienteDocumento,
      medicoId,
      medicoNome,
      crm,
      tipo = "receita",
      conteudo,
      diasAfastamento,
      cid10
    } = req.body;

    if (!pacienteNome || !conteudo || !crm) {
      return res.status(400).json({ erro: "Nome do paciente, CRM e conteúdo do documento são obrigatórios." });
    }

    const id = "doc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
    const hash = Math.random().toString(36).substring(2, 6).toUpperCase();
    const ano = new Date().getFullYear();
    const codigoValidacao = 'HMNO-' + ano + '-' + hash;

    const { rows } = await query(
      `INSERT INTO documentos_clinicos 
      (id, codigo_validacao, tipo, agendamento_id, paciente_nome, paciente_documento, medico_id, medico_nome, crm, conteudo, dias_afastamento, cid10)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [id, codigoValidacao, tipo, agendamentoId || null, pacienteNome, pacienteDocumento || "", medicoId || "med-1", medicoNome || "Dr. Médico HMNO", crm, conteudo, diasAfastamento ? parseInt(diasAfastamento, 10) : null, cid10 || null]
    );

    const doc = rows[0];
    registrarLog(agendamentoId, "EMISSAO_DOCUMENTO", "medico", { tipo, codigoValidacao });
    res.status(201).json({
      ...doc,
      urlValidacao: '/api/verificar-documento/' + codigoValidacao
    });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Listar Documentos de um Agendamento
app.get("/api/medico/documentos/:agendamento_id", authRecepcao, async (req, res) => {
  try {
    const { rows } = await query(
      "SELECT * FROM documentos_clinicos WHERE agendamento_id = $1 ORDER BY emitido_em DESC",
      [req.params.agendamento_id]
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Validação Pública de Autenticidade de Documentos (Receitas e Atestados)
app.get("/api/verificar-documento/:codigo", async (req, res) => {
  try {
    const codigo = req.params.codigo.trim().toUpperCase();
    const { rows } = await query(
      "SELECT id, codigo_validacao, tipo, paciente_nome, medico_nome, crm, emitido_em, dias_afastamento, cid10, conteudo FROM documentos_clinicos WHERE codigo_validacao = $1",
      [codigo]
    );
    if (!rows[0]) {
      return res.status(404).json({
        valido: false,
        autentico: false,
        mensagem: "Documento não encontrado ou código de validação inválido."
      });
    }
    res.json({
      valido: true,
      autentico: true,
      hospital: "Hospital e Maternidade Nova Olímpia (HMNO)",
      cnes: "2392471",
      municipio: "Nova Olímpia - MT",
      documento: rows[0]
    });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// =============================================================
// 5.2 GESTÃO DE LEITOS HOSPITALARES (MATERNIDADE, BERÇÁRIO, CLÍNICA)
// =============================================================

// Listar Leitos e Ocupação
app.get("/api/leitos", async (_req, res) => {
  try {
    const { rows: leitos } = await query("SELECT * FROM leitos_hospitalares ORDER BY ala, numero");
    const totais = {
      total: leitos.length,
      disponiveis: leitos.filter(l => l.status === "disponivel").length,
      ocupados: leitos.filter(l => l.status === "ocupado").length,
      higienizacao: leitos.filter(l => l.status === "higienizacao").length,
      manutencao: leitos.filter(l => l.status === "manutencao").length,
      taxaOcupacao: leitos.length ? Math.round((leitos.filter(l => l.status === "ocupado").length / leitos.length) * 100) : 0
    };
    res.json({ totais, leitos });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Atualizar Status do Leito (Internação, Desocupação, Limpeza)
app.patch("/api/leitos/:id", authRecepcao, async (req, res) => {
  try {
    const { status, pacienteNome, pacienteProtocolo } = req.body;
    const { rows: atual } = await query("SELECT * FROM leitos_hospitalares WHERE id = $1", [req.params.id]);
    if (!atual[0]) return res.status(404).json({ erro: "Leito não encontrado." });

    const novoStatus = status || atual[0].status;
    const isDisponivel = novoStatus === "disponivel" || novoStatus === "disponível";
    const ocupadoDesde = novoStatus === "ocupado" ? (atual[0].ocupado_desde || new Date().toISOString()) : (isDisponivel ? null : atual[0].ocupado_desde);
    const pNome = novoStatus === "ocupado" ? (pacienteNome || atual[0].paciente_nome) : (isDisponivel ? null : atual[0].paciente_nome);
    const pProt = novoStatus === "ocupado" ? (pacienteProtocolo || atual[0].paciente_protocolo) : (isDisponivel ? null : atual[0].paciente_protocolo);

    const { rows } = await query(
      "UPDATE leitos_hospitalares SET status = $1, paciente_nome = $2, paciente_protocolo = $3, ocupado_desde = $4, atualizado_em = now() WHERE id = $5 RETURNING *",
      [novoStatus, pNome, pProt, ocupadoDesde, req.params.id]
    );

    const leitoAtualizado = rows[0];
    emitirEvento("leito_atualizado", leitoAtualizado);
    registrarLog(pProt || "LEITO", "ATUALIZACAO_LEITO", req.usuario?.papel || "recepcao", { leito: leitoAtualizado.numero, status: novoStatus });
    res.json(leitoAtualizado);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// =============================================================
// 5.3 CLASSIFICAÇÃO DE RISCO MANCHESTER & EXPORTAÇÃO CSV
// =============================================================

// Definir Classificação de Risco Manchester (Triagem Recepção/Enfermagem)
app.patch("/api/agendamentos/:id/risco", authRecepcao, async (req, res) => {
  try {
    const risco = req.body.risco || req.body.riscoManchester;
    const riscosValidos = ["vermelho", "laranja", "amarelo", "verde", "azul"];
    if (!riscosValidos.includes(risco)) {
      return res.status(400).json({ erro: "Classificação de risco inválida. Use: vermelho, laranja, amarelo, verde ou azul." });
    }

    const { rows } = await query(
      "UPDATE agendamentos SET risco_manchester = $1, atualizado_em = now() WHERE id = $2 RETURNING *",
      [risco, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ erro: "Agendamento não encontrado." });

    const a = paraJson(rows[0]);
    emitirEvento("atualizacao_agendamento", a);
    registrarLog(a.id, "TRIAGEM_MANCHESTER", req.usuario?.papel || "recepcao", { risco });
    res.json(a);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Exportar Relatório Diário de Atendimentos em Formato CSV
app.get("/api/painel/exportar-csv", authRecepcao, async (req, res) => {
  try {
    const { data = hojeISO() } = req.query;
    const { rows } = await query(
      "SELECT protocolo, data, hora, nome, telefone, especialidade_nome, medico_nome, status, risco_manchester, convenio FROM agendamentos WHERE data = $1 ORDER BY hora ASC",
      [data]
    );

    let csv = "\uFEFFProtocolo;Data;Hora;Paciente;Telefone;Especialidade;Médico;Status;Risco;Convênio\n";
    for (const r of rows) {
      csv += `"${r.protocolo}";"${r.data}";"${r.hora}";"${(r.nome || '').replace(/"/g, '""')}";"${r.telefone || ''}";"${r.especialidade_nome || ''}";"${r.medico_nome || 'A definir'}";"${r.status || ''}";"${r.risco_manchester || 'verde'}";"${r.convenio || ''}"\n`;
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="atendimentos-hmno-${data}.csv"`);
    res.send(csv);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// =============================================================
// 6. ADMINISTRAÇÃO TOTAL DO SISTEMA & CMS (ACESSO ADMIN)
// =============================================================

// Salvar Configurações do Hospital (CMS)
app.put("/api/admin/config", authAdmin, async (req, res) => {
  try {
    const dados = req.body;
    await query(
      `INSERT INTO configuracoes_site (chave, valor, atualizado_em) 
       VALUES ('dados_hospital', $1, now()) 
       ON CONFLICT (chave) DO UPDATE SET valor = $1, atualizado_em = now()`,
      [JSON.stringify(dados)]
    );
    registrarLog(null, "UPDATE_CMS_HOSPITAL", "admin", "Configurações institucionais atualizadas");
    res.json({ sucesso: true, dados });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// CRUD Especialidades
app.get("/api/admin/especialidades", authAdmin, async (_req, res) => {
  const { rows } = await query("SELECT * FROM especialidades ORDER BY ordem, nome");
  res.json(rows);
});
app.post("/api/admin/especialidades", authAdmin, async (req, res) => {
  try {
    const { id, tipo, nome, icone, descResumida, preparo, duracaoMinutos, ativo, ordem } = req.body;
    const { rows } = await query(
      `INSERT INTO especialidades (id, tipo, nome, icone, desc_resumida, preparo, duracao_minutos, ativo, ordem)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [id || crypto.randomUUID().slice(0, 8), tipo || "consulta", nome, icone || "🩺", descResumida || "", preparo || "", duracaoMinutos || 30, ativo !== false ? 1 : 0, ordem || 0]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
app.put("/api/admin/especialidades/:id", authAdmin, async (req, res) => {
  try {
    const { tipo, nome, icone, descResumida, preparo, duracaoMinutos, ativo, ordem } = req.body;
    const { rows } = await query(
      `UPDATE especialidades SET tipo = $1, nome = $2, icone = $3, desc_resumida = $4, preparo = $5, duracao_minutos = $6, ativo = $7, ordem = $8 WHERE id = $9 RETURNING *`,
      [tipo, nome, icone, descResumida, preparo, duracaoMinutos, ativo ? 1 : 0, ordem, req.params.id]
    );
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
app.delete("/api/admin/especialidades/:id", authAdmin, async (req, res) => {
  await query("DELETE FROM especialidades WHERE id = $1", [req.params.id]);
  res.json({ sucesso: true });
});

// CRUD Corpo Clínico
app.get("/api/admin/corpo-clinico", authAdmin, async (_req, res) => {
  const { rows } = await query("SELECT * FROM corpo_clinico ORDER BY nome");
  res.json(rows);
});
app.post("/api/admin/corpo-clinico", authAdmin, async (req, res) => {
  try {
    const { nome, crm, area, diasAtendimento, horariosAtendimento, bio, mostrarNoSite } = req.body;
    const id = crypto.randomUUID();
    const { rows } = await query(
      `INSERT INTO corpo_clinico (id, nome, crm, area, dias_atendimento, horarios_atendimento, bio, mostrar_no_site, ativo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1) RETURNING *`,
      [id, nome, crm, area, diasAtendimento || "", horariosAtendimento || "", bio || "", mostrarNoSite ? 1 : 0]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
app.put("/api/admin/corpo-clinico/:id", authAdmin, async (req, res) => {
  try {
    const { nome, crm, area, diasAtendimento, horariosAtendimento, bio, mostrarNoSite, ativo } = req.body;
    const { rows } = await query(
      `UPDATE corpo_clinico SET nome = $1, crm = $2, area = $3, dias_atendimento = $4, horarios_atendimento = $5, bio = $6, mostrar_no_site = $7, ativo = $8 WHERE id = $9 RETURNING *`,
      [nome, crm, area, diasAtendimento, horariosAtendimento, bio, mostrarNoSite ? 1 : 0, ativo ? 1 : 0, req.params.id]
    );
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
app.delete("/api/admin/corpo-clinico/:id", authAdmin, async (req, res) => {
  await query("DELETE FROM corpo_clinico WHERE id = $1", [req.params.id]);
  res.json({ sucesso: true });
});

// CRUD Convênios
app.get("/api/admin/convenios", authAdmin, async (_req, res) => {
  const { rows } = await query("SELECT * FROM convenios ORDER BY ordem, nome");
  res.json(rows);
});
app.post("/api/admin/convenios", authAdmin, async (req, res) => {
  try {
    const { nome, tipo, regras, ativo, ordem } = req.body;
    const id = crypto.randomUUID();
    const { rows } = await query(
      "INSERT INTO convenios (id, nome, tipo, regras, ativo, ordem) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
      [id, nome, tipo || "plano", regras || "", ativo !== false ? 1 : 0, ordem || 0]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
app.delete("/api/admin/convenios/:id", authAdmin, async (req, res) => {
  await query("DELETE FROM convenios WHERE id = $1", [req.params.id]);
  res.json({ sucesso: true });
});

// CRUD Comunicados & Notícias
app.get("/api/admin/comunicados", authAdmin, async (_req, res) => {
  const { rows } = await query("SELECT * FROM comunicados ORDER BY criado_em DESC");
  res.json(rows);
});
app.post("/api/admin/comunicados", authAdmin, async (req, res) => {
  try {
    const { titulo, conteudo, categoria, destaque, ativo } = req.body;
    const id = crypto.randomUUID();
    const { rows } = await query(
      "INSERT INTO comunicados (id, titulo, conteudo, categoria, destaque, ativo) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
      [id, titulo, conteudo, categoria || "Geral", destaque ? 1 : 0, ativo !== false ? 1 : 0]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
app.delete("/api/admin/comunicados/:id", authAdmin, async (req, res) => {
  await query("DELETE FROM comunicados WHERE id = $1", [req.params.id]);
  res.json({ sucesso: true });
});

// Ouvidoria no Admin
app.get("/api/admin/ouvidoria", authAdmin, async (_req, res) => {
  const { rows } = await query("SELECT * FROM ouvidoria ORDER BY criado_em DESC");
  res.json(rows);
});
app.patch("/api/admin/ouvidoria/:id", authAdmin, async (req, res) => {
  const { status, resposta } = req.body;
  const { rows } = await query("UPDATE ouvidoria SET status = $1, resposta = $2 WHERE id = $3 RETURNING *", [status, resposta || "", req.params.id]);
  res.json(rows[0]);
});

// Trabalhe Conosco no Admin
app.get("/api/admin/trabalhe-conosco", authAdmin, async (_req, res) => {
  const { rows } = await query("SELECT * FROM trabalhe_conosco ORDER BY criado_em DESC");
  res.json(rows);
});

// Bloqueios de Agenda
app.get("/api/admin/bloqueios", authAdmin, async (_req, res) => {
  const { rows } = await query("SELECT * FROM bloqueios_agenda ORDER BY data DESC");
  res.json(rows);
});
app.post("/api/admin/bloqueios", authAdmin, async (req, res) => {
  try {
    const { data, hora, especialidadeId, motivo } = req.body;
    const id = crypto.randomUUID();
    const { rows } = await query(
      "INSERT INTO bloqueios_agenda (id, data, hora, especialidade_id, motivo) VALUES ($1, $2, $3, $4, $5) RETURNING *",
      [id, data, hora || null, especialidadeId || null, motivo]
    );
    res.status(201).json(rows[0]);
  } catch (e) { res.status(500).json({ erro: e.message }); }
});
app.delete("/api/admin/bloqueios/:id", authAdmin, async (req, res) => {
  await query("DELETE FROM bloqueios_agenda WHERE id = $1", [req.params.id]);
  res.json({ sucesso: true });
});

// Auditoria
app.get("/api/admin/auditoria", authAdmin, async (_req, res) => {
  const { rows } = await query("SELECT * FROM logs_auditoria ORDER BY data_hora DESC LIMIT 100");
  res.json(rows);
});

// Prontuário / Histórico do Paciente
app.get("/api/admin/paciente-historico", authRecepcao, async (req, res) => {
  try {
    const { telefone, nome } = req.query;
    if (!telefone && !nome) return res.status(400).json({ erro: "Informe telefone ou nome." });
    let sql = "SELECT * FROM agendamentos WHERE ";
    const params = [];
    if (telefone) {
      const tel = telefone.replace(/\D/g, "");
      sql += "REPLACE(REPLACE(REPLACE(REPLACE(telefone, ' ', ''), '-', ''), '(', ''), ')', '') LIKE $1";
      params.push(`%${tel.slice(-8)}%`);
    } else {
      sql += "LOWER(nome) LIKE $1";
      params.push(`%${nome.toLowerCase()}%`);
    }
    sql += " ORDER BY data DESC, hora DESC";
    const { rows } = await query(sql, params);
    res.json(rows.map(paraJson));
  } catch (e) { res.status(500).json({ erro: e.message }); }
});

// SSE Endpoint (Transmite novos agendamentos e chamadas de TV)
app.get("/api/eventos", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  clientesSse.add(res);
  res.write(`event: conectado\ndata: ${JSON.stringify({ status: "conectado", horario: new Date() })}\n\n`);

  req.on("close", () => {
    clientesSse.delete(res);
  });
});

// Healthz
app.get("/healthz", async (_req, res) => {
  try {
    const dbStatus = getDatabaseStatus();
    const { rows } = await query("SELECT count(*) as total FROM agendamentos");
    res.json({
      status: "ok",
      versao: "2.5.0-prd",
      ambiente: NODE_ENV,
      uptimeSegundos: Math.floor(process.uptime()),
      bancoDeDados: {
        ...dbStatus,
        totalAgendamentos: parseInt(rows[0]?.total || 0, 10)
      },
      sseClientesConectados: clientesSse.size
    });
  } catch (e) {
    res.status(500).json({ status: "erro", detalhe: e.message });
  }
});

// Static files & SPA routes
if (SERVIR_SITE === "1") {
  app.use(express.static(path.join(__dirname, "../site")));
  app.get("/app", (_req, res) => res.sendFile(path.join(__dirname, "../site/app.html")));
  app.get("/painel", (_req, res) => res.sendFile(path.join(__dirname, "../site/painel.html")));
  app.get("/admin", (_req, res) => res.sendFile(path.join(__dirname, "../site/admin.html")));
  app.get("/tv", (_req, res) => res.sendFile(path.join(__dirname, "../site/tv.html")));
  app.get("/medico", (_req, res) => res.sendFile(path.join(__dirname, "../site/medico.html")));
}

function hojeISO() {
  return new Date().toISOString().slice(0, 10);
}

app.listen(PORT, () => {
  console.log(`🏥 HMNO Hospital & CMS rodando com sucesso na porta ${PORT} [Ambiente: ${NODE_ENV}]`);
});
