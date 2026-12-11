/* ---- Serviço noturno do consultório (03/12/2026) ----
   Baixa do Apps Script da CCIH os pacotes CIFRADOS de pendências, decifra EM MEMÓRIA, roda os
   fluxogramas (js/fluxos-anvisa.js para IRAS, js/fluxo-atb.js para antibióticos) com o modelo
   local (Ollama), devolve as respostas cifradas pelo mesmo caminho e apaga o pacote do Drive.
   NADA é gravado em disco aqui: nem o pacote, nem a janela, nem as respostas (só um log com
   códigos opacos, contagens e tempos).

   Uso:
     node servidor/ia-lote.js                # roda uma vez (todas as pendências) e sai
     node servidor/ia-lote.js --vigiar       # fica no ar e roda todo dia na hora de IA_LOTE_HORA
   Configuração (variáveis de ambiente ou servidor/dados/ia-lote.env):
     IA_LOTE_URL      = URL do Apps Script (…/exec)
     IA_LOTE_SEGREDO  = segredo do script (o mesmo do aplicativo)
     IA_LOTE_CHAVE    = chave AES do lote (base64, 32 bytes) — a mesma de ia/chave.txt do hospital
     IA_LOTE_MODELO   = qwen3.5:9b (padrão)
     IA_LOTE_HORA     = 02:00 (padrão, só com --vigiar) */

const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');

/* ambiente: servidor/dados/ia-lote.env (fora do git) sobrepõe o que não estiver no ambiente */
const envArq = path.join(__dirname, 'dados', 'ia-lote.env');
/* O arquivo é relido a cada rodada (07/12/2026): trocar a frase pela página /lote passa a valer na
   noite seguinte, sem reiniciar o serviço. O que veio do ambiente de verdade continua vencendo. */
const doAmbiente = new Set(Object.keys(process.env));
function lerEnv() {
  if (!fs.existsSync(envArq)) return;
  for (const l of fs.readFileSync(envArq, 'utf-8').split('\n')) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && !doAmbiente.has(m[1])) process.env[m[1]] = m[2];
  }
}
lerEnv();
let URL = process.env.IA_LOTE_URL || '', SEGREDO = process.env.IA_LOTE_SEGREDO || '';
let CHAVE = process.env.IA_LOTE_CHAVE || '';
const CHAVES = [];   /* ou IA_LOTE_SENHA: a mesma frase definida no app (chave derivada) */
async function prepararChaves() {
  lerEnv();
  URL = process.env.IA_LOTE_URL || ''; SEGREDO = process.env.IA_LOTE_SEGREDO || ''; CHAVE = process.env.IA_LOTE_CHAVE || '';
  CHAVES.length = 0;
  if (CHAVE) CHAVES.push(CHAVE);
  if (process.env.IA_LOTE_SENHA) {
    CHAVES.push(await lote.chaveDeSenha(process.env.IA_LOTE_SENHA));
    const s = process.env.IA_LOTE_SENHA.trim();
    if (/^[A-Za-z0-9+/]{43}=$/.test(s)) CHAVES.push(s);   /* a frase É a chave mostrada pelo app */
  }
}
const MODELO = process.env.IA_LOTE_MODELO || 'qwen3.5:9b', HORA = process.env.IA_LOTE_HORA || '02:00', OLLAMA = process.env.OLLAMA || 'http://127.0.0.1:11434';
if (!URL || !SEGREDO || (!CHAVE && !process.env.IA_LOTE_SENHA)) { console.error('Configure IA_LOTE_URL, IA_LOTE_SEGREDO e IA_LOTE_CHAVE ou IA_LOTE_SENHA (ambiente ou servidor/dados/ia-lote.env).'); process.exit(2); }

/* módulos puros do aplicativo (sem banco, sem Excel) */
const leitura = require(path.join(raiz, 'js', 'leitura.js'));
global.normalizarTexto = leitura.normalizarTexto;
const pa = require(path.join(raiz, 'js', 'protocolo-atb.js'));
global.drogaCanonicaATB = pa.drogaCanonicaATB;
const fa = require(path.join(raiz, 'js', 'ficha-atb.js'));
Object.assign(global, { achadosDeCultura: fa.achadosDeCultura, esquemasAdmitidos: fa.esquemasAdmitidos, _canon: fa._canon, ORDEM_AVALIACAO: fa.ORDEM_AVALIACAO });
const imp = require(path.join(raiz, 'js', 'importacao.js'));
global.gravidadeTopografia = imp.gravidadeTopografia;
const ca = require(path.join(raiz, 'js', 'criterios-anvisa.js'));
const fx = require(path.join(raiz, 'js', 'fluxos-anvisa.js'));
const fl = require(path.join(raiz, 'js', 'fluxo-atb.js'));
const lote = require(path.join(raiz, 'js', 'ia-lote.js'));
const fn = require(path.join(raiz, 'js', 'fluxo-notificaveis.js'));

