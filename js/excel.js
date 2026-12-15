/* Camada de dados: pasta via File System Access API, leitura/gravação de planilhas,
   travas por arquivo e arquivamento de originais. Somente navegador (Chrome/Edge). */

const TRAVA_EXPIRA_MIN = 30;

/* Teto seguro de células por arquivo Excel. O escritor do SheetJS aloca o arquivo inteiro de
   uma vez; medido nesta lib, ~2,5 M células ainda grava e ~3,6 M estoura com "Invalid array
   length" (out-of-memory). Paramos antes, com margem, e com um erro que diz qual aba cresceu. */
const LIMITE_CELULAS_ARQUIVO = 2200000;

const bancoLocal = {
  async abrir() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('ccih-app', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('chaves');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },
  async gravar(chave, valor) {
    const db = await this.abrir();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('chaves', 'readwrite');
      tx.objectStore('chaves').put(valor, chave);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
  async ler(chave) {
    const db = await this.abrir();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('chaves', 'readonly');
      const req = tx.objectStore('chaves').get(chave);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
};

const pasta = {
  handle: null,

  suportada() { return typeof window !== 'undefined' && 'showDirectoryPicker' in window; },

  /* A pasta memorizada é POR CÓPIA do aplicativo (caminho do index.html): o navegador
     compartilha o armazenamento entre TODOS os arquivos locais, então uma segunda cópia
     na mesma máquina (ex.: pendrive de teste com outro hospital) reconectava sozinha no
     banco oficial. As "recentes" continuam compartilhadas de propósito — mostram o nome
     de cada pasta antes de conectar. */
  chaveDaPasta() {
    return 'pastaDados:' + (typeof location !== 'undefined' ? location.pathname : '');
  },

  async escolher() {
    this.handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await this.memorizar(this.handle);
    return this.handle;
  },

  /* Guarda a pasta escolhida e mantém uma lista das últimas usadas, para reconectar
     com um toque e — principalmente — para o usuário ver o NOME da pasta antes de entrar.
     Já aconteceu de conectar sem querer numa pasta de teste vazia e parecer que o banco
     tinha sumido. */
  async memorizar(handle) {
    await bancoLocal.gravar(this.chaveDaPasta(), handle);
    const recentes = (await bancoLocal.ler('pastasRecentes')) || [];
    const semDuplicata = [];
    for (const h of recentes) {
      if (!(await h.isSameEntry(handle))) semDuplicata.push(h);
    }
    await bancoLocal.gravar('pastasRecentes', [handle].concat(semDuplicata).slice(0, 4));
  },

  async recentes() {
    return (await bancoLocal.ler('pastasRecentes')) || [];
  },

  async restaurar() {
    const salvo = await bancoLocal.ler(this.chaveDaPasta());
    if (!salvo) return null;
    const permissao = await salvo.queryPermission({ mode: 'readwrite' });
    if (permissao === 'granted') { this.handle = salvo; return salvo; }
    return { precisaPermissao: salvo };
  },

  /* Pasta sem nenhum arquivo do banco = banco novo. Vale confirmar antes de criar tudo:
     é o sintoma de ter escolhido a pasta errada no seletor. */
  async ehPastaNova() {
    /* Listar primeiro: pasta que não se deixa listar (rede caiu, pasta movida) NÃO é pasta nova. */
    const nomes = await this.nomesDosArquivos();
    return !Object.keys(ESQUEMAS).some(nome => nomes.has(ESQUEMAS[nome].arquivo.toLowerCase()));
  },

  /* Nomes (em minúsculas) do que há na pasta de dados. Falha de leitura vira erro com a ação
     certa — nunca "pasta vazia" (15/12/2026: num computador da rede a pasta ficou inalcançável e
     o aplicativo ofereceu criar um banco novo por cima). */
  async nomesDosArquivos() {
    const nomes = new Set();
    try {
      for await (const [nome] of this.handle.entries()) nomes.add(String(nome).toLowerCase());
    } catch (e) { throw erroDePastaInacessivel(this.handle, e); }
    return nomes;
  },

  /* Quantas linhas há nos arquivos principais — mostrado ao conectar para que uma pasta
     errada salte aos olhos antes de qualquer importação. */
  async resumo() {
    const partes = [];
    for (const [nomeEsquema, aba] of [['pacientes', 'pacientes'], ['culturas', 'culturas'], ['cirurgias', 'cirurgias']]) {
      try {
        const banco = await lerBanco(nomeEsquema);
        partes.push(`${(banco[aba] || []).length.toLocaleString('pt-BR')} ${aba}`);
      } catch (e) { /* arquivo ainda não existe */ }
    }
    return partes.join(' · ');
  },

  async reautorizar(handleSalvo) {
    const permissao = await handleSalvo.requestPermission({ mode: 'readwrite' });
    if (permissao === 'granted') { this.handle = handleSalvo; return true; }
    return false;
  },

  /* Leitura resistente a gravação concorrente (17/11/2026): numa unidade de rede com várias
     pessoas, outra sessão pode gravar o arquivo entre o getFile() e o fim da leitura, e o
     Chrome recusa com "state had changed since it was read from disk" (InvalidStateError /
     NotReadableError). Basta pegar o arquivo de novo e reler. */
  async lerArquivo(nome) {
    return _comReleitura(async () => {
      const fh = await this.handle.getFileHandle(nome);
      const arquivo = await fh.getFile();
      return new Uint8Array(await arquivo.arrayBuffer());
    });
  },

  /* "Não existe" é só a resposta NotFoundError. Qualquer outra falha (rede, permissão, arquivo
     preso) é erro: tratá-la como ausência fazia o aplicativo CRIAR um arquivo vazio no lugar. */
  async existe(nome) {
    try { await this.handle.getFileHandle(nome); return true; }
    catch (e) {
      if (e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')) return false;
      throw erroDePastaInacessivel(this.handle, e);
    }
  },

  /* createWritable grava em arquivo de trabalho (<nome>.crswap) e só substitui o original no
     close() — gravação atômica. Quando o disco ou a cota da pasta (unidade de rede) não cabe
     a cópia de trabalho, o Chrome lança QuotaExceededError com uma mensagem em inglês que não
     diz o que fazer; traduzimos para a ação certa (11/11/2026). */
  async gravarArquivo(nome, dados) {
    const fh = await this.handle.getFileHandle(nome, { create: true });
    let escrita;
    try {
      escrita = await fh.createWritable();
      await escrita.write(dados);
      await escrita.close();
    } catch (e) {
      if (escrita) { try { await escrita.abort(); } catch (e2) { /* já fechado */ } }
      if (e && (e.name === 'QuotaExceededError' || /storage quota/i.test(String(e.message || '')))) {
        const mb = Math.round((dados.byteLength || dados.length || 0) / 1048576);
        throw new Error(`Sem espaço para gravar ${nome} (${mb} MB): o disco ou a cota da pasta de dados está cheio. `
          + 'Libere espaço na unidade onde fica a pasta de dados — apague os arquivos "*.crswap" antigos da pasta, '
          + 'mova as cópias velhas de backups/ para outro lugar e confira o espaço livre da unidade — e salve de novo. '
          + 'Nada foi gravado; o arquivo original continua íntegro.');
      }
      throw e;
    }
  },

  /* Arquivos de trabalho "<nome>.crswap" deixados por gravações interrompidas (queda do
     navegador, disco cheio): cada um tem o tamanho do banco inteiro e vai acumulando até
     encher a pasta. Uma gravação leva segundos; swap com mais de uma hora é lixo, mesmo
     com outra sessão aberta. Devolve os nomes removidos. */
  async limparSwapsAntigos(minutos) {
    const limite = Date.now() - (minutos || 60) * 60000;
    const removidos = [];
    if (!this.handle || typeof this.handle.values !== 'function') return removidos;
    try {
      for await (const entrada of this.handle.values()) {
        if (entrada.kind !== 'file' || !/\.crswap$/i.test(entrada.name)) continue;
        try {
          const arquivo = await entrada.getFile();
          if (arquivo.lastModified < limite) { await this.handle.removeEntry(entrada.name); removidos.push(entrada.name); }
        } catch (e) { /* em uso por outra sessão ou já removido */ }
      }
    } catch (e) { /* listagem indisponível */ }
    return removidos;
  },

  async apagarArquivo(nome) {
    try { await this.handle.removeEntry(nome); } catch (e) { /* já não existe */ }
  },

  async subpasta(caminho) {
    let atual = this.handle;
    for (const parte of caminho.split('/')) {
      atual = await atual.getDirectoryHandle(parte, { create: true });
    }
    return atual;
  },

  /* Subpasta só se já existir (null se não) — ler o arquivo morto não cria pasta nenhuma. */
  async subpastaExistente(caminho) {
    try {
      let atual = this.handle;
      for (const parte of caminho.split('/')) atual = await atual.getDirectoryHandle(parte);
      return atual;
    } catch (e) { return null; }
  }
};

/* Pasta de publicação da página de avaliação (ex.: pasta local sincronizada com o Google Drive). */
const publicacao = {
  handle: null,
  /* Mesma regra da pasta de dados: memorizada por cópia do aplicativo. */
  chave() { return 'pastaPublicacao:' + (typeof location !== 'undefined' ? location.pathname : ''); },
  async restaurar() {
    const salvo = await bancoLocal.ler(this.chave());
    if (!salvo) return null;
    if (await salvo.queryPermission({ mode: 'readwrite' }) === 'granted') { this.handle = salvo; return this.handle; }
    if (await salvo.requestPermission({ mode: 'readwrite' }) === 'granted') { this.handle = salvo; return this.handle; }
    return null;
  },
  async escolher() {
    this.handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await bancoLocal.gravar(this.chave(), this.handle);
    return this.handle;
  },
  async gravar(nome, texto) {
    const fh = await this.handle.getFileHandle(nome, { create: true });
    const escrita = await fh.createWritable();
    await escrita.write(texto);
    await escrita.close();
  }
};

function planilhaParaObjetos(workbook, nomeAba) {
  const aba = workbook.Sheets[nomeAba];
  if (!aba) return [];
  return XLSX.utils.sheet_to_json(aba, { raw: false, defval: '' });
}

/* Cache de leitura por assinatura do arquivo (data de modificação + tamanho).
   Parsear o culturas.xlsx leva ~3 segundos; a cópia devolvida aqui leva ~0,1. Cada tela
   recebe uma CÓPIA para poder alterar à vontade — a cache nunca é entregue por referência.
   Se outro computador gravar o arquivo pela rede, a assinatura muda e a leitura volta ao
   disco sozinha. */
const _cacheBancos = new Map();

async function _assinaturaDe(nomeArquivo) {
  return _comReleitura(async () => {
    const fh = await pasta.handle.getFileHandle(nomeArquivo);
    const arquivo = await fh.getFile();
    return arquivo.lastModified + '-' + arquivo.size;
  });
}

/* Arquivo mudou no disco durante a leitura → tenta de novo (até 4 vezes, com pausa curta). */
function _arquivoMudouNoDisco(e) {
  return !!e && (e.name === 'InvalidStateError' || e.name === 'NotReadableError'
    || /state had changed|could not be read/i.test(String(e.message || '')));
}
async function _comReleitura(fn, tentativas) {
  const max = tentativas || 4;
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= max || !_arquivoMudouNoDisco(e)) throw e;
      await new Promise(r => setTimeout(r, 400 * i));
    }
  }
}

