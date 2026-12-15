// =============================================================
// Script de Povoamento Inicial (Seed) — HMNO
// Gera agendamentos realistas para teste imediato do painel
// =============================================================
import { initDatabase, query } from "./db.js";

await initDatabase(process.env.DATABASE_URL);

const hoje = new Date().toISOString().slice(0, 10);
const d1 = new Date(); d1.setDate(d1.getDate() + 1); const amanha = d1.toISOString().slice(0, 10);
const d2 = new Date(); d2.setDate(d2.getDate() + 2); const depoisDeAmanha = d2.toISOString().slice(0, 10);

const exemplos = [
  {
    id: "seed-1",
    protocolo: "HMNO-8A2K91",
    especialidade: "go",
    especialidade_nome: "Ginecologia e Obstetrícia",
    data: hoje,
    hora: "08:00",
    nome: "Mariana Alencar Ribeiro",
    nascimento: "1994-06-12",
    telefone: "(65) 99612-4455",
    convenio: "SUS (com encaminhamento da rede básica)",
    obs: "Gestante de 32 semanas, pré-natal de rotina",
    status: "em_atendimento",
    origem: "whatsapp"
  },
  {
    id: "seed-2",
    protocolo: "HMNO-9B3L82",
    especialidade: "ped",
    especialidade_nome: "Pediatria",
    data: hoje,
    hora: "08:30",
    nome: "Enzo Gabriel da Silva (Mãe: Fernanda)",
    nascimento: "2024-02-18",
    telefone: "(65) 99871-3322",
    convenio: "Univida Santa Cruz",
    obs: "Puericultura de 10 meses",
    status: "aguardando",
    origem: "app"
  },
  {
    id: "seed-3",
    protocolo: "HMNO-7C4M73",
    especialidade: "card",
    especialidade_nome: "Cardiologia",
    data: hoje,
    hora: "09:00",
    nome: "José Carlos Menezes",
    nascimento: "1962-11-04",
    telefone: "(65) 99234-8899",
    convenio: "Particular",
    obs: "Acompanhamento de hipertensão e risco cirúrgico",
    status: "confirmado",
    origem: "site"
  },
  {
    id: "seed-4",
    protocolo: "HMNO-6D5N64",
    especialidade: "us",
    especialidade_nome: "Ultrassonografia",
    data: hoje,
    hora: "09:30",
    nome: "Aline Cristina Ferreira",
    nascimento: "1998-03-25",
    telefone: "(65) 99901-5544",
    convenio: "SUS (com encaminhamento da rede básica)",
    obs: "Ultrassom morfológico obstétrico",
    status: "confirmado",
    origem: "whatsapp"
  },
  {
    id: "seed-5",
    protocolo: "HMNO-5E6P55",
    especialidade: "ort",
    especialidade_nome: "Ortopedia e Traumatologia",
    data: hoje,
    hora: "10:00",
    nome: "Sebastião Gomes dos Santos",
    nascimento: "1975-08-30",
    telefone: "(65) 99345-6677",
    convenio: "Particular",
    obs: "Dor aguda no joelho direito pós-esforço",
    status: "solicitado",
    origem: "site"
  },
  {
    id: "seed-6",
    protocolo: "HMNO-4F7Q46",
    especialidade: "cm",
    especialidade_nome: "Clínica Médica",
    data: hoje,
    hora: "07:30",
    nome: "Benedita Rosa de Lima",
    nascimento: "1955-01-15",
    telefone: "(65) 99654-2211",
    convenio: "SUS (com encaminhamento da rede básica)",
    obs: "Renovação de receita de uso contínuo",
    status: "realizado",
    origem: "site"
  },
  {
    id: "seed-7",
    protocolo: "HMNO-3G8R37",
    especialidade: "go",
    especialidade_nome: "Ginecologia e Obstetrícia",
    data: amanha,
    hora: "08:00",
    nome: "Camila Rodrigues Viana",
    nascimento: "2001-09-09",
    telefone: "(65) 99988-7766",
    convenio: "Univida Santa Cruz",
    obs: "Primeira consulta ginecológica",
    status: "confirmado",
    origem: "app"
  },
  {
    id: "seed-8",
    protocolo: "HMNO-2H9S28",
    especialidade: "lab",
    especialidade_nome: "Exames Laboratoriais",
    data: amanha,
    hora: "07:30",
    nome: "Valdir Pereira de Souza",
    nascimento: "1980-12-01",
    telefone: "(65) 99712-9900",
    convenio: "Particular",
    obs: "Hemograma completo, perfil lipídico e glicemia em jejum",
    status: "solicitado",
    origem: "site"
  },
  {
    id: "seed-9",
    protocolo: "HMNO-1J0T19",
    especialidade: "cad",
    especialidade_nome: "Cirurgia do Aparelho Digestivo",
    data: depoisDeAmanha,
    hora: "14:00",
    nome: "Marcio Roberto Chaves",
    nascimento: "1988-04-19",
    telefone: "(65) 99123-0011",
    convenio: "Particular",
    obs: "Avaliação pré-operatória de vesícula",
    status: "confirmado",
    origem: "whatsapp"
  }
];

console.log("🌱 Inserindo agendamentos de exemplo no banco...");

for (const a of exemplos) {
  try {
    await query(
      `INSERT INTO agendamentos 
        (id, protocolo, especialidade, especialidade_nome, data, hora, nome, nascimento, telefone, convenio, obs, status, origem)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (id) DO UPDATE SET 
         status = EXCLUDED.status, 
         data = EXCLUDED.data, 
         hora = EXCLUDED.hora,
         atualizado_em = now()`,
      [
        a.id, a.protocolo, a.especialidade, a.especialidade_nome,
        a.data, a.hora, a.nome, a.nascimento, a.telefone,
        a.convenio, a.obs, a.status, a.origem
      ]
    );
    console.log(`  ✓ ${a.protocolo}: ${a.nome} (${a.especialidade_nome} - ${a.data} ${a.hora}) -> ${a.status}`);
  } catch (err) {
    console.warn(`  ✗ Erro ao inserir ${a.protocolo}:`, err.message);
  }
}