const log = (...a) => console.log(new Date().toISOString().slice(0, 19).replace('T', ' '), ...a);

async function api(params, corpo) {
  const r = corpo
    ? await fetch(URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ segredo: SEGREDO, ...corpo }) })
    : await fetch(URL + '?' + new URLSearchParams({ segredo: SEGREDO, ...params }), { redirect: 'follow' });
  const t = await r.text();
  if (params && params.acao === 'baixar') return t;
  let j; try { j = JSON.parse(t); } catch (e) { throw new Error('Apps Script: ' + t.slice(0, 200)); }
  if (!j.ok) throw new Error('Apps Script: ' + (j.erro || t.slice(0, 200)));
  return j;
}

async function chamarModelo(sistema, usuario, formato, semente, numCtx) {
  const r = await fetch(OLLAMA + '/api/chat', { method: 'POST', body: JSON.stringify({ model: MODELO, stream: false, think: false, format: formato,
    messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }],
    options: { num_ctx: numCtx, temperature: 0.2, top_p: 0.8, top_k: 20, num_predict: 300, seed: semente } }) });
  if (!r.ok) throw new Error('Ollama ' + r.status);
  return ((await r.json()).message || {}).content || '';
}

/* perguntar(tipo, texto, opcoes) do fluxograma, sobre a janela do caso: 2–3 votos, parada no 2º se igual */
function perguntadorDe(janela) {
  const numCtx = Math.min(32768, Math.max(4096, Math.ceil((janela.length + 2500) / 2.8 / 4096 + 1) * 4096));
  return async (tipo, texto, opcoes, op) => {
    const textos = [];
    const formato = tipo === 'escolha' ? fl.esquemaEscolhaUnica(opcoes) : fx.ESQUEMA_PERGUNTA_UNICA;
    for (let k = 1; k <= 3; k++) {
      let resp = null;
      for (let t = 1; t <= 3 && resp === null; t++) {
        try { resp = await chamarModelo(fl.SISTEMA_PERGUNTAS, fl.mensagemComJanela(janela, texto, tipo === 'escolha' ? opcoes : null), formato, 3000 + k, numCtx); }
        catch (e) { log('  modelo:', e.message, '(tentativa', t + ')'); await new Promise(r => setTimeout(r, 10000 * t)); }
      }
      if (resp === null) break;
      textos.push(resp);
      if (k === 2 && !(op && op.unanime)) { const v = tipo === 'escolha' ? fl.votarEscolhaUnica(textos, opcoes) : fx.votarPerguntaUnica(textos); if (v.votos[0] === v.votos[1]) break; }
    }
    return tipo === 'escolha' ? fl.votarEscolhaUnica(textos, opcoes) : fx.votarPerguntaUnica(textos);
  };
}

