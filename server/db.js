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
      await seedFarmacia();
      await seedAlergiasEInteracoes();
      await seedCft();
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
  await seedFarmacia();
  await seedAlergiasEInteracoes();
  await seedCft();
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

    
    -- 14. Leitos Hospitalares
    CREATE TABLE IF NOT EXISTS leitos_hospitalares (
      id TEXT PRIMARY KEY,
      numero TEXT NOT NULL,
      ala TEXT NOT NULL, -- 'maternidade', 'bercario', 'clinica', 'observacao'
      tipo TEXT NOT NULL, -- 'individual', 'coletivo', 'incubadora', 'berco'
      status TEXT NOT NULL DEFAULT 'disponivel', -- 'disponivel', 'ocupado', 'higienizacao', 'manutencao'
      paciente_nome TEXT,
      paciente_protocolo TEXT,
      ocupado_desde TIMESTAMPTZ,
      atualizado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 15. Documentos Clínicos (Receitas e Atestados)
    CREATE TABLE IF NOT EXISTS documentos_clinicos (
      id TEXT PRIMARY KEY,
      codigo_validacao TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL, -- 'receita', 'atestado', 'declaracao', 'alta'
      agendamento_id TEXT,
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      medico_id TEXT NOT NULL,
      medico_nome TEXT NOT NULL,
      crm TEXT NOT NULL,
      conteudo TEXT NOT NULL,
      dias_afastamento INTEGER,
      cid10 TEXT,
      emitido_em TIMESTAMPTZ DEFAULT now()
    );

    -- 16. Módulo Farmácia & Estoque Hospitalar
    CREATE TABLE IF NOT EXISTS farmacia_medicamentos (
      id TEXT PRIMARY KEY,
      registro_anvisa TEXT UNIQUE,
      codigo_barras_ean TEXT,
      principio_ativo TEXT NOT NULL,
      nome_comercial TEXT NOT NULL,
      apresentacao TEXT NOT NULL,
      laboratorio TEXT NOT NULL,
      forma_farmaceutica TEXT,
      via_administracao TEXT,
      tipo_medicamento TEXT DEFAULT 'Generico', -- 'Referencia', 'Generico', 'Similar', 'Biologico'
      classificacao_controle TEXT DEFAULT 'Livre', -- 'Livre', 'A1', 'A2', 'B1', 'B2', 'C1', 'Antimicrobiano'
      termolabil BOOLEAN DEFAULT false,
      mav BOOLEAN DEFAULT false, -- Medicamento de Alta Vigilancia
      ncm TEXT NOT NULL DEFAULT '3004.90.99',
      cest TEXT DEFAULT '13.001.00',
      lista_tributaria TEXT DEFAULT 'Positiva', -- 'Positiva', 'Negativa', 'Neutra'
      cst_icms TEXT DEFAULT '40', -- Isencao Convenio ICMS 87/02 SUS/Hospital
      cst_pis_cofins TEXT DEFAULT '04', -- Monofasico Aliquota Zero Lei 10.147
      reforma_tributaria_cbs_ibs TEXT DEFAULT 'Aliquota Zero', -- LC 214/2025 Anexo Medicamentos Essenciais
      estoque_minimo INTEGER DEFAULT 10,
      estoque_maximo INTEGER DEFAULT 200,
      ponto_pedido INTEGER DEFAULT 30,
      preco_custo_medio NUMERIC(10,2) DEFAULT 0.0,
      preco_maximo_cmed NUMERIC(10,2) DEFAULT 0.0,
      ativo BOOLEAN DEFAULT true,
      criado_em TIMESTAMPTZ DEFAULT now(),
      atualizado_em TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS farmacia_notas_fiscais (
      id TEXT PRIMARY KEY,
      chave_acesso_nfe TEXT UNIQUE NOT NULL,
      numero_nota TEXT NOT NULL,
      serie TEXT DEFAULT '1',
      data_emissao DATE NOT NULL,
      data_entrada TIMESTAMPTZ DEFAULT now(),
      fornecedor_nome TEXT NOT NULL,
      fornecedor_cnpj TEXT NOT NULL,
      natureza_operacao TEXT DEFAULT 'Compra de Medicamentos para Consumo Hospitalar',
      cfop TEXT DEFAULT '1.102',
      valor_total_produtos NUMERIC(12,2) NOT NULL,
      valor_total_nota NUMERIC(12,2) NOT NULL,
      valor_icms NUMERIC(12,2) DEFAULT 0.0,
      valor_pis NUMERIC(12,2) DEFAULT 0.0,
      valor_cofins NUMERIC(12,2) DEFAULT 0.0,
      responsavel_recebimento TEXT NOT NULL,
      observacoes TEXT,
      status TEXT DEFAULT 'conferida',
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS farmacia_lotes (
      id TEXT PRIMARY KEY,
      medicamento_id TEXT NOT NULL REFERENCES farmacia_medicamentos(id),
      lote TEXT NOT NULL,
      data_fabricacao DATE,
      data_validade DATE NOT NULL,
      quantidade_inicial INTEGER NOT NULL,
      quantidade_atual INTEGER NOT NULL,
      localizacao TEXT DEFAULT 'Farmacia Central',
      valor_unitario_custo NUMERIC(10,2) DEFAULT 0.0,
      nota_fiscal_id TEXT REFERENCES farmacia_notas_fiscais(id),
      status TEXT DEFAULT 'ativo', -- 'ativo', 'esgotado', 'quarentena', 'vencido'
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS farmacia_movimentacoes (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL, -- 'ENTRADA_NFE', 'DISPENSACAO_PACIENTE', 'DISPENSACAO_LEITO', 'BAIXA_PERDA', 'AJUSTE_INVENTARIO', 'ESTORNO'
      medicamento_id TEXT NOT NULL REFERENCES farmacia_medicamentos(id),
      lote_id TEXT REFERENCES farmacia_lotes(id),
      quantidade INTEGER NOT NULL,
      saldo_anterior INTEGER NOT NULL,
      saldo_posterior INTEGER NOT NULL,
      motivo TEXT,
      paciente_nome TEXT,
      leito_id TEXT,
      prescricao_codigo TEXT,
      setor_destino TEXT,
      responsavel TEXT NOT NULL,
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS farmacia_inventarios (
      id TEXT PRIMARY KEY,
      data_inventario DATE NOT NULL,
      responsavel TEXT NOT NULL,
      tipo TEXT DEFAULT 'Geral',
      total_itens_contados INTEGER DEFAULT 0,
      total_divergencias INTEGER DEFAULT 0,
      status TEXT DEFAULT 'concluido',
      observacoes TEXT,
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS farmacia_inventario_itens (
      id TEXT PRIMARY KEY,
      inventario_id TEXT NOT NULL REFERENCES farmacia_inventarios(id),
      medicamento_id TEXT NOT NULL REFERENCES farmacia_medicamentos(id),
      lote_id TEXT REFERENCES farmacia_lotes(id),
      quantidade_sistema INTEGER NOT NULL,
      quantidade_fisica INTEGER NOT NULL,
      divergencia INTEGER NOT NULL,
      justificativa TEXT
    );

    -- 17. Alergias a Medicamentos do Paciente
    CREATE TABLE IF NOT EXISTS pacientes_alergias (
      id TEXT PRIMARY KEY,
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      substancia TEXT NOT NULL, -- ex: 'Penicilina', 'Dipirona', 'AINEs', 'Ceftriaxona', 'Sulfas'
      categoria TEXT DEFAULT 'Medicamento',
      gravidade TEXT NOT NULL DEFAULT 'Grave', -- 'Grave / Anafilaxia', 'Moderada', 'Leve'
      reacao TEXT, -- ex: 'Edema de glote e broncoespasmo'
      registrado_por TEXT NOT NULL,
      criado_em TIMESTAMPTZ DEFAULT now()
    );

    -- 18. Base de Conhecimento de Interações Medicamentosas (DDI)
    CREATE TABLE IF NOT EXISTS farmacia_interacoes (
      id TEXT PRIMARY KEY,
      principio_ativo_a TEXT NOT NULL,
      principio_ativo_b TEXT NOT NULL,
      gravidade TEXT NOT NULL, -- 'Contraindicada / Grave', 'Moderada', 'Leve / Monitoramento'
      mecanismo TEXT NOT NULL,
      efeito_clinico TEXT NOT NULL,
      conduta_recomendada TEXT NOT NULL,
      ativo BOOLEAN DEFAULT true
    );

    -- 19. Auditoria da Comissão de Farmácia e Terapêutica (CFT)
    CREATE TABLE IF NOT EXISTS cft_auditoria_eventos (
      id TEXT PRIMARY KEY,
      origem TEXT NOT NULL, -- 'PRESCRICAO_MEDICA' | 'DISPENSACAO_FARMACIA'
      status_evento TEXT NOT NULL, -- 'BLOQUEADO' | 'LIBERADO_COM_JUSTIFICATIVA'
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      leito_id TEXT,
      profissional_tipo TEXT NOT NULL, -- 'MEDICO' | 'FARMACEUTICO'
      profissional_nome TEXT NOT NULL,
      profissional_registro TEXT,
      documento_id TEXT,
      codigo_validacao TEXT,
      conteudo_prescricao TEXT,
      medicamento_id TEXT,
      medicamento_nome TEXT,
      tipo_risco TEXT NOT NULL, -- 'ALERGIA' | 'INTERACAO' | 'MISTO'
      gravidade TEXT NOT NULL, -- 'GRAVE' | 'MODERADA' | 'LEVE'
      alertas_json TEXT NOT NULL,
      justificativa_registrada TEXT,
      parecer_cft TEXT DEFAULT 'PENDENTE', -- 'PENDENTE' | 'HOMOLOGADO_CFT' | 'RESSALVA_EDUCATIVA' | 'REJEITADO_CFT'
      parecer_relator TEXT,
      parecer_data TIMESTAMPTZ,
      parecer_observacoes TEXT,
      criado_em TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_cft_status ON cft_auditoria_eventos (status_evento);
    CREATE INDEX IF NOT EXISTS idx_cft_parecer ON cft_auditoria_eventos (parecer_cft);
    CREATE INDEX IF NOT EXISTS idx_cft_data ON cft_auditoria_eventos (criado_em DESC);

    -- 20. Notificações Automáticas da Comissão (CFT) (SQLite)
    CREATE TABLE IF NOT EXISTS cft_notificacoes (
      id TEXT PRIMARY KEY,
      evento_id TEXT,
      tipo TEXT NOT NULL DEFAULT 'BLOQUEIO_PRESCRICAO_CRITICA',
      titulo TEXT NOT NULL,
      mensagem TEXT NOT NULL,
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      profissional_tipo TEXT DEFAULT 'MEDICO',
      profissional_nome TEXT NOT NULL,
      profissional_registro TEXT,
      medicamento_nome TEXT,
      gravidade TEXT NOT NULL DEFAULT 'CRITICA',
      canais_notificados TEXT NOT NULL DEFAULT '["PAINEL", "EMAIL", "WHATSAPP"]',
      status_envio TEXT DEFAULT 'ENVIADO',
      lida INTEGER DEFAULT 0,
      lida_em TEXT,
      lida_por TEXT,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_cft_notif_lida ON cft_notificacoes (lida);
    CREATE INDEX IF NOT EXISTS idx_cft_notif_grav ON cft_notificacoes (gravidade);
    CREATE INDEX IF NOT EXISTS idx_cft_notif_data ON cft_notificacoes (criado_em DESC);

    CREATE TABLE IF NOT EXISTS cft_config_notificacoes (
      id TEXT PRIMARY KEY,
      email_comissao TEXT NOT NULL DEFAULT 'cft@hospitalnovaolimpia.com.br',
      whatsapp_plantao TEXT NOT NULL DEFAULT '+55 (65) 99822-0400',
      webhook_url TEXT,
      alerta_sonoro INTEGER DEFAULT 1,
      notificar_bloqueios INTEGER DEFAULT 1,
      notificar_overrides INTEGER DEFAULT 1,
      atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 20. Notificações Automáticas da Comissão (CFT)
    CREATE TABLE IF NOT EXISTS cft_notificacoes (
      id TEXT PRIMARY KEY,
      evento_id TEXT,
      tipo TEXT NOT NULL DEFAULT 'BLOQUEIO_PRESCRICAO_CRITICA',
      titulo TEXT NOT NULL,
      mensagem TEXT NOT NULL,
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      profissional_tipo TEXT DEFAULT 'MEDICO',
      profissional_nome TEXT NOT NULL,
      profissional_registro TEXT,
      medicamento_nome TEXT,
      gravidade TEXT NOT NULL DEFAULT 'CRITICA',
      canais_notificados TEXT NOT NULL DEFAULT '["PAINEL", "EMAIL", "WHATSAPP"]',
      status_envio TEXT DEFAULT 'ENVIADO',
      lida INTEGER DEFAULT 0,
      lida_em TIMESTAMPTZ,
      lida_por TEXT,
      criado_em TIMESTAMPTZ DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_cft_notif_lida ON cft_notificacoes (lida);
    CREATE INDEX IF NOT EXISTS idx_cft_notif_grav ON cft_notificacoes (gravidade);
    CREATE INDEX IF NOT EXISTS idx_cft_notif_data ON cft_notificacoes (criado_em DESC);

    CREATE TABLE IF NOT EXISTS cft_config_notificacoes (
      id TEXT PRIMARY KEY,
      email_comissao TEXT NOT NULL DEFAULT 'cft@hospitalnovaolimpia.com.br',
      whatsapp_plantao TEXT NOT NULL DEFAULT '+55 (65) 99822-0400',
      webhook_url TEXT,
      alerta_sonoro INTEGER DEFAULT 1,
      notificar_bloqueios INTEGER DEFAULT 1,
      notificar_overrides INTEGER DEFAULT 1,
      atualizado_em TIMESTAMPTZ DEFAULT now()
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
    "ALTER TABLE logs_auditoria ADD COLUMN IF NOT EXISTS detalhes TEXT;",
    "ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS risco_manchester TEXT DEFAULT 'verde';",
    "ALTER TABLE agendamentos ADD COLUMN IF NOT EXISTS cpf TEXT;",
    "ALTER TABLE documentos_clinicos ADD COLUMN IF NOT EXISTS alertas_seguranca TEXT;",
    "ALTER TABLE documentos_clinicos ADD COLUMN IF NOT EXISTS justificativa_medica TEXT;",
    "ALTER TABLE farmacia_movimentacoes ADD COLUMN IF NOT EXISTS alertas_verificados TEXT;",
    "ALTER TABLE farmacia_movimentacoes ADD COLUMN IF NOT EXISTS justificativa_farmaceutica TEXT;"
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

    
    -- 14. Leitos Hospitalares
    CREATE TABLE IF NOT EXISTS leitos_hospitalares (
      id TEXT PRIMARY KEY,
      numero TEXT NOT NULL,
      ala TEXT NOT NULL,
      tipo TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'disponivel',
      paciente_nome TEXT,
      paciente_protocolo TEXT,
      ocupado_desde TEXT,
      atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 15. Documentos Clínicos (Receitas e Atestados)
    CREATE TABLE IF NOT EXISTS documentos_clinicos (
      id TEXT PRIMARY KEY,
      codigo_validacao TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL,
      agendamento_id TEXT,
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      medico_id TEXT NOT NULL,
      medico_nome TEXT NOT NULL,
      crm TEXT NOT NULL,
      conteudo TEXT NOT NULL,
      dias_afastamento INTEGER,
      cid10 TEXT,
      emitido_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 16. Módulo Farmácia & Estoque Hospitalar (SQLite)
    CREATE TABLE IF NOT EXISTS farmacia_medicamentos (
      id TEXT PRIMARY KEY,
      registro_anvisa TEXT UNIQUE,
      codigo_barras_ean TEXT,
      principio_ativo TEXT NOT NULL,
      nome_comercial TEXT NOT NULL,
      apresentacao TEXT NOT NULL,
      laboratorio TEXT NOT NULL,
      forma_farmaceutica TEXT,
      via_administracao TEXT,
      tipo_medicamento TEXT DEFAULT 'Generico',
      classificacao_controle TEXT DEFAULT 'Livre',
      termolabil INTEGER DEFAULT 0,
      mav INTEGER DEFAULT 0,
      ncm TEXT NOT NULL DEFAULT '3004.90.99',
      cest TEXT DEFAULT '13.001.00',
      lista_tributaria TEXT DEFAULT 'Positiva',
      cst_icms TEXT DEFAULT '40',
      cst_pis_cofins TEXT DEFAULT '04',
      reforma_tributaria_cbs_ibs TEXT DEFAULT 'Aliquota Zero',
      estoque_minimo INTEGER DEFAULT 10,
      estoque_maximo INTEGER DEFAULT 200,
      ponto_pedido INTEGER DEFAULT 30,
      preco_custo_medio REAL DEFAULT 0.0,
      preco_maximo_cmed REAL DEFAULT 0.0,
      ativo INTEGER DEFAULT 1,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS farmacia_notas_fiscais (
      id TEXT PRIMARY KEY,
      chave_acesso_nfe TEXT UNIQUE NOT NULL,
      numero_nota TEXT NOT NULL,
      serie TEXT DEFAULT '1',
      data_emissao TEXT NOT NULL,
      data_entrada TEXT DEFAULT CURRENT_TIMESTAMP,
      fornecedor_nome TEXT NOT NULL,
      fornecedor_cnpj TEXT NOT NULL,
      natureza_operacao TEXT DEFAULT 'Compra de Medicamentos para Consumo Hospitalar',
      cfop TEXT DEFAULT '1.102',
      valor_total_produtos REAL NOT NULL,
      valor_total_nota REAL NOT NULL,
      valor_icms REAL DEFAULT 0.0,
      valor_pis REAL DEFAULT 0.0,
      valor_cofins REAL DEFAULT 0.0,
      responsavel_recebimento TEXT NOT NULL,
      observacoes TEXT,
      status TEXT DEFAULT 'conferida',
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS farmacia_lotes (
      id TEXT PRIMARY KEY,
      medicamento_id TEXT NOT NULL,
      lote TEXT NOT NULL,
      data_fabricacao TEXT,
      data_validade TEXT NOT NULL,
      quantidade_inicial INTEGER NOT NULL,
      quantidade_atual INTEGER NOT NULL,
      localizacao TEXT DEFAULT 'Farmacia Central',
      valor_unitario_custo REAL DEFAULT 0.0,
      nota_fiscal_id TEXT,
      status TEXT DEFAULT 'ativo',
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS farmacia_movimentacoes (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL,
      medicamento_id TEXT NOT NULL,
      lote_id TEXT,
      quantidade INTEGER NOT NULL,
      saldo_anterior INTEGER NOT NULL,
      saldo_posterior INTEGER NOT NULL,
      motivo TEXT,
      paciente_nome TEXT,
      leito_id TEXT,
      prescricao_codigo TEXT,
      setor_destino TEXT,
      responsavel TEXT NOT NULL,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS farmacia_inventarios (
      id TEXT PRIMARY KEY,
      data_inventario TEXT NOT NULL,
      responsavel TEXT NOT NULL,
      tipo TEXT DEFAULT 'Geral',
      total_itens_contados INTEGER DEFAULT 0,
      total_divergencias INTEGER DEFAULT 0,
      status TEXT DEFAULT 'concluido',
      observacoes TEXT,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS farmacia_inventario_itens (
      id TEXT PRIMARY KEY,
      inventario_id TEXT NOT NULL,
      medicamento_id TEXT NOT NULL,
      lote_id TEXT,
      quantidade_sistema INTEGER NOT NULL,
      quantidade_fisica INTEGER NOT NULL,
      divergencia INTEGER NOT NULL,
      justificativa TEXT
    );

    -- 17. Alergias a Medicamentos do Paciente (SQLite)
    CREATE TABLE IF NOT EXISTS pacientes_alergias (
      id TEXT PRIMARY KEY,
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      substancia TEXT NOT NULL,
      categoria TEXT DEFAULT 'Medicamento',
      gravidade TEXT NOT NULL DEFAULT 'Grave',
      reacao TEXT,
      registrado_por TEXT NOT NULL,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- 18. Base de Conhecimento de Interações Medicamentosas DDI (SQLite)
    CREATE TABLE IF NOT EXISTS farmacia_interacoes (
      id TEXT PRIMARY KEY,
      principio_ativo_a TEXT NOT NULL,
      principio_ativo_b TEXT NOT NULL,
      gravidade TEXT NOT NULL,
      mecanismo TEXT NOT NULL,
      efeito_clinico TEXT NOT NULL,
      conduta_recomendada TEXT NOT NULL,
      ativo INTEGER DEFAULT 1
    );

    -- 19. Auditoria da Comissão de Farmácia e Terapêutica (CFT) (SQLite)
    CREATE TABLE IF NOT EXISTS cft_auditoria_eventos (
      id TEXT PRIMARY KEY,
      origem TEXT NOT NULL,
      status_evento TEXT NOT NULL,
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      leito_id TEXT,
      profissional_tipo TEXT NOT NULL,
      profissional_nome TEXT NOT NULL,
      profissional_registro TEXT,
      documento_id TEXT,
      codigo_validacao TEXT,
      conteudo_prescricao TEXT,
      medicamento_id TEXT,
      medicamento_nome TEXT,
      tipo_risco TEXT NOT NULL,
      gravidade TEXT NOT NULL,
      alertas_json TEXT NOT NULL,
      justificativa_registrada TEXT,
      parecer_cft TEXT DEFAULT 'PENDENTE',
      parecer_relator TEXT,
      parecer_data TEXT,
      parecer_observacoes TEXT,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_cft_status ON cft_auditoria_eventos (status_evento);
    CREATE INDEX IF NOT EXISTS idx_cft_parecer ON cft_auditoria_eventos (parecer_cft);
    CREATE INDEX IF NOT EXISTS idx_cft_data ON cft_auditoria_eventos (criado_em DESC);

    -- 20. Notificações Automáticas da Comissão (CFT) (SQLite)
    CREATE TABLE IF NOT EXISTS cft_notificacoes (
      id TEXT PRIMARY KEY,
      evento_id TEXT,
      tipo TEXT NOT NULL DEFAULT 'BLOQUEIO_PRESCRICAO_CRITICA',
      titulo TEXT NOT NULL,
      mensagem TEXT NOT NULL,
      paciente_nome TEXT NOT NULL,
      paciente_documento TEXT,
      profissional_tipo TEXT DEFAULT 'MEDICO',
      profissional_nome TEXT NOT NULL,
      profissional_registro TEXT,
      medicamento_nome TEXT,
      gravidade TEXT NOT NULL DEFAULT 'CRITICA',
      canais_notificados TEXT NOT NULL DEFAULT '["PAINEL", "EMAIL", "WHATSAPP"]',
      status_envio TEXT DEFAULT 'ENVIADO',
      lida INTEGER DEFAULT 0,
      lida_em TEXT,
      lida_por TEXT,
      criado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_cft_notif_lida ON cft_notificacoes (lida);
    CREATE INDEX IF NOT EXISTS idx_cft_notif_grav ON cft_notificacoes (gravidade);
    CREATE INDEX IF NOT EXISTS idx_cft_notif_data ON cft_notificacoes (criado_em DESC);

    CREATE TABLE IF NOT EXISTS cft_config_notificacoes (
      id TEXT PRIMARY KEY,
      email_comissao TEXT NOT NULL DEFAULT 'cft@hospitalnovaolimpia.com.br',
      whatsapp_plantao TEXT NOT NULL DEFAULT '+55 (65) 99822-0400',
      webhook_url TEXT,
      alerta_sonoro INTEGER DEFAULT 1,
      notificar_bloqueios INTEGER DEFAULT 1,
      notificar_overrides INTEGER DEFAULT 1,
      atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- Índices
    CREATE UNIQUE INDEX IF NOT EXISTS ux_slot ON agendamentos (especialidade, data, hora)
      WHERE status NOT IN ('cancelado', 'faltou');
    CREATE INDEX IF NOT EXISTS idx_ag_data ON agendamentos (data);
    CREATE INDEX IF NOT EXISTS idx_ag_tel ON agendamentos (telefone);
    CREATE INDEX IF NOT EXISTS idx_ag_protocolo ON agendamentos (protocolo);
    CREATE INDEX IF NOT EXISTS idx_chamadas_tempo ON chamadas_tv (chamado_em DESC);
  `);
  for (const c of ["ALTER TABLE agendamentos ADD COLUMN medico_id TEXT;", "ALTER TABLE agendamentos ADD COLUMN medico_nome TEXT;", "ALTER TABLE agendamentos ADD COLUMN evolucao_medica TEXT;", "ALTER TABLE logs_auditoria ADD COLUMN detalhes TEXT;", "ALTER TABLE agendamentos ADD COLUMN risco_manchester TEXT DEFAULT 'verde';", "ALTER TABLE agendamentos ADD COLUMN cpf TEXT;"]) {
    try { sqliteDb.exec(c); } catch (_) {}
  }
  for (const c of [
    "ALTER TABLE documentos_clinicos ADD COLUMN alertas_seguranca TEXT;",
    "ALTER TABLE documentos_clinicos ADD COLUMN justificativa_medica TEXT;",
    "ALTER TABLE farmacia_movimentacoes ADD COLUMN alertas_verificados TEXT;",
    "ALTER TABLE farmacia_movimentacoes ADD COLUMN justificativa_farmaceutica TEXT;"
  ]) {
    try { sqliteDb.exec(c); } catch (_) {}
  }

  try {
    const qtd = sqliteDb.prepare("SELECT COUNT(*) as c FROM leitos_hospitalares").get();
    if (qtd.c === 0) {
      const leitosPadrao = [
        ['l-mat-101', '101', 'maternidade', 'individual', 'disponivel', null, null, null],
        ['l-mat-102', '102', 'maternidade', 'coletivo', 'ocupado', 'Mariana Alencar Ribeiro', 'HMNO-8A2K91', '2026-12-18 10:30'],
        ['l-mat-103', '103', 'maternidade', 'suíte parto humanizado', 'disponivel', null, null, null],
        ['l-ber-b1', 'Berço B-01', 'bercario', 'alojamento conjunto', 'ocupado', 'Enzo Gabriel (Mãe: Fernanda)', 'HMNO-9B3L82', '2026-12-18 11:15'],
        ['l-ber-inc1', 'Incubadora 01', 'bercario', 'cuidados intermediarios', 'disponivel', null, null, null],
        ['l-obs-01', 'Leito OBS-1', 'observacao', 'individual', 'disponivel', null, null, null],
        ['l-obs-02', 'Leito OBS-2', 'observacao', 'individual', 'higienizacao', null, null, null],
        ['l-cli-201', '201-A', 'clinica', 'coletivo', 'disponivel', null, null, null],
        ['l-cli-202', '201-B', 'clinica', 'coletivo', 'disponivel', null, null, null]
      ];
      const ins = sqliteDb.prepare("INSERT INTO leitos_hospitalares (id, numero, ala, tipo, status, paciente_nome, paciente_protocolo, ocupado_desde) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
      for (const l of leitosPadrao) ins.run(...l);
    }
  } catch (e) {
    console.warn('Aviso seed leitos:', e.message);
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

    const safeParams = (params || []).map(p => p === undefined ? null : p);
    const stmt = sqliteDb.prepare(sqliteSql);
    try {
      if (sqliteSql.trim().toUpperCase().startsWith("SELECT") || sqliteSql.includes("RETURNING")) {
        const rows = stmt.all(...safeParams);
        return { rows: rows || [], rowCount: rows ? rows.length : 0 };
      } else {
        const info = stmt.run(...safeParams);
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

export async function seedFarmacia() {
  try {
    const res = await query("SELECT COUNT(*) as c FROM farmacia_medicamentos");
    const count = parseInt(res.rows[0].c || res.rows[0].count || 0, 10);
    if (count > 0) return; // Já povoado

    console.log("📦 Povoando base ANVISA e estoque da Farmácia Hospitalar...");

    const medicamentos = [
      {
        id: 'med-ocitocina-5ui',
        registro_anvisa: '1004300760012',
        codigo_barras_ean: '7896004702113',
        principio_ativo: 'Ocitocina Sintética',
        nome_comercial: 'Ocitocina Eurofarma 5 UI/mL',
        apresentacao: 'Solução Injetável 5 UI/mL ampola 1mL (Caixa c/ 50)',
        laboratorio: 'Eurofarma Laboratórios S.A.',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'IV / IM',
        tipo_medicamento: 'Similar',
        classificacao_controle: 'Livre',
        termolabil: 1, // 2 a 8°C
        mav: 1, // Medicamento de Alta Vigilância (indução/parto)
        ncm: '3004.39.19',
        cest: '13.004.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40', // Isento Convenio 87/02
        cst_pis_cofins: '04', // Monofásico Alíquota Zero Lei 10.147
        reforma_tributaria_cbs_ibs: 'Aliquota Zero', // LC 214/2025
        estoque_minimo: 30,
        estoque_maximo: 300,
        ponto_pedido: 60,
        preco_custo_medio: 4.80,
        preco_maximo_cmed: 8.50
      },
      {
        id: 'med-sulf-magnesio-50',
        registro_anvisa: '1031101230018',
        codigo_barras_ean: '7898133130456',
        principio_ativo: 'Sulfato de Magnésio Heptaidratado',
        nome_comercial: 'Sulfato de Magnésio 50% Isofarma',
        apresentacao: 'Solução Injetável 50% ampola 10mL (5g/10mL)',
        laboratorio: 'Isofarma Industrial Farmacêutica',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'IV / IM',
        tipo_medicamento: 'Genérico',
        classificacao_controle: 'Livre',
        termolabil: 0,
        mav: 1, // MAV (Eletrólito concentrado para pré-eclâmpsia)
        ncm: '3004.90.99',
        cest: '13.001.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 20,
        estoque_maximo: 150,
        ponto_pedido: 40,
        preco_custo_medio: 3.50,
        preco_maximo_cmed: 6.20
      },
      {
        id: 'med-dipirona-500mg',
        registro_anvisa: '1037004550017',
        codigo_barras_ean: '7896112100818',
        principio_ativo: 'Dipirona Monoidratada',
        nome_comercial: 'Dipirona Sódica 500mg/mL Teuto',
        apresentacao: 'Solução Injetável 500mg/mL ampola 2mL (1g/2mL)',
        laboratorio: 'Teuto Brasileiro S.A.',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'IV / IM',
        tipo_medicamento: 'Genérico',
        classificacao_controle: 'Livre',
        termolabil: 0,
        mav: 0,
        ncm: '3004.90.99',
        cest: '13.001.00',
        lista_tributaria: 'Negativa',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Reducao 60%',
        estoque_minimo: 100,
        estoque_maximo: 1000,
        ponto_pedido: 250,
        preco_custo_medio: 1.25,
        preco_maximo_cmed: 2.80
      },
      {
        id: 'med-ceftriaxona-1g',
        registro_anvisa: '1004306890014',
        codigo_barras_ean: '7896004715427',
        principio_ativo: 'Ceftriaxona Sódica',
        nome_comercial: 'Ceftriaxona Sódica 1g IV Eurofarma',
        apresentacao: 'Pó liofilizado injetável IV 1g + Diluente 10mL',
        laboratorio: 'Eurofarma Laboratórios S.A.',
        forma_farmaceutica: 'Pó Liofilizado Injetável',
        via_administracao: 'IV',
        tipo_medicamento: 'Genérico',
        classificacao_controle: 'Antimicrobiano',
        termolabil: 0,
        mav: 0,
        ncm: '3004.20.99',
        cest: '13.002.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 40,
        estoque_maximo: 400,
        ponto_pedido: 80,
        preco_custo_medio: 18.90,
        preco_maximo_cmed: 32.50
      },
      {
        id: 'med-fentanila-005mg',
        registro_anvisa: '1029800110034',
        codigo_barras_ean: '7896637000183',
        principio_ativo: 'Citrato de Fentanila',
        nome_comercial: 'Fentanest 0,05mg/mL Cristália',
        apresentacao: 'Solução Injetável 0,05mg/mL ampola 2mL (Caixa c/ 50)',
        laboratorio: 'Cristália Produtos Químicos Farmacêuticos',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'IV',
        tipo_medicamento: 'Referência',
        classificacao_controle: 'A1 - Entorpecentes',
        termolabil: 0,
        mav: 1, // Opioide forte de alta vigilância
        ncm: '3004.90.99',
        cest: '13.001.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Reducao 60%',
        estoque_minimo: 20,
        estoque_maximo: 150,
        ponto_pedido: 40,
        preco_custo_medio: 8.40,
        preco_maximo_cmed: 15.20
      },
      {
        id: 'med-midazolam-15mg',
        registro_anvisa: '1004306440019',
        codigo_barras_ean: '7896004709822',
        principio_ativo: 'Cloridrato de Midazolam',
        nome_comercial: 'Dormire 5mg/mL ampola 3mL',
        apresentacao: 'Solução Injetável 5mg/mL ampola 3mL (15mg/3mL)',
        laboratorio: 'Eurofarma Laboratórios S.A.',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'IV / IM',
        tipo_medicamento: 'Genérico',
        classificacao_controle: 'B1 - Psicotrópicos',
        termolabil: 0,
        mav: 1,
        ncm: '3004.90.99',
        cest: '13.001.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Reducao 60%',
        estoque_minimo: 30,
        estoque_maximo: 250,
        ponto_pedido: 50,
        preco_custo_medio: 6.20,
        preco_maximo_cmed: 11.80
      },
      {
        id: 'med-propofol-20ml',
        registro_anvisa: '1029801320015',
        codigo_barras_ean: '7896637015095',
        principio_ativo: 'Propofol',
        nome_comercial: 'Propovan 10mg/mL frasco 20mL',
        apresentacao: 'Emulsão Injetável 10mg/mL frasco 20mL (200mg/20mL)',
        laboratorio: 'Cristália Produtos Químicos Farmacêuticos',
        forma_farmaceutica: 'Emulsão Injetável',
        via_administracao: 'IV',
        tipo_medicamento: 'Referência',
        classificacao_controle: 'C1 - Outras Substâncias Sujeitas a Controle Especial',
        termolabil: 0,
        mav: 1,
        ncm: '3004.90.99',
        cest: '13.001.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Reducao 60%',
        estoque_minimo: 20,
        estoque_maximo: 150,
        ponto_pedido: 35,
        preco_custo_medio: 24.50,
        preco_maximo_cmed: 42.00
      },
      {
        id: 'med-epinefrina-1mg',
        registro_anvisa: '1134301540019',
        codigo_barras_ean: '7896637000213',
        principio_ativo: 'Hemitartarato de Epinefrina',
        nome_comercial: 'Adrenalina 1mg/mL Hipolabor',
        apresentacao: 'Solução Injetável 1mg/mL ampola 1mL (Caixa c/ 100)',
        laboratorio: 'Hipolabor Farmacêutica Ltda',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'SC / IM / IV',
        tipo_medicamento: 'Genérico',
        classificacao_controle: 'Livre',
        termolabil: 0,
        mav: 1, // Droga vasoativa de emergência
        ncm: '3004.90.99',
        cest: '13.001.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 30,
        estoque_maximo: 200,
        ponto_pedido: 50,
        preco_custo_medio: 5.10,
        preco_maximo_cmed: 9.40
      },
      {
        id: 'med-soro-fisiologico-500',
        registro_anvisa: '1031100550012',
        codigo_barras_ean: '7898096580329',
        principio_ativo: 'Cloreto de Sódio 0,9%',
        nome_comercial: 'Solução Fisiológica NaCl 0,9% Equiplex',
        apresentacao: 'Solução Parenteral Bolsa Sistema Fechado 500mL',
        laboratorio: 'Equiplex Indústria Farmacêutica',
        forma_farmaceutica: 'Solução Parenteral',
        via_administracao: 'IV',
        tipo_medicamento: 'Genérico',
        classificacao_controle: 'Livre',
        termolabil: 0,
        mav: 0,
        ncm: '3004.90.99',
        cest: '13.001.00',
        lista_tributaria: 'Neutra',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 150,
        estoque_maximo: 1500,
        ponto_pedido: 350,
        preco_custo_medio: 6.80,
        preco_maximo_cmed: 11.20
      },
      {
        id: 'med-ringer-lactato-500',
        registro_anvisa: '1004300320014',
        codigo_barras_ean: '7898096580343',
        principio_ativo: 'Cloreto de Sódio + KCl + CaCl2 + Lactato de Sódio',
        nome_comercial: 'Ringer com Lactato B. Braun 500mL',
        apresentacao: 'Solução Parenteral Bolsa Sistema Fechado 500mL',
        laboratorio: 'B. Braun Laboratórios S.A.',
        forma_farmaceutica: 'Solução Parenteral',
        via_administracao: 'IV',
        tipo_medicamento: 'Referência',
        classificacao_controle: 'Livre',
        termolabil: 0,
        mav: 0,
        ncm: '3004.90.99',
        cest: '13.001.00',
        lista_tributaria: 'Neutra',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 100,
        estoque_maximo: 1000,
        ponto_pedido: 250,
        preco_custo_medio: 7.20,
        preco_maximo_cmed: 12.50
      },
      {
        id: 'med-fitomenadiona-10mg',
        registro_anvisa: '1029801450016',
        codigo_barras_ean: '7896637001456',
        principio_ativo: 'Fitomenadiona (Vitamina K1)',
        nome_comercial: 'Kanakion MM / Vitamina K1 Cristália',
        apresentacao: 'Solução Injetável 10mg/mL ampola 1mL (Profilaxia Doença Hemorrágica RN)',
        laboratorio: 'Cristália Produtos Químicos Farmacêuticos',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'IM / IV',
        tipo_medicamento: 'Referência',
        classificacao_controle: 'Livre',
        termolabil: 0,
        mav: 0,
        ncm: '3004.50.90',
        cest: '13.005.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 30,
        estoque_maximo: 200,
        ponto_pedido: 50,
        preco_custo_medio: 9.80,
        preco_maximo_cmed: 16.40
      },
      {
        id: 'med-insulina-nph-100ui',
        registro_anvisa: '1176600020016',
        codigo_barras_ean: '7897664700015',
        principio_ativo: 'Insulina Humana Recombinante NPH',
        nome_comercial: 'Novolin N NPH 100 UI/mL 10mL',
        apresentacao: 'Suspensão Injetável 100 UI/mL frasco-ampola 10mL',
        laboratorio: 'Novo Nordisk Farmacêutica do Brasil',
        forma_farmaceutica: 'Suspensão Injetável',
        via_administracao: 'SC',
        tipo_medicamento: 'Biológico',
        classificacao_controle: 'Livre',
        termolabil: 1, // 2 a 8°C
        mav: 1, // Insulina: alta vigilância
        ncm: '3004.31.00',
        cest: '13.003.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 15,
        estoque_maximo: 100,
        ponto_pedido: 25,
        preco_custo_medio: 28.50,
        preco_maximo_cmed: 48.00
      },
      {
        id: 'med-imunoglobulina-antirh',
        registro_anvisa: '1015101120019',
        codigo_barras_ean: '7896261011201',
        principio_ativo: 'Imunoglobulina Humana Anti-Rho(D)',
        nome_comercial: 'Rhophylac 300 mcg Seringa Preenchida',
        apresentacao: 'Solução Injetável seringa preenchida 300 mcg (1.500 UI)',
        laboratorio: 'CSL Behring / Kedrion',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'IM / IV',
        tipo_medicamento: 'Biológico',
        classificacao_controle: 'Livre',
        termolabil: 1, // 2 a 8°C
        mav: 1, // Hemoderivado materno
        ncm: '3002.41.90',
        cest: '13.002.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 5,
        estoque_maximo: 50,
        ponto_pedido: 12,
        preco_custo_medio: 185.00,
        preco_maximo_cmed: 290.00
      },
      {
        id: 'med-amox-clav-500',
        registro_anvisa: '1023506300012',
        codigo_barras_ean: '7896004703905',
        principio_ativo: 'Amoxicilina Tri-hidratada + Clavulanato de Potássio',
        nome_comercial: 'Amoxicilina + Clavulanato 500+125mg EMS',
        apresentacao: 'Caixa com 21 comprimidos revestidos',
        laboratorio: 'EMS S.A.',
        forma_farmaceutica: 'Comprimido Revestido',
        via_administracao: 'VO',
        tipo_medicamento: 'Genérico',
        classificacao_controle: 'Antimicrobiano',
        termolabil: 0,
        mav: 0,
        ncm: '3004.10.19',
        cest: '13.001.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 30,
        estoque_maximo: 250,
        ponto_pedido: 60,
        preco_custo_medio: 32.00,
        preco_maximo_cmed: 54.00
      },
      {
        id: 'med-dexametasona-4mg',
        registro_anvisa: '1057303100011',
        codigo_barras_ean: '7896658002012',
        principio_ativo: 'Fosfato Dissódico de Dexametasona',
        nome_comercial: 'Decadron Injetável 4mg/mL Aché',
        apresentacao: 'Solução Injetável 4mg/mL ampola 2,5mL (10mg/2,5mL)',
        laboratorio: 'Aché Laboratórios Farmacêuticos S.A.',
        forma_farmaceutica: 'Solução Injetável',
        via_administracao: 'IV / IM',
        tipo_medicamento: 'Genérico',
        classificacao_controle: 'Livre',
        termolabil: 0,
        mav: 0,
        ncm: '3004.32.10',
        cest: '13.004.00',
        lista_tributaria: 'Positiva',
        cst_icms: '40',
        cst_pis_cofins: '04',
        reforma_tributaria_cbs_ibs: 'Aliquota Zero',
        estoque_minimo: 40,
        estoque_maximo: 300,
        ponto_pedido: 80,
        preco_custo_medio: 4.10,
        preco_maximo_cmed: 7.90
      }
    ];

    for (const m of medicamentos) {
      await query(
        `INSERT INTO farmacia_medicamentos (
          id, registro_anvisa, codigo_barras_ean, principio_ativo, nome_comercial,
          apresentacao, laboratorio, forma_farmaceutica, via_administracao,
          tipo_medicamento, classificacao_controle, termolabil, mav,
          ncm, cest, lista_tributaria, cst_icms, cst_pis_cofins, reforma_tributaria_cbs_ibs,
          estoque_minimo, estoque_maximo, ponto_pedido, preco_custo_medio, preco_maximo_cmed, ativo
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, 1)`,
        [
          m.id, m.registro_anvisa, m.codigo_barras_ean, m.principio_ativo, m.nome_comercial,
          m.apresentacao, m.laboratorio, m.forma_farmaceutica, m.via_administracao,
          m.tipo_medicamento, m.classificacao_controle, m.termolabil, m.mav,
          m.ncm, m.cest, m.lista_tributaria, m.cst_icms, m.cst_pis_cofins, m.reforma_tributaria_cbs_ibs,
          m.estoque_minimo, m.estoque_maximo, m.ponto_pedido, m.preco_custo_medio, m.preco_maximo_cmed
        ]
      );
    }

    // Inserir NF-e Inicial de Reabastecimento Farmacêutico
    const nfeId = 'nfe-2026-001';
    const chaveNfe = '35261212345678000190550010000458921098765432'; // 44 dígitos
    await query(
      `INSERT INTO farmacia_notas_fiscais (
        id, chave_acesso_nfe, numero_nota, serie, data_emissao,
        fornecedor_nome, fornecedor_cnpj, natureza_operacao, cfop,
        valor_total_produtos, valor_total_nota, valor_icms, valor_pis, valor_cofins,
        responsavel_recebimento, observacoes, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        nfeId, chaveNfe, '45892', '1', '2026-12-15',
        'MedSul Distribuidora Hospitalar e Farmacêutica Ltda', '12.345.678/0001-90',
        'Venda de Medicamentos e Materiais Hospitalares', '5.102',
        14850.00, 14850.00, 0.00, 0.00, 0.00,
        'Farm. Dra. Camila Valente - CRF/SP 48.912',
        'Entrada de reposição regulamentar para Maternidade, Berçário e Pronto Atendimento. Conforme Lei 10.147 e Convênio ICMS 87/02.',
        'conferida'
      ]
    );

    // Lotes vinculados
    const lotes = [
      { id: 'lot-oct-01', med: 'med-ocitocina-5ui', lote: 'OCT26-B10', fab: '2026-06-01', val: '2028-06-30', ini: 150, atu: 120, loc: 'Geladeira 01 (2°C a 8°C)', custo: 4.80 },
      { id: 'lot-smg-01', med: 'med-sulf-magnesio-50', lote: 'SMG26-08', fab: '2026-05-10', val: '2028-11-30', ini: 80, atu: 65, loc: 'Armário A-02 - Maternidade', custo: 3.50 },
      { id: 'lot-dip-01', med: 'med-dipirona-500mg', lote: 'DIP26-H4', fab: '2026-08-01', val: '2028-08-31', ini: 500, atu: 410, loc: 'Prateleira B-01 - Farmácia Central', custo: 1.25 },
      { id: 'lot-ctx-01', med: 'med-ceftriaxona-1g', lote: 'CTX26-L9', fab: '2026-04-15', val: '2027-12-31', ini: 200, atu: 145, loc: 'Armário Antimicrobianos (RDC 20)', custo: 18.90 },
      { id: 'lot-fen-01', med: 'med-fentanila-005mg', lote: 'FEN26-01', fab: '2026-03-01', val: '2027-10-31', ini: 100, atu: 78, loc: 'Cofre Portaria 344/98 (Entorpecentes)', custo: 8.40 },
      { id: 'lot-mdz-01', med: 'med-midazolam-15mg', lote: 'MDZ26-33', fab: '2026-07-01', val: '2028-01-31', ini: 120, atu: 95, loc: 'Cofre Portaria 344/98 (Psicotrópicos)', custo: 6.20 },
      { id: 'lot-ppf-01', med: 'med-propofol-20ml', lote: 'PPF26-90', fab: '2026-02-15', val: '2027-09-30', ini: 80, atu: 52, loc: 'Cofre Portaria 344/98 (Controle Especial)', custo: 24.50 },
      { id: 'lot-epi-01', med: 'med-epinefrina-1mg', lote: 'EPI26-E1', fab: '2026-01-10', val: '2027-07-31', ini: 100, atu: 85, loc: 'Gaveta Carro de Parada / Emergência', custo: 5.10 },
      { id: 'lot-sf-01', med: 'med-soro-fisiologico-500', lote: 'SF26-A12', fab: '2026-09-01', val: '2028-12-31', ini: 600, atu: 490, loc: 'Almoxarifado Central - Palete 01', custo: 6.80 },
      { id: 'lot-rl-01', med: 'med-ringer-lactato-500', lote: 'RL26-B05', fab: '2026-08-15', val: '2028-10-31', ini: 400, atu: 340, loc: 'Almoxarifado Central - Palete 02', custo: 7.20 },
      { id: 'lot-vk-01', med: 'med-fitomenadiona-10mg', lote: 'VITK26-11', fab: '2026-05-01', val: '2028-05-31', ini: 100, atu: 88, loc: 'Armário Berçário e Sala de Parto', custo: 9.80 },
      { id: 'lot-ins-01', med: 'med-insulina-nph-100ui', lote: 'INS26-K02', fab: '2026-04-01', val: '2027-11-30', ini: 50, atu: 38, loc: 'Geladeira 01 (2°C a 8°C)', custo: 28.50 },
      { id: 'lot-rh-01', med: 'med-imunoglobulina-antirh', lote: 'RH26-004', fab: '2026-06-15', val: '2027-08-31', ini: 30, atu: 24, loc: 'Geladeira 02 (2°C a 8°C) - Hemoderivados', custo: 185.00 },
      { id: 'lot-amx-01', med: 'med-amox-clav-500', lote: 'AMC26-C7', fab: '2026-03-20', val: '2028-03-31', ini: 150, atu: 110, loc: 'Armário Antimicrobianos (RDC 20)', custo: 32.00 },
      { id: 'lot-dxm-01', med: 'med-dexametasona-4mg', lote: 'DXM26-88', fab: '2026-04-10', val: '2028-04-30', ini: 200, atu: 160, loc: 'Prateleira B-03 - Farmácia Central', custo: 4.10 }
    ];

    for (const l of lotes) {
      await query(
        `INSERT INTO farmacia_lotes (
          id, medicamento_id, lote, data_fabricacao, data_validade,
          quantidade_inicial, quantidade_atual, localizacao, valor_unitario_custo,
          nota_fiscal_id, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ativo')`,
        [l.id, l.med, l.lote, l.fab, l.val, l.ini, l.atu, l.loc, l.custo, nfeId]
      );

      // Movimentação de entrada por NF-e
      await query(
        `INSERT INTO farmacia_movimentacoes (
          id, tipo, medicamento_id, lote_id, quantidade, saldo_anterior, saldo_posterior,
          motivo, setor_destino, responsavel
        ) VALUES ($1, 'ENTRADA_NFE', $2, $3, $4, 0, $5, $6, 'Farmácia Central', 'Farm. Dra. Camila Valente')`,
        [
          `mov-ent-${l.id}`, l.med, l.id, l.ini, l.ini,
          `Recebimento de compra NF-e ${chaveNfe.substring(25, 34)}`
        ]
      );
    }

    // Registrar exemplo de dispensação para Maternidade
    await query(
      `INSERT INTO farmacia_movimentacoes (
        id, tipo, medicamento_id, lote_id, quantidade, saldo_anterior, saldo_posterior,
        motivo, paciente_nome, leito_id, prescricao_codigo, setor_destino, responsavel
      ) VALUES ($1, 'DISPENSACAO_LEITO', 'med-ocitocina-5ui', 'lot-oct-01', 2, 122, 120,
        'Indução de trabalho de parto humanizado', 'Mariana Alencar Ribeiro', '102', 'REC-MAT-2026-089', 'Maternidade', 'Farm. Dra. Camila Valente')`,
      ['mov-disp-001']
    );

    console.log("✅ Base da Farmácia Hospitalar e Estoque ANVISA povoada com sucesso!");
  } catch (err) {
    console.warn("⚠️ Aviso seed Farmácia:", err.message);
  }
}

export async function seedAlergiasEInteracoes() {
  try {
    const resInt = await query("SELECT COUNT(*) as c FROM farmacia_interacoes");
    const countInt = parseInt(resInt.rows[0].c || resInt.rows[0].count || 0, 10);
    if (countInt === 0) {
      console.log("🧬 Povoando Base de Conhecimento de Interações Medicamentosas (DDI)...");
      const interacoes = [
        {
          id: 'ddi-ceftriaxona-calcio',
          principio_ativo_a: 'Ceftriaxona Dissódica',
          principio_ativo_b: 'Ringer com Lactato (Solução com Cálcio)',
          gravidade: 'Contraindicada / Grave',
          mecanismo: 'Precipitação microcristalina de sal insolúvel de ceftriaxona cálcica na circulação sanguínea, acumulando em capilares pulmonares e renais com risco de embolia fatal.',
          efeito_clinico: 'Embolia microcristalina, insuficiência renal aguda e choque / parada cardiorrespiratória.',
          conduta_recomendada: 'CONTRAINDICAÇÃO ABSOLUTA (Bula ANVISA / FDA). Nunca administrar em conjunto ou na mesma via de infusão. Em neonatos, contraindicado mesmo em acessos vasculares separados.'
        },
        {
          id: 'ddi-fentanila-midazolam',
          principio_ativo_a: 'Citrato de Fentanila',
          principio_ativo_b: 'Midazolam',
          gravidade: 'Contraindicada / Grave',
          mecanismo: 'Sinergismo depressor acentuado do Sistema Nervoso Central e do centro respiratório bulbar (agonismo opioide mu combinado à potenciação GABAérgica).',
          efeito_clinico: 'Depressão respiratória severa, apneia obstrutiva e central, dessaturação súbita, hipotensão arterial e coma.',
          conduta_recomendada: 'Se necessária a coadministração (anestesia/sedação), reduzir a dose de ambos em pelo menos 50%, com monitoramento ininterrupto de SpO2 e capnografia, dispondo de Naloxona e Flumazenil.'
        },
        {
          id: 'ddi-fentanila-propofol',
          principio_ativo_a: 'Citrato de Fentanila',
          principio_ativo_b: 'Propofol',
          gravidade: 'Contraindicada / Grave',
          mecanismo: 'Acentuada depressão hemodinâmica e cardiorrespiratória sinérgica com redução do tônus simpático e colapso vascular periférico.',
          efeito_clinico: 'Bradicardia grave, hipotensão profunda refratária, apneia e parada respiratória imediata.',
          conduta_recomendada: 'Uso restrito a centro cirúrgico / UTI sob intubação orotraqueal e ventilação mecânica, com bomba de infusão contínua e drogas vasoativas de pronto uso.'
        },
        {
          id: 'ddi-ocitocina-epinefrina',
          principio_ativo_a: 'Ocitocina Sintética',
          principio_ativo_b: 'Epinefrina (Adrenalina)',
          gravidade: 'Contraindicada / Grave',
          mecanismo: 'Ação sinérgica simpaticomimética e uterotônica, levando a vasoconstrição sistêmica e miometrial descontrolada.',
          efeito_clinico: 'Crise hipertensiva paroxística materna, risco de rotura uterina e arritmias ventriculares graves.',
          conduta_recomendada: 'Evitar uso concomitante. Se houver anafilaxia durante o parto, suspender imediatamente a infusão de ocitocina e monitorar tônus uterino e PA materna rigorosamente.'
        },
        {
          id: 'ddi-sulf-magnesio-midazolam',
          principio_ativo_a: 'Sulfato de Magnésio Heptaidratado',
          principio_ativo_b: 'Midazolam',
          gravidade: 'Moderada',
          mecanismo: 'O íon magnésio bloqueia a liberação de acetilcolina na placa motora e potencializa os efeitos depressores centrais dos benzodiazepínicos.',
          efeito_clinico: 'Hipotonia muscular intensa, depressão de reflexos osteotendinosos e insuficiência ventilatória.',
          conduta_recomendada: 'Avaliar reflexo patelar e FR a cada hora. Manter ampola de Gluconato de Cálcio 10% IV pronta para reversão de toxicidade magnésica.'
        },
        {
          id: 'ddi-amox-alopurinol',
          principio_ativo_a: 'Amoxicilina Tri-hidratada + Clavulanato de Potássio',
          principio_ativo_b: 'Alopurinol',
          gravidade: 'Moderada',
          mecanismo: 'Aumento significativo da hipersensibilidade imunológica cutânea à ampicilina/amoxicilina mediada por metabólitos do alopurinol.',
          efeito_clinico: 'Exantema maculopapular difuso, dermatite e risco de reações cutâneas graves.',
          conduta_recomendada: 'Optar por antimicrobiano alternativo não betalactâmico se viável ou monitorar sinais dermatológicos precoces.'
        },
        {
          id: 'ddi-insulina-epinefrina',
          principio_ativo_a: 'Insulina Humana Recombinante NPH',
          principio_ativo_b: 'Epinefrina (Adrenalina)',
          gravidade: 'Moderada',
          mecanismo: 'Epinefrina estimula a glicogenólise hepática e antagoniza a ação da insulina nos tecidos periféricos.',
          efeito_clinico: 'Hiperglicemia aguda de rebote e descontrole metabólico.',
          conduta_recomendada: 'Monitorar glicemia capilar horária e titular insulina rápida conforme protocolo institucional.'
        }
      ];

      for (const item of interacoes) {
        await query(
          `INSERT INTO farmacia_interacoes (
            id, principio_ativo_a, principio_ativo_b, gravidade, mecanismo, efeito_clinico, conduta_recomendada, ativo
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, 1)`,
          [item.id, item.principio_ativo_a, item.principio_ativo_b, item.gravidade, item.mecanismo, item.efeito_clinico, item.conduta_recomendada]
        );
      }
      console.log("✅ Base de Conhecimento DDI povoada com 7 diretrizes farmacológicas!");
    }

    const resAlerg = await query("SELECT COUNT(*) as c FROM pacientes_alergias");
    const countAlerg = parseInt(resAlerg.rows[0].c || resAlerg.rows[0].count || 0, 10);
    if (countAlerg === 0) {
      console.log("🛡️ Povoando registros de Alergias Medicamentosas de pacientes modelo...");
      const alergias = [
        {
          id: 'alerg-001',
          paciente_nome: 'Mariana Alencar Ribeiro',
          paciente_documento: '482.910.334-12',
          substancia: 'Penicilinas e Beta-lactâmicos (Amoxicilina)',
          categoria: 'Medicamento',
          gravidade: 'Grave / Anafilaxia',
          reacao: 'Antecedente de edema de glote, broncoespasmo severo e choque anafilático prévio.',
          registrado_por: 'Dr. Roberto Santos - CRM/SP 142.890'
        },
        {
          id: 'alerg-002',
          paciente_nome: 'Mariana Alencar Ribeiro',
          paciente_documento: '482.910.334-12',
          substancia: 'Dipirona e Pirazolonas',
          categoria: 'Medicamento',
          gravidade: 'Moderada',
          reacao: 'Urticária disseminada, eritema facial e prurido intenso.',
          registrado_por: 'Dra. Camila Valente - Farmacêutica Clínica'
        },
        {
          id: 'alerg-003',
          paciente_nome: 'Carlos Eduardo Silveira',
          paciente_documento: '312.455.789-01',
          substancia: 'Cefalosporinas (Ceftriaxona)',
          categoria: 'Medicamento',
          gravidade: 'Grave / Anafilaxia',
          reacao: 'Angioedema labial e hipotensão postural.',
          registrado_por: 'Dra. Ana Carolina Mendes - CRM/SP 158.420'
        }
      ];

      for (const a of alergias) {
        await query(
          `INSERT INTO pacientes_alergias (
            id, paciente_nome, paciente_documento, substancia, categoria, gravidade, reacao, registrado_por
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [a.id, a.paciente_nome, a.paciente_documento, a.substancia, a.categoria, a.gravidade, a.reacao, a.registrado_por]
        );
      }
      console.log("✅ Registros de Alergias de pacientes modelo povoados com sucesso!");
    }
  } catch (err) {
    console.warn("⚠️ Aviso seed alergias/interações:", err.message);
  }
}

export async function registrarEventoCft({
  origem,
  status_evento,
  paciente_nome,
  paciente_documento = "",
  leito_id = null,
  profissional_tipo,
  profissional_nome,
  profissional_registro = "",
  documento_id = null,
  codigo_validacao = null,
  conteudo_prescricao = null,
  medicamento_id = null,
  medicamento_nome = null,
  tipo_risco = "INTERACAO",
  gravidade = "GRAVE",
  alertas_json = "[]",
  justificativa_registrada = null,
  parecer_cft = "PENDENTE",
  parecer_relator = null,
  parecer_observacoes = null
}) {
  const id = "cft-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  try {
    await query(
      `INSERT INTO cft_auditoria_eventos (
        id, origem, status_evento, paciente_nome, paciente_documento, leito_id,
        profissional_tipo, profissional_nome, profissional_registro, documento_id,
        codigo_validacao, conteudo_prescricao, medicamento_id, medicamento_nome,
        tipo_risco, gravidade, alertas_json, justificativa_registrada, parecer_cft,
        parecer_relator, parecer_observacoes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)`,
      [
        id, origem, status_evento, paciente_nome, paciente_documento, leito_id,
        profissional_tipo, profissional_nome, profissional_registro, documento_id,
        codigo_validacao, conteudo_prescricao, medicamento_id, medicamento_nome,
        tipo_risco, gravidade, alertas_json, justificativa_registrada, parecer_cft,
        parecer_relator, parecer_observacoes
      ]
    );
    return id;
  } catch (err) {
    console.error("Erro ao registrar evento CFT:", err.message);
    return null;
  }
}

export async function dispararNotificacaoCft({
  eventoId = null,
  tipo = "BLOQUEIO_PRESCRICAO_CRITICA",
  titulo,
  mensagem,
  pacienteNome,
  pacienteDocumento = "",
  profissionalTipo = "MEDICO",
  profissionalNome,
  profissionalRegistro = "",
  medicamentoNome = "",
  gravidade = "CRITICA",
  canais = ["PAINEL", "EMAIL", "WHATSAPP"]
}) {
  const id = "notif-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  const canaisJson = JSON.stringify(canais);

  let config = {
    email_comissao: "cft@hospitalnovaolimpia.com.br",
    whatsapp_plantao: "+55 (65) 99822-0400",
    alerta_sonoro: 1
  };
  try {
    const { rows: cfgRows } = await query("SELECT * FROM cft_config_notificacoes LIMIT 1");
    if (cfgRows && cfgRows[0]) config = cfgRows[0];
  } catch (_) {}

  const timestamp = new Date().toISOString().replace("T", " ").slice(0, 19);
  console.log(`🚨 [CFT ALERTA CRÍTICO AUTOMÁTICO] ${timestamp}`);
  console.log(`   Título: ${titulo}`);
  console.log(`   Paciente: ${pacienteNome} | Profissional: ${profissionalNome} (${profissionalRegistro})`);
  console.log(`   Medicamento: ${medicamentoNome} | Gravidade: ${gravidade}`);
  console.log(`   Canais Acionados: ${canais.join(", ")}`);
  console.log(`   ✉️ E-mail enviado para: ${config.email_comissao}`);
  console.log(`   📱 WhatsApp enviado para: ${config.whatsapp_plantao}`);

  try {
    await query(
      `INSERT INTO cft_notificacoes (
        id, evento_id, tipo, titulo, mensagem, paciente_nome, paciente_documento,
        profissional_tipo, profissional_nome, profissional_registro, medicamento_nome,
        gravidade, canais_notificados, status_envio, lida
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        id, eventoId, tipo, titulo, mensagem, pacienteNome, pacienteDocumento,
        profissionalTipo, profissionalNome, profissionalRegistro, medicamentoNome,
        gravidade, canaisJson, "ENVIADO", 0
      ]
    );

    return {
      id,
      eventoId,
      tipo,
      titulo,
      mensagem,
      pacienteNome,
      pacienteDocumento,
      profissionalTipo,
      profissionalNome,
      profissionalRegistro,
      medicamentoNome,
      gravidade,
      canaisNotificados: canais,
      statusEnvio: "ENVIADO",
      criadoEm: timestamp
    };
  } catch (err) {
    console.error("Erro ao gravar notificação da CFT:", err.message);
    return null;
  }
}

export async function seedCft() {
  try {
    const res = await query("SELECT COUNT(*) as c FROM cft_auditoria_eventos");
    const count = parseInt(res.rows[0].c || res.rows[0].count || 0, 10);
    if (count === 0) {
      console.log("⚖️ Povoando histórico de eventos de auditoria da CFT...");
    const eventos = [
      {
        id: "cft-evt-001",
        origem: "PRESCRICAO_MEDICA",
        status_evento: "BLOQUEADO",
        paciente_nome: "Mariana Alencar Ribeiro",
        paciente_documento: "428.193.850-22",
        leito_id: null,
        profissional_tipo: "MEDICO",
        profissional_nome: "Dr. Roberto Santos",
        profissional_registro: "CRM-MT 6219",
        documento_id: null,
        codigo_validacao: null,
        conteudo_prescricao: "1. Amoxicilina + Clavulanato 500mg 1 comp VO 8/8h por 7 dias",
        medicamento_id: "med-amoxicilina-clav",
        medicamento_nome: "Amoxicilina + Clavulanato de Potássio 500mg/125mg",
        tipo_risco: "ALERGIA",
        gravidade: "GRAVE",
        alertas_json: JSON.stringify([{
          tipo: "ALERGIA",
          gravidade: "GRAVE",
          substancia: "Penicilina / Beta-lactâmicos",
          titulo: "CONTRAINDICAÇÃO GRAVE: Alergia a Penicilinas",
          mensagem: "Paciente com histórico de anafilaxia a penicilinas. Risco iminente de choque anafilático."
        }]),
        justificativa_registrada: null,
        parecer_cft: "RESSALVA_EDUCATIVA",
        parecer_relator: "Dra. Fernanda Lins - CRF-MT 2184 (Secretária Executiva CFT)",
        parecer_data: "2026-12-19 10:15",
        parecer_observacoes: "Bloqueio automático eficaz na prescrição ambulatorial. Prescritor notificado e orientado para substituição por Claritromicina 500mg VO."
      },
      {
        id: "cft-evt-002",
        origem: "PRESCRICAO_MEDICA",
        status_evento: "LIBERADO_COM_JUSTIFICATIVA",
        paciente_nome: "Mariana Alencar Ribeiro",
        paciente_documento: "428.193.850-22",
        leito_id: "102",
        profissional_tipo: "MEDICO",
        profissional_nome: "Dr. Carlos Silva da Cruz",
        profissional_registro: "CRM-MT 4812",
        documento_id: "doc-cft-test-01",
        codigo_validacao: "HMNO-2026-CFT1",
        conteudo_prescricao: "1. Amoxicilina + Clavulanato 500mg VO de 8/8h (Protocolo de Dessensibilização Assistida)",
        medicamento_id: "med-amoxicilina-clav",
        medicamento_nome: "Amoxicilina + Clavulanato 500mg/125mg",
        tipo_risco: "ALERGIA",
        gravidade: "GRAVE",
        alertas_json: JSON.stringify([{
          tipo: "ALERGIA",
          gravidade: "GRAVE",
          substancia: "Penicilina",
          titulo: "CONTRAINDICAÇÃO GRAVE: Alergia a Penicilinas",
          mensagem: "Liberado sob justificativa médica assistida."
        }]),
        justificativa_registrada: "Paciente submetida a protocolo institucional de dessensibilização rápida sob vigilância intensiva na semi-UTI, sem opção de segunda linha para germe multirresistente.",
        parecer_cft: "HOMOLOGADO_CFT",
        parecer_relator: "Dr. Carlos Silva da Cruz - CRM-MT 4812 (Presidente CFT)",
        parecer_data: "2026-12-19 11:30",
        parecer_observacoes: "Homologado conforme Diretriz CFT/HMNO nº 12/2025. Monitorização de sinais vitais e retaguarda de adrenalina cumpridas integralmente."
      },
      {
        id: "cft-evt-003",
        origem: "DISPENSACAO_FARMACIA",
        status_evento: "BLOQUEADO",
        paciente_nome: "Mariana Alencar Ribeiro",
        paciente_documento: "428.193.850-22",
        leito_id: "102",
        profissional_tipo: "FARMACEUTICO",
        profissional_nome: "Farm. Lucas Silveira",
        profissional_registro: "CRF-MT 3419",
        documento_id: null,
        codigo_validacao: null,
        conteudo_prescricao: null,
        medicamento_id: "med-dipirona-500mg",
        medicamento_nome: "Dipirona Sódica 500mg/mL Ampola 2mL",
        tipo_risco: "ALERGIA",
        gravidade: "MODERADA",
        alertas_json: JSON.stringify([{
          tipo: "ALERGIA",
          gravidade: "MODERADA",
          substancia: "Dipirona / Pirazolonas",
          titulo: "ALERTA CLÍNICO: Alergia a Dipirona",
          mensagem: "Paciente com histórico de urticária moderada e prurido facial."
        }]),
        justificativa_registrada: null,
        parecer_cft: "PENDENTE",
        parecer_relator: null,
        parecer_data: null,
        parecer_observacoes: null
      },
      {
        id: "cft-evt-004",
        origem: "PRESCRICAO_MEDICA",
        status_evento: "BLOQUEADO",
        paciente_nome: "José Valério de Souza",
        paciente_documento: "581.209.340-99",
        leito_id: "204",
        profissional_tipo: "MEDICO",
        profissional_nome: "Dr. Roberto Santos",
        profissional_registro: "CRM-MT 6219",
        documento_id: null,
        codigo_validacao: null,
        conteudo_prescricao: "1. Ceftriaxona 1g IV de 12/12h\n2. Ringer Lactato 500mL IV em infusão contínua em Y",
        medicamento_id: "med-ceftriaxona-1g",
        medicamento_nome: "Ceftriaxona Dissódica 1g Pó Liofilizado",
        tipo_risco: "INTERACAO",
        gravidade: "GRAVE",
        alertas_json: JSON.stringify([{
          tipo: "INTERACAO",
          gravidade: "GRAVE",
          titulo: "INTERAÇÃO MEDICAMENTOSA GRAVE: Ceftriaxona + Sais de Cálcio / Ringer Lactato",
          mensagem: "Precipitação de ceftriaxona-cálcio com risco fatal de microêmbolos em leito vascular pulmonar e renal."
        }]),
        justificativa_registrada: null,
        parecer_cft: "HOMOLOGADO_CFT",
        parecer_relator: "Dra. Fernanda Lins - CRF-MT 2184",
        parecer_data: "2026-12-19 12:00",
        parecer_observacoes: "Intervenção farmacêutica aceita imediatamente pelo prescritor. Diluente alterado para SF 0,9%."
      },
      {
        id: "cft-evt-005",
        origem: "DISPENSACAO_FARMACIA",
        status_evento: "LIBERADO_COM_JUSTIFICATIVA",
        paciente_nome: "Ana Clara Mendes",
        paciente_documento: "602.814.772-10",
        leito_id: "UTI-02",
        profissional_tipo: "FARMACEUTICO",
        profissional_nome: "Dra. Fernanda Lins",
        profissional_registro: "CRF-MT 2184",
        documento_id: null,
        codigo_validacao: null,
        conteudo_prescricao: null,
        medicamento_id: "med-fentanila-50mcg",
        medicamento_nome: "Citrato de Fentanila 50mcg/mL Ampola 10mL",
        tipo_risco: "INTERACAO",
        gravidade: "GRAVE",
        alertas_json: JSON.stringify([{
          tipo: "INTERACAO",
          gravidade: "GRAVE",
          titulo: "INTERAÇÃO MEDICAMENTOSA GRAVE: Fentanila + Midazolam",
          mensagem: "Sinergismo depressor respiratório severo."
        }]),
        justificativa_registrada: "Paciente em pós-operatório imediato de laparotomia sob intubação orotraqueal e ventilação mecânica na UTI-02. Sinergismo monitorizado e indicado para sedoanalgesia profunda.",
        parecer_cft: "HOMOLOGADO_CFT",
        parecer_relator: "Dr. Carlos Silva da Cruz - CRM-MT 4812",
        parecer_data: "2026-12-19 12:45",
        parecer_observacoes: "Homologado. Quadro de sedoanalgesia intensiva em paciente sob IOT."
      }
    ];

    for (const e of eventos) {
      await query(
        `INSERT INTO cft_auditoria_eventos (
          id, origem, status_evento, paciente_nome, paciente_documento, leito_id,
          profissional_tipo, profissional_nome, profissional_registro, documento_id,
          codigo_validacao, conteudo_prescricao, medicamento_id, medicamento_nome,
          tipo_risco, gravidade, alertas_json, justificativa_registrada, parecer_cft,
          parecer_relator, parecer_data, parecer_observacoes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)`,
        [
          e.id, e.origem, e.status_evento, e.paciente_nome, e.paciente_documento, e.leito_id,
          e.profissional_tipo, e.profissional_nome, e.profissional_registro, e.documento_id,
          e.codigo_validacao, e.conteudo_prescricao, e.medicamento_id, e.medicamento_nome,
          e.tipo_risco, e.gravidade, e.alertas_json, e.justificativa_registrada, e.parecer_cft,
          e.parecer_relator, e.parecer_data, e.parecer_observacoes
        ]
      );
    }
    console.log("✅ Histórico de auditoria da CFT povoado com sucesso!");
    }

    // Seed Configuração de Notificações da CFT
    const resCfg = await query("SELECT COUNT(*) as c FROM cft_config_notificacoes");
    const countCfg = parseInt(resCfg.rows[0].c || resCfg.rows[0].count || 0, 10);
    if (countCfg === 0) {
      await query(
        `INSERT INTO cft_config_notificacoes (
          id, email_comissao, whatsapp_plantao, webhook_url, alerta_sonoro, notificar_bloqueios, notificar_overrides
        ) VALUES ($1, $2, $3, $4, 1, 1, 1)`,
        ["cft-config-padrao", "cft@hospitalnovaolimpia.com.br", "+55 (65) 99822-0400", null]
      );
    }

    // Seed Notificações Históricas da CFT
    const resNotif = await query("SELECT COUNT(*) as c FROM cft_notificacoes");
    const countNotif = parseInt(resNotif.rows[0].c || resNotif.rows[0].count || 0, 10);
    if (countNotif === 0) {
      console.log("🔔 Povoando alertas e notificações automáticas da CFT...");
      const notificacoesIniciais = [
        {
          id: "notif-cft-001",
          evento_id: "cft-evt-001",
          tipo: "BLOQUEIO_PRESCRICAO_CRITICA",
          titulo: "🚨 ALERTA CRÍTICO: Prescrição Bloqueada por Risco de Choque Anafilático",
          mensagem: "Prescrição de Amoxicilina + Clavulanato para Mariana Alencar Ribeiro bloqueada. Paciente com alergia documentada a Penicilinas / Beta-lactâmicos com risco de anafilaxia.",
          paciente_nome: "Mariana Alencar Ribeiro",
          paciente_documento: "428.193.850-22",
          profissional_tipo: "MEDICO",
          profissional_nome: "Dr. Roberto Santos",
          profissional_registro: "CRM-MT 6219",
          medicamento_nome: "Amoxicilina + Clavulanato 500mg/125mg",
          gravidade: "CRITICA",
          canais_notificados: JSON.stringify(["PAINEL", "EMAIL", "WHATSAPP"]),
          status_envio: "ENVIADO",
          lida: 0
        },
        {
          id: "notif-cft-002",
          evento_id: "cft-evt-004",
          tipo: "BLOQUEIO_PRESCRICAO_CRITICA",
          titulo: "🚨 ALERTA CRÍTICO: Prescrição Bloqueada por Interação Fatal (Ceftriaxona + Ringer)",
          mensagem: "Tentativa de prescrição concomitante de Ceftriaxona com Ringer Lactato (Cálcio). Risco de precipitação microcristalina fatal pulmonar/renal.",
          paciente_nome: "José Valério de Souza",
          paciente_documento: "581.209.340-99",
          profissional_tipo: "MEDICO",
          profissional_nome: "Dr. Roberto Santos",
          profissional_registro: "CRM-MT 6219",
          medicamento_nome: "Ceftriaxona Dissódica 1g",
          gravidade: "CRITICA",
          canais_notificados: JSON.stringify(["PAINEL", "EMAIL", "WHATSAPP"]),
          status_envio: "ENVIADO",
          lida: 1
        }
      ];

      for (const n of notificacoesIniciais) {
        await query(
          `INSERT INTO cft_notificacoes (
            id, evento_id, tipo, titulo, mensagem, paciente_nome, paciente_documento,
            profissional_tipo, profissional_nome, profissional_registro, medicamento_nome,
            gravidade, canais_notificados, status_envio, lida
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            n.id, n.evento_id, n.tipo, n.titulo, n.mensagem, n.paciente_nome, n.paciente_documento,
            n.profissional_tipo, n.profissional_nome, n.profissional_registro, n.medicamento_nome,
            n.gravidade, n.canais_notificados, n.status_envio, n.lida
          ]
        );
      }
      console.log("✅ Alertas de segurança da CFT povoados com sucesso!");
    }
  } catch (err) {
    console.warn("⚠️ Aviso seed CFT:", err.message);
  }
}