console.log("🌱 Inserindo dados administrativos e institucionais...");

// Corpo Clínico
const medicos = [
  { id: "med-1", nome: "Dr. Carlos Silva da Cruz", crm: "CRM-MT 1234", area: "Ginecologia e Obstetrícia", dias: "Segunda a Quinta-feira", bio: "Diretor Clínico e especialista em pré-natal de alto risco e partos humanizados." },
  { id: "med-2", nome: "Dr. Dean Oliveira Souto", crm: "CRM-MT 2345", area: "Ginecologia e Obstetrícia", dias: "Quarta e Sexta-feira", bio: "Atendimento ambulatorial e ultrassonografia obstétrica." },
  { id: "med-3", nome: "Dra. Dilvana Achaval", crm: "CRM-MT 3456", area: "Pediatria e Puericultura", dias: "Segunda a Sexta-feira", bio: "Especialista em saúde infantil, recém-nascidos e acompanhamento do desenvolvimento." },
  { id: "med-4", nome: "Dra. Monaline Medeiros", crm: "CRM-MT 4567", area: "Cardiologia", dias: "Terças e Quintas-feira", bio: "Check-up cardiológico, risco cirúrgico e eletrocardiograma." },
  { id: "med-5", nome: "Dr. Fidencio Campos Junior", crm: "CRM-MT 5678", area: "Cirurgia Geral", dias: "Segundas e Quartas-feira", bio: "Pequenas cirurgias, hérnias, vesícula e procedimentos ambulatoriais." },
  { id: "med-6", nome: "Dr. Vinícius de Freitas Salmazo", crm: "CRM-MT 6789", area: "Ortopedia e Traumatologia", dias: "Sextas-feira", bio: "Atendimento a fraturas, contusões e dores articulares crônicas." }
];

for (const m of medicos) {
  await query(
    `INSERT INTO corpo_clinico (id, nome, crm, area, dias_atendimento, bio, ativo)
     VALUES ($1, $2, $3, $4, $5, $6, 1)
     ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, crm = EXCLUDED.crm, area = EXCLUDED.area`,
    [m.id, m.nome, m.crm, m.area, m.dias, m.bio]
  );
}
console.log(`  ✓ ${medicos.length} médicos cadastrados no corpo clínico.`);

// Convênios
const convenios = [
  { id: "conv-1", nome: "SUS (Sistema Único de Saúde)", tipo: "sus", regras: "Necessário encaminhamento da rede básica (UBS/ESF) ou atendimento 24h na urgência." },
  { id: "conv-2", nome: "Particular", tipo: "particular", regras: "Tabela social para Nova Olímpia e facilidade de pagamento em cartão e Pix." },
  { id: "conv-3", nome: "Univida Santa Cruz", tipo: "plano", regras: "Apresentar carteirinha digital ou física e documento de identidade com foto." },
  { id: "conv-4", nome: "Pax Vida Nova Olímpia", tipo: "plano", regras: "Descontos exclusivos em consultas e exames de imagem e laboratoriais." }
];

for (const c of convenios) {
  await query(
    `INSERT INTO convenios (id, nome, tipo, regras, ativo)
     VALUES ($1, $2, $3, $4, 1)
     ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, tipo = EXCLUDED.tipo`,
    [c.id, c.nome, c.tipo, c.regras]
  );
}
console.log(`  ✓ ${convenios.length} convênios cadastrados.`);

// Comunicado de exemplo
await query(
  `INSERT INTO comunicados (id, titulo, categoria, conteudo, destaque, ativo)
   VALUES ($1, $2, $3, $4, 1, 1)
   ON CONFLICT (id) DO UPDATE SET titulo = EXCLUDED.titulo`,
  [
    "com-1",
    "Campanha de Vacinação e Pré-Natal Seguro",
    "Campanhas",
    "O Hospital e Maternidade Nova Olímpia reforça a importância das gestantes manterem em dia a caderneta de vacinação e os exames do terceiro trimestre."
  ]
);
console.log("  ✓ Comunicado oficial inserido.");

// Ouvidoria de exemplo
await query(
  `INSERT INTO ouvidoria (id, tipo, nome, contato, mensagem, status)
   VALUES ($1, $2, $3, $4, $5, $6)
   ON CONFLICT (id) DO NOTHING`,
  [
    "ouv-1",
    "Elogio",
    "Dona Maria das Graças",
    "(65) 99881-2233",
    "Quero agradecer imensamente a equipe de enfermagem da maternidade pelo carinho e cuidado no nascimento do meu neto Lucas.",
    "respondido"
  ]
);
console.log("  ✓ Exemplo de ouvidoria registrado.");

// Trabalhe conosco de exemplo
await query(
  `INSERT INTO trabalhe_conosco (id, nome, area, telefone, email, curriculo_texto, status)
   VALUES ($1, $2, $3, $4, $5, $6, $7)
   ON CONFLICT (id) DO NOTHING`,
  [
    "cand-1",
    "Juliana Martins Souza",
    "Enfermagem",
    "(65) 99881-2233",
    "juliana.enfermagem@email.com",
    "Formada em Enfermagem pelo IFMT, com 3 anos de experiência em pronto atendimento e triagem.",
    "em_analise"
  ]
);
console.log("  ✓ Exemplo de candidatura de RH registrada.");

console.log("✅ Povoamento concluído com sucesso absoluto!");
process.exit(0);
