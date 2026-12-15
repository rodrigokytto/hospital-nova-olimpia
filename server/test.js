// =============================================================
// Testes Automatizados da API HMNO — Suíte de Produção Completa (PRD)
// Valida 22 fluxos críticos: Atendimento, Paciente, Recepção, TV, Consultório e CMS Admin
// =============================================================
import assert from "node:assert";
import { initDatabase, query } from "./db.js";

const BASE_URL = process.env.TEST_URL || "http://localhost:8080";
const TOKEN_RECEPCAO = process.env.PAINEL_TOKEN || "hmno-segredo-recepcao-2026";
const TOKEN_ADMIN = process.env.ADMIN_SENHA || "admin@hmno2026";
const SENHA_RECEPCAO = process.env.PAINEL_SENHA || "recepcao@hmno";

async function runTests() {
  console.log(`🚀 Iniciando testes automatizados contra: ${BASE_URL}\n`);

  // Conecta ao banco para limpeza de testes anteriores
  await initDatabase(process.env.DATABASE_URL);
  await query("DELETE FROM agendamentos WHERE origem = 'teste'");
  await query("DELETE FROM especialidades WHERE id = 'teste-esp'");
  await query("DELETE FROM convenios WHERE id = 'teste-conv'");
  await query("DELETE FROM comunicados WHERE id = 'teste-com'");
  await query("DELETE FROM bloqueios_agenda WHERE id = 'teste-bloq'");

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
    convenio: "Particular",
    obs: "Criado pelo teste automatizado",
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

  // Limpeza final
  await query("DELETE FROM agendamentos WHERE id = $1", [dCriar.id]);
  console.log("   ✓ Limpeza pós-teste concluída.");

  console.log("\n=======================================================");
  console.log("🎉 TODOS OS 22 TESTES DE PRODUÇÃO PASSARAM COM SUCESSO!");
  console.log("   ZERO ERROS · SISTEMA 100% HOMOLOGADO PARA O PRD");
  console.log("=======================================================");
}

runTests().catch(err => {
  console.error("\n❌ Falha nos testes:", err.message);
  process.exit(1);
});
