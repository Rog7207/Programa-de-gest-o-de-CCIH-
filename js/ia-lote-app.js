/* ---- Análise noturna: o lado do HOSPITAL (03/12/2026) ----
   Configurações → "🤖 Análise noturna por IA": URL do Apps Script (caixa de correio no Drive),
   segredo e a chave de cifra (ia/chave.txt na pasta de dados — gerada aqui, copiada à mão para
   o consultório; nunca vai ao Drive).
   "Enviar pendências": para cada suspeita de IRAS a confirmar (com fluxograma pronto) e cada
   curso de antibiótico na fila, monta o caso SEM identificação (código opaco, faixa clínica,
   fatos em dias relativos, janela desidentificada), confere, cifra e manda por POST.
   "Buscar respostas": baixa, decifra, religa pelo código e guarda em ia/<ID>.json — o mesmo
   arquivo que o botão "Analisar com IA" do modo servidor grava; os cartões mostram igual.
   O mapa código → ID fica só aqui (ia/lote-<dia>.json). Funciona no modo Excel e no servidor. */

const IA_LOTE_APP = { diasJanelaAntes: 3, caracteresJanela: 30000, revalidarAvaliacaoDias: 7, culturasDias: 20 };

function configIALote(meta) {
  const valor = chave => { const l = (meta || []).find(x => x.Chave === chave); return l ? String(l.Valor || '').trim() : ''; };
  return { url: valor('ia_lote_url'), segredo: valor('ia_lote_segredo'), ultimoEnvio: valor('ia_lote_enviado_em'), ultimaBusca: valor('ia_lote_buscado_em') };
}
function iaLoteConfigurada(cfg) {
  /* Apps Script da conta da CCIH; 127.0.0.1 só para a caixa de correio falsa dos testes */
  return Boolean(cfg && /^(https:\/\/script\.google\.com\/macros\/s\/.+\/exec|http:\/\/127\.0\.0\.1[:/].*)$/.test(String(cfg.url || '').trim()) && cfg.segredo);
}

