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

  /* ---- Senha curta por pessoa (15/12/2026) ----
     O nome de "Quem está usando?" só vale com a senha daquela pessoa, conferida pelo SERVIDOR
     (a sessão é um cookie; toda rota /api/ a exige). Aqui ficam: a conferência da sessão ao abrir
     a página, o aviso quando ela vence e a caixa que pede (ou cria) a senha. */
  /* Ao abrir: se o servidor não reconhece a sessão do nome guardado neste navegador, o nome é
     esquecido ANTES de o app ler — a tela "Quem está usando?" aparece e pede a senha. */
  let sessaoAberta = false;
  try {
    const x = new XMLHttpRequest();
    x.open('GET', '/api/usuarios/eu', false); x.send();
    const eu = (JSON.parse(x.responseText || '{}').nome || '');
    if (!eu) localStorage.removeItem('ccih.usuario'); else localStorage.setItem('ccih.usuario', eu);
    sessaoAberta = !!eu;
  } catch (e) { /* sem resposta: as chamadas seguintes avisam */ }

  /* Sessão vencida no meio do uso (12 h, ou servidor reiniciado): volta à identificação. */
  const fetchOriginal = window.fetch.bind(window);
  let recarregando = false;
  window.fetch = async (...args) => {
    const r = await fetchOriginal(...args);
    /* só quando HAVIA sessão: antes de entrar, as leituras recusadas simplesmente falham */
    if (r.status === 401 && r.headers.get('X-CCIH-Login') && sessaoAberta && !recarregando) {
      recarregando = true;
      localStorage.removeItem('ccih.usuario');
      alert('Sua sessão terminou. Identifique-se de novo.');
      location.reload();
    }
    return r;
  };

  const postar = async (rota, corpo) => {
    const r = await fetchOriginal('/api/usuarios/' + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    let dados = {}; try { dados = await r.json(); } catch (e) { /* sem corpo */ }
    return { ok: r.ok, status: r.status, dados, erro: dados.detail || '' };
  };

  /* "Trocar usuário": encerra a sessão no servidor, para o próximo nome ter de dar a senha. */
  window.sairDoServidor = async () => { sessaoAberta = false; try { await postar('sair', {}); } catch (e) { /* recarrega do mesmo jeito */ } localStorage.removeItem('ccih.usuario'); };

  /* Pede a senha curta de `nome` (ou cria, no primeiro acesso). Resolve com o nome cadastrado
     quando o servidor abriu a sessão; false se a pessoa desistiu. */
  window.autenticarUsuarioServidor = async function (nome) {
    let existe = false, haAdmin = false, liberado = true;
    try {
      const sit = await (await fetchOriginal('/api/usuarios/situacao?nome=' + encodeURIComponent(nome))).json();
      existe = !!sit.existe; haAdmin = !!sit.haAdmin; liberado = sit.liberado !== false;
    } catch (e) { /* trata como novo */ }
    /* Com administrador definido (17/12/2026), só entra quem ele liberou ou não bloqueou. */
    if (!liberado) {
      alert(existe ? `A conta de ${nome} está bloqueada. Fale com o administrador do aplicativo.`
        : `${nome} ainda não tem acesso liberado. Peça ao administrador do aplicativo (página "Contas e acessos").`);
      return false;
    }
    return new Promise(resolver => {
      const fundo = document.createElement('div');
      fundo.style.cssText = 'position:fixed;inset:0;background:rgba(15,30,50,.55);display:flex;align-items:center;justify-content:center;z-index:9999';
      const caixa = document.createElement('form');
      caixa.className = 'cartao';
      caixa.style.cssText = 'width:min(380px,92vw);margin:0';
      const campo = (dica) => { const c = document.createElement('input'); c.type = 'password'; c.placeholder = dica; c.autocomplete = 'off'; c.style.cssText = 'width:100%;box-sizing:border-box;margin-top:8px;font:inherit;padding:8px 10px;border:1px solid #c9d2dc;border-radius:6px'; return c; };
      const titulo = document.createElement('h2'); titulo.style.marginTop = '0';
      const texto = document.createElement('p'); texto.className = 'texto-suave';
      const erro = document.createElement('p'); erro.className = 'aviso-erro-texto';
      const s1 = campo(existe ? 'sua senha' : 'crie uma senha (mínimo 4 caracteres)');
      const s2 = campo('repita a senha');
      const botoes = document.createElement('div'); botoes.className = 'linha-botoes';
      const botao = (rotulo, classe, tipo) => { const b = document.createElement('button'); b.type = tipo || 'button'; b.className = classe; b.textContent = rotulo; return b; };
      const ok = botao(existe ? 'Entrar' : 'Criar senha e entrar', 'botao-primario', 'submit');
      const cancelar = botao('Cancelar', 'botao-secundario');
      const esqueci = botao('Esqueci a senha', 'botao-link');
      titulo.textContent = existe ? nome : `Primeiro acesso de ${nome}`;
      texto.textContent = existe ? 'Digite a sua senha.'
        : 'Crie a sua senha curta. Ela é só sua: a partir de agora ninguém entra com o seu nome sem ela.';
      botoes.append(ok, cancelar);
      caixa.append(titulo, texto, s1, ...(existe ? [] : [s2]), erro, botoes, ...(existe ? [esqueci] : []));
      fundo.append(caixa); document.body.append(fundo); s1.focus();
      const fechar = v => { fundo.remove(); resolver(v); };
      cancelar.onclick = () => fechar(false);
      esqueci.onclick = async () => {
        if (haAdmin) { erro.textContent = 'Peça ao administrador do aplicativo para redefinir a sua senha (página "Contas e acessos"). Depois você cria outra aqui.'; return; }
        const longa = prompt(`Para apagar a senha de ${nome}, digite a senha LONGA do servidor (a do arquivo senha.txt).\nDepois ${nome} cria uma senha nova.`);
        if (!longa) return;
        const r = await postar('redefinir', { nome, senhaServidor: longa });
        if (!r.ok) { erro.textContent = r.erro || 'Não foi possível redefinir.'; return; }
        fundo.remove(); resolver(await window.autenticarUsuarioServidor(nome));
      };
      caixa.onsubmit = async ev => {
        ev.preventDefault(); erro.textContent = '';
        if (!existe && s1.value !== s2.value) { erro.textContent = 'As duas senhas não conferem.'; return; }
        ok.disabled = true;
        const r = await postar(existe ? 'entrar' : 'criar', { nome, senha: s1.value });
        ok.disabled = false;
        /* devolve o nome como está cadastrado ("Ana Lima", mesmo digitando "ana lima") */
        if (r.ok) { sessaoAberta = true; return fechar(r.dados.nome || true); }
        erro.textContent = r.erro || `Falhou (${r.status}).`; s1.value = ''; s2.value = ''; s1.focus();
      };
    });
  };

  /* Atalho "Contas e acessos" no menu (17/12/2026): aparece para o administrador — e para todos
     enquanto ainda não há administrador, para alguém poder assumir. O menu é redesenhado pelo
     app; o observador recoloca o atalho antes do botão de trocar usuário. */
  let mostrarContas = null;
  const porAtalhoDeContas = async () => {
    const rodape = document.querySelector('.menu-rodape');
    if (!rodape || document.getElementById('menu-contas')) return;
    if (mostrarContas === null) {
      mostrarContas = false;
      try { const eu = await (await fetchOriginal('/api/usuarios/eu')).json(); mostrarContas = !!eu.nome && (!!eu.admin || !eu.haAdmin); } catch (e) { /* sem atalho */ }
    }
    if (!mostrarContas || document.getElementById('menu-contas') || !rodape.isConnected) return;
    const a = document.createElement('a');
    a.id = 'menu-contas'; a.className = 'menu-item'; a.href = '/admin'; a.textContent = 'Contas e acessos';
    a.title = 'Quem pode entrar, perfis e registro (administrador)';
    rodape.before(a);
  };
  if (typeof MutationObserver !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => { new MutationObserver(porAtalhoDeContas).observe(document.body, { childList: true, subtree: true }); porAtalhoDeContas(); });
  }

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
    /* antes de entrar, a tela "Quem está usando?" só precisa dos nomes da equipe para os botões */
    if (!sessaoAberta && nomeEsquema === 'config') {
      const r = await fetchOriginal('/api/usuarios/equipe');
      return { profissionais: ((await r.json()).nomes || []).map(Nome => ({ Nome })) };
    }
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
