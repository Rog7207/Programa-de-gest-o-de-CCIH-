/* Revisão de antibioticoterapia pela ficha + árvore (js/ficha-atb.js) — 50 casos para a CCIH
   conferir pessoalmente (01/12/2026: "ter certeza de que não estamos sendo bonzinhos demais").

   Casos: antibióticos já avaliados pela equipe (antibioticos.avaliacoes) com evoluções no
   histórico — TODOS os Incorreto/Parcialmente correto, completados com Corretos recentes.
   Para cada um: FATOS pelo código (internação, origem, protocolo, culturas com antibiograma,
   antibióticos concomitantes e dos últimos 90 dias), dossiê CEGO (sem o parecer do
   infectologista, sem notas da CCIH, sem palpites do app), ficha preenchida pelo modelo LOCAL
   (Ollama, 3 rodadas, voto por elemento) e a árvore. Sai _revisao.md: caso a caso, tudo à
   mostra, a avaliação da equipe no FIM de cada caso e espaço para o seu veredito.

   Fica dentro da pasta de dados (dossies/revisao-atb-<carimbo>/) — texto clínico, uso local.

   Uso:
     PASTA_CCIH="/caminho/Dados CCIH" node scripts/revisar-atb.js --so-gerar     (monta casos e fatos, sem o modelo)
     PASTA_CCIH="/caminho/Dados CCIH" node scripts/revisar-atb.js --pasta-saida=<pasta>   (roda o modelo e escreve a revisão)
       --n=50  --desde=2026-10-05  --modelo=qwen3.5:9b  --repeticoes=3
     --modo=fluxo (03/12/2026): em vez da ficha, o FLUXOGRAMA do protocolo (js/fluxo-atb.js) — o
       banco responde o que é dado e o modelo responde uma pergunta curta por vez sobre a janela
       (evoluções de D(início−3) até a avaliação); sai _revisao-fluxo.md. */

const fs = require('fs');
const path = require('path');
const os = require('os');
const raiz = path.join(__dirname, '..');
global.XLSX = require(path.join(raiz, 'lib', 'xlsx.full.min.js'));
const esquemas = require(path.join(raiz, 'js', 'esquemas.js'));
Object.assign(global, { ESQUEMAS: esquemas.ESQUEMAS, TIPOS_RELATORIO: esquemas.TIPOS_RELATORIO, CLASSES_TRIAGEM: esquemas.CLASSES_TRIAGEM,
  CLASSIFICACOES_CULTURA: esquemas.CLASSIFICACOES_CULTURA, SINONIMOS_CLASSIFICACAO: esquemas.SINONIMOS_CLASSIFICACAO });
const leitura = require(path.join(raiz, 'js', 'leitura.js'));
global.normalizarTexto = leitura.normalizarTexto;
global.linhaDeItens = leitura.linhaDeItens;
const imp = require(path.join(raiz, 'js', 'importacao.js'));
for (const k of ['normalizarProntuario', 'germeDaCultura', 'culturaDoPainel', 'cursosDeAntibiotico', 'sinaisDeInfeccaoNaEvolucao', 'diasDesde',
  'sinaisVitaisNaEvolucao', 'extrairTemplateEvolucao', 'alteracoesDaMedida', 'temperaturaCritica', 'internadosAgora', 'textoEvolucaoNormalizado', 'prescricaoAtiva', 'inferirMecanismo']) global[k] = imp[k];
const alertas = require(path.join(raiz, 'js', 'alertas.js'));
global.ehSetorDeUTI = alertas.ehSetorDeUTI;
global.inferirMecanismo = alertas.inferirMecanismo;
const rel = require(path.join(raiz, 'js', 'relatorios.js'));
global.mecanismoDaCultura = rel.mecanismoDaCultura;
global.indiceSensibilidade = rel.indiceSensibilidade || (b => { const m = new Map(); for (const s of ((b.culturas || {}).sensibilidade || [])) { if (!m.has(s.ID_Cultura)) m.set(s.ID_Cultura, []); m.get(s.ID_Cultura).push(s); } return m; });
const pa = require(path.join(raiz, 'js', 'protocolo-atb.js'));
global.drogaCanonicaATB = pa.drogaCanonicaATB;
const dossie = require(path.join(raiz, 'js', 'dossie.js'));
const fa = require(path.join(raiz, 'js', 'ficha-atb.js'));
const ca = require(path.join(raiz, 'js', 'criterios-anvisa.js'));
Object.assign(global, { achadosDeCultura: fa.achadosDeCultura, esquemasAdmitidos: fa.esquemasAdmitidos, _canon: fa._canon, ORDEM_AVALIACAO: fa.ORDEM_AVALIACAO });
const fx = require(path.join(raiz, 'js', 'fluxos-anvisa.js'));
const fl = require(path.join(raiz, 'js', 'fluxo-atb.js'));
const MODO = (process.argv.find(x => x.startsWith('--modo=')) || '--modo=ficha').slice(7);

