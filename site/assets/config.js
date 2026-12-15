// =============================================================
// Configuração central do Hospital e Maternidade Nova Olímpia
// Fonte principal: CNES/DATASUS 2472716 (atualizado em dez/2026).
// Itens [CONFIRMAR] não constam em fonte oficial e precisam de validação.
// =============================================================
const HMNO_CONFIG = {
  nome: "Hospital e Maternidade Nova Olímpia",
  nomeCurto: "HMNO",
  razaoSocial: "Hospital e Maternidade de Nova Olímpia Ltda",
  cnpj: "00.873.794/0001-06",
  cnes: "2472716",
  alvaraSanitario: "SMS nº 073772 (12/05/2008)",
  endereco: "Rua Minas Gerais, 831 – Jardim Shangri-lá",
  cidade: "Nova Olímpia – MT",
  cep: "78370-000",
  telefones: ["(65) 3332-1191", "(65) 3332-1117"],
  email: "hospitalnovaolimpia@tganet.com",
  diretorClinico: "Dr. Carlos Silva da Cruz", // CNES
  crmDiretor: "(a confirmar)", // [CONFIRMAR] CRM do responsável técnico (Res. CFM 2.336/2023)
  whatsapp: "556533321191", // [CONFIRMAR] WhatsApp oficial da recepção
  instagram: "",
  facebook: "",
  logoOficial: "",
  funcionamento: "Pronto atendimento 24 horas, todos os dias",
  atende: ["SUS", "Particular", "Convênios"],
  apiUrl: (typeof window !== "undefined" && window.location) ? window.location.origin : "",

  // Status de agendamento suportados pelo sistema de recepção
  statusLista: [
    { id: "solicitado", rotulo: "Solicitado", cor: "#8a6200", bg: "#fff4d6" },
    { id: "confirmado", rotulo: "Confirmado", cor: "#156b47", bg: "#dff5ea" },
    { id: "aguardando", rotulo: "Aguardando na Recepção", cor: "#0f4c5c", bg: "#e1f0f4" },
    { id: "em_atendimento", rotulo: "Em Atendimento", cor: "#5b21b6", bg: "#ede9fe" },
    { id: "realizado", rotulo: "Realizado", cor: "#1e3a8a", bg: "#dbeafe" },
    { id: "cancelado", rotulo: "Cancelado", cor: "#a33", bg: "#fde3e1" },
    { id: "faltou", rotulo: "Não Compareceu (No-show)", cor: "#6b7280", bg: "#f3f4f6" }
  ],

  // Especialidades e Exames
  especialidades: [
    // Consultas
    { id: "go", tipo: "consulta", nome: "Ginecologia e Obstetrícia", icone: "🤰", desc: "Pré-natal, saúde da mulher, parto normal e cesárea." },
    { id: "ped", tipo: "consulta", nome: "Pediatria", icone: "🧸", desc: "Acompanhamento do recém-nascido, puericultura e infância." },
    { id: "cm", tipo: "consulta", nome: "Clínica Médica", icone: "🩺", desc: "Avaliação clínica geral, check-up e encaminhamentos." },
    { id: "card", tipo: "consulta", nome: "Cardiologia", icone: "❤️", desc: "Saúde cardiovascular, hipertensão e avaliação pré-operatória." },
    { id: "cg", tipo: "consulta", nome: "Cirurgia Geral", icone: "🔬", desc: "Avaliação cirúrgica, pequenas e médias cirurgias eletivas." },
    { id: "cv", tipo: "consulta", nome: "Cirurgia Vascular", icone: "🫀", desc: "Varizes, circulação periférica e trombose." },
    { id: "cad", tipo: "consulta", nome: "Cirurgia do Aparelho Digestivo", icone: "🧬", desc: "Vesícula, hérnias e afecções digestivas." },
    { id: "ort", tipo: "consulta", nome: "Ortopedia e Traumatologia", icone: "🦴", desc: "Ossos, fraturas, articulações e dores musculoesqueléticas." },
    { id: "anest", tipo: "consulta", nome: "Avaliação Pré-Anestésica", icone: "💉", desc: "Consulta preparatória antes de procedimentos cirúrgicos." },
    // Exames com instruções de preparo
    { 
      id: "us", 
      tipo: "exame", 
      nome: "Ultrassonografia", 
      icone: "🖥️", 
      desc: "Obstétrica, abdômen, vias urinárias e articulações.",
      preparo: "Abdômen: jejum de 6 a 8h e bexiga cheia (ingerir 4 a 6 copos de água 1h antes e não urinar). Pélvica/Obstétrica inicial: bexiga moderadamente cheia."
    },
    { 
      id: "rx", 
      tipo: "exame", 
      nome: "Raio-X Digital", 
      icone: "🩻", 
      desc: "Radiologia geral do tórax, abdômen e esqueleto.",
      preparo: "Não requer jejum. Trazer exames anteriores se houver. Usar roupas sem metais (zíper, botões de pressão) e retirar joias/adornos."
    },
    { 
      id: "ecg", 
      tipo: "exame", 
      nome: "Eletrocardiograma (ECG)", 
      icone: "📈", 
      desc: "Avaliação do ritmo cardíaco e condução elétrica.",
      preparo: "Não requer jejum. Evitar cremes ou óleos no tórax no dia do exame. Trazer documento e lista de medicações em uso."
    },
    { 
      id: "endo", 
      tipo: "exame", 
      nome: "Endoscopia Digestiva Alta", 
      icone: "🔎", 
      desc: "Exame detalhado de esôfago, estômago e duodeno.",
      preparo: "Jejum absoluto (inclusive de água) de 8 a 12 horas. Obrigatório vir com acompanhante adulto lúcido devido à sedação. Não dirigir após o exame."
    },
    { 
      id: "lab", 
      tipo: "exame", 
      nome: "Exames Laboratoriais", 
      icone: "🧪", 
      desc: "Bioquímica, hematologia, urina, fezes e sorologias.",
      preparo: "Glicemia e Perfil Lipídico: jejum de 8 a 12 horas. Água pode ser consumida moderadamente. Urina: colher primeira urina da manhã em frasco estéril."
    },
    { 
      id: "prev", 
      tipo: "exame", 
      nome: "Preventivo (Citopatológico)", 
      icone: "🌸", 
      desc: "Prevenção e rastreamento do câncer do colo do útero.",
      preparo: "Abstinência sexual nas 48h anteriores; não usar cremes vaginais ou duchas por 48h; não estar menstruada (aguardar 5 dias após o término)."
    }
  ],

  // Corpo clínico catalogado (sujeito à confirmação formal da direção)
  mostrarCorpoClinico: false,
  corpoClinico: [
    { nome: "Dr. Dean Oliveira Souto", area: "Ginecologia e Obstetrícia", crm: "CRM-MT" },
    { nome: "Dr. Evaldo Gener Rodrigues da Silva", area: "Ginecologia, Obstetrícia e Anestesiologia", crm: "CRM-MT" },
    { nome: "Dra. Sonia de Barros Lima Moura", area: "Ginecologia, Obstetrícia e Clínica Médica", crm: "CRM-MT" },
    { nome: "Dra. Dilvana Achaval", area: "Pediatria", crm: "CRM-MT" },
    { nome: "Dra. Monaline Medeiros", area: "Cardiologia", crm: "CRM-MT" },
    { nome: "Dr. Francisco Soares de Medeiros", area: "Clínica Médica", crm: "CRM-MT" },
    { nome: "Dr. Fidencio Campos Junior", area: "Cirurgia Geral, Vascular e Aparelho Digestivo", crm: "CRM-MT" },
    { nome: "Dra. Nivea Adriana dos Santos", area: "Cirurgia Geral", crm: "CRM-MT" },
    { nome: "Dr. Renan Junior Nascimento Sidoni", area: "Cirurgia Geral", crm: "CRM-MT" },
    { nome: "Dr. Vinícius de Freitas Salmazo", area: "Ortopedia", crm: "CRM-MT" },
    { nome: "Dr. José Maria Fraes Vasques Neto", area: "Ortopedia e Traumatologia", crm: "CRM-MT" }
  ],

  convenios: [
    "SUS (com encaminhamento da rede básica)",
    "Particular",
    "Univida Santa Cruz",
    "Outro convênio (informar na observação)"
  ],

  // Grade operacional de atendimento
  agenda: {
    diasUteis: [1, 2, 3, 4, 5], // Seg a Sex
    sabado: ["07:30", "08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00"],
    horarios: [
      "07:30", "08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00",
      "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00"
    ],
    diasAFrente: 30
  }
};

// Exporta globalmente para o navegador e ambientes node
if (typeof window !== "undefined") {
  window.HMNO = HMNO_CONFIG;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = HMNO_CONFIG;
}