/* `opcoes.comArquivo`: junta as linhas do arquivo morto (arquivo/<banco>-*.xlsx), marcadas
   com `_arquivo` — só para telas de CONSULTA (ficha, perfil e relatório microbiológico, busca).
   gravarBanco descarta essas linhas: o arquivo morto nunca volta para o banco ativo. */
async function lerBanco(nomeEsquema, opcoes) {
  const resultado = await _lerBancoAtivo(nomeEsquema);
  if (opcoes && opcoes.comArquivo && ESQUEMAS[nomeEsquema].arquivoMorto) {
    for (const lote of await lerArquivoMorto(nomeEsquema)) {
      for (const [aba, linhas] of Object.entries(lote.abas)) {
        if (!resultado[aba]) continue;
        for (const l of linhas) resultado[aba].push(Object.assign(l, { _arquivo: lote.nome }));
      }
    }
  }
  return resultado;
}

/* Lotes do arquivo morto de um banco: [{ nome, abas }], do mais antigo ao mais novo.
   Cada arquivo fica na cache por assinatura, como os do banco ativo. */
const PASTA_ARQUIVO_MORTO = 'arquivo';
function _nomeBaseArquivo(nomeEsquema) { return ESQUEMAS[nomeEsquema].arquivo.replace(/\.xlsx$/i, ''); }
async function lerArquivoMorto(nomeEsquema) {
  const dir = await pasta.subpastaExistente(PASTA_ARQUIVO_MORTO);
  if (!dir) return [];
  const base = _nomeBaseArquivo(nomeEsquema);
  const nomes = [];
  for await (const [nome, h] of dir.entries()) {
    if (h.kind === 'file' && nome.startsWith(base + '-') && /\.xlsx$/i.test(nome)) nomes.push(nome);
  }
  const lotes = [];
  for (const nome of nomes.sort()) {
    const fh = await dir.getFileHandle(nome);
    const arquivo = await fh.getFile();
    const assinatura = arquivo.lastModified + '-' + arquivo.size;
    const chave = PASTA_ARQUIVO_MORTO + '/' + nome;
    let guardado = _cacheBancos.get(chave);
    if (!guardado || guardado.assinatura !== assinatura) {
      const wb = XLSX.read(new Uint8Array(await arquivo.arrayBuffer()), { type: 'array' });
      const abas = {};
      for (const aba of Object.keys(ESQUEMAS[nomeEsquema].abas)) abas[aba] = planilhaParaObjetos(wb, aba);
      guardado = { assinatura, dados: abas };
      _cacheBancos.set(chave, guardado);
    }
    lotes.push({ nome: nome.replace(/\.xlsx$/i, ''), abas: structuredClone(guardado.dados) });
  }
  return lotes;
}

