// Motor de agendamento compartilhado (site, app e painel)
(function () {
  const C = window.HMNO;
  const CHAVE = "hmno_agendamentos";
  const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const MESES = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];

  // ---------- Armazenamento local (com fallback seguro) ----------
  const Store = {
    listar() { try { return JSON.parse(localStorage.getItem(CHAVE)) || []; } catch { return []; } },
    salvar(lista) { try { localStorage.setItem(CHAVE, JSON.stringify(lista)); } catch {} },
    add(a) { const l = Store.listar(); l.push(a); Store.salvar(l); },
    atualizar(id, campos) { Store.salvar(Store.listar().map(a => a.id === id ? { ...a, ...campos } : a)); }
  };

  // ---------- API opcional (backend server) ----------
  const Api = {
    async criar(a) {
      if (!C.apiUrl) return null;
      const r = await fetch(C.apiUrl + "/api/agendamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(a)
      });
      if (!r.ok) {
        const dadosErro = await r.json().catch(() => ({}));
        throw new Error(dadosErro.erro || "Falha ao registrar");
      }
      return r.json();
    },
    async ocupados(esp, data) {
      if (!C.apiUrl) return [];
      try {
        const r = await fetch(`${C.apiUrl}/api/ocupados?especialidade=${esp}&data=${data}`);
        return r.ok ? r.json() : [];
      } catch {
        return [];
      }
    },
    async consultarPaciente(telefoneOuProtocolo) {
      if (!C.apiUrl) return [];
      try {
        const param = telefoneOuProtocolo.includes("HMNO") ? `protocolo=${encodeURIComponent(telefoneOuProtocolo)}` : `telefone=${encodeURIComponent(telefoneOuProtocolo)}`;
        const r = await fetch(`${C.apiUrl}/api/paciente/consultar?${param}`);
        return r.ok ? r.json() : [];
      } catch {
        return [];
      }
    }
  };

  const iso = d => d.toISOString().slice(0, 10);
  const dataBR = s => {
    if (!s) return "";
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  };
  const esc = s => String(s || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mascaraTel = v => {
    v = v.replace(/\D/g, "").slice(0, 11);
    return v.length > 6 ? `(${v.slice(0,2)}) ${v.slice(2,7)}-${v.slice(7)}` : v.length > 2 ? `(${v.slice(0,2)}) ${v.slice(2)}` : v;
  };

  function diasDisponiveis() {
    const out = [];
    const hoje = new Date();
    hoje.setHours(12);
    for (let i = 1; i <= C.agenda.diasAFrente; i++) {
      const d = new Date(hoje);
      d.setDate(d.getDate() + i);
      const wd = d.getDay();
      if (C.agenda.diasUteis.includes(wd) || (wd === 6 && C.agenda.sabado.length)) out.push(d);
    }
    return out;
  }
  const horariosDo = d => d.getDay() === 6 ? C.agenda.sabado : C.agenda.horarios;

  function mensagemWhats(a) {
    const esp = C.especialidades.find(e => e.id === a.especialidade);
    const tipoTxt = esp?.tipo === "exame" ? "um exame" : "uma consulta";
    const orientacao = esp?.preparo ? `\n*Preparo necessário:* ${esp.preparo}` : "";

    return [
      `Olá! Gostaria de *agendar ${tipoTxt}* no ${C.nome}.`, "",
      `*Protocolo:* ${a.protocolo}`,
      `*Especialidade/Exame:* ${a.especialidadeNome}`,
      `*Data:* ${dataBR(a.data)} às ${a.hora}`,
      `*Paciente:* ${a.nome}`,
      a.nascimento ? `*Nascimento:* ${dataBR(a.nascimento)}` : null,
      `*Telefone:* ${a.telefone}`,
      `*Atendimento:* ${a.convenio}`,
      orientacao || null,
      a.obs ? `*Observações:* ${a.obs}` : null, "",
      "Aguardo a confirmação da equipe. Obrigado(a)!"
    ].filter(x => x !== null).join("\n");
  }
  const linkWhats = texto => `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(texto)}`;

  // Gerador de arquivo .ics para Google Calendar, Apple Calendar e Outlook
  function gerarIcs(a) {
    try {
      const [ano, mes, dia] = a.data.split("-");
      const [hora, min] = a.hora.split(":");
      const dtInicio = `${ano}${mes}${dia}T${hora}${min}00`;
      const fimHora = String(parseInt(hora, 10) + 1).padStart(2, "0");
      const dtFim = `${ano}${mes}${dia}T${fimHora}${min}00`;
      
      const ics = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//HMNO//Agendamento//PT",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        `UID:${a.protocolo}@hmno.med.br`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
        `DTSTART:${dtInicio}`,
        `DTEND:${dtFim}`,
        `SUMMARY:${a.especialidadeNome} - ${C.nome}`,
        `DESCRIPTION:Consulta ou Exame de ${a.especialidadeNome}\\nPaciente: ${a.nome}\\nProtocolo: ${a.protocolo}\\nChegar 15 minutos antes com documento e carteirinha.`,
        `LOCATION:${C.endereco}\\, ${C.cidade}`,
        "STATUS:CONFIRMED",
        "END:VEVENT",
        "END:VCALENDAR"
      ].join("\r\n");

      const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `HMNO-${a.protocolo}.ics`;
      link.click();
    } catch (e) {
      console.warn("Falha ao gerar ICS:", e);
    }
  }

  // ---------- Componente stepper ----------
  function montar(alvo, opts = {}) {
    const st = { etapa: 1, esp: null, dia: null, hora: null, dados: {} };
    const TOTAL = 4;

    function barra() {
      return `<div class="etapas">${Array.from({ length: TOTAL }, (_, i) => `<span class="${i < st.etapa ? "ok" : ""}"></span>`).join("")}</div>`;
    }

    async function render() {
      let h = "";
      if (st.etapa === 1) {
        const bloco = (tipo, titulo) => `<p class="eyebrow" style="margin:1.2rem 0 .5rem">${titulo}</p><div class="opcoes">${C.especialidades.filter(e => (e.tipo || "consulta") === tipo).map(e => `
            <button class="opcao ${st.esp?.id === e.id ? "sel" : ""}" data-esp="${e.id}">
              <span class="ic">${e.icone}</span>
              <span>
                <b>${e.nome}</b>
                <small>${e.desc}</small>
                ${e.preparo ? `<small style="display:block;margin-top:3px;color:var(--azul);font-weight:700">📌 Requer preparo prévio</small>` : ""}
              </span>
            </button>`).join("")}</div>`;

        h = `<span class="eyebrow">Etapa 1 de 4</span><h3 style="margin-bottom:0">O que você quer agendar?</h3>${barra()}
          ${bloco("consulta", "Consultas Médicas")}
          ${bloco("exame", "Exames Diagnósticos e Laboratório")}
          <p class="aviso" style="margin-top:1rem">Pelo SUS, traga o encaminhamento da sua unidade de saúde (PSF) e documento com foto.</p>`;
      }
      if (st.etapa === 2) {
        const dias = diasDisponiveis();
        if (!st.dia) st.dia = iso(dias[0]);
        const dSel = dias.find(d => iso(d) === st.dia) || dias[0];
        const ocupLocal = Store.listar().filter(a => a.especialidade === st.esp.id && a.data === st.dia && a.status !== "cancelado").map(a => a.hora);
        const ocup = new Set([...ocupLocal, ...(await Api.ocupados(st.esp.id, st.dia))]);

        h = `<span class="eyebrow">Etapa 2 de 4 · ${esc(st.esp.nome)}</span><h3>Escolha dia e horário</h3>${barra()}
          <div class="dias">${dias.map(d => `<button class="dia ${iso(d) === st.dia ? "sel" : ""}" data-dia="${iso(d)}">
            <small>${DIAS[d.getDay()]}</small><b>${d.getDate()}</b><small>${MESES[d.getMonth()]}</small></button>`).join("")}</div>
          <div class="horas">${horariosDo(dSel).map(hr => `<button class="hora ${st.hora === hr ? "sel" : ""}" data-hora="${hr}" ${ocup.has(hr) ? "disabled" : ""}>${hr}</button>`).join("")}</div>
          <p class="aviso">Horários livres em tempo real. Sujeitos à confirmação imediata da recepção.</p>`;
      }
      if (st.etapa === 3) {
        const d = st.dados;
        h = `<span class="eyebrow">Etapa 3 de 4</span><h3>Dados do paciente</h3>${barra()}
          <div class="campo"><label for="ag-nome">Nome completo do paciente *</label><input id="ag-nome" value="${esc(d.nome || "")}" autocomplete="name" placeholder="Ex.: Maria de Oliveira Santos"></div>
          <div class="campo"><label for="ag-nasc">Data de nascimento *</label><input id="ag-nasc" type="date" value="${esc(d.nascimento || "")}"></div>
          <div class="campo"><label for="ag-tel">WhatsApp / Celular com DDD *</label><input id="ag-tel" inputmode="tel" value="${esc(d.telefone || "")}" placeholder="(65) 99999-9999"></div>
          <div class="campo"><label for="ag-conv">Forma de atendimento *</label><select id="ag-conv">${C.convenios.map(c => `<option ${d.convenio === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
          <div class="campo"><label for="ag-obs">Observações (opcional)</label><textarea id="ag-obs" rows="2" placeholder="Ex.: gestante de 24 semanas, retorno cirúrgico, número da carteirinha">${esc(d.obs || "")}</textarea></div>
          <label style="display:flex;gap:.5rem;font-size:.85rem;color:var(--suave);margin-top:0.6rem"><input type="checkbox" id="ag-lgpd" ${d.lgpd ? "checked" : ""}> Autorizo o uso destes dados exclusivamente para o agendamento hospitalar, conforme a Lei Geral de Proteção de Dados (LGPD).</label>
          <p class="erro" id="ag-erro"></p>`;
      }
      if (st.etapa === 4) {
        const d = st.dados;
        h = `<span class="eyebrow">Etapa 4 de 4</span><h3>Confira e confirme</h3>${barra()}
          <div class="resumo">
            <div><b>Especialidade/Exame:</b> ${esc(st.esp.nome)}</div>
            <div><b>Data & Hora:</b> ${dataBR(st.dia)} às ${st.hora}</div>
            <div><b>Paciente:</b> ${esc(d.nome)} · nasc. ${dataBR(d.nascimento)}</div>
            <div><b>WhatsApp:</b> ${esc(d.telefone)}</div>
            <div><b>Atendimento:</b> ${esc(d.convenio)}</div>
            ${st.esp.preparo ? `<div style="background:#e1f0f4;padding:8px 10px;border-radius:8px;margin-top:6px"><b>📌 Preparo do exame:</b> ${esc(st.esp.preparo)}</div>` : ""}
            ${d.obs ? `<div><b>Obs.:</b> ${esc(d.obs)}</div>` : ""}
          </div>
          <p class="aviso" style="margin-top:1rem">Ao tocar em Confirmar, seu agendamento será registrado no sistema do hospital e o WhatsApp abrirá com o protocolo gerado.</p>
          <p class="erro" id="ag-erro"></p>`;
      }
      if (st.etapa === 5) {
        h = `<div class="ok-final"><div class="big">✅</div><h3>Solicitação registrada!</h3>
          <p style="color:var(--suave);margin:.6rem 0 1rem">Protocolo <b>${st.final.protocolo}</b>. Nossa equipe de recepção está processando seu atendimento.</p>
          <div style="display:flex;gap:0.6rem;flex-direction:column;max-width:320px;margin:auto">
            <a class="btn btn-whats" target="_blank" rel="noopener" href="${linkWhats(mensagemWhats(st.final))}">💬 Abrir no WhatsApp</a>
            <button class="btn btn-linha btn-sm" id="btn-add-ics">📅 Adicionar à minha Agenda</button>
          </div>
        </div>`;
      }

      const nav = st.etapa <= 4 ? `<div class="nav-etapas">
        ${st.etapa > 1 ? `<button class="btn btn-linha btn-sm" data-acao="voltar">← Voltar</button>` : "<span></span>"}
        ${st.etapa < 4 ? `<button class="btn btn-azul btn-sm" data-acao="avancar">Continuar →</button>`
                       : `<button class="btn btn-coral btn-sm" data-acao="enviar">Confirmar e Enviar</button>`}</div>`
        : `<div class="nav-etapas"><span></span><button class="btn btn-linha btn-sm" data-acao="novo">Novo agendamento</button></div>`;
      
      alvo.innerHTML = h + nav;

      const tel = alvo.querySelector("#ag-tel");
      if (tel) tel.addEventListener("input", e => e.target.value = mascaraTel(e.target.value));

      const btnIcs = alvo.querySelector("#btn-add-ics");
      if (btnIcs) btnIcs.addEventListener("click", () => gerarIcs(st.final));
    }

    function lerDados() {
      const v = id => alvo.querySelector(id)?.value.trim() || "";
      st.dados = {
        nome: v("#ag-nome"),
        nascimento: v("#ag-nasc"),
        telefone: v("#ag-tel"),
        convenio: v("#ag-conv"),
        obs: v("#ag-obs"),
        lgpd: alvo.querySelector("#ag-lgpd")?.checked
      };
    }
    function erro(m) {
      const e = alvo.querySelector("#ag-erro");
      if (e) e.textContent = m;
    }

    alvo.addEventListener("click", async ev => {
      const b = ev.target.closest("button");
      if (!b) return;
      if (b.dataset.esp) {
        st.esp = C.especialidades.find(e => e.id === b.dataset.esp);
        st.hora = null;
        st.etapa = 2;
        return render();
      }
      if (b.dataset.dia) {
        st.dia = b.dataset.dia;
        st.hora = null;
        return render();
      }
      if (b.dataset.hora) {
        st.hora = b.dataset.hora;
        return render();
      }
      const ac = b.dataset.acao;
      if (ac === "voltar") {
        if (st.etapa === 3) lerDados();
        st.etapa--;
        return render();
      }
      if (ac === "novo") {
        Object.assign(st, { etapa: 1, esp: null, dia: null, hora: null, final: null });
        return render();
      }
      if (ac === "avancar") {
        if (st.etapa === 1 && !st.esp) return;
        if (st.etapa === 2 && !st.hora) { alert("Por favor, selecione um horário disponível."); return; }
        if (st.etapa === 3) {
          lerDados();
          const d = st.dados;
          if (d.nome.split(" ").length < 2) return erro("Informe o nome completo do paciente.");
          if (!d.nascimento) return erro("Informe a data de nascimento.");
          if (d.telefone.replace(/\D/g, "").length < 10) return erro("Telefone inválido com DDD.");
          if (!d.lgpd) return erro("É necessário autorizar o uso dos dados conforme a LGPD.");
        }
        st.etapa++;
        return render();
      }
      if (ac === "enviar") {
        const a = {
          id: (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()),
          protocolo: "HMNO-" + Date.now().toString(36).toUpperCase().slice(-6),
          especialidade: st.esp.id,
          especialidadeNome: st.esp.nome,
          data: st.dia,
          hora: st.hora,
          ...st.dados,
          status: "solicitado",
          criadoEm: new Date().toISOString()
        };

        const win = window.open(linkWhats(mensagemWhats(a)), "_blank");
        try {
          const resultadoApi = await Api.criar(a);
          if (resultadoApi) a.id = resultadoApi.id;
        } catch (e) {
          erro("Aviso: " + e.message + " (Sua mensagem foi aberta no WhatsApp para confirmação).");
        }

        Store.add(a);
        st.final = a;
        st.etapa = 5;
        render();
        opts.onDone && opts.onDone(a);
      }
    });

    render();
    return {
      reset() { Object.assign(st, { etapa: 1, esp: null, dia: null, hora: null }); render(); }
    };
  }

  window.Agendamento = { montar, Store, Api, gerarIcs, mensagemWhats, linkWhats, dataBR, esc };
})();
