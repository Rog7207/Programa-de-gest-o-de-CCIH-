/* IA das doenças de notificação compulsória no servidor de teste (10/12/2026).
   Lê os bancos pela API local (127.0.0.1:8091, sem senha), pega os sinais da busca nas EVOLUÇÕES
   (não os de cultura) de pacientes internados agora, dos últimos 30 dias, ainda não notificados no
   SINAN nem decididos pela CCIH, e passa cada um pelo fluxo de js/fluxo-notificaveis.js no modelo
   local (Ollama, o mesmo do ia-lote: perguntas fechadas, 2–3 votos). O resultado vai para
   dados/pasta/ia/notif-<paciente|agravo|episódio>.json, que o aplicativo lê (Painel, Notificáveis,
   Setores). Sinal já analisado com a mesma janela de texto não é refeito (use --refazer).
   Uso: node servidor/ia-notificaveis.js [--refazer] [--limite N] [--dias 30] */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const raiz = path.join(__dirname, '..');
for (const f of ['esquemas', 'leitura', 'importacao', 'alertas', 'notificaveis', 'protocolo-atb', 'ficha-atb', 'fluxo-atb', 'criterios-anvisa', 'fluxos-anvisa', 'fluxo-notificaveis'])
  vm.runInThisContext(fs.readFileSync(path.join(raiz, 'js', f + '.js'), 'utf-8'), { filename: f + '.js' });

const arg = (n, padrao) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : padrao; };
const REFAZER = process.argv.includes('--refazer'), LIMITE = Number(arg('--limite', 0)) || Infinity, DIAS = Number(arg('--dias', 30));
const API = process.env.CCIH_API || 'http://127.0.0.1:8091/api/bancos/';
const OLLAMA = process.env.OLLAMA || 'http://127.0.0.1:11434', MODELO = process.env.IA_LOTE_MODELO || 'qwen3.5:9b';
const PASTA_IA = path.join(__dirname, 'dados', 'pasta', 'ia');
const log = (...a) => console.log(new Date().toLocaleString('sv-SE').slice(0, 19), ...a);
const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function chamarModelo(sistema, usuario, formato, semente, numCtx) {
  const r = await fetch(OLLAMA + '/api/chat', { method: 'POST', body: JSON.stringify({ model: MODELO, stream: false, think: false, format: formato,
    messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }],
    options: { num_ctx: numCtx, temperature: 0.2, top_p: 0.8, top_k: 20, num_predict: 300, seed: semente } }) });
  if (!r.ok) throw new Error('Ollama ' + r.status);
  return ((await r.json()).message || {}).content || '';
}
function perguntadorDe(janela) {
  const numCtx = Math.min(32768, Math.max(4096, Math.ceil((janela.length + 2500) / 2.8 / 4096 + 1) * 4096));
  return async (tipo, texto, opcoes) => {
    const textos = [];
    const formato = tipo === 'escolha' ? esquemaEscolhaUnica(opcoes) : ESQUEMA_PERGUNTA_UNICA;
    for (let k = 1; k <= 3; k++) {
      let resp = null;
      for (let t = 1; t <= 3 && resp === null; t++) {
        try { resp = await chamarModelo(SISTEMA_PERGUNTAS, mensagemComJanela(janela, texto, tipo === 'escolha' ? opcoes : null), formato, 3000 + k, numCtx); }
        catch (e) { log('  modelo:', e.message, '(tentativa', t + ')'); await new Promise(r => setTimeout(r, 10000 * t)); }
      }
      if (resp === null) break;
      textos.push(resp);
      if (k === 2) { const v = tipo === 'escolha' ? votarEscolhaUnica(textos, opcoes) : votarPerguntaUnica(textos); if (v.votos[0] === v.votos[1]) break; }
    }
    return tipo === 'escolha' ? votarEscolhaUnica(textos, opcoes) : votarPerguntaUnica(textos);
  };
}