/* Grava (ou completa) um lote do arquivo morto: arquivo/<banco>-<lote>.xlsx. Se o lote já
   existe, as linhas novas se juntam às que estavam, sem repetir (pela 1ª coluna da aba). */
async function gravarArquivoMorto(nomeEsquema, lote, abas) {
  const esquema = ESQUEMAS[nomeEsquema];
  const dir = await pasta.subpasta(PASTA_ARQUIVO_MORTO);
  const nome = `${_nomeBaseArquivo(nomeEsquema)}-${lote}.xlsx`;
  let existente = {};
  try {
    const fh = await dir.getFileHandle(nome);
    const wb = XLSX.read(new Uint8Array(await (await fh.getFile()).arrayBuffer()), { type: 'array' });
    for (const aba of Object.keys(esquema.abas)) existente[aba] = planilhaParaObjetos(wb, aba);
  } catch (e) { existente = {}; }
  const wb = XLSX.utils.book_new();
  let total = 0;
  for (const { nomeAba, colunas, objetos } of _prepararAbas(esquema, Object.fromEntries(Object.keys(esquema.abas).map(aba => {
    const chave = esquema.abas[aba][0];
    const vistos = new Set((existente[aba] || []).map(l => String(l[chave])));
    return [aba, (existente[aba] || []).concat((abas[aba] || []).filter(l => !vistos.has(String(l[chave]))))];
  })), true)) {
    total += objetos.length;
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(objetos.map(o => _linhaLimpa(o, colunas)), { header: colunas }), nomeAba);
  }
  const fh = await dir.getFileHandle(nome, { create: true });
  const w = await fh.createWritable();
  await w.write(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  await w.close();
  _cacheBancos.delete(PASTA_ARQUIVO_MORTO + '/' + nome);
  return { nome, linhas: total };
}

