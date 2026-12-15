// =============================================================
// Camada de Banco de Dados Resiliente — Hospital e Maternidade Nova Olímpia
// Suporte nativo a PostgreSQL (Produção / Cloud SQL) e SQLite (Desenvolvimento / Fallback)
// Modelo expandido para Administração Total do Sistema e CMS do Site
// =============================================================
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let pool = null;
let sqliteDb = null;
let driver = "sqlite"; // "pg" ou "sqlite"

export async function initDatabase(databaseUrl) {
  if (databaseUrl && (databaseUrl.startsWith("postgres://") || databaseUrl.startsWith("postgresql://"))) {
    try {
      pg.types.setTypeParser(1082, v => v); // DATE como "AAAA-MM-DD"
      pool = new pg.Pool({
        connectionString: databaseUrl,
        ssl: databaseUrl.includes("sslmode=require") ? { rejectUnauthorized: false } : false,
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000
      });

      const client = await pool.connect();
      client.release();
      driver = "pg";
      console.log("✅ Conectado ao PostgreSQL em produção.");
      await migrarPg();
      return { driver: "pg" };
    } catch (err) {
      console.warn("⚠️ Falha ao conectar ao PostgreSQL (" + err.message + "). Ativando SQLite persistente local.");
      pool = null;
    }
  }

  // Fallback / Modo Desenvolvimento com SQLite nativo do Node.js
  const dataDir = path.join(__dirname, "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbFile = path.join(dataDir, "hmno.db");
  const { DatabaseSync } = await import("node:sqlite");
  sqliteDb = new DatabaseSync(dbFile);
  driver = "sqlite";
  console.log(`✅ Banco SQLite inicializado em: ${dbFile}`);
  await migrarSqlite();
  return { driver: "sqlite", path: dbFile };
}

async function migrarPg() {
  await pool.query(`
    -- 1. Agendamentos
    CREATE TABLE IF NOT EXISTS agendamentos (
      id TEXT PRIMARY KEY,
      protocolo TEXT UNIQUE NOT NULL,
      especialidade TEXT NOT NULL,
      especialidade_nome TEXT NOT NULL,
      medico_id TEXT,
      medico_nome TEXT,
      data DATE NOT NULL,
      hora TEXT NOT NULL,
      nome TEXT NOT NULL,
      nascimento DATE,
      telefone TEXT NOT NULL,
      convenio TEXT,
      obs TEXT,
      status TEXT NOT NULL DEFAULT 'solicitado',
      origem TEXT DEFAULT 'site',
      motivo_cancelamento TEXT,
      evolucao_medica TEXT,
      criado_em TIMESTAMPTZ DEFAULT now(),
      atualizado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 2. Configurações Globais / CMS do Site
    CREATE TABLE IF NOT EXISTS configuracoes_site (
      chave TEXT PRIMARY KEY,
      valor JSONB NOT NULL,
      atualizado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 3. Especialidades & Exames
    CREATE TABLE IF NOT EXISTS especialidades (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL DEFAULT 'consulta', -- 'consulta' ou 'exame'
      nome TEXT NOT NULL,
      icone TEXT NOT NULL DEFAULT '🩺',
      desc_resumida TEXT,
      preparo TEXT,
      duracao_minutos INTEGER DEFAULT 30,
      ativo BOOLEAN DEFAULT true,
      ordem INTEGER DEFAULT 0
    );

    -- 4. Corpo Clínico
    CREATE TABLE IF NOT EXISTS corpo_clinico (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      crm TEXT NOT NULL,
      area TEXT NOT NULL,
      especialidade_id TEXT,
      dias_atendimento TEXT,
      horarios_atendimento TEXT,
      bio TEXT,
      mostrar_no_site BOOLEAN DEFAULT true,
      ativo BOOLEAN DEFAULT true
    );

    -- 5. Convênios Aceitos
    CREATE TABLE IF NOT EXISTS convenios (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'plano', -- 'sus', 'particular', 'plano'
      regras TEXT,
      ativo BOOLEAN DEFAULT true,
      ordem INTEGER DEFAULT 0
    );

    -- 6. Comunicados e Avisos do Hospital
    CREATE TABLE IF NOT EXISTS comunicados (
      id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL,
      conteudo TEXT NOT NULL,
      categoria TEXT DEFAULT 'Geral',
      destaque BOOLEAN DEFAULT false,
      ativo BOOLEAN DEFAULT true,
      data_publicacao DATE DEFAULT current_date,
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 7. Ouvidoria & Mensagens Recebidas
    CREATE TABLE IF NOT EXISTS ouvidoria (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL, -- Elogio, Sugestão, Reclamação, Denúncia, Solicitação
      nome TEXT,
      contato TEXT,
      mensagem TEXT NOT NULL,
      status TEXT DEFAULT 'pendente', -- pendente, em_analise, respondido
      resposta TEXT,
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 8. Trabalhe Conosco / Banco de Talentos
    CREATE TABLE IF NOT EXISTS trabalhe_conosco (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      area TEXT NOT NULL,
      telefone TEXT NOT NULL,
      email TEXT,
      curriculo_texto TEXT,
      status TEXT DEFAULT 'novo', -- novo, em_analise, arquivado
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 9. Painel de TV / Chamada da Sala de Espera
    CREATE TABLE IF NOT EXISTS chamadas_tv (
      id SERIAL PRIMARY KEY,
      agendamento_id TEXT,
      paciente_nome TEXT NOT NULL,
      consultorio TEXT NOT NULL,
      medico_nome TEXT,
      chamado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 10. Bloqueios de Agenda (Feriados, Ausências)
    CREATE TABLE IF NOT EXISTS bloqueios_agenda (
      id TEXT PRIMARY KEY,
      data DATE NOT NULL,
      hora TEXT, -- se null, bloqueia o dia todo
      especialidade_id TEXT, -- se null, bloqueia todas
      medico_id TEXT,
      motivo TEXT NOT NULL,
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 11. Usuários do Sistema
    CREATE TABLE IF NOT EXISTS usuarios (
      id TEXT PRIMARY KEY,
      usuario TEXT UNIQUE NOT NULL,
      senha TEXT NOT NULL,
      nome TEXT NOT NULL,
      papel TEXT NOT NULL DEFAULT 'recepcao', -- 'admin', 'recepcao', 'medico'
      ativo BOOLEAN DEFAULT true,
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 12. Sessões WhatsApp Bot
    CREATE TABLE IF NOT EXISTS sessoes_bot (
      numero TEXT PRIMARY KEY,
      passo TEXT NOT NULL,
      dados JSONB NOT NULL DEFAULT '{}',
      atualizado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 13. Logs de Auditoria
    CREATE TABLE IF NOT EXISTS logs_auditoria (
      id SERIAL PRIMARY KEY,
      agendamento_id TEXT,
      acao TEXT NOT NULL,
      usuario TEXT NOT NULL,
      detalhes TEXT,
      data_hora TIMESTAMPTZ DEFAULT now()
    );

    -- Índices
    CREATE UNIQUE INDEX IF NOT EXISTS ux_slot ON agendamentos (especialidade, data, hora) 
      WHERE status NOT IN ('cancelado', 'faltou');
    CREATE INDEX IF NOT EXISTS idx_ag_data ON agendamentos (data);
    CREATE INDEX IF NOT EXISTS idx_ag_tel ON agendamentos (telefone);
    CREATE INDEX IF NOT EXISTS idx_ag_protocolo ON agendamentos (protocolo);
    CREATE INDEX IF NOT EXISTS idx_chamadas_tempo ON chamadas_tv (chamado_em DESC);
  `);
  for (const c of [
    "ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS medico_id TEXT;",
    "ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS medico_nome TEXT;",
    "ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS evolucao_medica TEXT;",
    "ALTER TABLE logs_auditoria ADD COLUMN IF NOT EXISTS detalhes TEXT;"
  ]) {
    try { await pool.query(c); } catch (_) {}
  }
}

async function migrarSqlite() {
  sqliteDb.exec(`
    -- 1. Agendamentos
    CREATE TABLE IF NOT EXISTS agendamentos (
      id TEXT PRIMARY KEY,
      protocolo TEXT UNIQUE NOT NULL,
      especialidade TEXT NOT NULL,
      especialidade_nome TEXT NOT NULL,
      medico_id TEXT,
      medico_nome TEXT,
      data TEXT NOT NULL,
      hora TEXT NOT NULL,
      nome TEXT NOT NULL,
      nascimento TEXT,
      telefone TEXT NOT NULL,
      convenio TEXT,
      obs TEXT,
      status TEXT NOT NULL DEFAULT 'solicitado',
      origem TEXT DEFAULT 'site',
      motivo_cancelamento TEXT,
      evolucao_medica TEXT,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 2. Configurações Globais / CMS do Site
    CREATE TABLE IF NOT EXISTS configuracoes_site (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL,
      atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 3. Especialidades & Exames
    CREATE TABLE IF NOT EXISTS especialidades (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL DEFAULT 'consulta',
      nome TEXT NOT NULL,
      icone TEXT NOT NULL DEFAULT '🩺',
      desc_resumida TEXT,
      preparo TEXT,
      duracao_minutos INTEGER DEFAULT 30,
      ativo INTEGER DEFAULT 1,
      ordem INTEGER DEFAULT 0
    );

    -- 4. Corpo Clínico
    CREATE TABLE IF NOT EXISTS corpo_clinico (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      crm TEXT NOT NULL,
      area TEXT NOT NULL,
      especialidade_id TEXT,
      dias_atendimento TEXT,
      horarios_atendimento TEXT,
      bio TEXT,
      mostrar_no_site INTEGER DEFAULT 1,
      ativo INTEGER DEFAULT 1
    );

    -- 5. Convênios Aceitos
    CREATE TABLE IF NOT EXISTS convenios (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'plano',
      regras TEXT,
      ativo INTEGER DEFAULT 1,
      ordem INTEGER DEFAULT 0
    );

    -- 6. Comunicados e Avisos do Hospital
    CREATE TABLE IF NOT EXISTS comunicados (
      id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL,
      conteudo TEXT NOT NULL,
      categoria TEXT DEFAULT 'Geral',
      destaque INTEGER DEFAULT 0,
      ativo INTEGER DEFAULT 1,
      data_publicacao TEXT DEFAULT CURRENT_DATE,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 7. Ouvidoria & Mensagens Recebidas
    CREATE TABLE IF NOT EXISTS ouvidoria (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL,
      nome TEXT,
      contato TEXT,
      mensagem TEXT NOT NULL,
      status TEXT DEFAULT 'pendente',
      resposta TEXT,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 8. Trabalhe Conosco / Banco de Talentos
    CREATE TABLE IF NOT EXISTS trabalhe_conosco (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      area TEXT NOT NULL,
      telefone TEXT NOT NULL,
      email TEXT,
      curriculo_texto TEXT,
      status TEXT DEFAULT 'novo',
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 9. Painel de TV / Chamada da Sala de Espera
    CREATE TABLE IF NOT EXISTS chamadas_tv (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agendamento_id TEXT,
      paciente_nome TEXT NOT NULL,
      consultorio TEXT NOT NULL,
      medico_nome TEXT,
      chamado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 10. Bloqueios de Agenda
    CREATE TABLE IF NOT EXISTS bloqueios_agenda (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      hora TEXT,
      especialidade_id TEXT,
      medico_id TEXT,
      motivo TEXT NOT NULL,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 11. Usuários do Sistema
    CREATE TABLE IF NOT EXISTS usuarios (
      id TEXT PRIMARY KEY,
      usuario TEXT UNIQUE NOT NULL,
      senha TEXT NOT NULL,
      nome TEXT NOT NULL,
      papel TEXT NOT NULL DEFAULT 'recepcao',
      ativo INTEGER DEFAULT 1,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 12. Sessões WhatsApp Bot
    CREATE TABLE IF NOT EXISTS sessoes_bot (
      numero TEXT PRIMARY KEY,
      passo TEXT NOT NULL,
      dados TEXT NOT NULL DEFAULT '{}',
      atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 13. Logs de Auditoria
    CREATE TABLE IF NOT EXISTS logs_auditoria (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agendamento_id TEXT,
      acao TEXT NOT NULL,
      usuario TEXT NOT NULL,
      detalhes TEXT,
      data_hora TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- Índices
    CREATE UNIQUE INDEX IF NOT EXISTS ux_slot ON agendamentos (especialidade, data, hora) 
      WHERE status NOT IN ('cancelado', 'faltou');
    CREATE INDEX IF NOT EXISTS idx_ag_data ON agendamentos (data);
    CREATE INDEX IF NOT EXISTS idx_ag_tel ON agendamentos (telefone);
    CREATE INDEX IF NOT EXISTS idx_ag_protocolo ON agendamentos (protocolo);
    CREATE INDEX IF NOT EXISTS idx_chamadas_tempo ON chamadas_tv (chamado_em DESC);
  `);
  for (const c of ["ALTER TABLE agendamentos ADD COLUMN medico_id TEXT;", "ALTER TABLE agendamentos ADD COLUMN medico_nome TEXT;", "ALTER TABLE agendamentos ADD COLUMN evolucao_medica TEXT;", "ALTER TABLE logs_auditoria ADD COLUMN detalhes TEXT;"]) {
    try { sqliteDb.exec(c); } catch (_) {}
  }
}

// Adaptador universal de queries
export async function query(sql, params = []) {
  if (driver === "pg") {
    const res = await pool.query(sql, params);
    return { rows: res.rows, rowCount: res.rowCount };
  } else {
    const sqliteSql = sql
      .replace(/\$\d+/g, () => "?")
      .replace(/now\(\)/gi, "datetime('now')")
      .replace(/current_date/gi, "date('now')")
      .replace(/JSONB/gi, "TEXT")
      .replace(/TIMESTAMPTZ/gi, "TEXT");

    const stmt = sqliteDb.prepare(sqliteSql);
    try {
      if (sqliteSql.trim().toUpperCase().startsWith("SELECT") || sqliteSql.includes("RETURNING")) {
        const rows = stmt.all(...params);
        return { rows: rows || [], rowCount: rows ? rows.length : 0 };
      } else {
        const info = stmt.run(...params);
        return { rows: [], rowCount: info.changes };
      }
    } catch (err) {
      if (err.message && err.message.includes("UNIQUE constraint failed")) {
        err.code = "23505";
      }
      throw err;
    }
  }
}

export function getDatabaseStatus() {
  return {
    driver,
    conectado: true,
    pgPoolActive: pool ? pool.totalCount : null
  };
}