const iaLote = {
  async config() { try { return configIALote((await lerBanco('config')).meta || []); } catch (e) { return configIALote([]); } },
  async gravarMeta(valores) { return sincronizacaoGoogle.gravarMeta(valores); },

  /* chave derivada de uma senha escolhida pela CCIH: grava ia/chave.txt (substitui a anterior) */
  async definirSenha(senha) {
    if (String(senha || '').trim().length < 8) throw new Error('Use uma frase com pelo menos 8 caracteres.');
    const nova = await chaveDeSenha(senha);
    const dir = await pasta.subpasta('ia');
    const w = await (await dir.getFileHandle('chave.txt', { create: true })).createWritable(); await w.write(nova); await w.close();
    return nova;
  },
  /* chave em ia/chave.txt; cria se não existir */
  async chave(criar) {
    const dir = await pasta.subpasta('ia');
    try { const f = await (await dir.getFileHandle('chave.txt')).getFile(); const t = (await f.text()).trim(); if (t) return t; } catch (e) { /* não existe */ }
    if (!criar) return '';
    const nova = gerarChaveLote();
    const w = await (await dir.getFileHandle('chave.txt', { create: true })).createWritable(); await w.write(nova); await w.close();
    return nova;
  },

  async api(cfg, params, corpo) {
    const r = corpo
      ? await fetch(cfg.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ segredo: cfg.segredo, ...corpo }) })
      : await fetch(cfg.url + '?' + new URLSearchParams({ segredo: cfg.segredo, ...params }), { redirect: 'follow' });
    const t = await r.text();
    if (params && params.acao === 'baixar') return t;
    let j; try { j = JSON.parse(t); } catch (e) { throw new Error('Apps Script: ' + t.slice(0, 200)); }
    if (!j.ok) throw new Error('Apps Script: ' + (j.erro || t.slice(0, 200)));
    return j;
  },

  async testar() {
    const cfg = await this.config();
    if (!iaLoteConfigurada(cfg)) return { ok: false, mensagem: 'Preencha a URL do app da Web (…/exec) e o segredo.' };
    try {
      const r = await this.api(cfg, { acao: 'ping' });
      const chave = await this.chave(false);
      return { ok: true, mensagem: `OK: pasta "${r.pasta}" no Drive — ${r.pendentes} pacote(s) pendente(s), ${r.respostas} resposta(s) à espera.${chave ? '' : ' Chave de cifra ainda não gerada (use "Gerar chave").'}` };
    } catch (e) { return { ok: false, mensagem: e.message }; }
  },

  /* ---- montar os casos ---- */
  async _bancos() {
    const nomes = ['pacientes', 'culturas', 'antibioticos', 'cirurgias', 'dispositivos', 'uti', 'iras', 'isolamentos', 'sepse', 'evolucoes', 'denominadores', 'evolucoes_historico', 'sinan'];
    const lidos = await Promise.all(nomes.map(n => lerBanco(n).catch(() => ({}))));
    return Object.fromEntries(nomes.map((n, i) => [n, lidos[i]]));
  },
  _bancosDoAtendimento(bancos, atendimento) {
    const b = { ...bancos };
    b.evolucoes_historico = { evolucoes: (((bancos.evolucoes_historico || {}).evolucoes) || []).filter(e => normalizarProntuario(e.Atendimento) === normalizarProntuario(atendimento)) };
    return b;
  },
  _nome(bancos, prontuario) {
    const p = (((bancos.pacientes || {}).pacientes) || []).find(x => normalizarProntuario(x.Prontuario) === normalizarProntuario(prontuario));
    return p ? String(p.Nome || '') : '';
  },
  _faixaClinica(d, internacao, fatosFaixa) {
    const textos = (d.evolucoes || []).map(e => e.texto);
    const setores = [(d.setores || []).map(x => x.setor).join(' | '), d.setorAtual, internacao.SetorAtual].filter(Boolean);
    return faixaClinica({ faixa: fatosFaixa.faixa, idade: (fatosFaixa.faixaFonte || '').split(' · ')[0] }, textos, setores);
  },

  /* suspeitas de IRAS a confirmar com fluxograma pronto (IPCS, ITU), durante a internação */
  async casosIRAS(bancos, sal) {
    const saida = [], mapa = {};
    const casos = (((bancos.iras || {}).casos) || []).filter(k => String(k.StatusInvestigacao) === 'em investigação' && FLUXOS_ANVISA[fichaDaTopografia(k.Topografia)]);
    for (const caso of casos) {
      const ehISC = fichaDaTopografia(caso.Topografia) === 'isc';
      let achada = internacaoNaColeta(caso.Prontuario, caso.DataInfeccao, (bancos.pacientes || {}).internacoes || []);
      /* ISC: a cirurgia pode não ter internação no censo (cirurgia de dia); vale a internação da
         detecção (reinternação pela infecção). Sem nenhuma, o caso vai só com cadastro + pós-alta. */
      if (ehISC && !(achada && achada.situacao === 'internado') && caso.DataDeteccao) achada = internacaoNaColeta(caso.Prontuario, caso.DataDeteccao, (bancos.pacientes || {}).internacoes || []);
      if (!achada || achada.situacao !== 'internado') {
        if (!ehISC) continue;
        const e = entradaISCSemInternacao(bancos, caso);
        if (!e || !e.janela) continue;
        const codigo = await codigoDoCaso(sal, caso.ID_IRAS);
        saida.push(casoDoLote(codigo, 'iras', 'adulto', e.fatos, desidentificarTexto(e.janela, { nomePaciente: this._nome(bancos, caso.Prontuario) }), { ficha: 'isc' }));
        mapa[codigo] = { tipo: 'iras', id: caso.ID_IRAS, topografia: caso.Topografia, ficha: 'isc', referencia: e.referencia, faixa: 'adulto', faixaFonte: e.fatos.faixaFonte };
        continue;
      }
      const b = this._bancosDoAtendimento(bancos, achada.internacao.Atendimento);
      const entrada = montarEntradaIA(b, caso, achada.internacao);
      if (!entrada) continue;
      const d = entrada.dossie;
      const agente = (d.culturas || []).find(c => String(c.id) === String(caso.ID_CulturaAgente || '')) || {};
      const triagem = triagemTemporal(entrada.ficha, entrada.fatos);
      const ctx = fatosDoFluxo({ ...entrada.fatos, agravamento: !!triagem.agravamentoDe }, agente, d.culturas || [], linhaDoTempoPorDia(d),
        { ehHemocultura, ehContaminanteComum, ehUrina: m => /urin|urocult/i.test(String(m || '')) });
      const janela = desidentificarTexto([textoDaJanela(entrada.cego.evolucoes, d.vitais, ctx.diaEvento, undefined, d.culturas), entrada.contatoPosAlta].filter(Boolean).join('\n'), { nomePaciente: this._nome(bancos, caso.Prontuario) });
      const codigo = await codigoDoCaso(sal, caso.ID_IRAS);
      saida.push(casoDoLote(codigo, 'iras', this._faixaClinica(d, achada.internacao, entrada.fatos), ctx, janela, { ficha: entrada.ficha }));
      mapa[codigo] = { tipo: 'iras', id: caso.ID_IRAS, topografia: caso.Topografia, ficha: entrada.ficha, referencia: entrada.referencia, faixa: entrada.fatos.faixa, faixaFonte: entrada.fatos.faixaFonte };
    }
    return { casos: saida, mapa };
  },

  /* culturas positivas PENDENTES de revisão dos últimos 20 dias (pedido de 07/12/2026): cada uma
     vira um caso sintético (ID CUL-<id>) e passa pelo mesmo fluxograma da topografia do material;
     a resposta vai para ia/CUL-<id>.json e aparece como "sugestão da IA" na revisão da cultura.
     Nada é classificado sozinho: quem revisa continua decidindo. */
  async casosCulturas(bancos, sal) {
    const saida = [], mapa = {};
    const hoje = hojeISO();
    const lista = culturasParaOLote(((bancos.culturas || {}).culturas) || [], hoje, IA_LOTE_APP.culturasDias);
    for (const { cultura, ficha, topografia } of lista) {
      if (!FLUXOS_ANVISA[ficha]) continue;
      const achada = internacaoNaColeta(cultura.Prontuario, cultura.DataColeta, (bancos.pacientes || {}).internacoes || []);
      if (!achada || achada.situacao !== 'internado') continue;
      const id = 'CUL-' + String(cultura.ID_Cultura);
      const caso = { ID_IRAS: id, Prontuario: cultura.Prontuario, DataInfeccao: String(cultura.DataColeta).slice(0, 10), DataDeteccao: String(cultura.DataColeta).slice(0, 10),
        Topografia: topografia, ID_CulturaAgente: cultura.ID_Cultura, ID_CirurgiaAssociada: '' };
      const b = this._bancosDoAtendimento(bancos, achada.internacao.Atendimento);
      let entrada; try { entrada = montarEntradaIA(b, caso, achada.internacao); } catch (e) { entrada = null; }
      if (!entrada) continue;
      const d = entrada.dossie;
      const agente = (d.culturas || []).find(c => String(c.id) === String(cultura.ID_Cultura)) || {};
      const triagem = triagemTemporal(ficha, entrada.fatos);
      const ctx = fatosDoFluxo({ ...entrada.fatos, agravamento: !!triagem.agravamentoDe }, agente, d.culturas || [], linhaDoTempoPorDia(d),
        { ehHemocultura, ehContaminanteComum, ehUrina: m => /urin|urocult/i.test(String(m || '')) });
      const janela = desidentificarTexto(textoDaJanela(entrada.cego.evolucoes, d.vitais, ctx.diaEvento, undefined, d.culturas), { nomePaciente: this._nome(bancos, cultura.Prontuario) });
      const codigo = await codigoDoCaso(sal, id);
      saida.push(casoDoLote(codigo, 'iras', this._faixaClinica(d, achada.internacao, entrada.fatos), ctx, janela, { ficha }));
      mapa[codigo] = { tipo: 'cultura', id, idCultura: cultura.ID_Cultura, topografia, ficha, referencia: entrada.referencia, faixa: entrada.fatos.faixa, faixaFonte: entrada.fatos.faixaFonte };
    }
    return { casos: saida, mapa };
  },

  /* cursos de antibiótico na fila de avaliação (mesma regra da aba Antibióticos) */
  async casosATB(bancos, sal) {
    const hoje = hojeISO();
    const banco = bancos.antibioticos || {};
    const avaliacoes = (banco.avaliacoes || []).concat((((bancos.uti || {}).avaliacoes_atb) || []).map(a => ({ Prontuario: a.Prontuario, Antibiotico: a.Antibiotico, DataDados: a.Data, CriadoEm: a.CriadoEm })));
    const recente = curso => avaliacoes.some(a => normalizarProntuario(a.Prontuario) === normalizarProntuario(curso.Prontuario) && normalizarTexto(a.Antibiotico) === normalizarTexto(curso.Antibiotico)
      && (d => d !== null && d <= IA_LOTE_APP.revalidarAvaliacaoDias)(diasDesde(a.DataDados || a.CriadoEm, hoje)));
    const cursos = cursosDeAntibiotico(banco.prescricoes || [], hoje);
    const pendentes = cursos.filter(c => String(c.fim) >= hoje && String(c.Prontuario || '').trim() && config.ehAtbAvaliado(c.Antibiotico) && !recente(c));
    const saida = [], mapa = {};
    for (const curso of pendentes) {
      const achada = internacaoNaColeta(curso.Prontuario, curso.inicio, (bancos.pacientes || {}).internacoes || []);
      if (!achada || achada.situacao !== 'internado') continue;
      const b = this._bancosDoAtendimento(bancos, achada.internacao.Atendimento);
      const todos = cursos.filter(o => normalizarProntuario(o.Prontuario) === normalizarProntuario(curso.Prontuario));
      const d = montarDossieInternacao(b, achada.internacao.Atendimento, { hoje, janelaEvolucoesDias: Math.min(21, (curso.dias || 1) + IA_LOTE_APP.diasJanelaAntes) });
      if (!d) continue;
      const fatos = fatosDoCursoIA(b, curso, achada.internacao, todos, hoje, d);
      const cego = cegarDossie(d);
      const diaHoje = Math.round((Date.parse(hoje) - Date.parse(String(achada.internacao.DataInternacao).slice(0, 10))) / 864e5) + 1;
      const cab = `## Antibiótico em análise\n- ${fatos.antibiotico}: início em D${fatos.diaInicio}, ${fatos.dias} dia(s) de terapia\n- Outros antibióticos no período: ${fatos.concomitantes.join(', ') || 'nenhum'}\n- Culturas positivas do episódio: ${fatos.culturas.map(x => `${x.germe} em ${x.material} (D${x.dia})`).join('; ') || 'nenhuma'}\n`;
      const janela = desidentificarTexto(cab + '\n' + textoDaJanelaATB(cego.evolucoes, d.vitais, fatos.diaInicio - IA_LOTE_APP.diasJanelaAntes, diaHoje, IA_LOTE_APP.caracteresJanela), { nomePaciente: this._nome(bancos, curso.Prontuario) });
      const chaveCurso = _chaveCursoIA(curso);
      const codigo = await codigoDoCaso(sal, chaveCurso);
      saida.push(casoDoLote(codigo, 'atb', this._faixaClinica(d, achada.internacao, fatos), fatos, janela));
      mapa[codigo] = { tipo: 'atb', id: chaveCurso, antibiotico: curso.Antibiotico, prontuario: curso.Prontuario, inicio: curso.inicio, faixa: fatos.faixa };
    }
    return { casos: saida, mapa };
  },

  /* Doenças de notificação compulsória (11/12/2026): sinal da busca nas EVOLUÇÕES (cultura não
     precisa de IA), paciente internado agora, últimos 30 dias (foto do dia + histórico), sem decisão
     da CCIH e não notificado (SINAN, com as regras de renotificação). Vai a janela de texto do sinal
     (±2 dias, desidentificada), o agravo e o termo achado. Sinal já analisado depois da última
     menção não volta. A resposta vira ia/notif-<caso>.json, o mesmo arquivo do servidor de teste. */
  async casosNotificaveis(bancos, sal) {
    const hoje = hojeISO();
    const desde = new Date(Date.parse(hoje + 'T12:00:00Z') - 30 * 864e5).toISOString().slice(0, 10);
    const vistas = new Set(), evolucoes = [];
    for (const e of [...(((bancos.evolucoes || {}).evolucoes) || []), ...(((bancos.evolucoes_historico || {}).evolucoes) || []).filter(x => String(x.DataEvolucao || '').slice(0, 10) >= desde)]) {
      const k = normalizarProntuario(e.Prontuario) + '|' + String(e.DataEvolucao).slice(0, 16) + '|' + String(e.Texto || '').slice(0, 120);
      if (vistas.has(k)) continue; vistas.add(k); evolucoes.push(e);
    }
    const porPront = new Map();
    for (const e of evolucoes) { const p = normalizarProntuario(e.Prontuario); if (!porPront.has(p)) porPront.set(p, []); porPront.get(p).push(e); }
    const ints = new Map();
    for (const i of (((bancos.pacientes || {}).internacoes) || [])) { const p = normalizarProntuario(i.Prontuario); if (!ints.has(p)) ints.set(p, []); ints.get(p).push(i); }
    const pacPorPront = new Map((((bancos.pacientes || {}).pacientes) || []).map(p => [normalizarProntuario(p.Prontuario), p]));
    const indiceSinan = indexarNotificacoesSinan((((bancos.sinan || {}).notificacoes) || []));
    const idxCasos = indexarCasosNotif((((bancos.sinan || {}).casos) || []));
    const mapaInt = mapaInternadosAgora({ pacientes: bancos.pacientes, denominadores: bancos.denominadores });
    const jaFeitas = typeof analisesIANotificaveis === 'function' ? await analisesIANotificaveis() : new Map();
    const saida = [], mapa = {};
    for (const a of detectarNotificaveis({ culturas: [], evolucoes })) {
      if (!/^evolucao/.test(a.fonte) || String(a.data).slice(0, 10) < desde || !internadoAgoraDe(mapaInt, a.prontuario, '')) continue;
      const i = ints.get(a.prontuario) || [];
      const chave = chaveCasoNotif(a.prontuario, a.agravo, inicioDoEpisodio(a.data, i, hoje));
      const caso = idxCasos.get(chave); const st = caso ? String(caso.Status || '').trim().toLowerCase() : '';
      if ((st && st !== 'suspeita') || situacaoNoSinan(a, pacPorPront.get(a.prontuario), i, indiceSinan, hoje, config.renotificacao)) continue;
      const feita = jaFeitas.get(chave);
      if (feita && String(feita.em || '').slice(0, 10) >= String(a.data).slice(0, 10)) continue;
      const nome = this._nome(bancos, a.prontuario);
      const janela = desidentificarTexto(janelaDoSinal(a, porPront.get(a.prontuario) || []), { nomePaciente: nome });
      const codigo = await codigoDoCaso(sal, chave);
      saida.push(casoDoLote(codigo, 'notif', '', {}, janela, { agravo: a.agravo, termo: desidentificarTexto(String(a.detalhe || '').slice(0, 120), { nomePaciente: nome }) }));
      mapa[codigo] = { tipo: 'notif', id: arquivoIANotif(chave), chave, prontuario: a.prontuario, agravo: a.agravo, prazo: a.prazo, fonte: a.fonte, dataSinal: String(a.data).slice(0, 16), termo: a.detalhe };
    }
    return { casos: saida, mapa };
  },

  async enviarPendencias(progresso) {
    const avisar = progresso || (() => {});
    const cfg = await this.config();
    if (!iaLoteConfigurada(cfg)) throw new Error('Análise noturna não configurada (Configurações).');
    const chave = await this.chave(false);
    if (!chave) throw new Error('Gere a chave de cifra em Configurações antes de enviar.');
    avisar('Lendo os bancos…');
    const bancos = await this._bancos();
    avisar('Montando as suspeitas de IRAS…');
    const iras = await this.casosIRAS(bancos, chave);
    avisar('Montando os cursos de antibiótico…');
    const atb = await this.casosATB(bancos, chave);
    avisar('Montando as culturas pendentes…');
    const cul = await this.casosCulturas(bancos, chave);
    avisar('Montando os sinais de notificação compulsória…');
    let notif = { casos: [], mapa: {} };
    try { notif = await this.casosNotificaveis(bancos, chave); } catch (e) { console.warn('notificáveis fora do lote:', e); }
    const casos = iras.casos.concat(atb.casos, cul.casos, notif.casos);
    if (!casos.length) return { enviados: 0, mensagem: 'Nenhuma pendência com internação aberta para enviar.' };
    const pacote = pacoteDoLote(casos, 'hnsc');
    const problemas = conferirPacoteLimpo(pacote);
    if (problemas.length) throw new Error('Pacote NÃO enviado — a conferência achou identificação: ' + problemas.join('; '));
    avisar('Cifrando…');
    const envelope = await cifrarLote(pacote, chave);
    const nome = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').slice(0, 12);
    avisar('Enviando…');
    await this.api(cfg, null, { acao: 'enviar', tipo: 'pendentes', nome, conteudo: JSON.stringify(envelope) });
    /* mapa código → caso fica só aqui */
    const dir = await pasta.subpasta('ia');
    const w = await (await dir.getFileHandle(`lote-${nome}.json`, { create: true })).createWritable();
    await w.write(JSON.stringify({ dia: pacote.dia, mapa: { ...iras.mapa, ...atb.mapa, ...cul.mapa, ...notif.mapa } })); await w.close();
    const quando = new Date().toISOString().slice(0, 16).replace('T', ' ');
    await this.gravarMeta({ ia_lote_enviado_em: quando });
    return { enviados: casos.length, iras: iras.casos.length, atb: atb.casos.length, culturas: cul.casos.length, notif: notif.casos.length, mensagem: `${casos.length} caso(s) enviado(s) (${iras.casos.length} IRAS, ${cul.casos.length} cultura(s) pendente(s), ${atb.casos.length} antibióticos, ${notif.casos.length} sinal(is) de notificação), cifrados, às ${quando.split(' ')[1]}.` };
  },

  /* ---- Banco inteiro para o consultório (04/12/2026) ----
     Os .xlsx dos esquemas, a pasta arquivo/ (arquivo morto) e ia/*.json (análises) vão cifrados,
     em pedaços de 12 MB, pela mesma caixa de correio (tipo "banco"). Serve para o servidor de
     teste do consultório ter os dados mais recentes sem pendrive. Só a cifra sai. */
  async enviarBanco(progresso) {
    const avisar = progresso || (() => {});
    const cfg = await this.config();
    if (!iaLoteConfigurada(cfg)) throw new Error('Análise noturna não configurada (Configurações).');
    const chave = await this.chave(false);
    if (!chave) throw new Error('Defina a senha do lote antes de enviar o banco.');
    const lote = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').slice(0, 12);
    const arquivos = [];
    for (const [nome, esq] of Object.entries(ESQUEMAS)) { if (esq.arquivo) arquivos.push({ caminho: esq.arquivo, handle: () => pasta.handle.getFileHandle(esq.arquivo) }); }
    for (const sub of ['arquivo', 'ia']) {
      try { const dir = await pasta.handle.getDirectoryHandle(sub); for await (const [n, h] of dir.entries()) if (h.kind === 'file' && /\.(xlsx|json)$/i.test(n)) arquivos.push({ caminho: sub + '/' + n, handle: () => dir.getFileHandle(n) }); } catch (e) { /* sem a pasta */ }
    }
    let enviados = 0, bytes = 0;
    for (const a of arquivos) {
      let f; try { f = await (await a.handle()).getFile(); } catch (e) { continue; }
      const buf = new Uint8Array(await f.arrayBuffer());
      const partes = Math.max(1, Math.ceil(buf.length / PEDACO_BANCO));
      for (let i = 0; i < partes; i++) {
        avisar(`Enviando ${a.caminho} (${i + 1}/${partes}) — ${Math.round(bytes / 1048576)} MB já enviados…`);
        const env = await cifrarBytes(buf.subarray(i * PEDACO_BANCO, (i + 1) * PEDACO_BANCO), chave);
        env.arquivo = a.caminho; env.parte = i + 1; env.partes = partes; env.lote = lote; env.tamanho = buf.length;
        await this.api(cfg, null, { acao: 'enviar', tipo: 'banco', nome: `${lote}-${String(enviados).padStart(3, '0')}`, conteudo: JSON.stringify(env) });
        enviados++;
      }
      bytes += buf.length;
    }
    return { enviados, arquivos: arquivos.length, mensagem: `${arquivos.length} arquivo(s), ${Math.round(bytes / 1048576)} MB, em ${enviados} pedaço(s) cifrado(s) — lote ${lote}.` };
  },

  async _mapas() {
    const mapa = {};
    try {
      const dir = await pasta.subpasta('ia');
      for await (const [nome, h] of dir.entries()) {
        if (!/^lote-.*\.json$/.test(nome) || h.kind !== 'file') continue;
        try { Object.assign(mapa, JSON.parse(await (await h.getFile()).text()).mapa || {}); } catch (e) { /* ignora */ }
      }
    } catch (e) { /* sem pasta ia */ }
    return mapa;
  },

  async buscarRespostas(progresso) {
    const avisar = progresso || (() => {});
    const cfg = await this.config();
    if (!iaLoteConfigurada(cfg)) return { recebidas: 0, mensagem: 'Análise noturna não configurada.' };
    const chave = await this.chave(false);
    if (!chave) return { recebidas: 0, mensagem: 'Sem chave de cifra.' };
    const lista = (await this.api(cfg, { acao: 'listar', tipo: 'respostas' })).arquivos;
    if (!lista.length) return { recebidas: 0, mensagem: 'Nenhuma resposta à espera.' };
    const mapa = await this._mapas();
    let recebidas = 0, semMapa = 0;
    const dir = await pasta.subpasta('ia');
    for (const arq of lista) {
      avisar(`Baixando ${arq.nome}…`);
      let resp;
      try { resp = await decifrarLote(JSON.parse(await this.api(cfg, { acao: 'baixar', id: arq.id })), chave); }
      catch (e) { continue; }
      for (const r of resp.respostas || []) {
        const m = mapa[r.codigo];
        if (!m) { semMapa++; continue; }
        const rel = this._relatorioLocal(m, r);
        const w = await (await dir.getFileHandle((m.tipo === 'atb' ? m.id : m.id) + '.json', { create: true })).createWritable();
        await w.write(JSON.stringify(rel)); await w.close();
        recebidas++;
      }
      await this.api(cfg, null, { acao: 'apagar', id: arq.id });
    }
    if (typeof _iaNotif !== 'undefined') _iaNotif = null;   /* a lista de ia/notif-*.json mudou */
    const quando = new Date().toISOString().slice(0, 16).replace('T', ' ');
    await this.gravarMeta({ ia_lote_buscado_em: quando });
    return { recebidas, semMapa, mensagem: `${recebidas} análise(s) recebida(s)${semMapa ? ` (${semMapa} sem correspondência local, ignoradas)` : ''}.` };
  },

  /* a resposta do consultório no formato que os cartões já leem (ia/<ID>.json) */
  _relatorioLocal(m, r) {
    const rel = r.relatorio || {};
    const base = { modelo: rel.modelo || '', em: r.em || '', por: 'análise noturna', segundos: rel.segundos || 0, lote: true };
    if (m.tipo === 'notif') {
      const d = rel.decisao || {};
      const falhou = rel.fase === 'erro' || !d.conclusao;
      return { tipo: 'notificavel', versao: 2, chave: m.chave, prontuario: m.prontuario, agravo: m.agravo, agravoSugerido: d.agravoSugerido || '', prazo: m.prazo, fonte: m.fonte,
        dataSinal: m.dataSinal, termo: m.termo, conclusao: falhou ? 'possivel' : d.conclusao, motivo: falhou ? 'a análise noturna falhou — a CCIH confere' + (rel.erro ? ': ' + rel.erro : '') : d.motivo,
        suspeitaEscrita: !!d.suspeitaEscrita, caminho: rel.caminho || [], modelo: base.modelo, em: base.em, por: base.por, segundos: base.segundos };
    }
    if (m.tipo === 'atb') {
      const decisao = { ...(rel.decisao || {}), caminho: rel.caminho || [], perguntasIA: rel.perguntasIA || 0 };
      if (rel.fase === 'erro') decisao.avaliacao = 'A CCIH decide', decisao.recomendacao = 'Manter', decisao.achados = [{ avaliacao: 'A CCIH decide', recomendacao: 'Manter', texto: 'a análise noturna falhou: ' + rel.erro }];
      return { ...base, chave: m.id, antibiotico: m.antibiotico, prontuario: m.prontuario, inicio: m.inicio, fatos: { faixa: m.faixa }, decisao };
    }
    if (m.tipo === 'cultura') base.ID_Cultura = m.idCultura;
    if (rel.fase !== 'fluxograma') return { ...base, ID_IRAS: m.id, topografia: m.topografia, ficha: m.ficha, rotuloFicha: '', fase: 'triagem', fatos: { faixa: m.faixa, faixaFonte: m.faixaFonte }, referencia: m.referencia, votada: {}, rodadas: 0,
      decisao: { decisao: 'incerto', motivo: rel.motivo || rel.erro || 'sem análise', passos: [] } };
    return { ...base, ID_IRAS: m.id, topografia: m.topografia, ficha: rel.ficha || m.ficha, rotuloFicha: rel.rotuloFicha || '', fase: 'fluxograma', fatos: { faixa: m.faixa, faixaFonte: m.faixaFonte }, referencia: m.referencia,
      caminho: rel.caminho || [], perguntasIA: rel.perguntasIA || 0, rodadas: rel.rodadas || 0, votada: {}, decisao: rel.decisao || {} };
  }
};

