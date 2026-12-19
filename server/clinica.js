// =============================================================
// Módulo de Farmácia Clínica & Validação de Segurança do Paciente
// Hospital e Maternidade Nova Olímpia · Protocolo ANVISA / CFT
// Detecção Automática de Interações Medicamentosas (DDI) & Alergias
// =============================================================
import { query, getDatabaseStatus } from "./db.js";

// Mapeamento de famílias e sensibilidade cruzada
const REGRAS_ALERGIAS_CRUZADAS = [
  {
    alergiaPadrao: ["penicilina", "beta-lactamico", "amoxicilina", "ampicilina"],
    medicamentosIncompativeis: [
      { termo: "amoxicilina", gravidade: "Contraindicada / Grave", tipo: "Reação Alérgica Severa / Anafilaxia", conduta: "CONTRAINDICAÇÃO: Paciente alérgico a Penicilinas/Beta-lactâmicos. Risco imediato de edema de glote e choque anafilático. Substituir por antimicrobiano de classe não betalactâmica." },
      { termo: "ampicilina", gravidade: "Contraindicada / Grave", tipo: "Reação Alérgica Severa / Anafilaxia", conduta: "CONTRAINDICAÇÃO: Paciente alérgico a Penicilinas. Risco de anafilaxia." },
      { termo: "oxacilina", gravidade: "Contraindicada / Grave", tipo: "Reação Alérgica Severa / Anafilaxia", conduta: "CONTRAINDICAÇÃO: Paciente alérgico a Penicilinas." },
      { termo: "ceftriaxona", gravidade: "Moderada", tipo: "Risco de Sensibilidade Cruzada (5% a 10%)", conduta: "ALERTA DE SENSIBILIDADE CRUZADA: Paciente com alergia a Penicilina pode apresentar reação alérgica cruzada a Cefalosporinas (Ceftriaxona). Se imprescindível, administrar com supervisão e suporte a anafilaxia." }
    ]
  },
  {
    alergiaPadrao: ["cefalosporina", "ceftriaxona", "cefazolina", "cefalexina"],
    medicamentosIncompativeis: [
      { termo: "ceftriaxona", gravidade: "Contraindicada / Grave", tipo: "Reação Alérgica Severa / Anafilaxia", conduta: "CONTRAINDICAÇÃO: Alergia documentada a Cefalosporinas. Risco de choque anafilático e angioedema. Suspender prescrição." },
      { termo: "cefazolina", gravidade: "Contraindicada / Grave", tipo: "Reação Alérgica Severa / Anafilaxia", conduta: "CONTRAINDICAÇÃO: Alergia documentada a Cefalosporinas." }
    ]
  },
  {
    alergiaPadrao: ["dipirona", "metamizol", "pirazolona"],
    medicamentosIncompativeis: [
      { termo: "dipirona", gravidade: "Contraindicada / Grave", tipo: "Reação de Hipersensibilidade / Anafilaxia / Agranulocitose", conduta: "CONTRAINDICAÇÃO FORMAL: Paciente com histórico de hipersensibilidade a Dipirona/Pirazolonas. Risco de broncoespasmo, anafilaxia e hipotensão grave. Substituir por Paracetamol ou analgésico opioide." }
    ]
  },
  {
    alergiaPadrao: ["anti-inflamatorio", "aine", "ibuprofeno", "cetoprofeno", "diclofenaco"],
    medicamentosIncompativeis: [
      { termo: "cetoprofeno", gravidade: "Contraindicada / Grave", tipo: "Hipersensibilidade a AINEs", conduta: "CONTRAINDICAÇÃO: Hipersensibilidade a anti-inflamatórios não esteroidais." },
      { termo: "ibuprofeno", gravidade: "Contraindicada / Grave", tipo: "Hipersensibilidade a AINEs", conduta: "CONTRAINDICAÇÃO: Hipersensibilidade a anti-inflamatórios não esteroidais." }
    ]
  },
  {
    alergiaPadrao: ["sulfa", "sulfametoxazol", "sulfadiazina"],
    medicamentosIncompativeis: [
      { termo: "sulfa", gravidade: "Contraindicada / Grave", tipo: "Farmacodermia / Stevens-Johnson", conduta: "CONTRAINDICAÇÃO: Hipersensibilidade grave a derivados de sulfonamidas." }
    ]
  },
  {
    alergiaPadrao: ["opioide", "morfina", "fentanila"],
    medicamentosIncompativeis: [
      { termo: "fentanila", gravidade: "Contraindicada / Grave", tipo: "Anafilaxia a Opioides", conduta: "CONTRAINDICAÇÃO: Hipersensibilidade conhecida a fentanila/opioides." }
    ]
  }
];