async function _lerBancoAtivo(nomeEsquema) {
  const esquema = ESQUEMAS[nomeEsquema];
  let assinatura = null;
  try { assinatura = await _assinaturaDe(esquema.arquivo); } catch (e) { /* arquivo ainda não existe */ }
  const guardado = _cacheBancos.get(nomeEsquema);
  if (guardado && assinatura && guardado.assinatura === assinatura) {
    return structuredClone(guardado.dados);
  }
  const dados = await pasta.lerArquivo(esquema.arquivo);
  const wb = XLSX.read(dados, { type: 'array' });
  const resultado = {};
  for (const nomeAba of Object.keys(esquema.abas)) resultado[nomeAba] = planilhaParaObjetos(wb, nomeAba);
  /* Abas que alguém criou pelo Excel e o esquema não conhece: guardadas cruas para a
     próxima gravação recolocá-las no arquivo em vez de apagá-las. */
  const abasExtras = {};
  for (const nomeAba of wb.SheetNames) {
    if (!esquema.abas[nomeAba]) {
      abasExtras[nomeAba] = XLSX.utils.sheet_to_json(wb.Sheets[nomeAba], { header: 1, raw: false, defval: '' });
    }
  }
  _cacheBancos.set(nomeEsquema, { assinatura, dados: resultado, abasExtras });
  return structuredClone(resultado);
}

/* Grava o arquivo de um esquema. `abas` = { nomeAba: [objetos] }.
   Colunas do esquema na ordem do esquema; colunas que alguém acrescentou pelo Excel são
   preservadas depois delas, e abas desconhecidas voltam intactas — gravar um lote novo
   não pode apagar anotações feitas à mão. */
/* Para cada aba do esquema: as colunas (esquema + extras que alguém criou pelo Excel) e as
   linhas — sem as do arquivo morto (`_arquivo`), que nunca voltam ao banco ativo. */
function _prepararAbas(esquema, abas, manterArquivo) {
  const preparadas = [];
  for (const nomeAba of Object.keys(esquema.abas)) {
    const doEsquema = esquema.abas[nomeAba];
    const objetos = manterArquivo ? (abas[nomeAba] || []) : (abas[nomeAba] || []).filter(o => !o._arquivo);
    const extras = [];
    const conhecidas = new Set(doEsquema);
    for (const o of objetos) {
      for (const chave of Object.keys(o)) {
        if (!conhecidas.has(chave) && !chave.startsWith('_')) { conhecidas.add(chave); extras.push(chave); }
      }
    }
    preparadas.push({ nomeAba, colunas: doEsquema.concat(extras), objetos });
  }
  return preparadas;
}
function _linhaLimpa(o, colunas) {
  const limpo = {};
  colunas.forEach(c => { limpo[c] = o[c] == null ? '' : String(o[c]); });
  return limpo;
}
/* Impressão digital (64 bits) do que iria para o arquivo: colunas + valores como texto, na
   mesma forma da gravação. Igual à do que está no disco = nada mudou, não regrava. */
