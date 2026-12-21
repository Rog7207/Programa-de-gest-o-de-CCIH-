/* Gera uma página de revisão do grafo de antibiótico da ITU (js/grafo-atb-itu.js): o desenho do
   caminho e, para cada nó, conduta, literatura, limitações e dado local. Sem dado de paciente.
   Uso: node scripts/grafo-atb-itu-html.js [saida.html] */
const fs = require('fs'), path = require('path');
const { GRAFO_ITU, GRAFO_ITU_ESPECIAIS, GRAFO_ITU_AMPLO, GRAFO_ITU_EXPOSICAO, GRAFO_ITU_FAIXAS, GRAFO_ITU_SITUACOES, GRAFO_ITU_VERSAO } = require(path.join(__dirname, '..', 'js', 'grafo-atb-itu.js'));
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const N = GRAFO_ITU.nos;
const cor = { 'CONSENSO': 'ok', 'DIVERGÊNCIA': 'div', 'SEM EVIDÊNCIA': 'sem', 'DADO LOCAL': 'loc' };
const selo = no => `<span class="selo ${cor[no.marca] || ''}">${esc(no.marca)}</span>${no.conferido === false ? '<span class="selo nc">fonte lida por resumo</span>' : ''}`;
const final = id => `<a class="fim ${N[id].tipo}" href="#${id}">${esc(N[id].rotulo)}</a>`;
const itens = l => l.map(([, r]) => esc(r)).join('; ');
const arvore = `
<ul class="arv">
 <li><b>1. ${esc(N.especiais.rotulo)}</b> <span class="sub">(${itens(GRAFO_ITU_ESPECIAIS)})</span>
  <ul>
   <li><i>alguma</i> → ${final('fora')}</li>
   <li><i>nenhuma</i> → <b>2. ${esc(N.extensao.rotulo)}</b>
    <ul>
     <li><i>sim (além da bexiga)</i> → <b>3. ${esc(N.gravidade.rotulo)}</b>: sem sepse · sepse · choque séptico → segue para o risco de resistência</li>
     <li><i>não (confinada à bexiga)</i> → segue para o risco de resistência</li>
    </ul></li>
  </ul></li>
 <li><b>4. Risco de resistência</b> — três perguntas, a primeira com "sim" define a faixa
  <ul>
   <li><b>${esc(N.amploPrevio.rotulo)}</b> → <i>sim</i>: faixa 3</li>
   <li><b>${esc(N.tardia.rotulo)}</b> → <i>sim</i>: faixa 2</li>
   <li><b>${esc(N.exposicao.rotulo)}</b> <span class="sub">(${itens(GRAFO_ITU_EXPOSICAO)})</span> → <i>sim</i>: faixa 1 · <i>não</i>: faixa 0</li>
  </ul></li>
 <li><b>5. Faixa 0, confinada à bexiga</b> → <b>${esc(N.sexo.rotulo)}</b>
  <ul>
   <li><i>mulher</i> → <b>${esc(N.tolerancia.rotulo)}</b>
    <ul><li><i>não</i> → ${final('mulherNitrofurantoina')}</li><li><i>sim</i> → ${final('mulherFosfomicina')}</li></ul></li>
   <li><i>homem</i> → ${final('homemBexiga')}</li>
  </ul></li>
 <li><b>6. Faixa 0, além da bexiga, sem sepse</b> → <b>${esc(N.internar.rotulo)}</b>
  <ul><li><i>não</i> → ${final('pielonefriteAmbulatorial')}</li><li><i>sim</i> → ${final('alemSemSepseF0')}</li></ul></li>
 <li><b>7. Todo o resto</b> → a casa da tabela abaixo (situação × faixa)</li>
</ul>`;
const casa = (sit, f) => {
  if (sit.id === 'bexiga' && f === 0) return `<td>${final('mulherNitrofurantoina')}<br>${final('mulherFosfomicina')}<br>${final('homemBexiga')}</td>`;
  const no = N[sit.id + 'F' + f];
  const extra = sit.id === 'alemSemSepse' && f === 0 ? `${final('pielonefriteAmbulatorial')}<br>` : '';
  return `<td>${extra}<a class="fim dec" href="#${sit.id}F${f}">a decidir</a></td>`;
};
const matriz = `<div class="rol"><table class="mat"><thead><tr><th>Situação</th><th>Meta de cobertura</th>${GRAFO_ITU_FAIXAS.map(x => `<th>Faixa ${x.faixa}<br><span class="sub">${esc(x.rotulo)}</span></th>`).join('')}</tr></thead><tbody>
${GRAFO_ITU_SITUACOES.map(sit => `<tr><th>${esc(sit.rotulo)}</th><td>${sit.meta ? '≥ ' + sit.meta + '%' : '—'}</td>${GRAFO_ITU_FAIXAS.map(x => casa(sit, x.faixa)).join('')}</tr>`).join('')}
</tbody></table></div>`;
const DROGAS = [['sulfametoxazoltrimetoprima', 'Sulfa-trimetoprima'], ['ciprofloxacino', 'Ciprofloxacino'], ['ceftriaxona', 'Ceftriaxona'],
  ['piperacilinatazobactam', 'Piperacilina-tazobactam'], ['gentamicina', 'Gentamicina'], ['amicacina', 'Amicacina'], ['meropenem', 'Meropenem']];
