// =============================================================
// Testes Automatizados da API HMNO — Suíte de Produção Completa (PRD v2.6.0)
// Valida 35 fluxos corporativos críticos: Atendimento, Paciente, Recepção, TV,
// Consultório Médico, Documentos Clínicos, Triagem Manchester, Leitos, CMS Admin,
// Farmácia Hospitalar, Base ANVISA, Entrada de NF-e, Dispensação FEFO e Inventário
// =============================================================
import assert from "node:assert";
import { initDatabase, query } from "./db.js";

const BASE_URL = process.env.TEST_URL || "http://localhost:8080";
const TOKEN_RECEPCAO = process.env.PAINEL_TOKEN || "hmno-segredo-recepcao-2026";
const TOKEN_ADMIN = process.env.ADMIN_SENHA || "admin@hmno2026";
const SENHA_RECEPCAO = process.env.PAINEL_SENHA || "recepcao@hmno";

async function runTests() {
  console.log(`🚀 Iniciando testes corporativos automatizados contra: ${BASE_URL}\n`);

  // Conecta ao banco para limpeza de testes anteriores
  await initDatabase(process.env.DATABASE_URL);
  await query("DELETE FROM agendamentos WHERE origem = 'teste'");
  await query("DELETE FROM especialidades WHERE id = 'teste-esp'");
  await query("DELETE FROM convenios WHERE id = 'teste-conv'");
  await query("DELETE FROM comunicados WHERE id = 'teste-com'");
  await query("DELETE FROM bloqueios_agenda WHERE id = 'teste-bloq'");
  await query("DELETE FROM documentos_clinicos WHERE paciente_nome LIKE '%Teste Unitario%'");
  await query("DELETE FROM farmacia_lotes WHERE lote LIKE '%TESTE%'");
  await query("DELETE FROM farmacia_notas_fiscais WHERE chave_acesso_nfe = '35261299999999000199550010000999991098765432'");
  await query("DELETE FROM farmacia_medicamentos WHERE id = 'med-teste-un'");
  await query("DELETE FROM farmacia_movimentacoes WHERE responsavel LIKE '%Teste%'");

  // 1. Healthz
  console.log("1. Testando GET /healthz...");
  const rHealth = await fetch(`${BASE_URL}/healthz`);
  assert.strictEqual(rHealth.status, 200, "Healthz deve responder 200");
  const dHealth = await rHealth.json();
  assert.strictEqual(dHealth.status, "ok");
  assert.ok(dHealth.bancoDeDados.conectado);
  console.log("   ✓ Healthz OK:", dHealth.versao, "- Banco:", dHealth.bancoDeDados.driver);

  // 2. CMS Público
  console.log("2. Testando GET /api/config/public...");
  const rPub = await fetch(`${BASE_URL}/api/config/public`);
  assert.strictEqual(rPub.status, 200);
  const dPub = await rPub.json();
  assert.ok(dPub.hospital.nome.includes("Nova Olímpia"));
  assert.ok(Array.isArray(dPub.especialidades));
  assert.ok(Array.isArray(dPub.corpoClinico));
  console.log("   ✓ CMS Público OK: Especialidades:", dPub.especialidades.length, "- Médicos:", dPub.corpoClinico.length);

  // 3. Consulta de Horários Ocupados
  console.log("3. Testando GET /api/ocupados...");
  const rOcupados = await fetch(`${BASE_URL}/api/ocupados?especialidade=go&data=2026-12-12`);
  assert.strictEqual(rOcupados.status, 200);
  const dOcupados = await rOcupados.json();
  assert.ok(Array.isArray(dOcupados));
  console.log("   ✓ Ocupados OK, total ocupados:", dOcupados.length);

  // 4. Criar Agendamento
  console.log("4. Testando POST /api/agendamentos...");
  const dataTeste = "2026-12-28";
  const novoAg = {
    especialidade: "cm",
    data: dataTeste,
    hora: "14:00",
    nome: "Teste Unitario Silva",
    nascimento: "1985-05-20",
    telefone: "(65) 99111-2233",
    cpf: "123.456.789-00",
    convenio: "Particular",
    obs: "Criado pelo teste corporativo",
    origem: "teste"
  };
  const rCriar = await fetch(`${BASE_URL}/api/agendamentos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(novoAg)
  });
  assert.strictEqual(rCriar.status, 201, "Criar deve retornar 201");
  const dCriar = await rCriar.json();
  assert.ok(dCriar.id);
  assert.ok(dCriar.protocolo.startsWith("HMNO-"));
  assert.strictEqual(dCriar.nome, novoAg.nome);
  console.log("   ✓ Agendamento criado com sucesso! Protocolo:", dCriar.protocolo);

  // 5. Testar Conflito de Horário (Duplicidade)
  console.log("5. Testando bloqueio de conflito de horário (409 Conflict)...");
  const rConflito = await fetch(`${BASE_URL}/api/agendamentos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(novoAg)
  });
  assert.strictEqual(rConflito.status, 409, "Deve rejeitar horário duplicado com 409");
  console.log("   ✓ Bloqueio de duplicidade funcionou com sucesso!");

  // 6. Consulta pelo Paciente
  console.log("6. Testando GET /api/paciente/consultar por protocolo...");
  const rCons = await fetch(`${BASE_URL}/api/paciente/consultar?protocolo=${dCriar.protocolo}`);
  assert.strictEqual(rCons.status, 200);
  const dCons = await rCons.json();
  assert.strictEqual(dCons.length, 1);
  assert.strictEqual(dCons[0].protocolo, dCriar.protocolo);
  console.log("   ✓ Consulta de paciente retornou agendamento correto.");

  // 7. Login da Recepção
  console.log("7. Testando POST /api/auth/login...");
  const rLogin = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ senha: SENHA_RECEPCAO })
  });
  assert.strictEqual(rLogin.status, 200);
  const dLogin = await rLogin.json();
  assert.ok(dLogin.sucesso);
  assert.strictEqual(dLogin.token, TOKEN_RECEPCAO);
  console.log("   ✓ Login da recepção validado com sucesso.");

  // 8. Listagem Autenticada do Painel
  console.log("8. Testando GET /api/painel/agendamentos (Autenticado)...");
  const rPainel = await fetch(`${BASE_URL}/api/painel/agendamentos`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rPainel.status, 200);
  const dPainel = await rPainel.json();
  assert.ok(Array.isArray(dPainel));
  console.log("   ✓ Painel listou", dPainel.length, "agendamentos.");

  // 9. Atualização de Status
  console.log("9. Testando PATCH /api/agendamentos/:id (Confirmar)...");
  const rPatch = await fetch(`${BASE_URL}/api/agendamentos/${dCriar.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN_RECEPCAO}`
    },
    body: JSON.stringify({ status: "confirmado" })
  });
  assert.strictEqual(rPatch.status, 200);
  const dPatch = await rPatch.json();
  assert.strictEqual(dPatch.status, "confirmado");
  console.log("   ✓ Status alterado para 'confirmado'.");

  // 10. Reagendamento
  console.log("10. Testando POST /api/agendamentos/:id/reagendar...");
  const rReag = await fetch(`${BASE_URL}/api/agendamentos/${dCriar.id}/reagendar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN_RECEPCAO}`
    },
    body: JSON.stringify({ novaData: "2026-12-29", novaHora: "15:00" })
  });
  assert.strictEqual(rReag.status, 200);
  const dReag = await rReag.json();
  assert.strictEqual(dReag.data, "2026-12-29");
  assert.strictEqual(dReag.hora, "15:00");
  console.log("   ✓ Reagendamento executado para:", dReag.data, dReag.hora);

  // 11. Métricas
  console.log("11. Testando GET /api/painel/metricas...");
  const rMetricas = await fetch(`${BASE_URL}/api/painel/metricas`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rMetricas.status, 200);
  const dMetricas = await rMetricas.json();
  assert.ok(dMetricas.totalGeral > 0);
  console.log("   ✓ Métricas calculadas com sucesso! Total geral:", dMetricas.totalGeral);

  // 12. Chamada de TV (Sala de Espera)
  console.log("12. Testando POST /api/painel/chamar-paciente e GET /api/tv/chamadas...");
  const rChamar = await fetch(`${BASE_URL}/api/painel/chamar-paciente`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN_RECEPCAO}`
    },
    body: JSON.stringify({
      agendamentoId: dCriar.id,
      pacienteNome: dCriar.nome,
      consultorio: "Consultório 02",
      medicoNome: "Dr. Carlos Silva da Cruz"
    })
  });
  assert.ok([200, 201].includes(rChamar.status), "Chamar paciente deve responder 200 ou 201");
  const rTV = await fetch(`${BASE_URL}/api/tv/chamadas`);
  assert.strictEqual(rTV.status, 200);
  const dTV = await rTV.json();
  assert.ok(dTV.atual);
  assert.strictEqual(dTV.atual.paciente_nome, dCriar.nome);
  console.log("   ✓ Chamada na TV da sala de espera acionada e validada!");

  // 13. Agenda Médica e Evolução Clínica
  console.log("13. Testando GET /api/medico/agenda e POST /api/medico/evoluir/:id...");
  const rMedAgenda = await fetch(`${BASE_URL}/api/medico/agenda?data=2026-12-29`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rMedAgenda.status, 200);
  const rEvoluir = await fetch(`${BASE_URL}/api/medico/evoluir/${dCriar.id}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN_RECEPCAO}`
    },
    body: JSON.stringify({
      evolucao: "Paciente atendido em consulta com exame clínico normal e prescrições orientadas.",
      finalizar: true
    })
  });
  assert.strictEqual(rEvoluir.status, 200);
  const dEvol = await rEvoluir.json();
  assert.strictEqual(dEvol.status, "realizado");
  console.log("   ✓ Evolução médica gravada e atendimento finalizado com sucesso!");

  // 14. Registro de Ouvidoria
  console.log("14. Testando POST /api/ouvidoria...");
  const rOuv = await fetch(`${BASE_URL}/api/ouvidoria`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tipo: "Elogio",
      nome: "Paciente Teste",
      contato: "(65) 99999-0000",
      mensagem: "Excelente acolhimento e agilidade no atendimento."
    })
  });
  assert.strictEqual(rOuv.status, 201);
  console.log("   ✓ Registro público de Ouvidoria OK!");

  // 15. Registro de Trabalhe Conosco
  console.log("15. Testando POST /api/trabalhe-conosco...");
  const rTrab = await fetch(`${BASE_URL}/api/trabalhe-conosco`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nome: "Candidato Teste",
      area: "Enfermagem",
      telefone: "(65) 99123-4567",
      email: "candidato@teste.com",
      curriculoTexto: "Experiência de 5 anos em UTI e emergência."
    })
  });
  assert.strictEqual(rTrab.status, 201);
  console.log("   ✓ Registro de Trabalhe Conosco no banco de talentos OK!");

  // 16. Admin CMS - CRUD Especialidades
  console.log("16. Testando Admin Especialidades (POST/GET/DELETE)...");
  const rPostEsp = await fetch(`${BASE_URL}/api/admin/especialidades`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_ADMIN}` },
    body: JSON.stringify({
      id: "teste-esp",
      tipo: "consulta",
      nome: "Especialidade Teste",
      icone: "🔬",
      descResumida: "Descrição teste",
      preparo: "Nenhum",
      duracaoMinutos: 20
    })
  });
  assert.strictEqual(rPostEsp.status, 201);
  const rDelEsp = await fetch(`${BASE_URL}/api/admin/especialidades/teste-esp`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${TOKEN_ADMIN}` }
  });
  assert.strictEqual(rDelEsp.status, 200);
  console.log("   ✓ CRUD de Especialidades no Admin OK!");

  // 17. Admin CMS - CRUD Convênios
  console.log("17. Testando Admin Convênios (POST/DELETE)...");
  const rPostConv = await fetch(`${BASE_URL}/api/admin/convenios`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_ADMIN}` },
    body: JSON.stringify({
      nome: "Convênio Teste",
      tipo: "plano",
      regras: "Regras de teste"
    })
  });
  assert.strictEqual(rPostConv.status, 201);
  const dPostConv = await rPostConv.json();
  const rDelConv = await fetch(`${BASE_URL}/api/admin/convenios/${dPostConv.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${TOKEN_ADMIN}` }
  });
  assert.strictEqual(rDelConv.status, 200);
  console.log("   ✓ CRUD de Convênios no Admin OK!");

  // 18. Admin CMS - CRUD Comunicados
  console.log("18. Testando Admin Comunicados (POST/DELETE)...");
  const rPostCom = await fetch(`${BASE_URL}/api/admin/comunicados`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_ADMIN}` },
    body: JSON.stringify({
      titulo: "Aviso de Teste",
      conteudo: "Conteúdo do aviso de teste.",
      categoria: "Avisos",
      destaque: true
    })
  });
  assert.strictEqual(rPostCom.status, 201);
  const dPostCom = await rPostCom.json();
  const rDelCom = await fetch(`${BASE_URL}/api/admin/comunicados/${dPostCom.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${TOKEN_ADMIN}` }
  });
  assert.strictEqual(rDelCom.status, 200);
  console.log("   ✓ CRUD de Comunicados no Admin OK!");

  // 19. Admin CMS - CRUD Bloqueios de Agenda
  console.log("19. Testando Admin Bloqueios de Agenda (POST/DELETE)...");
  const rPostBloq = await fetch(`${BASE_URL}/api/admin/bloqueios`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_ADMIN}` },
    body: JSON.stringify({
      data: "2026-12-25",
      motivo: "Feriado de Natal"
    })
  });
  assert.strictEqual(rPostBloq.status, 201);
  const dPostBloq = await rPostBloq.json();
  const rDelBloq = await fetch(`${BASE_URL}/api/admin/bloqueios/${dPostBloq.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${TOKEN_ADMIN}` }
  });
  assert.strictEqual(rDelBloq.status, 200);
  console.log("   ✓ Bloqueio de Feriado no Admin OK!");

  // 20. Admin - Ouvidoria e RH
  console.log("20. Testando Admin GET /api/admin/ouvidoria e /api/admin/trabalhe-conosco...");
  const rAdminOuv = await fetch(`${BASE_URL}/api/admin/ouvidoria`, {
    headers: { Authorization: `Bearer ${TOKEN_ADMIN}` }
  });
  assert.strictEqual(rAdminOuv.status, 200);
  const rAdminTrab = await fetch(`${BASE_URL}/api/admin/trabalhe-conosco`, {
    headers: { Authorization: `Bearer ${TOKEN_ADMIN}` }
  });
  assert.strictEqual(rAdminTrab.status, 200);
  console.log("   ✓ Listagens de Ouvidoria e Banco de Talentos no Admin OK!");

  // 21. Admin - Auditoria
  console.log("21. Testando Admin GET /api/admin/auditoria...");
  const rAudit = await fetch(`${BASE_URL}/api/admin/auditoria`, {
    headers: { Authorization: `Bearer ${TOKEN_ADMIN}` }
  });
  assert.strictEqual(rAudit.status, 200);
  const dAudit = await rAudit.json();
  assert.ok(Array.isArray(dAudit));
  console.log("   ✓ Trilha de auditoria verificada com sucesso, total de registros:", dAudit.length);

  // 22. Cancelamento pelo Paciente
  console.log("22. Testando POST /api/paciente/cancelar...");
  const rCanc = await fetch(`${BASE_URL}/api/paciente/cancelar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: dCriar.id, motivo: "Teste de cancelamento final" })
  });
  assert.strictEqual(rCanc.status, 200);
  const dCanc = await rCanc.json();
  assert.strictEqual(dCanc.agendamento.status, "cancelado");
  console.log("   ✓ Cancelamento pelo paciente validado com sucesso!");

  // 23. Classificação de Risco Manchester
  console.log("23. Testando PATCH /api/agendamentos/:id/risco (Triagem Manchester)...");
  const rManchester = await fetch(`${BASE_URL}/api/agendamentos/${dCriar.id}/risco`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({ riscoManchester: "amarelo" })
  });
  assert.strictEqual(rManchester.status, 200);
  const dManch = await rManchester.json();
  assert.strictEqual(dManch.riscoManchester, "amarelo");
  console.log("   ✓ Triagem de Manchester gravada com sucesso como 'amarelo'!");

  // 24. Gestão e Ocupação de Leitos Hospitalares
  console.log("24. Testando GET /api/leitos e PATCH /api/leitos/:id...");
  const rLeitos = await fetch(`${BASE_URL}/api/leitos`);
  assert.strictEqual(rLeitos.status, 200);
  const dLeitos = await rLeitos.json();
  const listaLeitos = Array.isArray(dLeitos) ? dLeitos : (dLeitos.leitos || []);
  assert.ok(listaLeitos.length >= 9, "Deve haver pelo menos 9 leitos cadastrados");
  const primeiroLeito = listaLeitos[0];
  const rAtualizaLeito = await fetch(`${BASE_URL}/api/leitos/${primeiroLeito.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      status: "ocupado",
      pacienteNome: "Paciente Teste Internação",
      diagnostico: "Trabalho de parto fase latente"
    })
  });
  assert.strictEqual(rAtualizaLeito.status, 200);
  const dLeitoAtualizado = await rAtualizaLeito.json();
  assert.strictEqual(dLeitoAtualizado.status, "ocupado");
  assert.strictEqual(dLeitoAtualizado.paciente_nome, "Paciente Teste Internação");

  // Reverte para disponível
  await fetch(`${BASE_URL}/api/leitos/${primeiroLeito.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({ status: "disponível" })
  });
  console.log("   ✓ Gestão de Leitos Hospitalares validada e restaurada com sucesso!");

  // 25. Emissão de Documentos Clínicos (Receituário e Atestado)
  console.log("25. Testando POST /api/medico/documentos e GET /api/medico/documentos/:id...");
  const rEmitirDoc = await fetch(`${BASE_URL}/api/medico/documentos`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      agendamentoId: dCriar.id,
      pacienteNome: dCriar.nome,
      pacienteDocumento: "(65) 99111-2233",
      medicoId: "med-1",
      medicoNome: "Dr. Carlos Silva da Cruz",
      crm: "CRM-MT 4812",
      tipo: "receita",
      conteudo: "1. Amoxicilina 500mg - 21 cápsulas. Tomar 1 cápsula de 8 em 8 horas por 7 dias."
    })
  });
  assert.strictEqual(rEmitirDoc.status, 201);
  const dDoc = await rEmitirDoc.json();
  assert.ok(dDoc.codigo_validacao.startsWith("HMNO-"));
  assert.strictEqual(dDoc.tipo, "receita");

  const rDocsConsulta = await fetch(`${BASE_URL}/api/medico/documentos/${dCriar.id}`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rDocsConsulta.status, 200);
  const dDocsLista = await rDocsConsulta.json();
  assert.ok(dDocsLista.length >= 1);
  console.log("   ✓ Receituário emitido com sucesso! Código de validação:", dDoc.codigo_validacao);

  // 26. Validador Público de Autenticidade Clínica
  console.log("26. Testando GET /api/verificar-documento/:codigo...");
  const rVerifica = await fetch(`${BASE_URL}/api/verificar-documento/${dDoc.codigo_validacao}`);
  assert.strictEqual(rVerifica.status, 200);
  const dVerifica = await rVerifica.json();
  assert.strictEqual(dVerifica.autentico, true);
  assert.strictEqual(dVerifica.documento.paciente_nome, dCriar.nome);
  assert.strictEqual(dVerifica.documento.medico_nome, "Dr. Carlos Silva da Cruz");
  console.log("   ✓ Validação pública de autenticidade de documentos clínicos 100% OK!");

  // 27. Exportação de CSV de Atendimentos
  console.log("27. Testando GET /api/painel/exportar-csv...");
  const rExportCsv = await fetch(`${BASE_URL}/api/painel/exportar-csv`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rExportCsv.status, 200);
  const csvTexto = await rExportCsv.text();
  assert.ok(csvTexto.includes("Protocolo;Data;Hora;Paciente"));
  console.log("   ✓ Exportação oficial de CSV gerada e validada com sucesso!");

  // =============================================================
  // MÓDULO CORPORATIVO DE FARMÁCIA & ESTOQUE HOSPITALAR (TESTES 28 A 35)
  // =============================================================

  // 28. Base de Medicamentos Homologados ANVISA & Parâmetros Fiscais
  console.log("28. Testando GET /api/farmacia/medicamentos (Base ANVISA)...");
  const rMeds = await fetch(`${BASE_URL}/api/farmacia/medicamentos`);
  assert.strictEqual(rMeds.status, 200);
  const dMeds = await rMeds.json();
  assert.ok(Array.isArray(dMeds) && dMeds.length >= 15, "Deve conter ao menos 15 medicamentos homologados ANVISA");
  const medOcitocina = dMeds.find(m => m.id === "med-ocitocina-5ui");
  assert.ok(medOcitocina, "Ocitocina para Maternidade deve estar presente");
  assert.strictEqual(medOcitocina.registro_anvisa, "1004300760012");
  assert.strictEqual(medOcitocina.termolabil, true);
  assert.strictEqual(medOcitocina.mav, true);
  assert.strictEqual(medOcitocina.cst_icms, "40");
  assert.strictEqual(medOcitocina.cst_pis_cofins, "04");
  console.log("   ✓ Base ANVISA homologada validada com sucesso! Itens cadastrados:", dMeds.length);

  // 29. Cadastro / Edição de Medicamento com Dados Fiscais (NCM, CEST, Reforma Tributária)
  console.log("29. Testando POST /api/farmacia/medicamentos (Cadastro com NCM)...");
  const rCadMed = await fetch(`${BASE_URL}/api/farmacia/medicamentos`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      id: "med-teste-un",
      registroAnvisa: "1023501112223",
      codigoBarrasEan: "7891234567890",
      principioAtivo: "Ibuprofeno 50mg/mL",
      nomeComercial: "Alivium Gotas Pediátrico",
      apresentacao: "Suspensão Oral frasco 30mL",
      laboratorio: "Cosmed Indústria de Cosméticos e Medicamentos S.A.",
      formaFarmaceutica: "Suspensão Oral",
      viaAdministracao: "VO",
      tipoMedicamento: "Similar",
      classificacaoControle: "Livre",
      termolabil: 0,
      mav: 0,
      ncm: "3004.90.99",
      cest: "13.001.00",
      listaTributaria: "Negativa",
      cstIcms: "40",
      cstPisCofins: "04",
      reformaTributariaCbsIbs: "Reducao 60%",
      estoqueMinimo: 10,
      estoqueMaximo: 100,
      pontoPedido: 20,
      precoCustoMedio: 8.50,
      precoMaximoCmed: 15.00
    })
  });
  assert.strictEqual(rCadMed.status, 201);
  const dCadMed = await rCadMed.json();
  assert.strictEqual(dCadMed.id, "med-teste-un");
  assert.strictEqual(dCadMed.registro_anvisa, "1023501112223");
  console.log("   ✓ Cadastro de medicamento com NCM e tributação validado!");

  // 30. Posição de Estoque por Lotes Ordenados por Validade (FEFO)
  console.log("30. Testando GET /api/farmacia/estoque (Critério FEFO)...");
  const rEstoque = await fetch(`${BASE_URL}/api/farmacia/estoque`);
  assert.strictEqual(rEstoque.status, 200);
  const dEstoque = await rEstoque.json();
  assert.ok(Array.isArray(dEstoque) && dEstoque.length >= 15);
  // Validar ordenação FEFO (data_validade ascendente)
  for (let i = 0; i < dEstoque.length - 1; i++) {
    const d1 = new Date(dEstoque[i].data_validade);
    const d2 = new Date(dEstoque[i + 1].data_validade);
    assert.ok(d1 <= d2, "Lotes devem estar ordenados por menor validade (FEFO)");
  }
  console.log("   ✓ Posição de estoque com critério FEFO validada com sucesso!");

  // 31. Entrada de Mercadorias por NF-e (44 Dígitos) e Alimentação de Estoque
  console.log("31. Testando POST /api/farmacia/nfe/entrada (NF-e 44 dígitos)...");
  const chaveTesteNfe = "35261299999999000199550010000999991098765432";
  const rNfe = await fetch(`${BASE_URL}/api/farmacia/nfe/entrada`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      chaveAcessoNfe: chaveTesteNfe,
      numeroNota: "99999",
      serie: "1",
      dataEmissao: "2026-12-18",
      fornecedorNome: "Distribuidora Hospitalar Teste Ltda",
      fornecedorCnpj: "99.999.999/0001-99",
      valorTotalNota: 850.00,
      responsavelRecebimento: "Farmacêutico Teste Unitário",
      itens: [
        {
          medicamentoId: "med-teste-un",
          lote: "LOT-TESTE-99",
          dataFabricacao: "2026-11-01",
          dataValidade: "2028-11-01",
          quantidade: 50,
          valorUnitario: 8.50,
          localizacao: "Prateleira Teste Farmácia"
        }
      ]
    })
  });
  assert.strictEqual(rNfe.status, 201);
  const dNfe = await rNfe.json();
  assert.strictEqual(dNfe.sucesso, true);
  assert.strictEqual(dNfe.chaveAcessoNfe, chaveTesteNfe);
  console.log("   ✓ Entrada de NF-e e alimentação de estoque realizada com sucesso!");

  // 32. Dispensação Hospitalar FEFO para Leito e Paciente
  console.log("32. Testando POST /api/farmacia/dispensar (Dispensação FEFO)...");
  const rDisp = await fetch(`${BASE_URL}/api/farmacia/dispensar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      medicamentoId: "med-teste-un",
      quantidade: 5,
      pacienteNome: "Paciente Teste Pediátrico",
      leitoId: "101",
      prescricaoCodigo: "HMNO-REC-TESTE-01",
      setorDestino: "Maternidade",
      responsavel: "Farm. Camila Valente - Teste"
    })
  });
  assert.strictEqual(rDisp.status, 200);
  const dDisp = await rDisp.json();
  assert.strictEqual(dDisp.sucesso, true);
  assert.strictEqual(dDisp.quantidadeTotalDispensada, 5);
  assert.ok(dDisp.dispensacoesRealizadas.length >= 1);
  console.log("   ✓ Dispensação FEFO com rastreabilidade hospitalar validada!");

  // 33. Rastreabilidade e Trilha de Auditoria de Movimentações
  console.log("33. Testando GET /api/farmacia/movimentacoes (Auditoria de Estoque)...");
  const rMovs = await fetch(`${BASE_URL}/api/farmacia/movimentacoes?medicamentoId=med-teste-un`);
  assert.strictEqual(rMovs.status, 200);
  const dMovs = await rMovs.json();
  assert.ok(Array.isArray(dMovs) && dMovs.length >= 2, "Deve conter registro de ENTRADA_NFE e DISPENSACAO");
  console.log("   ✓ Trilha de auditoria da Farmácia Hospitalar 100% OK! Movimentações:", dMovs.length);

  // 34. Inventário Físico Periódico & Ajuste de Balanço
  console.log("34. Testando POST /api/farmacia/inventario (Balanço de Estoque)...");
  const loteTeste = dDisp.dispensacoesRealizadas[0].loteId;
  const rInv = await fetch(`${BASE_URL}/api/farmacia/inventario`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      responsavel: "Comissão de Inventário - Teste",
      tipo: "Contagem Teste",
      observacoes: "Conferência física automatizada",
      itens: [
        {
          loteId: loteTeste,
          medicamentoId: "med-teste-un",
          quantidadeFisica: 44, // 1 unidade de divergência justificada (45 no sistema -> 44 física)
          justificativa: "Ajuste de quebra em teste unitário"
        }
      ]
    })
  });
  assert.strictEqual(rInv.status, 201);
  const dInv = await rInv.json();
  assert.strictEqual(dInv.sucesso, true);
  assert.strictEqual(dInv.totalDivergencias, 1);
  console.log("   ✓ Inventário físico e ajuste justificado de balanço validado!");

  // 35. Dashboard Executivo da Farmácia & Legislação Tributária
  console.log("35. Testando GET /api/farmacia/dashboard e /api/farmacia/tributario/parametros...");
  const rDash = await fetch(`${BASE_URL}/api/farmacia/dashboard`);
  assert.strictEqual(rDash.status, 200);
  const dDash = await rDash.json();
  assert.ok(dDash.totais.totalItensFisicos > 0);
  assert.ok(dDash.totais.valorTotalPatrimonio > 0);
  assert.ok(Array.isArray(dDash.curvaAbc));

  const rTrib = await fetch(`${BASE_URL}/api/farmacia/tributario/parametros`);
  assert.strictEqual(rTrib.status, 200);
  const dTrib = await rTrib.json();
  assert.strictEqual(dTrib.hospital, "Hospital e Maternidade Nova Olímpia (HMNO)");
  assert.ok(dTrib.normasFederais.some(n => n.tributo.includes("PIS / COFINS")));
  assert.ok(dTrib.normasFederais.some(n => n.tributo.includes("Reforma Tributária")));
  console.log("   ✓ Dashboard executivo e parâmetros tributários validados com sucesso!");

  // =============================================================
  // MÓDULO DE SEGURANÇA CLÍNICA: DDI & ALERGIAS (TESTES 36 A 40)
  // =============================================================

  // 36. Base de Conhecimento DDI e Consulta de Alergias do Paciente
  console.log("36. Testando GET /api/farmacia/interacoes e GET /api/pacientes/alergias...");
  const rInteracoes = await fetch(`${BASE_URL}/api/farmacia/interacoes`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rInteracoes.status, 200);
  const dInteracoes = await rInteracoes.json();
  assert.ok(Array.isArray(dInteracoes) && dInteracoes.length >= 5, "Deve conter diretrizes de interações ativas");
  assert.ok(dInteracoes.some(i => i.id === "ddi-ceftriaxona-calcio"), "Deve conter diretriz Ceftriaxona + Cálcio");

  const rAlergias = await fetch(`${BASE_URL}/api/pacientes/alergias?paciente=Mariana`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rAlergias.status, 200);
  const dAlergias = await rAlergias.json();
  assert.ok(Array.isArray(dAlergias) && dAlergias.length >= 1, "Deve encontrar alergia cadastrada de Mariana Alencar");
  assert.ok(dAlergias.some(a => a.substancia.includes("Penicilina")), "Mariana deve ter alergia a Penicilinas registrada");
  console.log("   ✓ Base de DDI e registros de alergias clínicas homologados com sucesso!");

  // 37. Validação Clínica Automática: Detecção de Alergia Severa a Beta-Lactâmicos
  console.log("37. Testando POST /api/clinica/validar-prescricao (Alerta de Alergia a Amoxicilina)...");
  const rValAlergia = await fetch(`${BASE_URL}/api/clinica/validar-prescricao`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      pacienteNome: "Mariana Alencar Ribeiro",
      textoPrescricao: "1. Amoxicilina + Clavulanato 500mg VO de 8/8h por 7 dias"
    })
  });
  assert.strictEqual(rValAlergia.status, 200);
  const dValAlergia = await rValAlergia.json();
  assert.strictEqual(dValAlergia.valido, false, "Prescrição com alergia severa deve ser inválida sem justificativa");
  assert.strictEqual(dValAlergia.temContraindicacaoGrave, true);
  assert.ok(dValAlergia.alertas.some(a => a.tipo === "ALERGIA" && a.substancia.includes("Penicilina")));
  console.log("   ✓ Detecção automática de alergia severa (Anafilaxia) validada!");

  // 38. Validação Clínica Automática: Detecção de DDI Crítica (Ceftriaxona + Cálcio/Ringer)
  console.log("38. Testando POST /api/clinica/validar-prescricao (DDI Ceftriaxona + Ringer Lactato)...");
  const rValDdi = await fetch(`${BASE_URL}/api/clinica/validar-prescricao`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      pacienteNome: "Paciente Teste Geral",
      textoPrescricao: "1. Ceftriaxona 1g IV de 12/12h\n2. Ringer com Lactato 500mL em bomba contínua"
    })
  });
  assert.strictEqual(rValDdi.status, 200);
  const dValDdi = await rValDdi.json();
  assert.strictEqual(dValDdi.valido, false);
  assert.strictEqual(dValDdi.temContraindicacaoGrave, true);
  assert.ok(dValDdi.alertas.some(a => a.tipo === "INTERACAO" && a.titulo.includes("INTERAÇÃO MEDICAMENTOSA")));
  console.log("   ✓ Detecção automática de interação medicamentosa grave DDI validada!");

  // 39. Bloqueio Mandatório na Emissão de Receita Médica sem Justificativa e Liberação com Justificativa
  console.log("39. Testando bloqueio na prescrição médica (POST /api/medico/documentos)...");
  const rPrescBloq = await fetch(`${BASE_URL}/api/medico/documentos`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      agendamentoId: dCriar.id,
      pacienteNome: "Mariana Alencar Ribeiro",
      crm: "CRM-MT 4812",
      tipo: "receita",
      conteudo: "1. Amoxicilina + Clavulanato 500mg 1 comp VO de 8/8h"
    })
  });
  assert.strictEqual(rPrescBloq.status, 400, "Deve bloquear receita com contraindicação grave sem justificativa (400)");
  const dPrescBloq = await rPrescBloq.json();
  assert.strictEqual(dPrescBloq.bloqueioSeguranca, true);

  // Emissão liberada com Justificativa Médica fundamentada
  const rPrescOk = await fetch(`${BASE_URL}/api/medico/documentos`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      agendamentoId: dCriar.id,
      pacienteNome: "Mariana Alencar Ribeiro",
      crm: "CRM-MT 4812",
      tipo: "receita",
      conteudo: "1. Amoxicilina + Clavulanato 500mg 1 comp VO de 8/8h",
      justificativaMedica: "Paciente sob protocolo assistido de dessensibilização com suporte intensivo de retaguarda."
    })
  });
  assert.strictEqual(rPrescOk.status, 201, "Deve emitir receita com justificativa médica fundamentada (201)");
  const dPrescOk = await rPrescOk.json();
  assert.ok(dPrescOk.codigo_validacao);
  assert.ok(dPrescOk.justificativa_medica);
  console.log("   ✓ Bloqueio de segurança e emissão fundamentada na prescrição médica 100% validados!");

  // 40. Bloqueio Mandatório na Dispensação Farmacêutica por Alergia e Liberação com Justificativa CFT
  console.log("40. Testando bloqueio na dispensação farmacêutica (POST /api/farmacia/dispensar)...");
  const rDispBloq = await fetch(`${BASE_URL}/api/farmacia/dispensar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      medicamentoId: "med-dipirona-500mg",
      quantidade: 1,
      pacienteNome: "Mariana Alencar Ribeiro",
      leitoId: "102"
    })
  });
  assert.strictEqual(rDispBloq.status, 400, "Deve bloquear dispensação com alergia sem justificativa farmacêutica (400)");
  const dDispBloq = await rDispBloq.json();
  assert.strictEqual(dDispBloq.bloqueioSeguranca, true);

  // Dispensação liberada com Justificativa Farmacêutica formal
  const rDispOk = await fetch(`${BASE_URL}/api/farmacia/dispensar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      medicamentoId: "med-dipirona-500mg",
      quantidade: 1,
      pacienteNome: "Mariana Alencar Ribeiro",
      leitoId: "102",
      justificativaFarmaceutica: "Contato telefônico com prescritor Dr. Roberto Santos. Paciente em teste de tolerância com suporte de urgência."
    })
  });
  assert.strictEqual(rDispOk.status, 200, "Deve dispensar quando houver justificativa farmacêutica formal (200)");
  const dDispOk = await rDispOk.json();
  assert.strictEqual(dDispOk.sucesso, true);
  console.log("   ✓ Bloqueio de segurança e dispensação fundamentada na Farmácia Hospitalar 100% validados!");

  // =============================================================
  // PAINEL DE AUDITORIA DA COMISSÃO DE FARMÁCIA E TERAPÊUTICA (CFT) (TESTES 41 A 45)
  // =============================================================

  // 41. Métricas e KPIs Executivos da CFT
  console.log("41. Testando GET /api/cft/metricas (KPIs da Comissão de Farmácia e Terapêutica)...");
  const rCftMetricas = await fetch(`${BASE_URL}/api/cft/metricas`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rCftMetricas.status, 200, "Métricas da CFT devem retornar 200");
  const dCftMetricas = await rCftMetricas.json();
  assert.ok(dCftMetricas.totalEventos >= 5, "Deve conter ao menos os eventos de auditoria registrados");
  assert.ok(dCftMetricas.totalBloqueados >= 1, "Deve conter bloqueios de segurança registrados");
  assert.ok(dCftMetricas.totalLiberadosJustificados >= 1, "Deve conter liberações justificadas");
  assert.ok(typeof dCftMetricas.taxaBloqueioEfetivo === "number", "Taxa de retenção deve ser numérica");
  assert.ok(dCftMetricas.porTipoRisco.ALERGIA >= 1, "Deve contabilizar riscos de alergia");
  assert.ok(Array.isArray(dCftMetricas.rankingProfissionais), "Deve fornecer ranking de profissionais");
  console.log("   ✓ Métricas executivas da CFT e taxa de retenção validadas com sucesso!");

  // 42. Consulta de Eventos de Auditoria com Filtros Avançados
  console.log("42. Testando GET /api/cft/eventos com filtros de status e tipo de risco...");
  const rCftEventos = await fetch(`${BASE_URL}/api/cft/eventos?status=BLOQUEADO&tipoRisco=ALERGIA`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rCftEventos.status, 200);
  const dCftEventos = await rCftEventos.json();
  assert.ok(Array.isArray(dCftEventos), "Deve retornar array de eventos");
  assert.ok(dCftEventos.length >= 1, "Deve encontrar eventos bloqueados por alergia");
  assert.ok(dCftEventos.every(e => e.status_evento === "BLOQUEADO"), "Todos os eventos retornados devem ser BLOQUEADO");
  console.log("   ✓ Consulta com filtros e busca de auditoria CFT homologada!");

  // 43. Validação da Captura Automática de Bloqueios e Overrides nos Módulos Clínicos
  console.log("43. Verificando captura automática de eventos de bloqueio e override na CFT...");
  const rCftMariana = await fetch(`${BASE_URL}/api/cft/eventos?busca=Mariana`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rCftMariana.status, 200);
  const dCftMariana = await rCftMariana.json();
  assert.ok(dCftMariana.length >= 2, "Eventos de Mariana Alencar devem estar gravados na auditoria CFT");
  const eventoJustificado = dCftMariana.find(e => e.status_evento === "LIBERADO_COM_JUSTIFICATIVA");
  assert.ok(eventoJustificado, "Deve conter evento liberado sob justificativa médica");
  assert.ok(eventoJustificado.justificativa_registrada.length > 5, "Justificativa deve estar registrada textualmente");
  console.log("   ✓ Captura automática de eventos de segurança clínica em tempo real validada!");

  // 44. Deliberação Colegiada da CFT: Emissão de Parecer e Homologação
  console.log("44. Testando PATCH /api/cft/eventos/:id/parecer (Deliberação da CFT)...");
  const eventoParaAvaliar = dCftMariana[0];
  const rParecer = await fetch(`${BASE_URL}/api/cft/eventos/${eventoParaAvaliar.id}/parecer`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      parecerCft: "HOMOLOGADO_CFT",
      parecerRelator: "Dr. Carlos Silva da Cruz (Presidente CFT / CRM-MT 4812)",
      parecerObservacoes: "Conduta deliberada e homologada em ata de segurança do paciente conforme diretrizes vigentes."
    })
  });
  assert.strictEqual(rParecer.status, 200, "Atualização de parecer CFT deve retornar 200");
  const dParecer = await rParecer.json();
  assert.strictEqual(dParecer.parecer_cft, "HOMOLOGADO_CFT");
  assert.strictEqual(dParecer.parecer_relator, "Dr. Carlos Silva da Cruz (Presidente CFT / CRM-MT 4812)");
  assert.ok(dParecer.parecer_data, "Data do parecer deve ser registrada");
  console.log("   ✓ Deliberação colegiada da CFT e emissão de parecer formal 100% validadas!");

  // 45. Exportação Oficial de Relatório de Auditoria da CFT em Formato CSV
  console.log("45. Testando GET /api/cft/exportar-csv (Relatório Oficial da Comissão)...");
  const rCftCsv = await fetch(`${BASE_URL}/api/cft/exportar-csv`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rCftCsv.status, 200, "Exportação CSV da CFT deve retornar 200");
  assert.ok(rCftCsv.headers.get("content-type").includes("text/csv"), "Content-Type deve ser text/csv");
  const csvCftTexto = await rCftCsv.text();
  assert.ok(csvCftTexto.includes("ID Evento"), "CSV deve conter cabeçalho oficial");
  assert.ok(csvCftTexto.includes("Justificativa Registrada"), "CSV deve conter coluna de justificativa");
  assert.ok(csvCftTexto.includes("Parecer CFT"), "CSV deve conter coluna de parecer CFT");
  console.log("   ✓ Exportação CSV oficial da CFT para ata de comitê homologada!");

  // =============================================================
  // SISTEMA DE NOTIFICAÇÕES AUTOMÁTICAS DA CFT (TESTES 46 A 50)
  // =============================================================

  // 46. Disparo Automático de Notificação da CFT no Bloqueio de Prescrição com Risco Crítico
  console.log("46. Testando disparo automático de notificação da CFT ao bloquear prescrição médica com risco crítico...");
  const rNotifPrescBloq = await fetch(`${BASE_URL}/api/medico/documentos`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      agendamentoId: dCriar.id,
      pacienteNome: "Mariana Alencar Ribeiro",
      crm: "CRM-MT 4812",
      tipo: "receita",
      conteudo: "1. Amoxicilina + Clavulanato 500mg 1 comp VO de 8/8h (Sem Justificativa)"
    })
  });
  assert.strictEqual(rNotifPrescBloq.status, 400, "Deve retornar 400 com bloqueio e disparo de notificação");
  const dNotifPrescBloq = await rNotifPrescBloq.json();
  assert.strictEqual(dNotifPrescBloq.bloqueioSeguranca, true);
  assert.ok(dNotifPrescBloq.notificacaoCft, "Deve conter payload de notificação automática da CFT");
  assert.strictEqual(dNotifPrescBloq.notificacaoCft.disparada, true);
  assert.ok(Array.isArray(dNotifPrescBloq.notificacaoCft.canais));
  assert.ok(dNotifPrescBloq.notificacaoCft.canais.includes("PAINEL"));
  assert.ok(dNotifPrescBloq.notificacaoCft.canais.includes("EMAIL"));
  assert.ok(dNotifPrescBloq.notificacaoCft.canais.includes("WHATSAPP"));
  console.log("   ✓ Disparo automático multicanal da CFT no bloqueio de prescrição validado com sucesso!");

  // 47. Consulta de Notificações da CFT com Contadores de Não Lidas e Filtros
  console.log("47. Testando GET /api/cft/notificacoes (Listagem e Contador de Alertas Não Lidos)...");
  const rNotifs = await fetch(`${BASE_URL}/api/cft/notificacoes`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rNotifs.status, 200);
  const dNotifs = await rNotifs.json();
  assert.ok(typeof dNotifs.total === "number" && dNotifs.total >= 2, "Deve retornar total de notificações");
  assert.ok(typeof dNotifs.totalNaoLidas === "number" && dNotifs.totalNaoLidas >= 1, "Deve contabilizar alertas não lidos");
  assert.ok(Array.isArray(dNotifs.notificacoes));
  const notifCritica = dNotifs.notificacoes.find(n => n.gravidade === "CRITICA");
  assert.ok(notifCritica, "Deve conter notificação com gravidade CRITICA");
  assert.ok(notifCritica.paciente_nome, "Notificação deve conter nome do paciente");
  assert.ok(notifCritica.profissional_nome, "Notificação deve conter nome do prescritor");
  console.log("   ✓ Consulta de notificações da CFT e contadores executivos validados!");

  // 48. Marcação de Notificação como Lida e Marcação em Lote
  console.log("48. Testando PATCH /api/cft/notificacoes/:id/lida e POST marcar-todas-lidas...");
  const notifParaLer = dNotifs.notificacoes.find(n => n.lida === 0) || dNotifs.notificacoes[0];
  const rMarcarLida = await fetch(`${BASE_URL}/api/cft/notificacoes/${notifParaLer.id}/lida`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rMarcarLida.status, 200);
  const dMarcarLida = await rMarcarLida.json();
  assert.strictEqual(dMarcarLida.lida, 1);
  assert.ok(dMarcarLida.lida_em, "Deve registrar carimbo de data/hora de leitura");

  const rMarcarTodas = await fetch(`${BASE_URL}/api/cft/notificacoes/marcar-todas-lidas`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rMarcarTodas.status, 200);
  const dMarcarTodas = await rMarcarTodas.json();
  assert.strictEqual(dMarcarTodas.sucesso, true);
  console.log("   ✓ Leitura individual e confirmação em lote de notificações homologadas!");

  // 49. Consulta e Atualização de Canais de Notificação da CFT
  console.log("49. Testando GET e PUT /api/cft/notificacoes/config (Gestão de Canais e Plantão)...");
  const rCfgGet = await fetch(`${BASE_URL}/api/cft/notificacoes/config`, {
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rCfgGet.status, 200);
  const dCfgGet = await rCfgGet.json();
  assert.ok(dCfgGet.email_comissao, "Deve conter email institucional da comissão");
  assert.ok(dCfgGet.whatsapp_plantao, "Deve conter número de plantão da CFT");

  const rCfgPut = await fetch(`${BASE_URL}/api/cft/notificacoes/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN_RECEPCAO}` },
    body: JSON.stringify({
      email_comissao: "cft.plantao@hospitalnovaolimpia.com.br",
      whatsapp_plantao: "+55 (65) 99999-2026",
      alerta_sonoro: 1,
      notificar_bloqueios: 1,
      notificar_overrides: 1
    })
  });
  assert.strictEqual(rCfgPut.status, 200);
  const dCfgPut = await rCfgPut.json();
  assert.strictEqual(dCfgPut.email_comissao, "cft.plantao@hospitalnovaolimpia.com.br");
  assert.strictEqual(dCfgPut.whatsapp_plantao, "+55 (65) 99999-2026");
  console.log("   ✓ Parametrização dinâmica de canais da comissão validada com sucesso!");

  // 50. Disparo de Teste de Notificação Multicanal da CFT
  console.log("50. Testando POST /api/cft/notificacoes/teste (Simulação de Alerta de Emergência)...");
  const rTesteNotif = await fetch(`${BASE_URL}/api/cft/notificacoes/teste`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN_RECEPCAO}` }
  });
  assert.strictEqual(rTesteNotif.status, 201);
  const dTesteNotif = await rTesteNotif.json();
  assert.strictEqual(dTesteNotif.sucesso, true);
  assert.strictEqual(dTesteNotif.notificacao.tipo, "TESTE_COMUNICACAO_CFT");
  assert.strictEqual(dTesteNotif.notificacao.statusEnvio, "ENVIADO");
  console.log("   ✓ Teste de disparo multicanal da CFT concluído com sucesso!");

  // Limpeza final dos dados de teste da Farmácia
  await query("DELETE FROM farmacia_movimentacoes WHERE responsavel LIKE '%Teste%'");
  await query("DELETE FROM farmacia_inventario_itens WHERE inventario_id = $1", [dInv.inventarioId]);
  await query("DELETE FROM farmacia_inventarios WHERE id = $1", [dInv.inventarioId]);
  await query("DELETE FROM farmacia_lotes WHERE lote LIKE '%TESTE%'");
  await query("DELETE FROM farmacia_notas_fiscais WHERE chave_acesso_nfe = $1", [chaveTesteNfe]);
  await query("DELETE FROM farmacia_medicamentos WHERE id = 'med-teste-un'");
  console.log("   ✓ Limpeza pós-teste de Farmácia concluída.");

  // Limpeza final
  await query("DELETE FROM agendamentos WHERE id = $1", [dCriar.id]);
  await query("DELETE FROM documentos_clinicos WHERE agendamento_id = $1", [dCriar.id]);
  console.log("   ✓ Limpeza pós-teste concluída.");

  console.log("\n=======================================================");
  console.log("🎉 TODOS OS 50 TESTES DE PRODUÇÃO PASSARAM COM SUCESSO!");
  console.log("   ZERO ERROS · SISTEMA 100% HOMOLOGADO PARA O PRD");
  console.log("=======================================================");
}

runTests().catch(err => {
  console.error("\n❌ Falha nos testes:", err.message);
  process.exit(1);
});
