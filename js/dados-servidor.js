/* ---- Modo servidor (teste da fase 2, 02/12/2026) ----
   Só age quando a página foi entregue pelo servidor de teste (ele injeta window.CCIH_SERVIDOR
   no index.html). Aberto do jeito de sempre (index.html + pasta de dados), este arquivo não
   faz NADA e o aplicativo é o mesmo de antes.

   No modo servidor:
   - lerBanco / gravarBanco viram chamadas à API (SQLite) — as telas não mudam;
   - a "pasta de dados" vira uma pasta VIRTUAL no servidor (dados/pasta/): travas, originais
     importados, fichas, anexos de surto continuam funcionando pelo mesmo código de sempre;
   - não há escolha de pasta nem conferência de estrutura dos Excel. */
(function () {
  if (typeof window === 'undefined' || !window.CCIH_SERVIDOR) return;

  const json = async (r) => { if (!r.ok) throw new Error(`servidor: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
  const enc = caminho => caminho.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  const juntar = (a, b) => [a, b].filter(Boolean).join('/');
  const naoExiste = nome => Object.assign(new Error(`${nome} não existe`), { name: 'NotFoundError' });

  /* Arquivo da pasta virtual, no formato do FileSystemFileHandle que o app usa */
  function arquivoServidor(caminho, nome) {
    return {
      kind: 'file', name: nome,
      async getFile() {
        const r = await fetch('/api/arquivo/' + enc(caminho));
        if (r.status === 404) throw naoExiste(nome);
        if (!r.ok) throw new Error('servidor: ' + r.status);
        const buf = await r.arrayBuffer();
        const mod = Number(r.headers.get('X-Modificado')) || Date.now();
        return { name: nome, size: buf.byteLength, lastModified: mod, arrayBuffer: async () => buf, text: async () => new TextDecoder().decode(buf) };
      },
      async createWritable() {
        const partes = [];
        return {
          async write(d) { partes.push(d instanceof Blob ? d : new Blob([d])); },
          async close() { await json(await fetch('/api/arquivo/' + enc(caminho), { method: 'PUT', body: new Blob(partes) })); },
          async abort() { partes.length = 0; }
        };
      }
    };
  }
  /* Pasta da pasta virtual, no formato do FileSystemDirectoryHandle */
  function pastaServidor(caminho, nome) {
    const listar = async () => {
      const r = await fetch('/api/arquivos?dir=' + encodeURIComponent(caminho));
      if (r.status === 404) return null;
      return json(r);
    };
    return {
      kind: 'directory', name: nome,
      async getFileHandle(n, op) {
        const lista = await listar();
        const existe = lista && lista.some(x => x.nome === n && x.tipo === 'file');
        if (!existe) {
          if (!(op && op.create)) throw naoExiste(n);
          await json(await fetch('/api/arquivo/' + enc(juntar(caminho, n)), { method: 'PUT', body: new Blob([]) }));
        }
        return arquivoServidor(juntar(caminho, n), n);
      },
      async getDirectoryHandle(n, op) {
        const lista = await listar();
        const existe = lista && lista.some(x => x.nome === n && x.tipo === 'directory');
        if (!existe) {
          if (!(op && op.create)) throw naoExiste(n);
          await json(await fetch('/api/pasta/' + enc(juntar(caminho, n)), { method: 'POST' }));
        }
        return pastaServidor(juntar(caminho, n), n);
      },
      async *entries() {
        for (const x of (await listar()) || []) {
          yield [x.nome, x.tipo === 'directory' ? pastaServidor(juntar(caminho, x.nome), x.nome) : arquivoServidor(juntar(caminho, x.nome), x.nome)];
        }
      },
      async removeEntry(n) { await fetch('/api/arquivo/' + enc(juntar(caminho, n)), { method: 'DELETE' }); },
      async requestPermission() { return 'granted'; },
      async queryPermission() { return 'granted'; }
    };
  }

  /* ---- a pasta de dados passa a ser a do servidor ---- */
  pasta.suportada = () => true;
  pasta.restaurar = async () => { pasta.handle = pastaServidor('', 'Servidor de teste'); return { handle: pasta.handle }; };
  pasta.recentes = async () => [];
  pasta.memorizar = async () => {};
  pasta.limparSwapsAntigos = async () => [];
  pasta.resumo = async () => {
    const s = await json(await fetch('/api/saude'));
    const t = s.tabelas || {};
    return `servidor · ${(t.pacientes__pacientes || 0).toLocaleString('pt-BR')} pacientes · ${(t.culturas__culturas || 0).toLocaleString('pt-BR')} culturas · ${(t.cirurgias__cirurgias || 0).toLocaleString('pt-BR')} cirurgias`;
  };

  /* ---- bancos: API em vez dos Excel ---- */
  /* Cache por versão (como a cache por assinatura do modo Excel): guarda o banco na memória e
     manda a versão que tem; se nada mudou, o servidor responde 304 sem os dados. Cada tela recebe
     uma CÓPIA, para poder alterar à vontade. */
  const cache = new Map();
  /* ---- Pré-aquecimento (06/12/2026) ----
     Pelo Tailscale, a PRIMEIRA abertura de cada aba baixava os bancos que ela usa (20–28 MB cada);
     as seguintes são instantâneas (304 + cache). Então, assim que a primeira tela começa a ler,
     baixamos em segundo plano, um por vez e só quando nenhuma tela está lendo, os bancos de uso
     frequente — ao clicar na aba, já estão aqui. A cada 3 min reconfere a versão dos que estão
     na cache (304 quando nada mudou), para quem deixa o app aberto o dia inteiro. */
  const FREQUENTES = ['pacientes', 'culturas', 'antibioticos', 'iras', 'denominadores', 'cirurgias', 'evolucoes',
    'config', 'dispositivos', 'isolamentos', 'sepse', 'uti', 'sinan', 'cargas', 'higiene_maos', 'surtos'];
  let lendoAgora = 0, preaquecendo = false, ultimaLeitura = 0;
  const espera = ms => new Promise(r => setTimeout(r, ms));
  async function preaquecer() {
    if (preaquecendo) return;
    preaquecendo = true;
    try {
      for (const nome of FREQUENTES) {
        if (!ESQUEMAS[nome] || cache.has(nome + '|0')) continue;
        /* dá a vez à tela: só baixa quando nada está lendo há 1,5 s */
        while (lendoAgora > 0 || performance.now() - ultimaLeitura < 1500) await espera(500);
        try { await buscar(nome, 0); } catch (e) { /* sem rede agora: a tela pedirá depois */ }
      }
    } finally { preaquecendo = false; }
  }
  setInterval(async () => {
    if (lendoAgora > 0 || !cache.size) return;
    for (const chave of [...cache.keys()]) {
      const [nome, com] = chave.split('|');
      try { await buscar(nome, Number(com)); } catch (e) { /* tenta na próxima */ }
      if (lendoAgora > 0) break;
    }
  }, 180000);
  /* baixa (ou revalida) um banco e devolve os dados guardados na cache */
  async function buscar(nomeEsquema, com) {
    const chave = nomeEsquema + '|' + com;
    const guardado = cache.get(chave);
    const r = await fetch(`/api/bancos/${encodeURIComponent(nomeEsquema)}?comArquivo=${com}`,
      { cache: 'no-store', headers: guardado ? { 'If-None-Match': guardado.etag } : {} });
    if (r.status === 304 && guardado) return guardado.dados;
    const dados = await json(r);
    for (const aba of Object.keys(ESQUEMAS[nomeEsquema].abas)) dados[aba] = dados[aba] || [];
    const etag = r.headers.get('ETag');
    if (etag) cache.set(chave, { etag, dados });
    return dados;
  }
  window.lerBanco = async function (nomeEsquema, opcoes) {
    const com = opcoes && opcoes.comArquivo && ESQUEMAS[nomeEsquema].arquivoMorto ? 1 : 0;
    lendoAgora++; ultimaLeitura = performance.now();
    try { return structuredClone(await buscar(nomeEsquema, com)); }
    finally { lendoAgora--; ultimaLeitura = performance.now(); setTimeout(preaquecer, 2000); }
  };
  window.gravarBanco = async function (nomeEsquema, abas) {
    const corpo = {};
    for (const aba of Object.keys(ESQUEMAS[nomeEsquema].abas)) {
      if (abas[aba]) corpo[aba] = abas[aba].filter(o => !o._arquivo);
    }
    await json(await fetch(`/api/bancos/${encodeURIComponent(nomeEsquema)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }));
    cache.delete(nomeEsquema + '|0'); cache.delete(nomeEsquema + '|1');
    return { gravado: true };
  };
  /* estrutura: as tabelas do servidor já seguem os esquemas */
  window.garantirEstrutura = async function () {};
  window.validarEsquema = async function () { return []; };
  window.conferirBancoDaPasta = async function () {};
  /* arquivo morto: no servidor ele já vem junto (lerBanco com comArquivo) */
  window.lerArquivoMorto = async function () { return []; };
  window.gravarArquivoMorto = async function () { throw new Error('No modo servidor, o arquivo morto é feito no próprio servidor.'); };
})();