function _hashAbas(preparadas) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  const mix = s => {
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
  };
  for (const { nomeAba, colunas, objetos } of preparadas) {
    mix('\u0001' + nomeAba + '\u0002' + colunas.join('\u0003') + '\u0002' + objetos.length);
    for (const o of objetos) {
      mix('\u0004');
      for (const c of colunas) { const v = o[c]; mix(v == null ? '' : String(v)); mix('\u0003'); }
    }
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
const _mesmaForma = (a, b) => a.length === b.length && a.every((p, i) => p.objetos.length === b[i].objetos.length
  && p.colunas.length === b[i].colunas.length);

async function gravarBanco(nomeEsquema, abas) {
  const esquema = ESQUEMAS[nomeEsquema];
  const wb = XLSX.utils.book_new();
  /* Primeiro só medimos (sem clonar): para cada aba, as colunas e o nº de células. */
  const preparadas = _prepararAbas(esquema, abas);
  const totalCelulas = preparadas.reduce((s, p) => s + p.objetos.length * p.colunas.length, 0);
  /* Nada mudou desde a leitura (e ninguém gravou o arquivo depois): não regrava. Reescrever
     pacientes.xlsx inteiro para nada segurava a trava por dezenas de segundos na rede
     (27/11/2026). */
  const guardado = _cacheBancos.get(nomeEsquema);
  if (guardado && guardado.assinatura) {
    const doDisco = guardado.preparadas || (guardado.preparadas = _prepararAbas(esquema, guardado.dados));
    if (_mesmaForma(preparadas, doDisco)) {
      let assinaturaAtual = null;
      try { assinaturaAtual = await _assinaturaDe(esquema.arquivo); } catch (e) { /* não existe */ }
      if (assinaturaAtual === guardado.assinatura) {
        if (!guardado.hash) guardado.hash = _hashAbas(doDisco);
        if (_hashAbas(preparadas) === guardado.hash) return { gravado: false };
      }
    }
  }
  /* Guarda contra OOM: o escritor do SheetJS serializa o arquivo inteiro de uma vez e, perto
     do teto, estoura com "Invalid array length" (um out-of-memory do navegador), travando a
     importação sem dizer o porquê. Medimos ANTES de clonar/serializar; se passar do teto seguro,
     paramos com um erro que diz QUAL aba está grande — alto volume é caso para o servidor/banco,
     não para o Excel. */
  if (totalCelulas > LIMITE_CELULAS_ARQUIVO) {
    const maior = preparadas.slice().sort((a, b) => b.objetos.length * b.colunas.length - a.objetos.length * a.colunas.length)[0];
    throw new Error(`Arquivo grande demais para o Excel (${esquema.arquivo}): `
      + `${totalCelulas.toLocaleString('pt-BR')} células, acima do limite seguro de `
      + `${LIMITE_CELULAS_ARQUIVO.toLocaleString('pt-BR')}. Maior aba: "${maior.nomeAba}" com `
      + `${maior.objetos.length.toLocaleString('pt-BR')} linhas. Importe por período menor — `
      + `volume alto a longo prazo é caso para o servidor/banco, não para o Excel.`);
  }
  for (const { nomeAba, colunas, objetos } of preparadas) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(objetos.map(o => _linhaLimpa(o, colunas)), { header: colunas }), nomeAba);
  }
  const extrasGuardadas = (_cacheBancos.get(nomeEsquema) || {}).abasExtras || {};
  for (const [nomeAba, linhas] of Object.entries(extrasGuardadas)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), nomeAba);
  }
  const saida = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  await pasta.gravarArquivo(esquema.arquivo, saida);
  /* A cache passa a refletir o que acabou de ser gravado, sem reler o arquivo. */
  let assinatura = null;
  try { assinatura = await _assinaturaDe(esquema.arquivo); } catch (e) { /* improvável */ }
  const dados = {};
  for (const p of preparadas) dados[p.nomeAba] = p.objetos;
  _cacheBancos.set(nomeEsquema, { assinatura, dados: structuredClone(dados), abasExtras: extrasGuardadas });
  return { gravado: true };
}

/* ---- Backup + desfazer de uma operação (usado pela unificação de vocabulário) ----
   Copia os arquivos afetados para backups/<rotulo>/ ANTES de reescrevê-los, junto de um
   manifesto que descreve a operação. Serve de rede de segurança e de base para o desfazer:
   restaurar é só copiar de volta. Guarda só a ÚLTIMA operação por rótulo (sobrescreve). */
async function salvarBackup(nomesEsquemas, rotulo, manifesto) {
  const dir = await pasta.subpasta('backups/' + rotulo);
  const arquivos = [];
  for (const nome of nomesEsquemas) {
    const arq = ESQUEMAS[nome].arquivo;
    let bytes;
    try { bytes = await pasta.lerArquivo(arq); } catch (e) { continue; }   /* ainda não existe */
    const fh = await dir.getFileHandle(arq, { create: true });
    const escrita = await fh.createWritable();
    await escrita.write(bytes);
    await escrita.close();
    arquivos.push(arq);
  }
  const fhM = await dir.getFileHandle('_manifesto.json', { create: true });
  const escrita = await fhM.createWritable();
  await escrita.write(JSON.stringify({ ...manifesto, arquivos }));
  await escrita.close();
  return arquivos;
}

async function lerManifestoBackup(rotulo) {
  try {
    const dir = await pasta.subpasta('backups/' + rotulo);
    const fh = await dir.getFileHandle('_manifesto.json');
    return JSON.parse(await (await fh.getFile()).text());
  } catch (e) { return null; }
}

/* Restaura os arquivos do backup por cima dos atuais e apaga o manifesto (o desfazer é de um
   nível só — não se desfaz duas vezes). Quem chama deve recarregar o que tiver em memória
   (ex.: config.carregar()). */
async function restaurarBackup(rotulo) {
  const man = await lerManifestoBackup(rotulo);
  if (!man) throw new Error('Não há operação para desfazer.');
  const dir = await pasta.subpasta('backups/' + rotulo);
  for (const arq of man.arquivos || []) {
    const fh = await dir.getFileHandle(arq);
    const bytes = new Uint8Array(await (await fh.getFile()).arrayBuffer());
    await pasta.gravarArquivo(arq, bytes);
  }
  _cacheBancos.clear();
  try { await dir.removeEntry('_manifesto.json'); } catch (e) { /* já foi */ }
  return man;
}