const classe = v => v >= 90 ? 'c90' : v >= 80 ? 'c80' : '';
const cobertura = `<div class="rol"><table class="mat num"><thead><tr><th>Faixa</th><th>Isolados</th><th><i>E. coli</i></th><th><i>Klebsiella</i></th><th><i>Pseudomonas</i></th><th>Enterococo</th>${DROGAS.map(([, r]) => `<th>${r}</th>`).join('')}</tr></thead><tbody>
${GRAFO_ITU_FAIXAS.map(x => `<tr><th>${x.faixa} — ${esc(x.rotulo)}<br><span class="sub">${esc(x.criterio)}</span></th><td>${x.isolados}</td><td>${x.agentes.ecoli}%</td><td>${x.agentes.klebsiella}%</td><td>${x.agentes.pseudomonas}%</td><td>${x.agentes.enterococo}%</td>${DROGAS.map(([d]) => `<td class="${classe(x.sens[d][0])}">${x.sens[d][0]}%<br><span class="sub">${x.sens[d][1]} testados</span></td>`).join('')}</tr>`).join('')}
</tbody></table></div>
<p class="sub">Sensível entre os testados; intermediário conta como não sensível. Destaque: <span class="c80">≥ 80%</span> (meta da sepse) e <span class="c90">≥ 90%</span> (meta do choque).
O enterococo quase não é testado para estas drogas e nenhuma delas o cobre de forma confiável: a cobertura sobre todos os agentes é menor que a da tabela, na proporção do enterococo de cada faixa.
Faixas 2 e 3 têm menos de 25 isolados cada — servem de indício, não de medida.</p>`;
const cartao = ([id, no]) => `
<section id="${id}" class="no ${no.tipo}">
 <h3>${esc(no.rotulo)} ${selo(no)}</h3>
 <p class="tipo">${no.tipo === 'pergunta' ? 'Pergunta' : no.tipo === 'conduta' ? 'Conduta' : 'Saída'}</p>
 ${no.exames ? `<p><b>Exames:</b> ${no.exames.map(esc).join(' ')}</p>` : ''}
 ${no.aDecidir ? `<p class="aviso"><b>Antibiótico a decidir.</b>${no.metaCobertura ? ' Meta de cobertura: pelo menos ' + no.metaCobertura + '%.' : ''}</p>` : ''}
 ${no.esquemas && no.esquemas.length ? `<table><tbody>${no.esquemas.map(e => `<tr><th>${esc(e.rotulo)}</th><td>${esc(e.posologia)}${e.doseAConferir ? ' <span class="selo nc">dose a conferir</span>' : ''}</td></tr>`).join('')}</tbody></table>` : ''}
 ${(no.avisos || []).map(a => `<p class="aviso">${esc(a)}</p>`).join('')}
 <dl>
  <dt>Literatura</dt><dd>${esc(no.literatura)}</dd>
  ${no.limitacoes ? `<dt>Limitações</dt><dd>${esc(no.limitacoes)}</dd>` : ''}
  ${no.dadoLocal ? `<dt>Dado local</dt><dd>${esc(no.dadoLocal)}</dd>` : ''}
  ${no.decisaoCCIH ? `<dt>Decisão da CCIH</dt><dd>${esc(no.decisaoCCIH)}</dd>` : ''}
 </dl>
</section>`;
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Grafo de antibiótico — ITU do adulto (rascunho)</title><style>
:root{--fg:#1d2733;--mut:#5b6b7b;--bg:#f6f8fa;--card:#fff;--lin:#d5dde5;--ok:#1f7a4d;--div:#b3590a;--sem:#8a2b2b;--loc:#1c5fa8}
@media (prefers-color-scheme:dark){:root{--fg:#e6edf3;--mut:#9fb0c0;--bg:#12181f;--card:#1a222c;--lin:#33404d;--ok:#5fd09a;--div:#f0a35a;--sem:#f08a8a;--loc:#7db7f5}}
body{font:15px/1.5 system-ui,sans-serif;color:var(--fg);background:var(--bg);margin:0;padding:20px 16px;max-width:900px;margin-inline:auto}
h1{font-size:1.4rem;margin:0 0 4px}h2{font-size:1.1rem;margin:28px 0 8px}h3{font-size:1rem;margin:0 0 2px}
.sub,.tipo{color:var(--mut);margin:0 0 8px;font-size:.88rem}
.arv,.arv ul{list-style:none;margin:0;padding-left:18px;border-left:2px solid var(--lin)}.arv{padding-left:10px}.arv li{margin:6px 0}
.arv i{color:var(--mut)}a.fim{display:inline-block;padding:1px 8px;border-radius:10px;border:1px solid var(--lin);background:var(--card);color:var(--fg);text-decoration:none}
a.fim.fora{color:var(--mut);border-style:dashed}a.fim.dec{color:var(--div);border-style:dashed}
.rol{overflow-x:auto}.mat th,.mat td{width:auto;font-size:.88rem}.mat thead th{border-top:0}.num td{text-align:right;white-space:nowrap}.c80{font-weight:600;color:var(--loc)}.c90{font-weight:700;color:var(--ok)}
.no{background:var(--card);border:1px solid var(--lin);border-radius:8px;padding:12px 14px;margin:10px 0}
.selo{font-size:.7rem;font-weight:600;padding:1px 7px;border-radius:9px;border:1px solid currentColor;margin-left:6px;white-space:nowrap}
.ok{color:var(--ok)}.div{color:var(--div)}.sem{color:var(--sem)}.loc{color:var(--loc)}.nc{color:var(--mut)}
table{border-collapse:collapse;width:100%;margin:6px 0}th,td{text-align:left;padding:4px 8px;border-top:1px solid var(--lin);vertical-align:top}th{font-weight:600;width:38%}
dl{margin:8px 0 0}dt{font-weight:600;font-size:.85rem;color:var(--mut);margin-top:6px}dd{margin:0}
.aviso{border-left:3px solid var(--div);padding-left:8px;margin:6px 0}
</style></head><body>
<h1>Grafo de antibiótico — ITU do adulto</h1>
<p class="sub">Rascunho ${esc(GRAFO_ITU_VERSAO)} · condutas decididas só no trecho sem fatores de risco; nos ramos de risco o desenho está pronto e o antibiótico está a decidir · não está em uso — vale o protocolo atual</p>
<h2>Caminho</h2>${arvore}
<h2>Situação × faixa de risco</h2>${matriz}
<h2>Cobertura local por faixa</h2>${cobertura}
<h2>Nós</h2>
<p class="sub">Marcas: <span class="selo ok">CONSENSO</span> diretrizes concordam · <span class="selo div">DIVERGÊNCIA</span> diretrizes discordam ·
<span class="selo sem">SEM EVIDÊNCIA</span> opinião · <span class="selo loc">DADO LOCAL</span> depende da nossa microbiologia.
Dado local: uroculturas de jun–dez/2026, sem os 60 pacientes do teste.</p>
${Object.entries(N).map(cartao).join('')}
</body></html>`;
const saida = process.argv[2] || path.join(__dirname, '..', 'reports', 'grafo-atb-itu.html');
fs.mkdirSync(path.dirname(saida), { recursive: true });
fs.writeFileSync(saida, html);
console.log('gravado:', saida, html.length, 'bytes');
