/* Recebe o banco cifrado mandado pelo app do hospital ("📦 Enviar banco para o consultório"):
   baixa os pedaços (tipo "banco") da caixa de correio, decifra, remonta os arquivos em
   dados/recebido-<lote>/ (Excel dos esquemas, arquivo/, ia/) e apaga os pedaços do Drive.
   Depois: .venv/bin/python importar.py --pasta dados/recebido-<lote>  (monta o SQLite) e copiar
   ia/*.json para dados/pasta/ia/.  Uso: node servidor/receber-banco.js  (mesmo ia-lote.env) */
const fs = require('fs'), path = require('path');
const envArq = path.join(__dirname, 'dados', 'ia-lote.env');
if (fs.existsSync(envArq)) for (const l of fs.readFileSync(envArq, 'utf-8').split('\n')) { const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; }
const URL = process.env.IA_LOTE_URL, SEGREDO = process.env.IA_LOTE_SEGREDO;
const lote = require(path.join(__dirname, '..', 'js', 'ia-lote.js'));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function api(params, corpo) {
  const r = corpo ? await fetch(URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ segredo: SEGREDO, ...corpo }) })
    : await fetch(URL + '?' + new URLSearchParams({ segredo: SEGREDO, ...params }), { redirect: 'follow' });
  const t = await r.text(); if (params && params.acao === 'baixar') return t;
  const j = JSON.parse(t); if (!j.ok) throw new Error(j.erro); return j;
}
(async () => {
  const chaves = []; if (process.env.IA_LOTE_CHAVE) chaves.push(process.env.IA_LOTE_CHAVE);
  if (process.env.IA_LOTE_SENHA) { chaves.push(await lote.chaveDeSenha(process.env.IA_LOTE_SENHA)); if (/^[A-Za-z0-9+/]{43}=$/.test(process.env.IA_LOTE_SENHA.trim())) chaves.push(process.env.IA_LOTE_SENHA.trim()); }
  const lista = (await api({ acao: 'listar', tipo: 'banco' })).arquivos;
  if (!lista.length) { log('nenhum pedaço de banco no Drive'); return; }
  log(`${lista.length} pedaço(s)`);
  const partes = new Map();   /* lote|arquivo → { partes: Map(n → bytes), total } */
  for (const arq of lista) {
    const env = JSON.parse(await api({ acao: 'baixar', id: arq.id }));
    if (!env.arquivo) continue;   /* pacote de pendências (ia-lote.js), não pedaço de banco */
    let bytes = null; for (const c of chaves) { try { bytes = await lote.decifrarBytes(env, c); break; } catch (e) { /* próxima */ } }
    if (!bytes) { log('  não decifrou', arq.nome); continue; }
    const k = env.lote + '|' + env.arquivo; if (!partes.has(k)) partes.set(k, { lote: env.lote, arquivo: env.arquivo, total: env.partes, pedacos: new Map(), ids: [] });
    const e = partes.get(k); e.pedacos.set(env.parte, bytes); e.ids.push(arq.id);
    log(`  ${env.arquivo} ${env.parte}/${env.partes}`);
  }
  for (const e of partes.values()) {
    if (e.pedacos.size !== e.total) { log(`  ${e.arquivo}: faltam pedaços (${e.pedacos.size}/${e.total}) — mantido no Drive`); continue; }
    const destino = path.join(__dirname, 'dados', 'recebido-' + e.lote, e.arquivo);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    const partesOrd = [...e.pedacos.entries()].sort((a, b) => a[0] - b[0]).map(x => x[1]);
    fs.writeFileSync(destino, Buffer.concat(partesOrd.map(b => Buffer.from(b))));
    for (const id of e.ids) await api(null, { acao: 'apagar', id });
    log(`  gravado ${destino} (${Math.round(fs.statSync(destino).size / 1048576)} MB); pedaços apagados do Drive`);
  }
})().catch(e => { console.error(e.message); process.exit(1); });
