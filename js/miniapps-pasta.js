/* Miniapps gravados pelo aplicativo na pasta de publicação (pedido de 03/10/2026): a pasta
   é espelhada com o Drive da CCIH e um TABLET ANDROID dedicado abre os arquivos pelo Chrome
   — sem site, sem URL pública. Vale para higiene das mãos, decisão de ATB e a visita à UTI
   na versão sem lista; a visita COM a lista cifrada e a avaliação de antimicrobianos já
   são gravadas na mesma pasta pelas suas telas. As páginas-base vêm de js/miniapps-modelos.js
   (gerado por scripts/montar-miniapps.js dos mesmos fontes); aqui entram só os vocabulários
   desta instalação. Usável no navegador e em Node. */

const MINIAPPS_PARA_PASTA = [
  { arquivo: 'visita-uti.html', titulo: 'Visita à UTI (sem lista — para outros aparelhos)' },
  { arquivo: 'higiene-maos.html', titulo: 'Higiene das mãos' },
  /* Decisão de ATB: um por protocolo/público (03/10/2026). O app abre pelo ?app=<nome sem .html>. */
  { arquivo: 'decisao-atb.html', titulo: 'Decisão de ATB — emergência adulto', protocolo: 'emergencia-adulto' },
  { arquivo: 'decisao-atb-uti.html', titulo: 'Decisão de ATB — UTI/nosocomial (em construção)', protocolo: 'uti-nosocomial' },
  { arquivo: 'decisao-atb-gestante.html', titulo: 'Decisão de ATB — gestantes (em construção)', protocolo: 'gestante' },
  { arquivo: 'decisao-atb-pediatria.html', titulo: 'Decisão de ATB — pediatria (em construção)', protocolo: 'pediatria' }
];

/* Setores e antibióticos do hospital (config.vocabulario) no lugar das listas genéricas —
   mesma substituição que scripts/montar-miniapps.js faz a partir do config.xlsx. Lista
   vazia mantém a genérica. */
function injetarVocabularios(html, vocabulario) {
  const v = vocabulario || {};
  const paraArray = itens => itens.map(i => JSON.stringify(i)).join(', ');
  let saida = String(html);
  if (v.setores && v.setores.length) {
    saida = saida.replace(/const SETORES = \[[^\]]*\];/, () => `const SETORES = [${paraArray(v.setores)}];`);
  }
  if (v.antibioticos && v.antibioticos.length && /const ATBS = \[/.test(saida)) {
    saida = saida.replace(/const ATBS = \[[\s\S]*?\];/, () => `const ATBS = [${paraArray(v.antibioticos)}];`);
  }
  return saida;
}

/* Valores desta instalação no lugar dos placeholders (ENVIO_URL, ENVIO_SEGREDO,
   EMAIL_DESTINO) — a mesma substituição que scripts/montar-miniapps.js faz a partir do
   config-local.json. A pasta espelhada é interna à CCIH, como era o arquivo montado. */
function injetarInstalacao(html, valores) {
  let saida = String(html);
  for (const [chave, valor] of Object.entries(valores || {})) {
    if (!valor) continue;
    saida = saida.replace(new RegExp(`const ${chave} = '[^']*';`), () => `const ${chave} = '${String(valor).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}';`);
  }
  return saida;
}

/* Miniapps que levam DADO DE PACIENTE (a visita da UTI: prontuário, leito, observações) não
   recebem o envio direto ao Apps Script: a planilha do Google guardaria esses dados abertos na
   nuvem. Voltam ao arquivo baixado + e-mail (decisão de 09/12/2026; quando o servidor entrar,
   o miniapp enviará direto a ele). */
const MINIAPPS_COM_PACIENTE = ['visita-uti.html'];
function semEnvioDireto(instalacao) {
  const v = { ...(instalacao || {}) };
  delete v.ENVIO_URL; delete v.ENVIO_SEGREDO;
  return v;
}
function montarMiniappParaPasta(arquivo, vocabulario, instalacao) {
  if (MINIAPPS_COM_PACIENTE.includes(arquivo)) instalacao = semEnvioDireto(instalacao);
  if (typeof MINIAPPS_MODELOS !== 'object' || !MINIAPPS_MODELOS[arquivo]) {
    throw new Error(`modelo de ${arquivo} não carregado — rode node scripts/montar-miniapps.js`);
  }
  return injetarInstalacao(injetarVocabularios(MINIAPPS_MODELOS[arquivo], vocabulario), instalacao);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MINIAPPS_PARA_PASTA, MINIAPPS_COM_PACIENTE, semEnvioDireto, injetarVocabularios, injetarInstalacao, montarMiniappParaPasta };
}