/* Cartão de Configurações */
async function montarAnaliseNoturna() {
  const cfg = await iaLote.config();
  const campo = (rotulo, valor, attrs) => { const input = el('input', Object.assign({ type: 'text', value: valor || '' }, attrs || {})); return [el('label', {}, rotulo, input), input]; };
  const [lUrl, iUrl] = campo('URL do app da Web da caixa de correio (termina em /exec)', cfg.url, { placeholder: 'https://script.google.com/macros/s/…/exec' });
  const [lSeg, iSeg] = campo('Segredo (propriedade SEGREDO do script; o mesmo do consultório)', cfg.segredo, { type: 'password', autocomplete: 'new-password' });
  const status = el('p', { class: 'texto-suave' }, iaLoteConfigurada(cfg) ? `Configurado. Último envio: ${cfg.ultimoEnvio || 'nunca'} · última busca: ${cfg.ultimaBusca || 'nunca'}.` : 'Ainda não configurado.');
  const chaveInfo = el('span', { class: 'texto-suave' });
  iaLote.chave(false).then(c => { chaveInfo.textContent = c ? 'chave de cifra: gerada (ia/chave.txt na pasta de dados)' : 'chave de cifra: ainda não gerada'; }).catch(() => { chaveInfo.textContent = 'chave: pasta de dados indisponível'; });
  const mostrarChave = el('p', { class: 'texto-suave', style: 'word-break:break-all;display:none' });
  /* chave do lote cifrada com a chave pública do consultório: pode ir por chat/e-mail */
  const iPublica = el('input', { type: 'text', placeholder: 'chave pública do consultório (base64)', style: 'min-width:420px' });
  const saidaCifrada = el('textarea', { readonly: true, rows: 3, style: 'width:100%;display:none;font-family:monospace;font-size:0.8em' });
  /* 07/12/2026: o aviso aparecia lá em cima (ao lado de "Gerar chave") e o texto cifrado abaixo do
     quadro fechado — quem clicava achava que nada tinha acontecido. Agora a resposta sai ao lado do
     botão; e a chave pública colada com quebras de linha/espaços (copiada de um chat) é limpa. */
  const avisoCifrar = el('p', { class: 'texto-suave' });
  const cifrarParaConsultorio = async () => {
    avisoCifrar.className = 'texto-suave'; avisoCifrar.textContent = 'Cifrando…';
    try {
      const publica = iPublica.value.replace(/[^A-Za-z0-9+/=]/g, '');
      if (publica.length < 300) throw new Error('a chave pública parece incompleta (' + publica.length + ' caracteres; a do consultório tem cerca de 390)');
      const c = await iaLote.chave(true);
      saidaCifrada.value = await cifrarChaveParaConsultorio(c, publica);
      saidaCifrada.style.display = ''; saidaCifrada.select();
      avisoCifrar.textContent = '✓ Chave cifrada para o consultório: copie o texto que apareceu logo abaixo e envie (só a chave privada do consultório abre).';
      chaveInfo.textContent = 'chave de cifra: gerada (ia/chave.txt)';
    } catch (e) { avisoCifrar.className = 'aviso-erro-texto'; avisoCifrar.textContent = 'Erro ao cifrar: ' + e.message; }
  };
  /* 07/12/2026: campo vazio NÃO apaga o que está salvo — "Testar" chama salvar, e um clique com os
     campos ainda vazios apagava a URL e o segredo da CCIH */
  const salvar = async () => { const atual = await iaLote.config(); const novos = {};
    if (iUrl.value.trim() || !atual.url) novos.ia_lote_url = iUrl.value.trim() || atual.url;
    if (iSeg.value.trim() || !atual.segredo) novos.ia_lote_segredo = iSeg.value.trim() || atual.segredo;
    if (Object.keys(novos).length) await iaLote.gravarMeta(novos); status.className = 'texto-suave'; status.textContent = iaLoteConfigurada(await iaLote.config()) ? 'Salvo no config.xlsx.' : 'Salvo, mas incompleto: a URL precisa terminar em /exec e o segredo não pode ficar vazio.'; };
  const resultado = el('p', { class: 'texto-suave' });
  const rodar = async (fn, botao) => { botao.disabled = true; resultado.className = 'texto-suave'; try { const r = await fn(t => { resultado.textContent = t; }); resultado.textContent = r.mensagem; } catch (e) { resultado.className = 'aviso-erro-texto'; resultado.textContent = e.message; } botao.disabled = false; };
  return el('div', { class: 'cartao' },
    el('h2', {}, '🤖 Análise noturna por IA'),
    el('p', { class: 'texto-suave' },
      'As suspeitas de IRAS a confirmar (IPCS e ITU) e os cursos de antibiótico da fila são enviados ao fim do dia, SEM identificação (código opaco, faixa adulto/criança/idoso/gestante, '
      + 'dias relativos, evoluções com nome do paciente, assinaturas, CPF, telefone, prontuário e datas apagados) e CIFRADOS (AES-256-GCM) para uma pasta do Drive da CCIH, pelo Apps Script em '
      + 'scripts/apps-script-ia-lote.gs. O consultório baixa de madrugada, analisa pelos fluxogramas com o modelo local, devolve cifrado e não guarda nada. De manhã, "Buscar respostas" traz as '
      + 'análises para os cartões das abas Infecções e Antibióticos. A chave de cifra fica em ia/chave.txt na pasta de dados: copie-a à mão para o consultório; ela nunca vai ao Drive. '
      + 'Mesmo cifrado, é dado clínico saindo do hospital — use só com o de acordo da direção/TI.'),
    el('div', { class: 'linha-campos', style: 'flex-direction:column;align-items:stretch;gap:6px' }, lUrl, lSeg),
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: salvar }, 'Salvar'),
      el('button', { class: 'botao-secundario', onclick: async () => { await salvar(); status.textContent = 'Testando…'; const r = await iaLote.testar(); status.className = r.ok ? 'texto-suave' : 'aviso-erro-texto'; status.textContent = r.mensagem; } }, 'Testar conexão'),
      el('button', { class: 'botao-secundario', onclick: async e => { try { const c = await iaLote.chave(true); chaveInfo.textContent = 'chave de cifra: gerada (ia/chave.txt)'; mostrarChave.style.display = ''; mostrarChave.textContent = 'Chave (copie para o consultório, IA_LOTE_CHAVE): ' + c; } catch (err) { chaveInfo.textContent = 'Erro: ' + err.message; } } }, 'Gerar / mostrar chave'),
      chaveInfo),
    mostrarChave,
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: async () => {
        const senha = prompt('Senha da análise noturna (uma frase; a MESMA será colocada no consultório). Trocar a frase troca a chave.');
        if (senha === null) return;
        try { await iaLote.definirSenha(senha); chaveInfo.textContent = 'chave definida pela senha (ia/chave.txt) — informe a mesma frase ao consultório'; mostrarChave.style.display = 'none'; }
        catch (e) { chaveInfo.textContent = 'Erro: ' + e.message; }
      } }, '🔑 Definir senha do lote'),
      el('details', { style: 'margin-left:8px' }, el('summary', { class: 'texto-suave' }, 'alternativa: cifrar a chave com a chave pública do consultório'),
        el('div', { class: 'linha-botoes' }, iPublica, el('button', { class: 'botao-secundario', onclick: cifrarParaConsultorio }, '🔐 Cifrar a chave para o consultório')),
        avisoCifrar, saidaCifrada)),
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: e => rodar(p => iaLote.enviarPendencias(p), e.target) }, '📤 Enviar pendências para análise'),
      el('button', { class: 'botao-secundario', onclick: e => rodar(p => iaLote.buscarRespostas(p), e.target) }, '📥 Buscar respostas'),
      el('button', { class: 'botao-secundario', title: 'Manda os Excel do banco, o arquivo morto e as análises da IA, cifrados, para o servidor de teste do consultório (pode levar vários minutos)',
        onclick: e => { if (confirm('Enviar o banco inteiro (Excel + arquivo morto + análises), cifrado, para o consultório? Pode levar vários minutos; deixe esta aba aberta.')) rodar(p => iaLote.enviarBanco(p), e.target); } }, '📦 Enviar banco para o consultório')),
    status, resultado);
}
