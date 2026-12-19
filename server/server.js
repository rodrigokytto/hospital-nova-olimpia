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
import { initDatabase, query, getDatabaseStatus, registrarEventoCft, dispararNotificacaoCft } from "./db.js";
import { validarSegurancaPrescricao, identificarMedicamentos } from "./clinica.js";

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
  if (!usuario || !senha) {
    return res.status(401).json({ erro: "Usuário ou senha inválidos." });
  }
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
// 5.0 COMISSÃO DE FARMÁCIA E TERAPÊUTICA (CFT) — PAINEL DE AUDITORIA
// =============================================================

// Listar eventos de auditoria clínica com filtros
app.get("/api/cft/eventos", authRecepcao, async (req, res) => {
  try {
    const { status, parecer, tipoRisco, origem, busca, limite = 100 } = req.query;
    let sql = "SELECT * FROM cft_auditoria_eventos WHERE 1=1";
    const params = [];
    let pIdx = 1;

    if (status) {
      sql += ` AND status_evento = $${pIdx++}`;
      params.push(status);
    }
    if (parecer) {
      sql += ` AND parecer_cft = $${pIdx++}`;
      params.push(parecer);
    }
    if (tipoRisco) {
      sql += ` AND tipo_risco = $${pIdx++}`;
      params.push(tipoRisco);
    }
    if (origem) {
      sql += ` AND origem = $${pIdx++}`;
      params.push(origem);
    }
    if (busca) {
      const term = `%${busca.toLowerCase()}%`;
      sql += ` AND (LOWER(paciente_nome) LIKE $${pIdx} OR LOWER(profissional_nome) LIKE $${pIdx + 1} OR LOWER(COALESCE(medicamento_nome, '')) LIKE $${pIdx + 2} OR LOWER(COALESCE(conteudo_prescricao, '')) LIKE $${pIdx + 3})`;
      params.push(term, term, term, term);
      pIdx += 4;
    }

    sql += ` ORDER BY criado_em DESC LIMIT $${pIdx}`;
    params.push(parseInt(limite, 10));

    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Métricas e KPIs executivos da CFT
app.get("/api/cft/metricas", authRecepcao, async (req, res) => {
  try {
    const { rows: todos } = await query("SELECT * FROM cft_auditoria_eventos ORDER BY criado_em DESC");

    const totalEventos = todos.length;
    const totalBloqueados = todos.filter(e => e.status_evento === "BLOQUEADO").length;
    const totalLiberadosJustificados = todos.filter(e => e.status_evento === "LIBERADO_COM_JUSTIFICATIVA").length;
    const totalPendentes = todos.filter(e => e.parecer_cft === "PENDENTE" || !e.parecer_cft).length;
    const totalHomologados = todos.filter(e => e.parecer_cft === "HOMOLOGADO_CFT").length;
    const totalRessalvas = todos.filter(e => e.parecer_cft === "RESSALVA_EDUCATIVA").length;
    const totalRejeitados = todos.filter(e => e.parecer_cft === "REJEITADO_CFT").length;

    const taxaBloqueioEfetivo = totalEventos > 0 ? Math.round((totalBloqueados / totalEventos) * 100) : 0;

    const porTipoRisco = {
      ALERGIA: todos.filter(e => e.tipo_risco === "ALERGIA").length,
      INTERACAO: todos.filter(e => e.tipo_risco === "INTERACAO").length,
      MISTO: todos.filter(e => e.tipo_risco === "MISTO").length
    };

    const porOrigem = {
      PRESCRICAO_MEDICA: todos.filter(e => e.origem === "PRESCRICAO_MEDICA").length,
      DISPENSACAO_FARMACIA: todos.filter(e => e.origem === "DISPENSACAO_FARMACIA").length
    };

    const profCount = {};
    for (const e of todos) {
      const chave = `${e.profissional_nome} (${e.profissional_registro || e.profissional_tipo})`;
      profCount[chave] = (profCount[chave] || 0) + 1;
    }
    const rankingProfissionais = Object.entries(profCount)
      .map(([nome, total]) => ({ nome, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    res.json({
      totalEventos,
      totalBloqueados,
      totalLiberadosJustificados,
      totalPendentes,
      totalHomologados,
      totalRessalvas,
      totalRejeitados,
      taxaBloqueioEfetivo,
      porTipoRisco,
      porOrigem,
      rankingProfissionais,
      ultimosEventos: todos.slice(0, 10)
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Registrar parecer formal da CFT sobre um evento de segurança
app.patch("/api/cft/eventos/:id/parecer", authRecepcao, async (req, res) => {
  try {
    const { id } = req.params;
    const { parecerCft, parecerRelator, parecerObservacoes } = req.body;

    const opcoesValidas = ["PENDENTE", "HOMOLOGADO_CFT", "RESSALVA_EDUCATIVA", "REJEITADO_CFT"];
    if (!opcoesValidas.includes(parecerCft)) {
      return res.status(400).json({ erro: `Parecer inválido. Opções válidas: ${opcoesValidas.join(", ")}` });
    }

    const agora = new Date().toISOString().replace("T", " ").slice(0, 19);

    const { rows } = await query(
      `UPDATE cft_auditoria_eventos 
       SET parecer_cft = $1, parecer_relator = $2, parecer_observacoes = $3, parecer_data = $4
       WHERE id = $5 RETURNING *`,
      [parecerCft, parecerRelator || req.usuario?.nome || "Comissão CFT HMNO", parecerObservacoes || "", agora, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: "Evento de auditoria CFT não encontrado." });
    }

    registrarLog(id, "DELIBERACAO_CFT", "cft", { parecerCft, parecerRelator });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Exportar relatório de auditoria da CFT em formato CSV oficial
app.get("/api/cft/exportar-csv", authRecepcao, async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM cft_auditoria_eventos ORDER BY criado_em DESC");

    const cabecalho = [
      "ID Evento", "Data/Hora", "Origem", "Status do Evento", "Paciente", "Documento",
      "Leito", "Profissional", "Registro", "Fármaco", "Tipo de Risco", "Gravidade",
      "Justificativa Registrada", "Parecer CFT", "Relator CFT", "Data Parecer", "Observações CFT"
    ];

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return "";
      const str = String(val).replace(/"/g, '""').replace(/\r?\n/g, " ");
      return `"${str}"`;
    };

    let csv = "\uFEFF" + cabecalho.join(";") + "\n";
    for (const r of rows) {
      csv += [
        escapeCsv(r.id),
        escapeCsv(r.criado_em),
        escapeCsv(r.origem),
        escapeCsv(r.status_evento),
        escapeCsv(r.paciente_nome),
        escapeCsv(r.paciente_documento),
        escapeCsv(r.leito_id),
        escapeCsv(r.profissional_nome),
        escapeCsv(r.profissional_registro),
        escapeCsv(r.medicamento_nome || r.conteudo_prescricao),
        escapeCsv(r.tipo_risco),
        escapeCsv(r.gravidade),
        escapeCsv(r.justificativa_registrada),
        escapeCsv(r.parecer_cft),
        escapeCsv(r.parecer_relator),
        escapeCsv(r.parecer_data),
        escapeCsv(r.parecer_observacoes)
      ].join(";") + "\n";
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="HMNO_CFT_Auditoria_Prescricoes_2026.csv"');
    res.send(csv);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// =============================================================
// 5.0.1 NOTIFICAÇÕES AUTOMÁTICAS DA CFT (ALERTAS DE RISCO CRÍTICO)
// =============================================================

// Listar notificações da CFT com contagem de não lidas e filtros
app.get("/api/cft/notificacoes", authRecepcao, async (req, res) => {
  try {
    const { apenasNaoLidas, gravidade, limite = 50 } = req.query;
    let sql = "SELECT * FROM cft_notificacoes WHERE 1=1";
    const params = [];
    let pIdx = 1;

    if (apenasNaoLidas === "true" || apenasNaoLidas === "1") {
      sql += " AND lida = 0";
    }
    if (gravidade) {
      sql += " AND gravidade = $" + (pIdx++);
      params.push(gravidade);
    }
    sql += " ORDER BY criado_em DESC LIMIT " + parseInt(limite, 10);

    const { rows: notificacoes } = await query(sql, params);
    const { rows: countRows } = await query("SELECT COUNT(*) as total, SUM(CASE WHEN lida = 0 THEN 1 ELSE 0 END) as naolidas FROM cft_notificacoes");

    res.json({
      total: parseInt(countRows[0]?.total || 0, 10),
      totalNaoLidas: parseInt(countRows[0]?.naolidas || 0, 10),
      notificacoes
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Marcar notificação individual como lida
app.patch("/api/cft/notificacoes/:id/lida", authRecepcao, async (req, res) => {
  try {
    const { id } = req.params;
    const agora = new Date().toISOString().replace("T", " ").slice(0, 19);
    const usuarioNome = req.usuario?.nome || "Membro CFT";

    const { rows } = await query(
      `UPDATE cft_notificacoes 
       SET lida = 1, lida_em = $1, lida_por = $2
       WHERE id = $3 RETURNING *`,
      [agora, usuarioNome, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ erro: "Notificação não encontrada." });
    }

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Marcar todas as notificações como lidas
app.post("/api/cft/notificacoes/marcar-todas-lidas", authRecepcao, async (req, res) => {
  try {
    const agora = new Date().toISOString().replace("T", " ").slice(0, 19);
    const usuarioNome = req.usuario?.nome || "Membro CFT";

    await query(
      `UPDATE cft_notificacoes 
       SET lida = 1, lida_em = $1, lida_por = $2
       WHERE lida = 0`,
      [agora, usuarioNome]
    );

    res.json({ sucesso: true, mensagem: "Todas as notificações foram marcadas como lidas." });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Consultar canais e preferências de notificação da CFT
app.get("/api/cft/notificacoes/config", authRecepcao, async (_req, res) => {
  try {
    const { rows } = await query("SELECT * FROM cft_config_notificacoes LIMIT 1");
    res.json(rows[0] || {
      email_comissao: "cft@hospitalnovaolimpia.com.br",
      whatsapp_plantao: "+55 (65) 99822-0400",
      alerta_sonoro: 1,
      notificar_bloqueios: 1,
      notificar_overrides: 1
    });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Atualizar canais e preferências de notificação da CFT
app.put("/api/cft/notificacoes/config", authRecepcao, async (req, res) => {
  try {
    const { email_comissao, whatsapp_plantao, webhook_url, alerta_sonoro, notificar_bloqueios, notificar_overrides } = req.body;
    const agora = new Date().toISOString().replace("T", " ").slice(0, 19);

    const { rows: existente } = await query("SELECT id FROM cft_config_notificacoes LIMIT 1");
    if (existente.length > 0) {
      const { rows } = await query(
        `UPDATE cft_config_notificacoes 
         SET email_comissao = COALESCE($1, email_comissao),
             whatsapp_plantao = COALESCE($2, whatsapp_plantao),
             webhook_url = $3,
             alerta_sonoro = COALESCE($4, alerta_sonoro),
             notificar_bloqueios = COALESCE($5, notificar_bloqueios),
             notificar_overrides = COALESCE($6, notificar_overrides),
             atualizado_em = $7
         WHERE id = $8 RETURNING *`,
        [
          email_comissao, whatsapp_plantao, webhook_url || null,
          alerta_sonoro !== undefined ? (alerta_sonoro ? 1 : 0) : null,
          notificar_bloqueios !== undefined ? (notificar_bloqueios ? 1 : 0) : null,
          notificar_overrides !== undefined ? (notificar_overrides ? 1 : 0) : null,
          agora, existente[0].id
        ]
      );
      res.json(rows[0]);
    } else {
      const { rows } = await query(
        `INSERT INTO cft_config_notificacoes (
          id, email_comissao, whatsapp_plantao, webhook_url, alerta_sonoro, notificar_bloqueios, notificar_overrides
        ) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [
          "cft-config-padrao",
          email_comissao || "cft@hospitalnovaolimpia.com.br",
          whatsapp_plantao || "+55 (65) 99822-0400",
          webhook_url || null,
          alerta_sonoro !== undefined ? (alerta_sonoro ? 1 : 0) : 1,
          notificar_bloqueios !== undefined ? (notificar_bloqueios ? 1 : 0) : 1,
          notificar_overrides !== undefined ? (notificar_overrides ? 1 : 0) : 1
        ]
      );
      res.json(rows[0]);
    }
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// Disparo de teste para validação de entrega de notificações da CFT
app.post("/api/cft/notificacoes/teste", authRecepcao, async (req, res) => {
  try {
    const notif = await dispararNotificacaoCft({
      tipo: "TESTE_COMUNICACAO_CFT",
      titulo: "🔔 TESTE DE SISTEMA: Canal de Notificação da CFT Homologado",
      mensagem: "Disparo de teste para validação de entrega multicanal (Painel, E-mail e WhatsApp de Plantão). Sistema de segurança operando em conformidade.",
      pacienteNome: "Paciente Teste / Simulação",
      profissionalTipo: "CFT",
      profissionalNome: req.usuario?.nome || "Membro da Comissão CFT",
      profissionalRegistro: "CFT-HMNO",
      medicamentoNome: "Simulação de Protocolo",
      gravidade: "ALTA",
      canais: ["PAINEL", "EMAIL", "WHATSAPP"]
    });

    if (notif) emitirEvento("cft_alerta_critico", notif);
    res.status(201).json({ sucesso: true, notificacao: notif });
  } catch (err) {
    res.status(500).json({ erro: err.message });
  }
});

// =============================================================
// 5.1 DOCUMENTOS CLÍNICOS (RECEITAS DIGITAIS & ATESTADOS)
// =============================================================

// Validação de Prescrição Clínica: Alergias e Interações Medicamentosas (DDI)
app.post("/api/clinica/validar-prescricao", authRecepcao, async (req, res) => {
  try {
    const { pacienteNome, pacienteDocumento, medicamentosIds, textoPrescricao, leitoId } = req.body;
    const resultado = await validarSegurancaPrescricao({
      pacienteNome: pacienteNome || "",
      pacienteDocumento: pacienteDocumento || "",
      medicamentosIds: medicamentosIds || [],
      textoPrescricao: textoPrescricao || "",
      leitoId: leitoId || null
    });
    res.json(resultado);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Listar Alergias de Pacientes
app.get("/api/pacientes/alergias", authRecepcao, async (req, res) => {
  try {
    const { paciente, documento } = req.query;
    let sql = "SELECT * FROM pacientes_alergias WHERE 1=1";
    const params = [];
    if (paciente) {
      params.push(`%${paciente.toLowerCase()}%`);
      sql += ` AND LOWER(paciente_nome) LIKE $${params.length}`;
    }
    if (documento) {
      params.push(documento);
      sql += ` AND paciente_documento = $${params.length}`;
    }
    sql += " ORDER BY criado_em DESC";
    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Cadastrar Nova Alergia do Paciente
app.post("/api/pacientes/alergias", authRecepcao, async (req, res) => {
  try {
    const {
      pacienteNome,
      pacienteDocumento,
      substancia,
      categoria = "Medicamento",
      gravidade = "Grave / Anafilaxia",
      reacao,
      registradoPor
    } = req.body;

    if (!pacienteNome || !substancia) {
      return res.status(400).json({ erro: "Nome do paciente e substância alérgena são obrigatórios." });
    }

    const id = "alerg-" + crypto.randomUUID().slice(0, 8);
    const resp = registradoPor || req.usuario?.nome || "Médico Responsável";

    await query(
      `INSERT INTO pacientes_alergias (
        id, paciente_nome, paciente_documento, substancia, categoria, gravidade, reacao, registrado_por
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, pacienteNome, pacienteDocumento || null, substancia, categoria, gravidade, reacao || null, resp]
    );

    registrarLog(id, "CADASTRO_ALERGIA_PACIENTE", "clinica", { paciente: pacienteNome, substancia, gravidade });
    res.status(201).json({ sucesso: true, id, pacienteNome, substancia, gravidade });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Remover Alergia do Paciente
app.delete("/api/pacientes/alergias/:id", authRecepcao, async (req, res) => {
  try {
    await query("DELETE FROM pacientes_alergias WHERE id = $1", [req.params.id]);
    res.json({ sucesso: true });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// Base de Conhecimento de Interações Medicamentosas (DDI)
app.get("/api/farmacia/interacoes", authRecepcao, async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM farmacia_interacoes WHERE ativo = 1 OR ativo = true ORDER BY gravidade ASC");
    res.json(rows);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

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
      cid10,
      medicamentosIds,
      justificativaMedica
    } = req.body;

    if (!pacienteNome || !conteudo || !crm) {
      return res.status(400).json({ erro: "Nome do paciente, CRM e conteúdo do documento são obrigatórios." });
    }

    let alertasSeguranca = null;
    let validacaoClinica = null;

    // Se for prescrição médica / receita, executa checagem obrigatória de alergias e DDI
    if (tipo === "receita") {
      validacaoClinica = await validarSegurancaPrescricao({
        pacienteNome,
        pacienteDocumento,
        textoPrescricao: conteudo,
        medicamentosIds: medicamentosIds || []
      });

      // Se houver contraindicação grave e não tiver justificativa médica fundamentada, bloqueia a emissão!
      if (validacaoClinica.temContraindicacaoGrave && !justificativaMedica) {
        const primeiroAlerta = validacaoClinica.alertas[0] || {};
        const tipoRisco = validacaoClinica.alertas.some(a => a.tipo === "ALERGIA") ? (validacaoClinica.alertas.some(a => a.tipo === "INTERACAO") ? "MISTO" : "ALERGIA") : "INTERACAO";
        const eventoId = await registrarEventoCft({
          origem: "PRESCRICAO_MEDICA",
          status_evento: "BLOQUEADO",
          paciente_nome: pacienteNome,
          paciente_documento: pacienteDocumento || "",
          profissional_tipo: "MEDICO",
          profissional_nome: medicoNome || "Dr. Médico HMNO",
          profissional_registro: crm,
          conteudo_prescricao: conteudo,
          tipo_risco: tipoRisco,
          gravidade: "CRITICA",
          alertas_json: JSON.stringify(validacaoClinica.alertas),
          justificativa_registrada: null
        });

        // Disparo Automático de Notificação de Risco Crítico para a CFT
        const medNome = validacaoClinica.medicamentosPrescritos?.[0]?.nome_comercial || conteudo.split("\n")[0];
        const notif = await dispararNotificacaoCft({
          eventoId,
          tipo: "BLOQUEIO_PRESCRICAO_CRITICA",
          titulo: `🚨 ALERTA CRÍTICO CFT: Prescrição Bloqueada (${pacienteNome})`,
          mensagem: `Prescrição emitida por ${medicoNome || 'Dr. Médico'} (${crm}) para ${pacienteNome} foi bloqueada pelo sistema. Motivo: ${primeiroAlerta.titulo || 'Contraindicação Grave'}. ${primeiroAlerta.mensagem || ''}`,
          pacienteNome,
          pacienteDocumento: pacienteDocumento || "",
          profissionalTipo: "MEDICO",
          profissionalNome: medicoNome || "Dr. Médico HMNO",
          profissionalRegistro: crm,
          medicamentoNome: medNome,
          gravidade: "CRITICA",
          canais: ["PAINEL", "EMAIL", "WHATSAPP"]
        });

        if (notif) {
          emitirEvento("cft_alerta_critico", notif);
        }

        return res.status(400).json({
          erro: "Emissão BLOQUEADA por Contraindicação Clínica Grave de Segurança do Paciente (Alergia Severa ou Interação Medicamentosa Crítica). Para prosseguir, é obrigatório preencher a Justificativa Médica fundamentada para a Comissão de Farmácia e Terapêutica (CFT).",
          bloqueioSeguranca: true,
          notificacaoCft: {
            disparada: true,
            notificacaoId: notif?.id,
            canais: notif?.canaisNotificados || ["PAINEL", "EMAIL", "WHATSAPP"],
            mensagem: "A Comissão de Farmácia e Terapêutica (CFT) foi notificada automaticamente em tempo real via canais de emergência."
          },
          validacao: validacaoClinica
        });
      }

      if (validacaoClinica.totalAlertas > 0) {
        alertasSeguranca = JSON.stringify(validacaoClinica.alertas);
      }
    }

    const id = "doc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
    const hash = Math.random().toString(36).substring(2, 6).toUpperCase();
    const ano = new Date().getFullYear();
    const codigoValidacao = 'HMNO-' + ano + '-' + hash;

    const { rows } = await query(
      `INSERT INTO documentos_clinicos 
      (id, codigo_validacao, tipo, agendamento_id, paciente_nome, paciente_documento, medico_id, medico_nome, crm, conteudo, dias_afastamento, cid10, alertas_seguranca, justificativa_medica)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
      [
        id, codigoValidacao, tipo, agendamentoId || null, pacienteNome, pacienteDocumento || "",
        medicoId || "med-1", medicoNome || "Dr. Médico HMNO", crm, conteudo,
        diasAfastamento ? parseInt(diasAfastamento, 10) : null, cid10 || null,
        alertasSeguranca, justificativaMedica || null
      ]
    );

    const doc = rows[0];
    if (validacaoClinica && (validacaoClinica.temContraindicacaoGrave || validacaoClinica.totalAlertas > 0 || justificativaMedica)) {
      const tipoRisco = validacaoClinica.alertas.some(a => a.tipo === "ALERGIA") ? (validacaoClinica.alertas.some(a => a.tipo === "INTERACAO") ? "MISTO" : "ALERGIA") : "INTERACAO";
      await registrarEventoCft({
        origem: "PRESCRICAO_MEDICA",
        status_evento: "LIBERADO_COM_JUSTIFICATIVA",
        paciente_nome: pacienteNome,
        paciente_documento: pacienteDocumento || "",
        profissional_tipo: "MEDICO",
        profissional_nome: medicoNome || "Dr. Médico HMNO",
        profissional_registro: crm,
        documento_id: doc.id,
        codigo_validacao: codigoValidacao,
        conteudo_prescricao: conteudo,
        tipo_risco: tipoRisco,
        gravidade: validacaoClinica.temContraindicacaoGrave ? "GRAVE" : "MODERADA",
        alertas_json: JSON.stringify(validacaoClinica.alertas),
        justificativa_registrada: justificativaMedica
      });
    }
    registrarLog(agendamentoId, "EMISSAO_DOCUMENTO", "medico", { tipo, codigoValidacao, temAlertas: !!alertasSeguranca });
    res.status(201).json({
      ...doc,
      urlValidacao: '/api/verificar-documento/' + codigoValidacao,
      validacao: validacaoClinica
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
// 5.4 MÓDULO CORPORATIVO DE FARMÁCIA HOSPITALAR & GESTÃO DE ESTOQUE (ERP)
// =============================================================

// 1. Listar Medicamentos com Base ANVISA e Posição Consolidada de Estoque
app.get("/api/farmacia/medicamentos", async (req, res) => {
  try {
    const { q, controle, termolabil, mav } = req.query;
    let sql = `
      SELECT m.*, 
             COALESCE(SUM(l.quantidade_atual), 0) AS saldo_estoque,
             COUNT(l.id) AS total_lotes_ativos
      FROM farmacia_medicamentos m
      LEFT JOIN farmacia_lotes l ON l.medicamento_id = m.id AND l.status = 'ativo' AND l.quantidade_atual > 0
      WHERE 1=1
    `;
    const params = [];
    let pIdx = 1;

    if (q) {
      sql += ` AND (LOWER(m.nome_comercial) LIKE $${pIdx} OR LOWER(m.principio_ativo) LIKE $${pIdx} OR m.registro_anvisa LIKE $${pIdx} OR m.codigo_barras_ean LIKE $${pIdx})`;
      params.push(`%${q.toLowerCase()}%`);
      pIdx++;
    }
    if (controle) {
      sql += ` AND m.classificacao_controle = $${pIdx}`;
      params.push(controle);
      pIdx++;
    }
    if (termolabil !== undefined) {
      sql += ` AND m.termolabil = $${pIdx}`;
      params.push(termolabil === "true" || termolabil === "1" ? 1 : 0);
      pIdx++;
    }
    if (mav !== undefined) {
      sql += ` AND m.mav = $${pIdx}`;
      params.push(mav === "true" || mav === "1" ? 1 : 0);
      pIdx++;
    }

    sql += ` GROUP BY m.id ORDER BY m.nome_comercial ASC`;
    const { rows } = await query(sql, params);
    
    const dados = rows.map(r => ({
      ...r,
      saldo_estoque: parseInt(r.saldo_estoque || 0, 10),
      termolabil: Boolean(r.termolabil),
      mav: Boolean(r.mav),
      ativo: Boolean(r.ativo),
      status_estoque: parseInt(r.saldo_estoque || 0, 10) <= r.estoque_minimo ? 'critico' : (parseInt(r.saldo_estoque || 0, 10) <= r.ponto_pedido ? 'atencao' : 'regular')
    }));

    res.json(dados);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 2. Cadastrar ou Atualizar Medicamento na Base ANVISA / ERP
app.post("/api/farmacia/medicamentos", authRecepcao, async (req, res) => {
  try {
    const {
      id,
      registroAnvisa,
      codigoBarrasEan,
      principioAtivo,
      nomeComercial,
      apresentacao,
      laboratorio,
      formaFarmaceutica,
      viaAdministracao,
      tipoMedicamento,
      classificacaoControle,
      termolabil,
      mav,
      ncm,
      cest,
      listaTributaria,
      cstIcms,
      cstPisCofins,
      reformaTributariaCbsIbs,
      estoqueMinimo,
      estoqueMaximo,
      pontoPedido,
      precoCustoMedio,
      precoMaximoCmed
    } = req.body;

    if (!principioAtivo || !nomeComercial || !apresentacao || !laboratorio) {
      return res.status(400).json({ erro: "Princípio ativo, nome comercial, apresentação e laboratório são obrigatórios." });
    }

    const medId = id || `med-${crypto.randomUUID().slice(0, 12)}`;
    const { rows: existente } = await query("SELECT id FROM farmacia_medicamentos WHERE id = $1", [medId]);

    if (existente && existente.length > 0) {
      await query(
        `UPDATE farmacia_medicamentos SET
          registro_anvisa = $1, codigo_barras_ean = $2, principio_ativo = $3, nome_comercial = $4,
          apresentacao = $5, laboratorio = $6, forma_farmaceutica = $7, via_administracao = $8,
          tipo_medicamento = $9, classificacao_controle = $10, termolabil = $11, mav = $12,
          ncm = $13, cest = $14, lista_tributaria = $15, cst_icms = $16, cst_pis_cofins = $17,
          reforma_tributaria_cbs_ibs = $18, estoque_minimo = $19, estoque_maximo = $20, ponto_pedido = $21,
          preco_custo_medio = $22, preco_maximo_cmed = $23, atualizado_em = now()
        WHERE id = $24`,
        [
          registroAnvisa || null, codigoBarrasEan || null, principioAtivo, nomeComercial,
          apresentacao, laboratorio, formaFarmaceutica || "Injetável", viaAdministracao || "IV / IM",
          tipoMedicamento || "Genérico", classificacaoControle || "Livre", termolabil ? 1 : 0, mav ? 1 : 0,
          ncm || "3004.90.99", cest || "13.001.00", listaTributaria || "Positiva", cstIcms || "40", cstPisCofins || "04",
          reformaTributariaCbsIbs || "Aliquota Zero", estoqueMinimo || 10, estoqueMaximo || 200, pontoPedido || 30,
          precoCustoMedio || 0, precoMaximoCmed || 0, medId
        ]
      );
    } else {
      await query(
        `INSERT INTO farmacia_medicamentos (
          id, registro_anvisa, codigo_barras_ean, principio_ativo, nome_comercial,
          apresentacao, laboratorio, forma_farmaceutica, via_administracao,
          tipo_medicamento, classificacao_controle, termolabil, mav,
          ncm, cest, lista_tributaria, cst_icms, cst_pis_cofins, reforma_tributaria_cbs_ibs,
          estoque_minimo, estoque_maximo, ponto_pedido, preco_custo_medio, preco_maximo_cmed, ativo
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, 1)`,
        [
          medId, registroAnvisa || null, codigoBarrasEan || null, principioAtivo, nomeComercial,
          apresentacao, laboratorio, formaFarmaceutica || "Injetável", viaAdministracao || "IV / IM",
          tipoMedicamento || "Genérico", classificacaoControle || "Livre", termolabil ? 1 : 0, mav ? 1 : 0,
          ncm || "3004.90.99", cest || "13.001.00", listaTributaria || "Positiva", cstIcms || "40", cstPisCofins || "04",
          reformaTributariaCbsIbs || "Aliquota Zero", estoqueMinimo || 10, estoqueMaximo || 200, pontoPedido || 30,
          precoCustoMedio || 0, precoMaximoCmed || 0
        ]
      );
    }

    const { rows: resultado } = await query("SELECT * FROM farmacia_medicamentos WHERE id = $1", [medId]);
    registrarLog(medId, "CADASTRO_MEDICAMENTO", req.usuario?.papel || "farmacia", { nome: nomeComercial });
    res.status(201).json(resultado[0]);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 3. Posição Detalhada de Estoque e Lotes (Ordenado por FEFO)
app.get("/api/farmacia/estoque", async (req, res) => {
  try {
    const { mostrarZerados } = req.query;
    let sql = `
      SELECT l.*, 
             m.nome_comercial, m.principio_ativo, m.apresentacao, m.laboratorio, 
             m.registro_anvisa, m.classificacao_controle, m.termolabil, m.mav,
             m.ncm, m.cest, m.lista_tributaria, m.reforma_tributaria_cbs_ibs,
             m.estoque_minimo, m.ponto_pedido
      FROM farmacia_lotes l
      JOIN farmacia_medicamentos m ON m.id = l.medicamento_id
      WHERE l.status != 'cancelado'
    `;
    if (mostrarZerados !== "true") {
      sql += ` AND l.quantidade_atual > 0`;
    }
    sql += ` ORDER BY l.data_validade ASC, l.criado_em ASC`; // FEFO

    const { rows } = await query(sql);
    const hoje = new Date();

    const lotes = rows.map(l => {
      const validade = new Date(l.data_validade);
      const diffDias = Math.ceil((validade - hoje) / (1000 * 60 * 60 * 24));
      let situacaoValidade = "regular";
      if (diffDias <= 0) situacaoValidade = "vencido";
      else if (diffDias <= 30) situacaoValidade = "alerta_30d";
      else if (diffDias <= 90) situacaoValidade = "alerta_90d";

      return {
        ...l,
        dias_para_vencer: diffDias,
        situacao_validade: situacaoValidade,
        termolabil: Boolean(l.termolabil),
        mav: Boolean(l.mav),
        valor_total_lote: (parseFloat(l.valor_unitario_custo || 0) * parseInt(l.quantidade_atual || 0, 10)).toFixed(2)
      };
    });

    res.json(lotes);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 4. Consulta de Lotes por Medicamento (FEFO)
app.get("/api/farmacia/lotes/:medicamentoId", async (req, res) => {
  try {
    const { rows } = await query(
      "SELECT * FROM farmacia_lotes WHERE medicamento_id = $1 AND status = 'ativo' AND quantidade_atual > 0 ORDER BY data_validade ASC",
      [req.params.medicamentoId]
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 5. Entrada de Notas Fiscais (NF-e) com Chave de 44 Dígitos e Alimentação de Estoque
app.post("/api/farmacia/nfe/entrada", authRecepcao, async (req, res) => {
  try {
    const {
      chaveAcessoNfe,
      numeroNota,
      serie = "1",
      dataEmissao = hojeISO(),
      fornecedorNome,
      fornecedorCnpj,
      naturezaOperacao = "Compra de Medicamentos para Consumo Hospitalar",
      cfop = "1.102",
      valorTotalProdutos,
      valorTotalNota,
      valorIcms = 0.0,
      valorPis = 0.0,
      valorCofins = 0.0,
      responsavelRecebimento,
      observacoes = "",
      itens = [], // [{ medicamentoId, lote, dataFabricacao, dataValidade, quantidade, valorUnitario, localizacao }]
      xmlConteudo // String opcional contendo XML de NF-e para parsing automático
    } = req.body;

    let chaveFinal = (chaveAcessoNfe || "").replace(/\D/g, "");
    let numNotaFinal = numeroNota;
    let fornNomeFinal = fornecedorNome;
    let fornCnpjFinal = (fornecedorCnpj || "").replace(/\D/g, "");
    let totalProdFinal = parseFloat(valorTotalProdutos || 0);
    let totalNotaFinal = parseFloat(valorTotalNota || 0);
    let itensParaProcessar = [...itens];

    // Suporte a parsing nativo se XML bruto for submetido
    if (xmlConteudo && typeof xmlConteudo === "string") {
      const chMatch = xmlConteudo.match(/<chNFe>(\d{44})<\/chNFe>/) || xmlConteudo.match(/Id="NFe(\d{44})"/);
      if (chMatch) chaveFinal = chMatch[1];

      const nNFMatch = xmlConteudo.match(/<nNF>(\d+)<\/nNF>/);
      if (nNFMatch) numNotaFinal = nNFMatch[1];

      const cnpjMatch = xmlConteudo.match(/<emit>[\s\S]*?<CNPJ>(\d+)<\/CNPJ>/);
      if (cnpjMatch) fornCnpjFinal = cnpjMatch[1];

      const xNomeMatch = xmlConteudo.match(/<emit>[\s\S]*?<xNome>([^<]+)<\/xNome>/);
      if (xNomeMatch) fornNomeFinal = xNomeMatch[1];

      const vProdMatch = xmlConteudo.match(/<vProd>([\d.]+)<\/vProd>/);
      if (vProdMatch) totalProdFinal = parseFloat(vProdMatch[1]);

      const vNFMatch = xmlConteudo.match(/<vNF>([\d.]+)<\/vNF>/);
      if (vNFMatch) totalNotaFinal = parseFloat(vNFMatch[1]);
    }

    if (!chaveFinal || chaveFinal.length !== 44) {
      return res.status(400).json({ erro: "Chave de acesso da NF-e inválida. Deve conter exatamente 44 dígitos numéricos conforme padrão SEFAZ." });
    }
    if (!fornNomeFinal || !fornCnpjFinal) {
      return res.status(400).json({ erro: "Razão social e CNPJ do fornecedor são obrigatórios." });
    }
    if (itensParaProcessar.length === 0) {
      return res.status(400).json({ erro: "Informe ao menos 1 item/medicamento para entrada de estoque na NF-e." });
    }

    // Verificar se chave já existe
    const { rows: nfeExiste } = await query("SELECT id FROM farmacia_notas_fiscais WHERE chave_acesso_nfe = $1", [chaveFinal]);
    if (nfeExiste && nfeExiste.length > 0) {
      return res.status(409).json({ erro: "Esta NF-e (chave de 44 dígitos) já foi lançada no sistema anteriormente." });
    }

    const nfeId = `nfe-${crypto.randomUUID().slice(0, 10)}`;
    await query(
      `INSERT INTO farmacia_notas_fiscais (
        id, chave_acesso_nfe, numero_nota, serie, data_emissao, data_entrada,
        fornecedor_nome, fornecedor_cnpj, natureza_operacao, cfop,
        valor_total_produtos, valor_total_nota, valor_icms, valor_pis, valor_cofins,
        responsavel_recebimento, observacoes, status
      ) VALUES ($1, $2, $3, $4, $5, now(), $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'conferida')`,
      [
        nfeId, chaveFinal, numNotaFinal || chaveFinal.substring(25, 34), serie, dataEmissao,
        fornNomeFinal, fornCnpjFinal, naturezaOperacao, cfop,
        totalProdFinal || totalNotaFinal, totalNotaFinal || totalProdFinal,
        parseFloat(valorIcms || 0), parseFloat(valorPis || 0), parseFloat(valorCofins || 0),
        responsavelRecebimento || req.usuario?.nome || "Farmacêutico Responsável", observacoes
      ]
    );

    const lotesCriados = [];
    for (const item of itensParaProcessar) {
      const loteId = `lot-${crypto.randomUUID().slice(0, 10)}`;
      const qtd = parseInt(item.quantidade, 10);
      const vUnit = parseFloat(item.valorUnitario || item.valor_unitario_custo || 0);

      // Obter saldo anterior do medicamento
      const { rows: saldosAnt } = await query(
        "SELECT COALESCE(SUM(quantidade_atual), 0) AS total FROM farmacia_lotes WHERE medicamento_id = $1 AND status = 'ativo'",
        [item.medicamentoId]
      );
      const saldoAnt = parseInt(saldosAnt[0]?.total || 0, 10);
      const saldoPost = saldoAnt + qtd;

      await query(
        `INSERT INTO farmacia_lotes (
          id, medicamento_id, lote, data_fabricacao, data_validade,
          quantidade_inicial, quantidade_atual, localizacao, valor_unitario_custo,
          nota_fiscal_id, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ativo')`,
        [
          loteId, item.medicamentoId, item.lote, item.dataFabricacao || null, item.dataValidade,
          qtd, qtd, item.localizacao || "Farmácia Central", vUnit, nfeId
        ]
      );

      // Registrar movimentação de entrada
      await query(
        `INSERT INTO farmacia_movimentacoes (
          id, tipo, medicamento_id, lote_id, quantidade, saldo_anterior, saldo_posterior,
          motivo, setor_destino, responsavel
        ) VALUES ($1, 'ENTRADA_NFE', $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          `mov-ent-${crypto.randomUUID().slice(0, 8)}`,
          item.medicamentoId,
          loteId,
          qtd,
          saldoAnt,
          saldoPost,
          `Entrada por NF-e nº ${numNotaFinal || chaveFinal.substring(25, 34)} - ${fornNomeFinal}`,
          "Farmácia Central",
          responsavelRecebimento || req.usuario?.nome || "Farmacêutico Responsável"
        ]
      );

      lotesCriados.push({ loteId, lote: item.lote, quantidade: qtd });
    }

    emitirEvento("farmacia_estoque_atualizado", { nfeId, chaveFinal, totalLotes: lotesCriados.length });
    registrarLog(nfeId, "ENTRADA_NFE_ESTOQUE", req.usuario?.papel || "farmacia", { chave: chaveFinal, fornecedor: fornNomeFinal, lotes: lotesCriados.length });

    res.status(201).json({
      sucesso: true,
      nfeId,
      chaveAcessoNfe: chaveFinal,
      lotesCriados,
      mensagem: "NF-e lançada com sucesso e estoque hospitalar alimentado!"
    });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 6. Histórico de Notas Fiscais
app.get("/api/farmacia/nfe", async (_req, res) => {
  try {
    const { rows } = await query("SELECT * FROM farmacia_notas_fiscais ORDER BY data_entrada DESC LIMIT 50");
    res.json(rows);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 7. Dispensação Hospitalar de Medicamentos (Lógica FEFO e Rastreabilidade Total)
app.post("/api/farmacia/dispensar", authRecepcao, async (req, res) => {
  try {
    const {
      medicamentoId,
      quantidade,
      loteId, // Opcional: se omitido, o sistema consome automaticamente via FEFO
      pacienteNome,
      leitoId,
      prescricaoCodigo,
      setorDestino = "Maternidade",
      motivo = "Prescrição médica hospitalar",
      responsavel,
      justificativaFarmaceutica
    } = req.body;

    const qtdPedida = parseInt(quantidade, 10);
    if (!medicamentoId || !qtdPedida || qtdPedida <= 0) {
      return res.status(400).json({ erro: "Medicamento e quantidade válida (maior que 0) são obrigatórios." });
    }

    // Buscar dados do medicamento
    const { rows: meds } = await query("SELECT * FROM farmacia_medicamentos WHERE id = $1", [medicamentoId]);
    if (!meds[0]) return res.status(404).json({ erro: "Medicamento não encontrado no cadastro hospitalar." });
    const med = meds[0];

    // Validação Automática de Segurança Clínica: Alergias e Interações (DDI)
    const validacaoClinica = await validarSegurancaPrescricao({
      pacienteNome: pacienteNome || "",
      leitoId: leitoId || null,
      medicamentosIds: [medicamentoId]
    });

    if (validacaoClinica.temContraindicacaoGrave && !justificativaFarmaceutica) {
      const primeiroAlerta = validacaoClinica.alertas[0] || {};
      const tipoRisco = validacaoClinica.alertas.some(a => a.tipo === "ALERGIA") ? (validacaoClinica.alertas.some(a => a.tipo === "INTERACAO") ? "MISTO" : "ALERGIA") : "INTERACAO";
      const eventoId = await registrarEventoCft({
        origem: "DISPENSACAO_FARMACIA",
        status_evento: "BLOQUEADO",
        paciente_nome: pacienteNome || (leitoId ? `Paciente Leito ${leitoId}` : "Paciente Hospitalar"),
        leito_id: leitoId || null,
        profissional_tipo: "FARMACEUTICO",
        profissional_nome: responsavel || req.usuario?.nome || "Farmacêutico Responsável",
        profissional_registro: "CRF-MT",
        medicamento_id: medicamentoId,
        medicamento_nome: med.nome_comercial,
        tipo_risco: tipoRisco,
        gravidade: "CRITICA",
        alertas_json: JSON.stringify(validacaoClinica.alertas),
        justificativa_registrada: null
      });

      // Disparo Automático de Notificação de Risco Crítico na Dispensação
      const notif = await dispararNotificacaoCft({
        eventoId,
        tipo: "BLOQUEIO_DISPENSACAO_CRITICA",
        titulo: `🚨 ALERTA CRÍTICO CFT: Dispensação Bloqueada (${med.nome_comercial})`,
        mensagem: `Tentativa de dispensação de ${med.nome_comercial} para leito ${leitoId || 'N/A'} bloqueada por segurança. Alerta: ${primeiroAlerta.titulo || 'Contraindicação Grave'}.`,
        pacienteNome: pacienteNome || (leitoId ? `Paciente Leito ${leitoId}` : "Paciente Hospitalar"),
        leitoId: leitoId || null,
        profissionalTipo: "FARMACEUTICO",
        profissionalNome: responsavel || req.usuario?.nome || "Farmacêutico Responsável",
        profissionalRegistro: "CRF-MT",
        medicamentoNome: med.nome_comercial,
        gravidade: "CRITICA",
        canais: ["PAINEL", "EMAIL", "WHATSAPP"]
      });

      if (notif) {
        emitirEvento("cft_alerta_critico", notif);
      }

      return res.status(400).json({
        erro: `Dispensação BLOQUEADA por Risco de Segurança Clínica: ${primeiroAlerta.titulo || 'Contraindicação Grave'}. ${primeiroAlerta.mensagem || ''}. Para liberar a dispensação, registre a Justificativa Farmacêutica formal.`,
        bloqueioSeguranca: true,
        notificacaoCft: {
          disparada: true,
          notificacaoId: notif?.id,
          canais: notif?.canaisNotificados || ["PAINEL", "EMAIL", "WHATSAPP"],
          mensagem: "A Comissão de Farmácia e Terapêutica (CFT) foi notificada automaticamente em tempo real via canais de emergência."
        },
        validacao: validacaoClinica
      });
    }

    const alertasVerificados = validacaoClinica.totalAlertas > 0 ? JSON.stringify(validacaoClinica.alertas) : null;

    // Selecionar lotes disponíveis via FEFO
    let lotesDisponiveis = [];
    if (loteId) {
      const { rows } = await query(
        "SELECT * FROM farmacia_lotes WHERE id = $1 AND status = 'ativo' AND quantidade_atual > 0",
        [loteId]
      );
      lotesDisponiveis = rows;
    } else {
      const { rows } = await query(
        "SELECT * FROM farmacia_lotes WHERE medicamento_id = $1 AND status = 'ativo' AND quantidade_atual > 0 ORDER BY data_validade ASC",
        [medicamentoId]
      );
      lotesDisponiveis = rows;
    }

    const saldoTotal = lotesDisponiveis.reduce((acc, l) => acc + parseInt(l.quantidade_atual, 10), 0);
    if (saldoTotal < qtdPedida) {
      return res.status(400).json({
        erro: `Saldo insuficiente em estoque. Solicitado: ${qtdPedida}, Disponível: ${saldoTotal}.`
      });
    }

    let restante = qtdPedida;
    const dispensacoesRealizadas = [];
    const nomeResp = responsavel || req.usuario?.nome || "Farmacêutico Responsável";

    for (const l of lotesDisponiveis) {
      if (restante <= 0) break;
      const disponivelLote = parseInt(l.quantidade_atual, 10);
      const aBaixar = Math.min(restante, disponivelLote);
      const novoSaldoLote = disponivelLote - aBaixar;
      const novoStatusLote = novoSaldoLote === 0 ? "esgotado" : "ativo";

      // Atualizar saldo do lote
      await query(
        "UPDATE farmacia_lotes SET quantidade_atual = $1, status = $2 WHERE id = $3",
        [novoSaldoLote, novoStatusLote, l.id]
      );

      // Registrar movimentação
      const movId = `mov-disp-${crypto.randomUUID().slice(0, 10)}`;
      const tipoMov = leitoId ? "DISPENSACAO_LEITO" : (pacienteNome ? "DISPENSACAO_PACIENTE" : "DISPENSACAO_SETOR");
      await query(
        `INSERT INTO farmacia_movimentacoes (
          id, tipo, medicamento_id, lote_id, quantidade, saldo_anterior, saldo_posterior,
          motivo, paciente_nome, leito_id, prescricao_codigo, setor_destino, responsavel,
          alertas_verificados, justificativa_farmaceutica
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          movId, tipoMov, medicamentoId, l.id, aBaixar, disponivelLote, novoSaldoLote,
          motivo, pacienteNome || null, leitoId || null, prescricaoCodigo || null, setorDestino, nomeResp,
          alertasVerificados, justificativaFarmaceutica || null
        ]
      );

      dispensacoesRealizadas.push({
        loteId: l.id,
        loteCodigo: l.lote,
        validade: l.data_validade,
        quantidadeDispensada: aBaixar,
        saldoRestanteLote: novoSaldoLote
      });

      restante -= aBaixar;
    }

    emitirEvento("farmacia_dispensacao_realizada", { medicamentoId, nomeComercial: med.nome_comercial, quantidade: qtdPedida, pacienteNome, leitoId });
    if (validacaoClinica && (validacaoClinica.temContraindicacaoGrave || validacaoClinica.totalAlertas > 0 || justificativaFarmaceutica)) {
      const tipoRisco = validacaoClinica.alertas.some(a => a.tipo === "ALERGIA") ? (validacaoClinica.alertas.some(a => a.tipo === "INTERACAO") ? "MISTO" : "ALERGIA") : "INTERACAO";
      await registrarEventoCft({
        origem: "DISPENSACAO_FARMACIA",
        status_evento: "LIBERADO_COM_JUSTIFICATIVA",
        paciente_nome: pacienteNome || (leitoId ? `Paciente Leito ${leitoId}` : "Paciente Hospitalar"),
        leito_id: leitoId || null,
        profissional_tipo: "FARMACEUTICO",
        profissional_nome: nomeResp,
        profissional_registro: "CRF-MT",
        medicamento_id: medicamentoId,
        medicamento_nome: med.nome_comercial,
        tipo_risco: tipoRisco,
        gravidade: validacaoClinica.temContraindicacaoGrave ? "GRAVE" : "MODERADA",
        alertas_json: JSON.stringify(validacaoClinica.alertas),
        justificativa_registrada: justificativaFarmaceutica
      });
    }

    registrarLog(medicamentoId, "DISPENSACAO_FARMACIA", req.usuario?.papel || "farmacia", { medicamento: med.nome_comercial, quantidade: qtdPedida, paciente: pacienteNome, leito: leitoId });

    res.json({
      sucesso: true,
      medicamento: med.nome_comercial,
      quantidadeTotalDispensada: qtdPedida,
      dispensacoesRealizadas,
      pacienteNome,
      leitoId,
      setorDestino,
      validacao: validacaoClinica,
      mensagem: "Dispensação hospitalar efetuada com rastreabilidade total (FEFO)!"
    });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 8. Histórico de Movimentações de Estoque
app.get("/api/farmacia/movimentacoes", async (req, res) => {
  try {
    const { medicamentoId, tipo, limite = 50 } = req.query;
    let sql = `
      SELECT mov.*, m.nome_comercial, m.principio_ativo, l.lote, l.data_validade
      FROM farmacia_movimentacoes mov
      JOIN farmacia_medicamentos m ON m.id = mov.medicamento_id
      LEFT JOIN farmacia_lotes l ON l.id = mov.lote_id
      WHERE 1=1
    `;
    const params = [];
    let idx = 1;

    if (medicamentoId) {
      sql += ` AND mov.medicamento_id = $${idx}`;
      params.push(medicamentoId);
      idx++;
    }
    if (tipo) {
      sql += ` AND mov.tipo = $${idx}`;
      params.push(tipo);
      idx++;
    }

    sql += ` ORDER BY mov.criado_em DESC LIMIT $${idx}`;
    params.push(parseInt(limite, 10));

    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 9. Realizar Inventário Físico e Ajuste de Balanço de Estoque
app.post("/api/farmacia/inventario", authRecepcao, async (req, res) => {
  try {
    const {
      responsavel,
      tipo = "Geral",
      observacoes = "",
      itens = [] // [{ loteId, medicamentoId, quantidadeFisica, justificativa }]
    } = req.body;

    if (!itens || itens.length === 0) {
      return res.status(400).json({ erro: "Nenhum item informado para conferência de inventário." });
    }

    const inventarioId = `inv-${crypto.randomUUID().slice(0, 10)}`;
    const dataHoje = hojeISO();
    const nomeResp = responsavel || req.usuario?.nome || "Comissão de Inventário e Farmácia";

    let totalDivergencias = 0;
    const itensProcessados = [];

    for (const item of itens) {
      const { rows: lotes } = await query("SELECT * FROM farmacia_lotes WHERE id = $1", [item.loteId]);
      if (!lotes[0]) continue;
      const lote = lotes[0];

      const qtdSistema = parseInt(lote.quantidade_atual, 10);
      const qtdFisica = parseInt(item.quantidadeFisica, 10);
      const divergencia = qtdFisica - qtdSistema;

      if (divergencia !== 0) totalDivergencias++;

      const itemId = `inv-item-${crypto.randomUUID().slice(0, 10)}`;
      await query(
        `INSERT INTO farmacia_inventario_itens (
          id, inventario_id, medicamento_id, lote_id,
          quantidade_sistema, quantidade_fisica, divergencia, justificativa
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          itemId, inventarioId, item.medicamentoId, item.loteId,
          qtdSistema, qtdFisica, divergencia, item.justificativa || (divergencia === 0 ? "Contagem conforme" : "Ajuste físico de balanço")
        ]
      );

      // Se houver divergência, efetuar ajuste oficial no saldo do lote
      if (divergencia !== 0) {
        const novoStatus = qtdFisica === 0 ? "esgotado" : "ativo";
        await query("UPDATE farmacia_lotes SET quantidade_atual = $1, status = $2 WHERE id = $3", [qtdFisica, novoStatus, item.loteId]);

        // Registrar movimentação de ajuste
        await query(
          `INSERT INTO farmacia_movimentacoes (
            id, tipo, medicamento_id, lote_id, quantidade, saldo_anterior, saldo_posterior,
            motivo, setor_destino, responsavel
          ) VALUES ($1, 'AJUSTE_INVENTARIO', $2, $3, $4, $5, $6, $7, 'Almoxarifado / Farmácia', $8)`,
          [
            `mov-adj-${crypto.randomUUID().slice(0, 8)}`,
            item.medicamentoId,
            item.loteId,
            Math.abs(divergencia),
            qtdSistema,
            qtdFisica,
            `Inventário físico ${inventarioId}: ${divergencia > 0 ? 'Sobra' : 'Falta'} de ${Math.abs(divergencia)} un. Justificativa: ${item.justificativa || 'Conferência física'}`,
            nomeResp
          ]
        );
      }

      itensProcessados.push({
        loteId: item.loteId,
        quantidadeSistema: qtdSistema,
        quantidadeFisica: qtdFisica,
        divergencia
      });
    }

    await query(
      `INSERT INTO farmacia_inventarios (
        id, data_inventario, responsavel, tipo,
        total_itens_contados, total_divergencias, status, observacoes
      ) VALUES ($1, $2, $3, $4, $5, $6, 'concluido', $7)`,
      [
        inventarioId, dataHoje, nomeResp, tipo,
        itens.length, totalDivergencias, observacoes
      ]
    );

    emitirEvento("farmacia_estoque_atualizado", { inventarioId, totalDivergencias });
    registrarLog(inventarioId, "INVENTARIO_ESTOQUE", req.usuario?.papel || "farmacia", { contados: itens.length, divergencias: totalDivergencias });

    res.status(201).json({
      sucesso: true,
      inventarioId,
      totalItensContados: itens.length,
      totalDivergencias,
      itensProcessados,
      mensagem: "Inventário físico concluído e saldos de estoque ajustados com rastreabilidade!"
    });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 10. Histórico de Inventários
app.get("/api/farmacia/inventarios", async (_req, res) => {
  try {
    const { rows } = await query("SELECT * FROM farmacia_inventarios ORDER BY data_inventario DESC, criado_em DESC");
    res.json(rows);
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 11. Dashboard Executivo da Farmácia Hospitalar & Curva ABC
app.get("/api/farmacia/dashboard", async (_req, res) => {
  try {
    const { rows: meds } = await query("SELECT * FROM farmacia_medicamentos WHERE ativo = 1");
    const { rows: lotes } = await query(`
      SELECT l.*, m.nome_comercial, m.principio_ativo, m.estoque_minimo, m.ponto_pedido, m.classificacao_controle, m.termolabil, m.mav
      FROM farmacia_lotes l
      JOIN farmacia_medicamentos m ON m.id = l.medicamento_id
      WHERE l.status = 'ativo' AND l.quantidade_atual > 0
    `);
    const { rows: ultimasMovs } = await query(`
      SELECT mov.*, m.nome_comercial, l.lote 
      FROM farmacia_movimentacoes mov
      JOIN farmacia_medicamentos m ON m.id = mov.medicamento_id
      LEFT JOIN farmacia_lotes l ON l.id = mov.lote_id
      ORDER BY mov.criado_em DESC LIMIT 6
    `);

    const hoje = new Date();
    let valorPatrimonio = 0;
    let vencendo30d = 0;
    let vencendo90d = 0;
    let vencidos = 0;

    // Consolidar estoque por medicamento
    const estoquePorMed = {};
    for (const l of lotes) {
      const qtd = parseInt(l.quantidade_atual, 10);
      const custo = parseFloat(l.valor_unitario_custo || 0);
      const valLote = qtd * custo;
      valorPatrimonio += valLote;

      if (!estoquePorMed[l.medicamento_id]) {
        estoquePorMed[l.medicamento_id] = {
          id: l.medicamento_id,
          nome: l.nome_comercial,
          saldo: 0,
          valorTotal: 0,
          minimo: l.estoque_minimo,
          pontoPedido: l.ponto_pedido
        };
      }
      estoquePorMed[l.medicamento_id].saldo += qtd;
      estoquePorMed[l.medicamento_id].valorTotal += valLote;

      const dtVal = new Date(l.data_validade);
      const diasVal = Math.ceil((dtVal - hoje) / (1000 * 60 * 60 * 24));
      if (diasVal <= 0) vencidos++;
      else if (diasVal <= 30) vencendo30d++;
      else if (diasVal <= 90) vencendo90d++;
    }

    // Calcular Curva ABC baseada no valor financeiro em estoque
    const listaValores = Object.values(estoquePorMed).sort((a, b) => b.valorTotal - a.valorTotal);
    let acumulado = 0;
    const curvaAbc = listaValores.map(item => {
      acumulado += item.valorTotal;
      const pctAcumulada = valorPatrimonio > 0 ? (acumulado / valorPatrimonio) * 100 : 0;
      let classe = "C";
      if (pctAcumulada <= 70) classe = "A";
      else if (pctAcumulada <= 90) classe = "B";
      return { ...item, classe, pctDoEstoque: valorPatrimonio > 0 ? ((item.valorTotal / valorPatrimonio) * 100).toFixed(1) : 0 };
    });

    // Rupturas e Estoque Crítico
    const itensCriticos = Object.values(estoquePorMed).filter(m => m.saldo <= m.minimo);
    const itensAtencao = Object.values(estoquePorMed).filter(m => m.saldo > m.minimo && m.saldo <= m.pontoPedido);

    res.json({
      totais: {
        totalMedicamentosCadastrados: meds.length,
        totalLotesAtivos: lotes.length,
        totalItensFisicos: lotes.reduce((acc, l) => acc + parseInt(l.quantidade_atual, 10), 0),
        valorTotalPatrimonio: parseFloat(valorPatrimonio.toFixed(2)),
        itensCriticosAbaixoMinimo: itensCriticos.length,
        itensPontoPedido: itensAtencao.length,
        lotesVencidos: vencidos,
        lotesVencendo30d: vencendo30d,
        lotesVencendo90d: vencendo90d,
        totalTermolabeis: meds.filter(m => m.termolabil).length,
        totalMav: meds.filter(m => m.mav).length,
        totalPortaria344: meds.filter(m => m.classificacao_controle !== "Livre").length
      },
      itensCriticos,
      curvaAbc: curvaAbc.slice(0, 10),
      ultimasMovimentacoes: ultimasMovs
    });
  } catch (e) {
    res.status(500).json({ erro: e.message });
  }
});

// 12. Legislação Fiscal, Tributária e Reforma Tributária (Diretrizes e Parâmetros)
app.get("/api/farmacia/tributario/parametros", (_req, res) => {
  res.json({
    hospital: "Hospital e Maternidade Nova Olímpia (HMNO)",
    cnes: "2392471",
    cnpj: "01.092.345/0001-88",
    regimeTributario: "Entidade Filantrópica Hospitalar / Isenção Constitucional (Art. 150, VI, c da CF/88)",
    normasFederais: [
      {
        tributo: "PIS / COFINS (Regime Monofásico)",
        baseLegal: "Lei Federal nº 10.147/2000, Lei nº 10.637/2002 e Lei nº 10.833/2003",
        classificacaoListas: {
          positiva: "CST 04 - Alíquota Zero para hospitais e revendedores (tributação concentrada na indústria/importador com crédito presumido)",
          negativa: "CST 04 - Alíquota Zero nas etapas subsequentes à industrialização",
          neutra: "CST 01/00 - Tributação conforme regime geral para correlatos e itens sem benefício fiscal direto"
        }
      },
      {
        tributo: "ICMS (Operações Hospitalares)",
        baseLegal: "Convênio ICMS nº 87/02 do CONFAZ e RICMS Estadual",
        regra: "Isenção integral do ICMS nas saídas e aquisições destinadas ao consumo em entidades hospitalares e unidades integrantes do SUS (CST 40)"
      },
      {
        tributo: "Classificação NCM e CEST",
        baseLegal: "Capítulo 30 da Tabela de Incidência do IPI (TIPI) / Receita Federal do Brasil",
        exemplos: [
          { ncm: "3004.90.99", cest: "13.001.00", descricao: "Outros medicamentos constituídos por produtos misturados ou não misturados, para fins terapêuticos ou profiláticos" },
          { ncm: "3004.10.19", cest: "13.001.00", descricao: "Medicamentos contendo penicilinas ou seus derivados (Amoxicilina)" },
          { ncm: "3004.20.99", cest: "13.002.00", descricao: "Medicamentos contendo outros antibióticos (Ceftriaxona)" },
          { ncm: "3004.31.00", cest: "13.003.00", descricao: "Medicamentos contendo insulina" },
          { ncm: "3002.41.90", cest: "13.002.00", descricao: "Imunoglobulinas e frações do sangue" }
        ]
      },
      {
        tributo: "Reforma Tributária (CBS / IBS / Imposto Seletivo)",
        baseLegal: "Emenda Constitucional nº 132/2023 e Lei Complementar nº 214/2025",
        repositorioReceita: "https://github.com/ReceitaFederal/calculadora-rtc-regime-regular",
        diretrizes: {
          cbsIbsMedicamentosEssenciais: "Alíquota Zero (Redução de 100% da alíquota da CBS e do IBS para medicamentos essenciais e adquiridos por entidades hospitalares)",
          cbsIbsMedicamentosGerais: "Redução de 60% da alíquota de referência",
          impostoSeletivo: "IS Não incidente sobre medicamentos e insumos médico-hospitalares (Art. 153, VIII da CF/88)"
        }
      }
    ]
  });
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
  app.get("/farmacia", (_req, res) => res.sendFile(path.join(__dirname, "../site/farmacia.html")));
  app.get("/cft", (_req, res) => res.sendFile(path.join(__dirname, "../site/cft.html")));
}

function hojeISO() {
  return new Date().toISOString().slice(0, 10);
}

app.listen(PORT, () => {
  console.log(`🏥 HMNO Hospital & CMS rodando com sucesso na porta ${PORT} [Ambiente: ${NODE_ENV}]`);
});