function abasIniciais(nomeEsquema) {
  const abas = {};
  if (nomeEsquema === 'config') {
    Object.keys(VOCABULARIO_INICIAL).forEach(v => {
      abas[v] = VOCABULARIO_INICIAL[v].map(item => typeof item === 'string' ? { Nome: item } : item);
    });
    abas.meta = [{ Chave: 'versao_vocabulario', Valor: String(VOCAB_VERSAO) }];
  }
  return abas;
}

/* Confere a pasta inteira ANTES de criar ou migrar qualquer arquivo: sem isto, uma pasta
   escolhida por engano ganhava um banco novo em folha antes de o erro aparecer. Lê só os
   nomes das abas (bookSheets), então é barato mesmo no culturas.xlsx grande. */
/* ---- Estrutura já conferida (27/11/2026) ----
   Ao conectar, cada arquivo era lido TRÊS vezes só para conferir abas e colunas (~900 MB pela
   rede, 5–6 s de processamento) — e cada aba nova aberta pelo menu reconecta. Agora a
   conferência fica lembrada no navegador pela assinatura do arquivo (data + tamanho) e pela
   versão do esquema: arquivo que não mudou desde a última conferência não é relido. */
function _versaoEstrutura(nomeEsquema) {
  const base = JSON.stringify(ESQUEMAS[nomeEsquema].abas) + (nomeEsquema === 'config' && typeof VOCAB_VERSAO !== 'undefined' ? '|' + VOCAB_VERSAO : '');
  let h = 0;
  for (let i = 0; i < base.length; i++) h = Math.imul(h ^ base.charCodeAt(i), 2654435761);
  return (h >>> 0).toString(16);
}
function _chaveEstrutura(nomeEsquema) {
  return 'estrutura:' + ((pasta.handle && pasta.handle.name) || '') + ':' + ESQUEMAS[nomeEsquema].arquivo;
}
async function _estruturaJaConferida(nomeEsquema) {
  try {
    const memo = await bancoLocal.ler(_chaveEstrutura(nomeEsquema));
    if (!memo || memo.versao !== _versaoEstrutura(nomeEsquema)) return false;
    return memo.assinatura === await _assinaturaDe(ESQUEMAS[nomeEsquema].arquivo);
  } catch (e) { return false; }
}
async function _lembrarEstrutura(nomeEsquema) {
  try {
    await bancoLocal.gravar(_chaveEstrutura(nomeEsquema),
      { versao: _versaoEstrutura(nomeEsquema), assinatura: await _assinaturaDe(ESQUEMAS[nomeEsquema].arquivo) });
  } catch (e) { /* sem IndexedDB: só não lembra */ }
}

function erroDePastaInacessivel(handle, causa) {
  const nome = (handle && handle.name) || 'de dados';
  const e = new Error(`Não foi possível ler a pasta "${nome}" agora (${(causa && causa.name) || 'erro'}).`
    + ' A pasta pode ter sido movida ou renomeada, a rede pode ter caído, ou este computador perdeu o acesso a ela.'
    + ' Nada foi criado nem alterado. Confira se a pasta abre no Explorador de Arquivos e use "Escolher outra pasta" para apontar de novo.');
  e.causa = causa;
  return e;
}

async function conferirBancoDaPasta() {
  for (const nomeEsquema of Object.keys(ESQUEMAS)) {
    const esquema = ESQUEMAS[nomeEsquema];
    if (!await pasta.existe(esquema.arquivo)) continue;
    if (await _estruturaJaConferida(nomeEsquema)) continue;
    const wb = XLSX.read(await pasta.lerArquivo(esquema.arquivo), { type: 'array', bookSheets: true });
    if (!Object.keys(esquema.abas).some(aba => wb.SheetNames.includes(aba))) {
      throw new Error(`"${esquema.arquivo}" existe nesta pasta, mas não é um arquivo do banco da CCIH`
        + ` (abas encontradas: ${wb.SheetNames.join(', ') || 'nenhuma'}).`
        + ' Provavelmente a pasta escolhida não é a pasta de dados. Nada foi criado nem alterado.');
    }
  }
}

async function garantirEstrutura() {
  await conferirBancoDaPasta();
  for (const nomeEsquema of Object.keys(ESQUEMAS)) {
    const esquema = ESQUEMAS[nomeEsquema];
    if (await pasta.existe(esquema.arquivo)) {
      if (!await _estruturaJaConferida(nomeEsquema)) await migrarSeNecessario(nomeEsquema);
    } else {
      /* segunda conferência, pela listagem da pasta, antes de criar um arquivo vazio */
      if ((await pasta.nomesDosArquivos()).has(esquema.arquivo.toLowerCase())) {
        throw new Error(`"${esquema.arquivo}" está na pasta de dados, mas não pôde ser aberto agora.`
          + ' Nada foi criado nem alterado. Feche o arquivo se estiver aberto no Excel e recarregue a página.');
      }
      await gravarBanco(nomeEsquema, abasIniciais(nomeEsquema));
    }
    await _lembrarEstrutura(nomeEsquema);
  }
  await pasta.subpasta('importados');
}

/* Migração de esquema: quando o app evolui (aba ou coluna nova), atualiza o arquivo
   existente preservando os dados. No config, os vocabulários novos de fábrica são
   fundidos aos existentes sem apagar termos acrescentados ou editados pelo usuário. */