async function analisarCaso(caso) {
  const fatos = lote.fatosDoLote(caso.fatos);
  fatos.janelaTexto = caso.janela;
  const perguntar = perguntadorDe(caso.janela);
  const t0 = Date.now();
  if (caso.tipo === 'notif') {
    /* doença de notificação compulsória (11/12/2026): o fluxo de js/fluxo-notificaveis.js sobre a janela do sinal */
    const r = await fn.executarFluxoNotificavel({ agravo: caso.agravo, detalhe: caso.termo, textoCompleto: '' }, (tipo, texto, opcoes) => perguntar(tipo, texto, opcoes), caso.janela);
    return { fase: 'notif', decisao: { conclusao: r.conclusao, motivo: r.motivo, agravoSugerido: r.agravoSugerido, suspeitaEscrita: r.suspeitaEscrita },
      caminho: r.caminho, perguntasIA: r.caminho.length, modelo: MODELO, segundos: Math.round((Date.now() - t0) / 100) / 10 };
  }
  if (caso.tipo === 'atb') {
    const dec = await fl.executarFluxoATB(fatos, pa.PROTOCOLOS_ATB, perguntar);
    return { fase: 'fluxograma', decisao: { avaliacao: dec.avaliacao, recomendacao: dec.recomendacao, achados: dec.achados, sindrome: dec.sindrome, rotuloFoco: dec.rotuloFoco, protocoloId: dec.protocoloId, origem: dec.origem, possivelIRAS: dec.possivelIRAS, esquemaEsperado: dec.esquemaEsperado, dependeDe: dec.dependeDe },
      caminho: dec.caminho, perguntasIA: dec.perguntasIA, modelo: MODELO, faixa: caso.faixa, segundos: Math.round((Date.now() - t0) / 100) / 10 };
  }
  /* IRAS: o fluxograma da topografia (IPCS/ITU); as outras ficam para a ficha, no hospital */
  const fluxo = fx.FLUXOS_ANVISA[caso.ficha];
  if (!fluxo) return { fase: 'sem-fluxograma', motivo: `sem fluxograma para ${caso.ficha || '?'} — analisar pela ficha no hospital`, segundos: 0 };
  const ctx = { ...fatos, respostas: {} };
  const res = await fx.executarFluxo(fluxo, ctx, (pergunta, c, op) => op && op.opcoes ? perguntar('escolha', pergunta, op.opcoes, op) : perguntar('sim_nao', pergunta, null, op));
  return { fase: 'fluxograma', ficha: caso.ficha, rotuloFicha: fluxo.rotulo, decisao: { decisao: res.decisao, motivo: res.motivo, cultura: res.cultura, vinculo: res.vinculo, passos: res.caminho.map(c => `${c.pergunta} → ${c.resposta}${c.evidencia ? ' (' + c.evidencia + ')' : ''}`) },
    caminho: res.caminho, perguntasIA: res.perguntasIA, rodadas: res.perguntasIA ? 3 : 0, modelo: MODELO, faixa: caso.faixa, segundos: Math.round((Date.now() - t0) / 100) / 10 };
}

async function rodarUmaVez() {
  await prepararChaves();
  const lista = (await api({ acao: 'listar', tipo: 'pendentes' })).arquivos;
  if (!lista.length) { log('nenhuma pendência no Drive'); return; }
  for (const arq of lista) {
    log(`pacote ${arq.nome}`);
    let pacote;
    const envelope = JSON.parse(await api({ acao: 'baixar', id: arq.id }));
    if (envelope.arquivo) { log('  é pedaço de banco (receber-banco.js), não pacote — pulado'); continue; }
    /* a frase pode ter sido definida no app ("Definir senha do lote" → chave derivada) ou ser a
       própria chave de 44 caracteres de "Gerar / mostrar chave": tenta as duas */
    let chaveUsada = null;
    for (const c of CHAVES) { try { pacote = await lote.decifrarLote(envelope, c); chaveUsada = c; break; } catch (e) { /* próxima */ } }
    if (!chaveUsada) { log('  não decifrou com nenhuma das chaves (frase diferente da do hospital?)'); continue; }
    const respostas = [];
    for (const caso of pacote.casos || []) {
      try {
        const rel = await analisarCaso(caso);
        respostas.push(lote.respostaDoLote(caso.codigo, caso.tipo, rel));
        log(`  ${caso.tipo} ${caso.codigo} → ${rel.decisao ? (rel.decisao.avaliacao || rel.decisao.decisao || rel.decisao.conclusao) : rel.fase} · ${rel.perguntasIA || 0} pergunta(s) · ${rel.segundos} s`);
      } catch (e) { log(`  ${caso.tipo} ${caso.codigo} falhou: ${e.message}`); respostas.push(lote.respostaDoLote(caso.codigo, caso.tipo, { fase: 'erro', erro: e.message })); }
    }
    const envelope2 = await lote.cifrarLote({ v: lote.IA_LOTE_VERSAO, dia: pacote.dia, instalacao: pacote.instalacao, respostas }, chaveUsada);
    await api(null, { acao: 'enviar', tipo: 'respostas', nome: arq.nome.replace(/^ia-pendentes-/, '').replace(/\.json$/, ''), conteudo: JSON.stringify(envelope2) });
    await api(null, { acao: 'apagar', id: arq.id });
    log(`  ${respostas.length} resposta(s) devolvida(s); pacote apagado do Drive`);
  }
}

(async () => {
  if (!process.argv.includes('--vigiar')) { await rodarUmaVez(); return; }
  log(`vigiando; roda todo dia às ${HORA}`);
  for (;;) {
    const agora = new Date(); const [h, m] = HORA.split(':').map(Number);
    const alvo = new Date(agora); alvo.setHours(h, m, 0, 0); if (alvo <= agora) alvo.setDate(alvo.getDate() + 1);
    await new Promise(r => setTimeout(r, alvo - agora));
    try { await rodarUmaVez(); } catch (e) { log('erro:', e.message); }
  }
})().catch(e => { console.error(e); process.exit(1); });