const arg = nome => { const a = process.argv.find(x => x.startsWith('--' + nome + '=')); return a ? a.slice(nome.length + 3) : ''; };
const flag = nome => process.argv.includes('--' + nome);
const PASTA = process.env.PASTA_CCIH || path.join(os.homedir(), 'Documentos', 'Dados CCIH HNSC');
const N = Number(arg('n')) || 50;
const DESDE = arg('desde') || '2026-10-05';
const MODELO = arg('modelo') || 'qwen3.5:9b';
const REPETICOES = Number(arg('repeticoes') || 3);
/* drogas só endovenosas (a prescrição do Tasy não traz a via) — para o aviso de troca IV→VO */
const SO_IV = new Set(['ceftriaxona', 'cefepima', 'ceftazidima', 'meropenem', 'imipenem', 'ertapenem', 'piperacilinatazobactam', 'vancomicina', 'teicoplanina',
  'polimixinab', 'amicacina', 'gentamicina', 'oxacilina', 'ampicilinasulbactam', 'cefazolina', 'tigeciclina', 'anidulafungina', 'micafungina', 'penicilinacristalina']);

const somaDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function lerBancoArquivo(nome) {
  const esq = esquemas.ESQUEMAS[nome];
  const saida = {};
  for (const aba of Object.keys(esq.abas)) saida[aba] = [];
  const arq = path.join(PASTA, esq.arquivo);
  if (!fs.existsSync(arq)) return saida;
  const wb = XLSX.read(fs.readFileSync(arq), { type: 'buffer' });
  for (const aba of Object.keys(esq.abas)) if (wb.Sheets[aba]) saida[aba] = XLSX.utils.sheet_to_json(wb.Sheets[aba], { defval: '', raw: false });
  return saida;
}

async function chamarModelo(prompt, texto, semente, formato, maxTokens) {
  const corpo = { model: MODELO, stream: true, think: false, format: formato,
    messages: [{ role: 'system', content: prompt }, { role: 'user', content: texto }],
    options: { num_ctx: Math.min(65536, Math.max(8192, Math.ceil((prompt.length + texto.length) / 2.8 / 4096 + 2) * 4096)),
      temperature: 0.2, top_p: 0.8, top_k: 20, num_predict: maxTokens || 2500, seed: semente } };
  const t0 = Date.now();
  const r = await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error('Ollama ' + r.status);
  let saida = '', resto = '';
  const dec = new TextDecoder();
  for await (const pedaco of r.body) {
    resto += dec.decode(pedaco, { stream: true });
    const linhas = resto.split('\n'); resto = linhas.pop();
    for (const l of linhas) if (l.trim()) { const j = JSON.parse(l); if (j.message) saida += j.message.content || ''; }
  }
  return { texto: saida, segundos: Math.round((Date.now() - t0) / 1000) };
}