/* Meta da migração: as linhas existentes ficam; da inicial entram as chaves que faltam e a versão. */
function fundirMetaNaMigracao(existentes, iniciais) {
  const porChave = new Map();
  for (const l of existentes || []) if (String(l.Chave || '').trim()) porChave.set(l.Chave, l);
  for (const l of iniciais || []) if (l.Chave === 'versao_vocabulario' || !porChave.has(l.Chave)) porChave.set(l.Chave, l);
  return [...porChave.values()];
}

async function migrarSeNecessario(nomeEsquema) {
  const esquema = ESQUEMAS[nomeEsquema];
  const dados = await pasta.lerArquivo(esquema.arquivo);
  /* Para decidir se precisa migrar bastam os cabeçalhos — parsear as 38 mil linhas do
     culturas.xlsx só para olhar a primeira era o grosso do tempo de abertura. O config é a
     exceção (a decisão lê a aba meta inteira), e é pequeno. */
  const soCabecalho = nomeEsquema === 'config' ? {} : { sheetRows: 2 };
  const wb = XLSX.read(dados, { type: 'array', ...soCabecalho });
  /* Arquivo com o nome certo mas sem nenhuma aba do esquema não é banco da CCIH — é
     coincidência de nome (uma planilha de amostra, um relatório solto). Migrar por cima
     apagaria o conteúdo dele, então a conexão para aqui e explica. */
  if (!Object.keys(esquema.abas).some(aba => wb.Sheets[aba])) {
    throw new Error(`"${esquema.arquivo}" existe nesta pasta, mas não é um arquivo do banco da CCIH`
      + ` (abas encontradas: ${wb.SheetNames.join(', ') || 'nenhuma'}).`
      + ' Provavelmente a pasta escolhida não é a pasta de dados. Nada foi alterado.');
  }
  let precisa = false;
  for (const nomeAba of Object.keys(esquema.abas)) {
    const aba = wb.Sheets[nomeAba];
    if (!aba) { precisa = true; continue; }
    const cabecalho = ((XLSX.utils.sheet_to_json(aba, { header: 1 })[0]) || []).map(String);
    if (esquema.abas[nomeAba].some(c => !cabecalho.includes(c))) precisa = true;
  }
  if (nomeEsquema === 'config') {
    const metaLinhas = wb.Sheets.meta ? XLSX.utils.sheet_to_json(wb.Sheets.meta) : [];
    const versao = (metaLinhas.find(l => l.Chave === 'versao_vocabulario') || {}).Valor;
    if (Number(versao) !== VOCAB_VERSAO) precisa = true;
  }
  if (!precisa) return false;
  /* Só agora vale a pena parsear tudo — a migração é rara. */
  const wbCompleto = nomeEsquema === 'config' ? wb : XLSX.read(dados, { type: 'array' });
  const iniciais = abasIniciais(nomeEsquema);
  const abas = {};
  for (const nomeAba of Object.keys(esquema.abas)) {
    /* meta: MANTÉM o que a instalação gravou (URL e segredo da análise noturna e da planilha, e-mail da
       CCIH, datas de envio, conciliação…) e só atualiza a versão do vocabulário. Antes a migração
       trocava a aba inteira pela inicial e apagava tudo isso a cada pacote que acrescentava uma aba
       ao config (11/12/2026). */
    if (nomeAba === 'meta') { abas.meta = fundirMetaNaMigracao(planilhaParaObjetos(wbCompleto, 'meta'), iniciais.meta); continue; }
    const existentes = planilhaParaObjetos(wbCompleto, nomeAba);
    if (nomeEsquema === 'config' && iniciais[nomeAba]) {
      const conhecidos = new Set(existentes.map(l => normalizarTexto(l.Nome)));
      const novos = iniciais[nomeAba].filter(l => l.Nome && !conhecidos.has(normalizarTexto(l.Nome)));
      abas[nomeAba] = existentes.concat(novos);
    } else {
      abas[nomeAba] = existentes;
    }
  }
  await gravarBanco(nomeEsquema, abas);
  return true;
}

/* Confere se as colunas esperadas existem (alguém pode ter mexido pelo Excel). */
async function validarEsquema(nomeEsquema) {
  const esquema = ESQUEMAS[nomeEsquema];
  /* acabou de ser conferido/migrado nesta conexão (ou numa anterior, sem mudar): nada a avisar */
  if (await _estruturaJaConferida(nomeEsquema)) return [];
  const dados = await pasta.lerArquivo(esquema.arquivo);
  const wb = XLSX.read(dados, { type: 'array', sheetRows: 2 });
  const avisos = [];
  for (const nomeAba of Object.keys(esquema.abas)) {
    const aba = wb.Sheets[nomeAba];
    if (!aba) { avisos.push(`aba "${nomeAba}" não encontrada em ${esquema.arquivo}`); continue; }
    const linhas = XLSX.utils.sheet_to_json(aba, { header: 1 });
    const cabecalho = (linhas[0] || []).map(String);
    for (const coluna of esquema.abas[nomeAba]) {
      if (!cabecalho.includes(coluna)) avisos.push(`coluna "${coluna}" ausente na aba "${nomeAba}" de ${esquema.arquivo}`);
    }
  }
  return avisos;
}