function normalizar(txt) {
  if (!txt) return "";
  return txt.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Identifica e recupera os medicamentos cadastrados na base ANVISA a partir de IDs ou texto livre de prescrição
 */
export async function identificarMedicamentos({ medicamentosIds = [], texto = "" }) {
  const { rows: todosMeds } = await query("SELECT * FROM farmacia_medicamentos WHERE ativo = 1 OR ativo = true");
  const identificados = new Map();

  // 1. Por ID explícito
  if (Array.isArray(medicamentosIds)) {
    for (const item of medicamentosIds) {
      const id = typeof item === "string" ? item : (item.id || item.medicamentoId);
      const match = todosMeds.find(m => m.id === id);
      if (match && !identificados.has(match.id)) {
        identificados.set(match.id, match);
      }
    }
  }

  // 2. Por busca textual (Prescrição / Receita médica)
  if (texto && typeof texto === "string") {
    const textoNorm = normalizar(texto);
    for (const med of todosMeds) {
      if (identificados.has(med.id)) continue;
      
      const nomeComercialNorm = normalizar(med.nome_comercial);
      const principioNorm = normalizar(med.principio_ativo);

      // Palavras-chave essenciais
      const chaves = [
        principioNorm.split(" ")[0],
        nomeComercialNorm.split(" ")[0]
      ];

      // Casos específicos de nomes compostos
      if (principioNorm.includes("ceftriaxona")) chaves.push("ceftriaxona");
      if (principioNorm.includes("fentanila")) chaves.push("fentanila", "fentanil");
      if (principioNorm.includes("midazolam")) chaves.push("midazolam", "dormonid");
      if (principioNorm.includes("propofol")) chaves.push("propofol", "diprivan");
      if (principioNorm.includes("ocitocina")) chaves.push("ocitocina", "syntocinon");
      if (principioNorm.includes("sulfato de magnesio")) chaves.push("sulfato de magnesio", "magnesio 50");
      if (principioNorm.includes("dipirona")) chaves.push("dipirona", "novalgina");
      if (principioNorm.includes("ringer")) chaves.push("ringer lactato", "ringer", "lactato");
      if (principioNorm.includes("epinefrina")) chaves.push("epinefrina", "adrenalina");
      if (principioNorm.includes("insulina")) chaves.push("insulina", "nph");
      if (principioNorm.includes("amoxicilina")) chaves.push("amoxicilina", "clavulanato");

      const encontrou = chaves.some(ch => ch.length >= 4 && textoNorm.includes(ch));
      if (encontrou) {
        identificados.set(med.id, med);
      }
    }
  }

  return Array.from(identificados.values());
}

/**
 * Validação Completa de Interações Medicamentosas e Alergias
 */
export async function validarSegurancaPrescricao({
  pacienteNome = "",
  pacienteDocumento = "",
  medicamentosIds = [],
  textoPrescricao = "",
  leitoId = null
}) {
  const alertas = [];
  const nomeNorm = normalizar(pacienteNome);
  const docNorm = pacienteDocumento ? pacienteDocumento.replace(/\D/g, "") : "";

  // 1. Identificar medicamentos da nova prescrição
  const medicamentosPrescritos = await identificarMedicamentos({
    medicamentosIds,
    texto: textoPrescricao
  });

  // 2. Buscar Alergias cadastradas do paciente
  let alergiasCadastradas = [];
  try {
    const { rows: todasAlergias } = await query("SELECT * FROM pacientes_alergias ORDER BY criado_em DESC");
    alergiasCadastradas = todasAlergias.filter(a => {
      const aNomeNorm = normalizar(a.paciente_nome);
      const aDoc = a.paciente_documento ? a.paciente_documento.replace(/\D/g, "") : "";
      
      const matchDoc = docNorm && aDoc && docNorm === aDoc;
      const matchNome = nomeNorm && (aNomeNorm === nomeNorm || aNomeNorm.includes(nomeNorm) || nomeNorm.includes(aNomeNorm));
      return matchDoc || matchNome;
    });
  } catch (err) {
    console.warn("Aviso ao buscar alergias:", err.message);
  }

  // 3. Buscar medicamentos recentes já administrados/dispensados ao paciente ou no leito nas últimas 24h
  let medicamentosAnteriores = [];
  try {
    const statusDb = getDatabaseStatus ? getDatabaseStatus() : { driver: "sqlite" };
    const condTempo = statusDb.driver === "pg"
      ? "m.criado_em >= now() - interval '24 hours'"
      : "m.criado_em >= datetime('now', '-24 hours')";

    const { rows: movs } = await query(`
      SELECT m.*, med.nome_comercial, med.principio_ativo
      FROM farmacia_movimentacoes m
      JOIN farmacia_medicamentos med ON med.id = m.medicamento_id
      WHERE m.tipo LIKE 'DISPENSACAO%'
        AND ${condTempo}
        AND (
          ($1 != '' AND LOWER(m.paciente_nome) LIKE $2)
          OR ($3 != '' AND m.leito_id = $3)
        )
      ORDER BY m.criado_em DESC
    `, [
      nomeNorm ? `%${nomeNorm}%` : '',
      nomeNorm ? `%${nomeNorm}%` : '',
      leitoId ? String(leitoId) : ''
    ]);

    const mapaAnteriores = new Map();
    for (const mov of movs) {
      if (!mapaAnteriores.has(mov.medicamento_id)) {
        mapaAnteriores.set(mov.medicamento_id, {
          medicamentoId: mov.medicamento_id,
          nomeComercial: mov.nome_comercial,
          principioAtivo: mov.principio_ativo,
          dispensadoEm: mov.criado_em,
          leitoId: mov.leito_id,
          quantidade: mov.quantidade
        });
      }
    }
    medicamentosAnteriores = Array.from(mapaAnteriores.values());
  } catch (err) {
    console.warn("Aviso ao buscar histórico do leito:", err.message);
  }

  // =========================================================================
  // ETAPA A: VALIDAR ALERGIAS DO PACIENTE CONTRA OS MEDICAMENTOS PRESCRITOS
  // =========================================================================
  for (const alergia of alergiasCadastradas) {
    const substanciaNorm = normalizar(alergia.substancia);

    for (const med of medicamentosPrescritos) {
      const principioNorm = normalizar(med.principio_ativo);
      const comercialNorm = normalizar(med.nome_comercial);

      let matchAlergia = false;
      let gravidadeAlerta = alergia.gravidade || "Grave / Anafilaxia";
      let condutaAlerta = "Suspender prescrição e optar por alternativa terapêutica de classe química distinta.";
      let detalheAlerta = `Alergia a ${alergia.substancia}. Reação relatada: ${alergia.reacao || 'Hipersensibilidade severa'}.`;

      // 1. Verificação por regras de famílias e alergias cruzadas
      for (const regra of REGRAS_ALERGIAS_CRUZADAS) {
        const casaPadrao = regra.alergiaPadrao.some(p => substanciaNorm.includes(p));
        if (casaPadrao) {
          for (const incomp of regra.medicamentosIncompativeis) {
            if (principioNorm.includes(incomp.termo) || comercialNorm.includes(incomp.termo)) {
              matchAlergia = true;
              gravidadeAlerta = incomp.gravidade;
              detalheAlerta = `${incomp.tipo}: Paciente possui histórico de alergia a ${alergia.substancia}. ${alergia.reacao ? 'Reação prévia: ' + alergia.reacao : ''}`;
              condutaAlerta = incomp.conduta;
              break;
            }
          }
        }
        if (matchAlergia) break;
      }

      // 2. Verificação direta por termos no princípio ativo
      if (!matchAlergia) {
        const palavrasSubst = substanciaNorm.split(" ").filter(w => w.length >= 4);
        const matchDireto = palavrasSubst.some(p => principioNorm.includes(p) || comercialNorm.includes(p));
        if (matchDireto) {
          matchAlergia = true;
        }
      }

      if (matchAlergia) {
        alertas.push({
          tipo: "ALERGIA",
          gravidade: gravidadeAlerta,
          substancia: alergia.substancia,
          reacao: alergia.reacao,
          medicamento: med.nome_comercial,
          principioAtivo: med.principio_ativo,
          titulo: `⚠️ ALERTA DE ALERGIA MEDICAMENTOSA: ${med.nome_comercial}`,
          mensagem: detalheAlerta,
          condutaRecomendada: condutaAlerta,
          contraindicacaoGrave: gravidadeAlerta.includes("Grave") || gravidadeAlerta.includes("Contraindicada")
        });
      }
    }
  }

  // =========================================================================
  // ETAPA B: VALIDAR INTERAÇÕES MEDICAMENTOSAS (DDI)
  // =========================================================================
  let todasInteracoes = [];
  try {
    const { rows } = await query("SELECT * FROM farmacia_interacoes WHERE ativo = 1 OR ativo = true");
    todasInteracoes = rows;
  } catch (err) {
    console.warn("Aviso ao carregar interações DDI:", err.message);
  }

  // Criar pares a comparar:
  // 1. Entre medicamentos da própria prescrição (A x B)
  // 2. Entre medicamentos da prescrição e medicamentos já ativos no leito
  const paresParaChecagem = [];

  for (let i = 0; i < medicamentosPrescritos.length; i++) {
    for (let j = i + 1; j < medicamentosPrescritos.length; j++) {
      paresParaChecagem.push({
        medA: medicamentosPrescritos[i],
        medB: medicamentosPrescritos[j],
        contexto: "Mesma Prescrição"
      });
    }
  }

  for (const novoMed of medicamentosPrescritos) {
    for (const antMed of medicamentosAnteriores) {
      if (antMed.medicamentoId !== novoMed.id) {
        paresParaChecagem.push({
          medA: novoMed,
          medB: {
            id: antMed.medicamentoId,
            nome_comercial: antMed.nomeComercial,
            principio_ativo: antMed.principioAtivo
          },
          contexto: `Medicamento já administrado no Leito ${antMed.leitoId || ''} (${new Date(antMed.dispensadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`
        });
      }
    }
  }

  for (const par of paresParaChecagem) {
    const pANorm = normalizar(par.medA.principio_ativo);
    const pBNorm = normalizar(par.medB.principio_ativo);
    const nANorm = normalizar(par.medA.nome_comercial);
    const nBNorm = normalizar(par.medB.nome_comercial);

    const fullANorm = `${pANorm} ${nANorm}`;
    const fullBNorm = `${pBNorm} ${nBNorm}`;

    for (const ddi of todasInteracoes) {
      const ddiANorm = normalizar(ddi.principio_ativo_a);
      const ddiBNorm = normalizar(ddi.principio_ativo_b);

      // Extrair palavras-chave principais do par da base de interações
      const chavesA = ddiANorm.split(" ").filter(w => w.length >= 4);
      const chavesB = ddiBNorm.split(" ").filter(w => w.length >= 4);

      const matchANoA = chavesA.some(ch => fullANorm.includes(ch));
      const matchBNoB = chavesB.some(ch => fullBNorm.includes(ch));
      const matchANoB = chavesA.some(ch => fullBNorm.includes(ch));
      const matchBNoA = chavesB.some(ch => fullANorm.includes(ch));

      const matchDireto = matchANoA && matchBNoB;
      const matchInvertido = matchANoB && matchBNoA;

      // Regras clínicas específicas fundamentadas
      const isCeftriaxonaCalcio = (
        (fullANorm.includes("ceftriaxona") && (fullBNorm.includes("ringer") || fullBNorm.includes("calcio") || fullBNorm.includes("cacl2"))) ||
        (fullBNorm.includes("ceftriaxona") && (fullANorm.includes("ringer") || fullANorm.includes("calcio") || fullANorm.includes("cacl2")))
      ) && ddi.id === "ddi-ceftriaxona-calcio";

      const isFentanilaMidazolam = (
        (fullANorm.includes("fentanil") && fullBNorm.includes("midazolam")) ||
        (fullBNorm.includes("fentanil") && fullANorm.includes("midazolam"))
      ) && ddi.id === "ddi-fentanila-midazolam";

      const isFentanilaPropofol = (
        (fullANorm.includes("fentanil") && fullBNorm.includes("propofol")) ||
        (fullBNorm.includes("fentanil") && fullANorm.includes("propofol"))
      ) && ddi.id === "ddi-fentanila-propofol";

      const isOcitocinaEpinefrina = (
        (fullANorm.includes("ocitocina") && (fullBNorm.includes("epinefrina") || fullBNorm.includes("adrenalina"))) ||
        (fullBNorm.includes("ocitocina") && (fullANorm.includes("epinefrina") || fullANorm.includes("adrenalina")))
      ) && ddi.id === "ddi-ocitocina-epinefrina";

      const isSulfatoMagnesioMidazolam = (
        (fullANorm.includes("magnesio") && fullBNorm.includes("midazolam")) ||
        (fullBNorm.includes("magnesio") && fullANorm.includes("midazolam"))
      ) && ddi.id === "ddi-sulf-magnesio-midazolam";
      
      if (matchDireto || matchInvertido || isCeftriaxonaCalcio || isFentanilaMidazolam || isFentanilaPropofol || isOcitocinaEpinefrina || isSulfatoMagnesioMidazolam) {
        // Evitar alertas duplicados para o mesmo par
        const jaRegistrado = alertas.some(a => 
          a.tipo === "INTERACAO" &&
          ((a.medicamentoAId === par.medA.id && a.medicamentoBId === par.medB.id) ||
           (a.medicamentoAId === par.medB.id && a.medicamentoBId === par.medA.id))
        );

        if (!jaRegistrado) {
          alertas.push({
            tipo: "INTERACAO",
            gravidade: ddi.gravidade,
            medicamentoA: par.medA.nome_comercial,
            medicamentoAId: par.medA.id,
            principioAtivoA: par.medA.principio_ativo,
            medicamentoB: par.medB.nome_comercial,
            medicamentoBId: par.medB.id,
            principioAtivoB: par.medB.principio_ativo,
            contexto: par.contexto,
            titulo: `⚡ INTERAÇÃO MEDICAMENTOSA (${ddi.gravidade.toUpperCase()}): ${par.medA.nome_comercial} + ${par.medB.nome_comercial}`,
            mecanismo: ddi.mecanismo,
            efeitoClinico: ddi.efeito_clinico,
            condutaRecomendada: ddi.conduta_recomendada,
            contraindicacaoGrave: ddi.gravidade.includes("Grave") || ddi.gravidade.includes("Contraindicada")
          });
        }
      }
    }
  }

  const temContraindicacaoGrave = alertas.some(a => a.contraindicacaoGrave);

  return {
    valido: !temContraindicacaoGrave,
    temContraindicacaoGrave,
    temAlerta: alertas.length > 0,
    totalAlertas: alertas.length,
    alertas,
    alergiasCadastradas,
    medicamentosPrescritos,
    medicamentosAnterioresLeito: medicamentosAnteriores
  };
}