(async () => {
  const carimbo = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const saida = arg('pasta-saida') || path.join(PASTA, 'dossies', 'revisao-atb-' + carimbo);
  fs.mkdirSync(saida, { recursive: true });
  const arqCasos = path.join(saida, '_casos.json');
  let casos;
  if (fs.existsSync(arqCasos)) casos = JSON.parse(fs.readFileSync(arqCasos, 'utf-8'));
  else {
    const bancos = {};
    for (const n of ['pacientes', 'culturas', 'antibioticos', 'cirurgias', 'dispositivos', 'uti', 'iras', 'isolamentos', 'sepse', 'evolucoes', 'evolucoes_historico', 'denominadores']) bancos[n] = lerBancoArquivo(n);
    const sens = global.indiceSensibilidade(bancos);
    const prescPorId = new Map(bancos.antibioticos.prescricoes.map(p => [p.ID_Prescricao, p]));
    const avaliacoes = bancos.antibioticos.avaliacoes.filter(a => prescPorId.has(a.ID_Prescricao) && String(a.DataDados || a.CriadoEm).slice(0, 10) >= DESDE);
    const candidatos = [];
    const vistos = new Set();
    for (const a of avaliacoes.sort((x, y) => String(y.DataDados || y.CriadoEm).localeCompare(String(x.DataDados || x.CriadoEm)))) {
      const p = prescPorId.get(a.ID_Prescricao);
      const pront = imp.normalizarProntuario(p.Prontuario);
      const cursos = imp.cursosDeAntibiotico(bancos.antibioticos.prescricoes.filter(x => imp.normalizarProntuario(x.Prontuario) === pront), String(a.DataDados || a.CriadoEm).slice(0, 10));
      const curso = cursos.find(c => c.ids.includes(a.ID_Prescricao));
      if (!curso || vistos.has(pront + '|' + curso.Antibiotico + '|' + curso.inicio)) continue;
      vistos.add(pront + '|' + curso.Antibiotico + '|' + curso.inicio);
      const achada = imp.internacaoNaColeta(pront, curso.inicio, bancos.pacientes.internacoes);
      if (!achada || achada.situacao !== 'internado') continue;
      const intern = achada.internacao;
      const referencia = String(a.DataDados || a.CriadoEm).slice(0, 10);
      const d = dossie.montarDossieInternacao(bancos, intern.Atendimento, { hoje: referencia, janelaEvolucoesDias: Math.min(14, (curso.dias || 1) + 3) });
      if (!d || !(d.evolucoes || []).length) continue;
      candidatos.push({ a, p, curso, cursos, intern, d, referencia, pront });
    }
    const errados = candidatos.filter(c => c.a.Avaliacao !== 'Correto');
    const certos = candidatos.filter(c => c.a.Avaliacao === 'Correto');
    /* todos os incorretos/parciais primeiro: o objetivo é ver se a ficha enxerga os erros */
    const escolha = errados.slice(0, N).concat(certos).slice(0, N);
    console.log(`Candidatos com evolução: ${errados.length} incorretos/parciais, ${certos.length} corretos → ${escolha.length} casos.`);
    casos = [];
    for (const [i, c] of escolha.entries()) {
      const id = 'ATB-' + String(i + 1).padStart(2, '0');
      const droga = pa.drogaCanonicaATB(c.curso.Antibiotico);
      const diaInicio = Math.round((Date.parse(c.curso.inicio) - Date.parse(String(c.intern.DataInternacao).slice(0, 10))) / 864e5) + 1;
      const ehUTI = alertas.ehSetorDeUTI(c.curso.Setor || c.intern.SetorAtual);
      const origem = diaInicio >= 3 ? 'hospitalar' : 'comunitária';
      const protocoloId = ehUTI ? 'uti-nosocomial' : origem === 'comunitária' ? 'emergencia-adulto' : null;
      const culturas = bancos.culturas.culturas
        .filter(x => imp.normalizarProntuario(x.Prontuario) === c.pront && String(x.Microrganismo || '').trim()
          && String(x.DataColeta).slice(0, 10) >= somaDias(c.curso.inicio, -3) && String(x.DataColeta).slice(0, 10) <= c.referencia
          && !['Negativa', 'Água', 'Leite', 'Não é cultura'].includes(String(x.AvaliacaoCCIH || '').trim()))
        .map(x => ({ germe: x.Microrganismo, material: x.Material, data: String(x.DataColeta).slice(0, 10),
          dia: Math.round((Date.parse(String(x.DataColeta).slice(0, 10)) - Date.parse(String(c.intern.DataInternacao).slice(0, 10))) / 864e5) + 1,
          antibiograma: [...fa.antibiogramaDaCultura(x, sens.get(x.ID_Cultura) || []).entries()] }));
      /* concomitantes = outros antibióticos ATIVOS na data da avaliação (um que acabou no dia em que
         este começou não é "simultâneo"; 03/12/2026) */
      const concomitantes = c.cursos.filter(o => o !== c.curso && o.inicio <= c.referencia && o.fim >= c.referencia).map(o => o.Antibiotico);
      const ctx = pa.contextoLocalDoPaciente(bancos, c.pront, c.curso.inicio) || {};
      /* fatos do fluxograma (03/12/2026): sexo, cirurgia recente (90 d), suspeita/IRAS registrada no período */
      const cad = bancos.pacientes.pacientes.find(x => imp.normalizarProntuario(x.Prontuario) === c.pront) || {};
      const cirRec = bancos.cirurgias.cirurgias.filter(x => imp.normalizarProntuario(x.Prontuario) === c.pront && String(x.DataCirurgia).slice(0, 10) >= somaDias(c.curso.inicio, -90) && String(x.DataCirurgia).slice(0, 10) <= c.curso.inicio)
        .map(x => `${x.ProcedimentoNHSN || x.Procedimento} em ${String(x.DataCirurgia).slice(0, 10).split('-').reverse().join('/')}`);
      const irasPer = bancos.iras.casos.filter(x => imp.normalizarProntuario(x.Prontuario) === c.pront && String(x.StatusInvestigacao) !== 'descartado'
        && String(x.DataInfeccao).slice(0, 10) >= somaDias(c.curso.inicio, -7) && String(x.DataInfeccao).slice(0, 10) <= c.referencia).map(x => `${x.ID_IRAS} (${x.Topografia}, ${x.StatusInvestigacao})`);
      const fatos = { antibiotico: c.curso.Antibiotico, dias: c.curso.dias, inicio: c.curso.inicio, diaInicio, origem, protocoloId, ehUTI, setor: c.curso.Setor || c.intern.SetorAtual,
        ivSoAtual: SO_IV.has(droga), ajusteRenal: Boolean(pa.AJUSTE_RENAL[droga]), culturas, concomitantes,
        atb90: (ctx.atb90 || []).filter(x => x !== c.curso.Antibiotico), mdr: (ctx.mdr || []).slice(0, 3).map(m => `${m.germe} (${m.mecanismo}, ${m.data})`),
        internacao90: !!ctx.internacao90, sexo: String(cad.Sexo || '').trim(), cirurgiaRecente: cirRec.join('; '), irasAberta: irasPer.join('; '),
        faixa: ca.faixaEtaria((c.d.evolucoes || []).map(e => e.texto), [(c.d.setores || []).map(x => x.setor).join(' | '), c.d.setorAtual, c.intern.SetorAtual].filter(Boolean)).faixa,
        cirurgiaNoInicio: bancos.cirurgias.cirurgias.filter(x => imp.normalizarProntuario(x.Prontuario) === c.pront && String(x.DataCirurgia).slice(0, 10) >= somaDias(c.curso.inicio, -1) && String(x.DataCirurgia).slice(0, 10) <= somaDias(c.curso.inicio, 1))
          .map(x => `${x.ProcedimentoNHSN || x.Procedimento} em ${String(x.DataCirurgia).slice(0, 10).split('-').reverse().join('/')}`).join('; '),
        febre24h: (c.d.vitais || []).some(v => v.dia >= Math.round((Date.parse(c.referencia) - Date.parse(String(c.intern.DataInternacao).slice(0, 10))) / 864e5) && v.alterados.some(a => /febre|Tax (3[89]|4\d)/i.test(a))),
        gruposAdmissao: ((c.d.infeccaoAdmissao || {}).grupos) || [],
        sitiosCulturas: [...new Set(culturas.map(x => dossie.grupoSindrome(dossie.sindromeDoMaterial(x.material, ''))).filter(Boolean))] };
      /* dossiê cego e sem palpites; parecer do infectologista limpo também da linha do tempo */
      const cego = dossie.cegarDossie(c.d);
      cego.cursos = (cego.cursos || []).map(x => ({ ...x, parecer: '' }));
      cego.culturas = (cego.culturas || []).map(x => ({ ...x, classificacao: '', status: '' }));
      cego.sinais = [];
      cego.eventos = dossie.eventosDoDossie(cego);
      const blocoFatos = ['## Antibiótico em análise', `- ${fatos.antibiotico}: início em ${fatos.inicio} (D${diaInicio} da internação), ${fatos.dias} dia(s) de terapia até ${c.referencia}`,
        `- Origem presumida pelo tempo: ${origem} · setor: ${fatos.setor}${ehUTI ? ' (UTI)' : ''}`,
        `- Outros antibióticos no mesmo período: ${concomitantes.join(', ') || 'nenhum'}`,
        `- Antibióticos nos 90 dias antes: ${fatos.atb90.join(', ') || 'nenhum'} · MDR prévio: ${fatos.mdr.join('; ') || 'nenhum'}`,
        `- Culturas positivas do episódio: ${culturas.map(x => `${x.germe} em ${x.material} (D${x.dia})`).join('; ') || 'nenhuma'}`, ''].join('\n');
      const texto = blocoFatos + '\n' + dossie.renderizarDossie(cego, { cego: true, semPalpites: true });
      fs.writeFileSync(path.join(saida, id + '.md'), texto);
      /* janela do fluxograma: evoluções (médicas e as com sinais) e vitais de D(início−3) até a avaliação, cota por dia */
      {
        const d0 = diaInicio - 3, d1 = Math.round((Date.parse(c.referencia) - Date.parse(String(c.intern.DataInternacao).slice(0, 10))) / 864e5) + 1;
        const dias = [];
        for (let dd = d0; dd <= d1; dd++) {
          const L2 = (c.d.vitais || []).filter(v => v.dia === dd).map(v => `D${dd} — sinais vitais alterados: ${v.alterados.join(', ')}`);
          const vistos = new Set();
          for (const e of (cego.evolucoes || []).filter(e => e.dia === dd && (e.grupoCategoria === 'medica' || (e.sinaisLista || []).length)).sort((a, b) => (a.grupoCategoria === 'medica' ? 0 : 1) - (b.grupoCategoria === 'medica' ? 0 : 1))) {
            const t = String(e.texto).replace(/\s+/g, ' ').trim(); if (!t || vistos.has(t.slice(0, 120))) continue; vistos.add(t.slice(0, 120));
            L2.push(`D${dd} — ${e.rotuloCategoria || 'Evolução'}: ${t}`);
          }
          if (L2.length) dias.push(L2);
        }
        const cota = Math.floor(30000 / Math.max(1, dias.length));
        fs.writeFileSync(path.join(saida, id + '.janela.md'), blocoFatos + '\n' + dias.map(L2 => { const t = L2.join('\n'); return t.length > cota ? t.slice(0, cota) + ' […]' : t; }).join('\n'));
      }
      casos.push({ id, atendimento: String(c.intern.Atendimento), prontuario: c.pront, referencia: c.referencia, fatos,
        equipe: { avaliacao: c.a.Avaliacao, recomendacao: c.a.Recomendacao, topografia: c.a.Topografia, origem: c.a.OrigemInfeccao, parecer: c.a.ParecerTexto || c.p.ParecerInfecto || '', avaliador: c.a.Avaliador } });
    }
    fs.writeFileSync(arqCasos, JSON.stringify(casos, null, 1));
    console.log(`${casos.length} casos em ${saida}`);
  }
  if (flag('so-gerar')) return;

  if (MODO === 'fluxo') {
    const L = ['# Revisão de antibioticoterapia — FLUXOGRAMA do protocolo (modelo local)', '',
      `${casos.length} casos · modelo ${MODELO}, até ${REPETICOES} votos por pergunta · janela = evoluções de D(início−3) até a avaliação.`,
      'O protocolo é o fluxograma: o banco responde o que é dado; o modelo, uma pergunta por vez.',
      'A avaliação registrada pela equipe na época aparece no FIM de cada caso só como referência: ela NÃO é padrão-ouro (decisão da CCIH, 03/12/2026 — a análise de rotina coibia só o absurdo, por falta de pessoal). O que se confere aqui é se o CAMINHO seguiu o protocolo com os fatos certos.', ''];
    const resumo = [];
    for (const c of casos) {
      const janela = fs.readFileSync(path.join(saida, c.id + '.janela.md'), 'utf-8');
      const sistema = fl.mensagemDaJanela(janela);
      let n = 0, segundos = 0;
      const hash = t => { let h = 5381; for (const ch of String(t)) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return h.toString(36); };
      const perguntar = async (tipo, texto, opcoes) => {
        n++;
        const prompt = tipo === 'escolha' ? fl.promptEscolhaUnica(texto, opcoes) : fx.promptPerguntaUnica(texto);
        const formato = tipo === 'escolha' ? fl.esquemaEscolhaUnica(opcoes) : fx.ESQUEMA_PERGUNTA_UNICA;
        const textos = [];
        for (let k = 1; k <= REPETICOES; k++) {
          const arq = path.join(saida, `${c.id}.fluxo.${hash(texto)}.${k}.json`);
          let resp = fs.existsSync(arq) ? { texto: fs.readFileSync(arq, 'utf-8'), segundos: 0 } : null;
          for (let t = 1; t <= 4 && !resp; t++) {
            try { resp = await chamarModelo(sistema, prompt, 3000 + k, formato, 400); fs.writeFileSync(arq, resp.texto); }
            catch (e) { console.log(c.id, `pergunta ${n} tentativa ${t}:`, e.message); await new Promise(r => setTimeout(r, 15000 * t)); }
          }
          if (!resp) break;
          segundos += resp.segundos; textos.push(resp.texto);
          if (k === 2) { const v = tipo === 'escolha' ? fl.votarEscolhaUnica(textos, opcoes) : fx.votarPerguntaUnica(textos); if (v.votos[0] === v.votos[1]) break; }
        }
        return tipo === 'escolha' ? fl.votarEscolhaUnica(textos, opcoes) : fx.votarPerguntaUnica(textos);
      };
      const fatos = { ...c.fatos, janelaTexto: janela, ivSoAtual: SO_IV.has(pa.drogaCanonicaATB(c.fatos.antibiotico)), culturas: c.fatos.culturas.map(x => ({ ...x, antibiograma: new Map(x.antibiograma) })) };
      const t0 = Date.now();
      const dec = await fl.executarFluxoATB(fatos, pa.PROTOCOLOS_ATB, perguntar);
      const seg = Math.round((Date.now() - t0) / 1000);
      resumo.push({ id: c.id, equipe: c.equipe.avaliacao, ia: dec.avaliacao, possivelIRAS: dec.possivelIRAS });
      console.log(`${c.id} equipe: ${c.equipe.avaliacao} · fluxo: ${dec.avaliacao} / ${dec.recomendacao} · ${dec.perguntasIA} pergunta(s), ${seg} s${dec.possivelIRAS ? ' · POSSÍVEL IRAS' : ''}`);
      const marca = v => ({ sim: 'sim', nao: 'não', sem_dado: '— sem dado' }[v] || v);
      L.push('---', '', `## ${c.id} — ${c.fatos.antibiotico} (atendimento ${c.atendimento}, avaliado em ${c.referencia}) · ${dec.perguntasIA} pergunta(s) ao modelo · ${seg} s`, '',
        '**Fatos do sistema**', '',
        `- Início D${c.fatos.diaInicio}, ${c.fatos.dias} dia(s) de terapia · origem ${dec.origem} · ${c.fatos.setor}${c.fatos.faixa && c.fatos.faixa !== 'adulto' ? ' · faixa ' + c.fatos.faixa : ''} · protocolo: ${dec.protocoloId || 'nenhum aplicável'}${c.fatos.cirurgiaRecente ? ' · cirurgia: ' + c.fatos.cirurgiaRecente : ''}`,
        `- Concomitantes: ${c.fatos.concomitantes.join(', ') || '—'} · ATB em 90 d: ${c.fatos.atb90.join(', ') || '—'} · MDR: ${c.fatos.mdr.join('; ') || '—'} · IRAS no período: ${c.fatos.irasAberta || '—'}`,
        `- Culturas: ${c.fatos.culturas.map(x => `${x.germe} em ${x.material} (D${x.dia})${x.antibiograma.length ? ' — R: ' + x.antibiograma.filter(([, r]) => r === 'R').map(([d]) => d).join(', ') : ''}`).join('; ') || 'nenhuma positiva'}`, '',
        '**Fluxograma**', '', '| Pergunta | Quem | Resposta | Evidência |', '|---|---|---|---|',
        ...dec.caminho.map(x => `| ${x.pergunta.replace(/\|/g, '/')} | ${x.fonte === 'ia' ? 'modelo' + (x.votos && x.votos.length ? ' (' + x.votos.map(v => v === 'presente' ? 'S' : v === 'ausente' ? 'N' : v === 'sem_dado' ? '–' : v).join(' ') + ')' : '') : 'banco'} | ${marca(x.resposta)} | ${String(x.evidencia || '').replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 260)} |`), '',
        dec.esquemaEsperado && dec.esquemaEsperado.length ? `**Esquema esperado pelo protocolo:** ${dec.esquemaEsperado.join(' | ')}` : '**Esquema esperado:** sem protocolo — a CCIH decide', '',
        `**Achados:** ${dec.achados.length ? '' : 'nenhum'}`, ...dec.achados.map(x => `- [${x.avaliacao} → ${x.recomendacao}] ${x.texto}`), '',
        `**Sugestão do fluxograma: ${dec.avaliacao} — ${dec.recomendacao}**`, '',
        '**Seu veredito:** ( ) o caminho segue o protocolo  ( ) fato do banco errado  ( ) resposta do modelo errada  ( ) o protocolo não cobre este caso  ( ) discordo do protocolo aqui · observação: ______________________', '',
        `<details><summary>Avaliação registrada pela equipe na época (referência, não padrão-ouro)</summary>\n\n${c.equipe.avaliacao} — ${c.equipe.recomendacao || ''} · ${c.equipe.topografia || ''} ${c.equipe.origem || ''} · ${c.equipe.avaliador || ''}\n\n${String(c.equipe.parecer).slice(0, 600)}\n\n</details>`, '');
      fs.writeFileSync(path.join(saida, '_revisao-fluxo.md'), L.join('\n'));
    }
    const tab = {};
    for (const r of resumo) { const k = r.equipe + ' × ' + r.ia; tab[k] = (tab[k] || 0) + 1; }
    L.splice(6, 0, '## Resumo (avaliação da época × fluxograma — descritivo, a época não é padrão-ouro)', '', ...Object.entries(tab).map(([k, n]) => `- ${k}: ${n}`), `- possível IRAS não notificada: ${resumo.filter(r => r.possivelIRAS).length}`, '');
    fs.writeFileSync(path.join(saida, '_revisao-fluxo.md'), L.join('\n'));
    console.log('\nRevisão: ' + path.join(saida, '_revisao-fluxo.md'));
    return;
  }

  const sindromesDe = protId => ((pa.PROTOCOLOS_ATB[protId] || {}).sindromes || []).map(s => ({ id: s.id, rotulo: s.rotulo }));
  const todas = [...sindromesDe('emergencia-adulto'), ...sindromesDe('uti-nosocomial')];
  const L = ['# Revisão de antibioticoterapia — ficha + árvore (modelo local)', '',
    `${casos.length} casos · modelo ${MODELO}, ${REPETICOES} rodadas por caso (voto por elemento) · dossiê cego (sem parecer do infectologista).`,
    'Em cada caso: fatos do sistema → ficha preenchida pelo modelo (com os trechos) → caminho na árvore → achados → sugestão. A avaliação da equipe vem no FIM, depois do espaço para o seu veredito.', ''];
  const resumo = [];
  for (const c of casos) {
    const sind = c.fatos.protocoloId ? sindromesDe(c.fatos.protocoloId) : todas;
    const fichas = [];
    for (let k = 1; k <= REPETICOES; k++) {
      const arq = path.join(saida, `${c.id}.ficha.${k}.json`);
      let resp = fs.existsSync(arq) ? { texto: fs.readFileSync(arq, 'utf-8') } : null;
      for (let t = 1; t <= 4 && !resp; t++) {
        try { resp = await chamarModelo(fa.promptFichaATB(c.fatos.antibiotico, sind), fs.readFileSync(path.join(saida, c.id + '.md'), 'utf-8'), 3000 + k, fa.esquemaJsonFichaATB(sind)); fs.writeFileSync(arq, resp.texto); }
        catch (e) { console.log(c.id, `tentativa ${t}:`, e.message); await new Promise(r => setTimeout(r, 15000 * t)); }
      }
      if (resp) fichas.push(fa.lerFichaATB(resp.texto));
    }
    const ficha = fa.votarFichasATB(fichas);
    const fatos = { ...c.fatos, culturas: c.fatos.culturas.map(x => ({ ...x, antibiograma: new Map(x.antibiograma) })) };
    const dec = fa.decidirFichaATB(fatos, ficha, pa.PROTOCOLOS_ATB);
    resumo.push({ id: c.id, equipe: c.equipe.avaliacao, ia: dec.avaliacao });
    console.log(`${c.id} equipe: ${c.equipe.avaliacao} · ficha: ${dec.avaliacao} / ${dec.recomendacao}`);
    L.push(`---`, '', `## ${c.id} — ${c.fatos.antibiotico} (atendimento ${c.atendimento}, avaliado em ${c.referencia})`, '',
      '**Fatos do sistema**', '',
      `- Início D${c.fatos.diaInicio}, ${c.fatos.dias} dia(s) de terapia · origem ${c.fatos.origem} · ${c.fatos.setor} · protocolo: ${c.fatos.protocoloId || 'nenhum aplicável'}`,
      `- Concomitantes: ${c.fatos.concomitantes.join(', ') || '—'} · ATB em 90 d: ${c.fatos.atb90.join(', ') || '—'} · MDR: ${c.fatos.mdr.join('; ') || '—'}`,
      `- Culturas: ${c.fatos.culturas.map(x => `${x.germe} em ${x.material} (D${x.dia})${x.antibiograma.length ? ' — R: ' + x.antibiograma.filter(([, r]) => r === 'R').map(([d]) => d).join(', ') : ''}`).join('; ') || 'nenhuma positiva'}`, '',
      '**Ficha (modelo, voto de 3 rodadas)**', '',
      `- foco: **${ficha.sindrome.valor}** (votos ${ficha.sindrome.votos.join('/')})${ficha.sindrome.trecho ? ' — "' + ficha.sindrome.trecho.slice(0, 200) + '"' : ''}`,
      ...fa.ELEMENTOS_FICHA_ATB.map(([k]) => `- ${k}: **${ficha[k].valor}** (${ficha[k].votos.join('/')})${ficha[k].trecho ? ' — "' + ficha[k].trecho.replace(/\s+/g, ' ').slice(0, 220) + '"' : ''}`), '',
      '**Caminho na árvore**', '', ...dec.passos.map(p => `1. ${p}`), '',
      `**Achados:** ${dec.achados.length ? '' : 'nenhum'}`, ...dec.achados.map(x => `- [${x.avaliacao} → ${x.recomendacao}] ${x.texto}`), '',
      `**Sugestão da ficha: ${dec.avaliacao} — ${dec.recomendacao}**`, '',
      '**Seu veredito:** ( ) concordo  ( ) a ficha foi complacente  ( ) a ficha foi rigorosa demais · observação: ______________________', '',
      `<details><summary>Avaliação da equipe (abrir depois)</summary>\n\n${c.equipe.avaliacao} — ${c.equipe.recomendacao || ''} · ${c.equipe.topografia || ''} ${c.equipe.origem || ''} · ${c.equipe.avaliador || ''}\n\n${String(c.equipe.parecer).slice(0, 600)}\n\n</details>`, '');
    fs.writeFileSync(path.join(saida, '_revisao.md'), L.join('\n'));
  }
  const tab = {};
  for (const r of resumo) { const k = r.equipe + ' × ' + r.ia; tab[k] = (tab[k] || 0) + 1; }
  L.splice(5, 0, '## Resumo (equipe × ficha)', '', ...Object.entries(tab).map(([k, n]) => `- ${k}: ${n}`), '');
  fs.writeFileSync(path.join(saida, '_revisao.md'), L.join('\n'));
  console.log('\nRevisão: ' + path.join(saida, '_revisao.md'));
})().catch(e => { console.error(e); process.exit(1); });