/* ---- Travas por arquivo ---- */

function nomeTrava(nomeEsquema) { return ESQUEMAS[nomeEsquema].arquivo + '.trava.json'; }

/* Token da sessão: duas máquinas com o MESMO nome de usuário (comum: "Rogerio" em dois
   computadores) precisam se enxergar como sessões diferentes — comparar só o nome fazia a
   trava ser invisível justamente para quem mais importa. */
const TOKEN_SESSAO = Math.random().toString(36).slice(2) + Date.now().toString(36);

async function verificarTrava(nomeEsquema, usuario) {
  try {
    const dados = await pasta.lerArquivo(nomeTrava(nomeEsquema));
    const trava = JSON.parse(new TextDecoder().decode(dados));
    if (trava.token === TOKEN_SESSAO) return null;
    const renovada = new Date(trava.renovadaEm).getTime();
    /* Data ilegível = trava quebrada: tratar como expirada, senão ela bloqueia para sempre. */
    if (!isFinite(renovada)) return { expirada: true, trava };
    const idadeMin = (Date.now() - renovada) / 60000;
    if (idadeMin > TRAVA_EXPIRA_MIN) return { expirada: true, trava };
    return { ativa: true, trava };
  } catch (e) {
    return null;
  }
}

async function criarTrava(nomeEsquema, usuario) {
  const trava = { usuario, token: TOKEN_SESSAO, inicio: new Date().toISOString(), renovadaEm: new Date().toISOString() };
  await pasta.gravarArquivo(nomeTrava(nomeEsquema), new TextEncoder().encode(JSON.stringify(trava)));
}

/* Depois de criar, confirma que a trava no disco é a NOSSA: duas sessões podem passar pela
   verificação ao mesmo tempo e ambas criarem — a que perdeu a corrida precisa recuar. */
async function confirmarTrava(nomeEsquema) {
  try {
    const dados = await pasta.lerArquivo(nomeTrava(nomeEsquema));
    const trava = JSON.parse(new TextDecoder().decode(dados));
    return trava.token === TOKEN_SESSAO;
  } catch (e) { return false; }
}

async function liberarTrava(nomeEsquema) {
  await pasta.apagarArquivo(nomeTrava(nomeEsquema));
}

/* ---- Arquivamento do relatório bruto importado ---- */

/* Arquiva a cópia do relatório importado em importados/AAAA-MM/ e registra a carga.
   Chamado DEPOIS de os dados já estarem gravados, então nunca derruba a importação
   (17/11/2026): usa o conteúdo lido no início (imp.buffer) em vez de reler o arquivo — o
   original pode ter mudado ou sumido nesse meio-tempo (download do Chrome ainda terminando,
   arquivo aberto no Excel) e a releitura falhava com "state had changed since it was read
   from disk", mostrando "Erro ao gravar" com tudo já gravado. Falha no arquivamento só vai
   ao console; a carga é registrada mesmo assim. */
async function arquivarOriginal(arquivo, relatorio, tipo, linhas) {
  try {
    let bytes = null;
    if (typeof imp !== 'undefined' && imp && imp.arquivo === arquivo && imp.buffer) bytes = imp.buffer;
    if (!bytes) bytes = await arquivo.arrayBuffer();
    const mes = new Date().toISOString().slice(0, 7);
    const destino = await pasta.subpasta('importados/' + mes);
    const carimbo = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const fh = await destino.getFileHandle(`${carimbo}_${arquivo.name}`, { create: true });
    const escrita = await fh.createWritable();
    await escrita.write(bytes);
    await escrita.close();
  } catch (e) { console.warn('cópia do relatório original não arquivada em importados/:', e); }
  if (relatorio) await registrarCarga(relatorio, tipo, arquivo.name, linhas);
}

/* Registra uma carga em cargas.xlsx (lista de conferência da aba Importar, 10/11/2026).
   Nunca derruba a importação: falha aqui só vai ao console. */
async function registrarCarga(relatorio, tipo, nomeArquivo, linhas) {
  try {
    const agora = new Date();
    const linha = { Data: agora.toISOString().slice(0, 10), Hora: agora.toTimeString().slice(0, 5), Relatorio: relatorio,
      Tipo: tipo || '', Arquivo: nomeArquivo || '', Linhas: linhas == null ? '' : linhas,
      Por: (typeof app !== 'undefined' && app.usuario) || '' };
    const gravar = async () => {
      const banco = await lerBanco('cargas').catch(() => ({ cargas: [] }));
      banco.cargas = (banco.cargas || []).concat([linha]);
      await gravarBanco('cargas', banco);
    };
    if (typeof comTrava === 'function') await comTrava(['cargas'], gravar); else await gravar();
  } catch (e) { console.warn('registro da carga não gravado:', e); }
}

/* Exportado só para os testes em Node (o navegador usa tudo como global). */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { gravarBanco, lerBanco, pasta, LIMITE_CELULAS_ARQUIVO, lerArquivoMorto, gravarArquivoMorto,
    _hashAbas, _prepararAbas, _cacheBancos };
}