(async () => {
  const banco = async b => { const r = await fetch(API + b); if (!r.ok) throw new Error(`API ${b}: ${r.status}`); return r.json(); };
  const [ev, hist, sinan, pac, den] = await Promise.all(['evolucoes', 'evolucoes_historico', 'sinan', 'pacientes', 'denominadores'].map(banco));
  const hoje = hojeLocal();
  const desde = (() => { const d = new Date(); d.setDate(d.getDate() - DIAS); return d.toISOString().slice(0, 10); })();
  const vistas = new Set(), evolucoes = [];
  for (const e of [...(ev.evolucoes || []), ...(hist.evolucoes || [])]) {
    const k = normalizarProntuario(e.Prontuario) + '|' + String(e.DataEvolucao).slice(0, 16) + '|' + String(e.Texto || '').slice(0, 120);
    if (vistas.has(k)) continue; vistas.add(k); evolucoes.push(e);
  }
  const porPront = new Map();
  for (const e of evolucoes) { const p = normalizarProntuario(e.Prontuario); if (!porPront.has(p)) porPront.set(p, []); porPront.get(p).push(e); }
  const ints = new Map(), notifs = new Map();
  for (const i of pac.internacoes || []) { const p = normalizarProntuario(i.Prontuario); if (!ints.has(p)) ints.set(p, []); ints.get(p).push(i); }
  /* notificações antigas gravadas como "CID A169" antes do mapa do SINAN: o agravo sai do CID */
  for (const n0 of sinan.notificacoes || []) {
    const porCid = /^CID /.test(n0.Agravo || '') ? agravoPorCID(n0.CID || n0.Agravo.slice(4)) : null;
    const n = porCid ? { ...n0, Agravo: porCid.nome } : n0;
    const p = normalizarProntuario(n.Prontuario); if (!p) continue;
    if (!notifs.has(p)) notifs.set(p, []); notifs.get(p).push(n);
  }
  const idx = indexarCasosNotif(sinan.casos || []);
  const mapaInt = mapaInternadosAgora({ pacientes: pac, denominadores: den });
  const fila = detectarNotificaveis({ culturas: [], evolucoes })
    .filter(a => /^evolucao/.test(a.fonte) && String(a.data).slice(0, 10) >= desde && internadoAgoraDe(mapaInt, a.prontuario, ''))
    .map(a => { const i = ints.get(a.prontuario) || []; const chave = chaveCasoNotif(a.prontuario, a.agravo, inicioDoEpisodio(a.data, i, hoje)); return { ...a, _int: i, chave }; })
    .filter(a => { const c = idx.get(a.chave); const st = c ? String(c.Status || '').trim().toLowerCase() : ''; return (!st || st === 'suspeita') && !episodioJaNotificado(a, a._int, notifs.get(a.prontuario) || [], hoje); });
  log(`${fila.length} sinal(is) das evoluções para analisar (internados, últimos ${DIAS} dias, não notificados)`);
  fs.mkdirSync(PASTA_IA, { recursive: true });
  let feitos = 0, pulados = 0;
  const contagem = {};
  for (const a of fila) {
    if (feitos >= LIMITE) break;
    const janela = janelaDoSinal(a, porPront.get(a.prontuario) || []);
    const assinatura = crypto.createHash('sha1').update(MODELO + '|' + janela).digest('hex').slice(0, 16);
    const arq = path.join(PASTA_IA, arquivoIANotif(a.chave) + '.json');
    if (!REFAZER && fs.existsSync(arq)) {
      try { if (JSON.parse(fs.readFileSync(arq, 'utf-8')).assinatura === assinatura) { pulados++; continue; } } catch (e) { /* refaz */ }
    }
    const t0 = Date.now();
    const r = await executarFluxoNotificavel(a, perguntadorDe(janela), janela);
    const saida = { tipo: 'notificavel', versao: 2, chave: a.chave, prontuario: a.prontuario, agravo: a.agravo, agravoSugerido: r.agravoSugerido || '',
      prazo: a.prazo, fonte: a.fonte, dataSinal: String(a.data).slice(0, 16), termo: a.detalhe, conclusao: r.conclusao, motivo: r.motivo,
      suspeitaEscrita: !!r.suspeitaEscrita, caminho: r.caminho, modelo: MODELO, assinatura, em: new Date().toLocaleString('sv-SE').slice(0, 16),
      segundos: Math.round((Date.now() - t0) / 100) / 10 };
    fs.writeFileSync(arq, JSON.stringify(saida, null, 1));
    feitos++; contagem[r.conclusao] = (contagem[r.conclusao] || 0) + 1;
    log(`  ${feitos}/${Math.min(fila.length, LIMITE)} ${a.agravo.slice(0, 40)} → ${r.conclusao} (${r.motivo}) ${saida.segundos} s`);
  }
  log(`pronto: ${feitos} analisado(s), ${pulados} já em dia`, JSON.stringify(contagem));
})().catch(e => { console.error(e); process.exit(1); });
