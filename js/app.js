/* Casca do aplicativo: conexão à pasta de dados, navegação e abas simples. */

const ABAS = [
  { id: 'inicio', rotulo: 'Início', ativa: true },
  { id: 'painel', rotulo: 'Painel de controle', ativa: true },
  { id: 'setores', rotulo: 'Setores', ativa: true },
  { id: 'pacientes', rotulo: 'Pacientes', ativa: true },
  { id: 'pendencias', rotulo: 'Pendências', ativa: true },
  { id: 'culturas', rotulo: 'Culturas', ativa: true },
  { id: 'antibioticos', rotulo: 'Antibióticos', ativa: true },
  { id: 'decisao', rotulo: 'Decisão ATB', ativa: true },
  { id: 'evolucoes', rotulo: 'Evoluções', ativa: false },
  { id: 'uti', rotulo: 'UTI', ativa: true },
  { id: 'higiene', rotulo: 'Higiene de mãos', ativa: true },
  { id: 'cirurgias', rotulo: 'Cirurgias', ativa: true },
  { id: 'vigilancia', rotulo: 'Pós-alta', ativa: true },
  { id: 'isolamentos', rotulo: 'Isolamentos', ativa: true },
  { id: 'colonizacao', rotulo: 'Colonização', ativa: true },
  { id: 'iras', rotulo: 'Infecções', ativa: true },
  { id: 'notificaveis', rotulo: 'Notificáveis', ativa: true },
  { id: 'sepse', rotulo: 'Sepse', ativa: true },
  { id: 'surtos', rotulo: 'Surtos', ativa: true },
  { id: 'relatorios', rotulo: 'Relatórios', ativa: true },
  { id: 'reuniao', rotulo: 'Reunião CCIH', ativa: true },
  { id: 'atas', rotulo: 'Atas', ativa: true },
  { id: 'perfil', rotulo: 'Perfil micro', ativa: true },
  { id: 'eventos', rotulo: 'Eventos', ativa: true },
  { id: 'importar', rotulo: 'Importar', ativa: true },
  { id: 'configuracoes', rotulo: 'Configurações', ativa: true }
];

const app = { usuario: localStorage.getItem('ccih.usuario') || '', abaAtual: 'importar' };

/* Todo texto que entra na tela por aqui sai com as datas no formato brasileiro
   (datasParaBR, leitura.js). Exceções: textarea (o texto é o VALOR editável — converter
   gravaria a data trocada de volta no banco), script e style. Atributos (value de input
   date, value de option) não são tocados: continuam em ISO, que é o que o código lê. */
const _TAGS_SEM_DATA_BR = new Set(['textarea', 'script', 'style']);
function el(tag, attrs, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) e.setAttribute(k, v);
  }
  const converter = typeof datasParaBR === 'function' && !_TAGS_SEM_DATA_BR.has(String(tag).toLowerCase());
  for (const f of filhos.flat()) {
    if (f == null) continue;
    e.append(f.nodeType ? f : document.createTextNode(converter ? datasParaBR(f) : f));
  }
  return e;
}

function fmtInt(n) { return Number(n || 0).toLocaleString('pt-BR'); }

function usuariosRecentes() {
  try { return JSON.parse(localStorage.getItem('ccih.usuarios.recentes') || '[]'); } catch (e) { return []; }
}

function registrarUsuarioRecente(nome) {
  const lista = [nome].concat(usuariosRecentes().filter(u => u !== nome)).slice(0, 6);
  localStorage.setItem('ccih.usuarios.recentes', JSON.stringify(lista));
}

/* Identificação obrigatória a cada abertura — o nome assina tudo que a sessão gravar. */
function mostrarIdentificacao(continuar) {
  const raiz = document.getElementById('app');
  const campo = el('input', { type: 'text', placeholder: 'seu nome' });
  const entrar = async nome => {
    nome = String(nome || '').trim();
    if (!nome) { campo.classList.add('campo-erro'); campo.focus(); return; }
    /* Modo servidor (15/12/2026): o nome só vale com a senha curta da pessoa, conferida pelo
       servidor (dados-servidor.js). No modo de sempre (pasta de dados) a função não existe. */
    if (typeof autenticarUsuarioServidor === 'function') {
      const confirmado = await autenticarUsuarioServidor(nome);
      if (!confirmado) return;
      if (typeof confirmado === 'string') nome = confirmado;
    }
    app.usuario = nome;
    localStorage.setItem('ccih.usuario', nome);
    registrarUsuarioRecente(nome);
    mostrarCarregando('Abrindo os bancos…');
    continuar();
  };
  campo.addEventListener('keydown', e => { if (e.key === 'Enter') entrar(campo.value); });
  const areaBotoes = el('div', { class: 'linha-botoes', style: 'flex-wrap:wrap;justify-content:center' });
  const recentes = usuariosRecentes();
  recentes.forEach(u => areaBotoes.append(el('button', { class: 'botao-secundario', onclick: () => entrar(u) }, u)));
  raiz.replaceChildren(el('div', { class: 'tela-central' },
    el('div', { class: 'cartao cartao-conexao' },
      el('h1', {}, 'Quem está usando?'),
      el('p', { class: 'texto-suave' }, 'O nome fica registrado em tudo que for importado ou alterado nesta sessão.'),
      areaBotoes,
      campo,
      el('button', { class: 'botao-primario', style: 'margin-top:10px;width:100%', onclick: () => entrar(campo.value) }, 'Entrar'))));
  campo.focus();
  /* A equipe cadastrada substitui os "recentes" do navegador: nome padronizado no botão é
     nome padronizado no log. A pasta já está restaurada neste ponto, então dá para ler o
     config — se falhar (primeira execução), ficam os recentes. */
  (async () => {
    try {
      const dados = await lerBanco('config');
      const nomes = [...new Set((dados.profissionais || []).map(pr => String(pr.Nome || '').trim()).filter(Boolean))];
      if (nomes.length) {
        areaBotoes.replaceChildren(...nomes.map(n =>
          el('button', { class: 'botao-secundario', onclick: () => entrar(n) }, '👤 ' + n)));
      }
    } catch (e) { /* config ainda não existe */ }
  })();
}

/* Tela de espera com etapa visível: o clique tem de mudar a tela NA HORA — sem isto,
   apertar "abrir pasta" não dava sinal nenhum até os bancos terminarem de carregar. */
function mostrarCarregando(etapa) {
  const raiz = document.getElementById('app');
  const existente = document.getElementById('carregando-etapa');
  if (existente) { existente.textContent = etapa; return; }
  raiz.replaceChildren(el('div', { class: 'tela-central' },
    el('div', { class: 'cartao cartao-conexao' },
      el('div', { class: 'girando' }),
      el('h2', {}, 'Abrindo o aplicativo'),
      el('p', { id: 'carregando-etapa', class: 'texto-suave' }, etapa))));
}

async function iniciar() {
  const raiz = document.getElementById('app');
  if (!pasta.suportada()) {
    raiz.replaceChildren(el('div', { class: 'tela-central' },
      el('div', { class: 'cartao aviso-erro' },
        el('h2', {}, 'Navegador não suportado'),
        el('p', {}, 'Este aplicativo precisa do Google Chrome ou Microsoft Edge para acessar a pasta de dados.'))));
    return;
  }
  const restaurada = await pasta.restaurar();
  if (restaurada && !restaurada.precisaPermissao) {
    /* Aba nova aberta pelo menu (#aba no endereço) pelo mesmo usuário: não pergunta o nome
       de novo — usa o da aba de origem (28/10/2026). Sem #aba, pergunta: pode ser outra
       pessoa sentando no mesmo computador. */
    if (abaNovaDoMesmoUsuario()) { mostrarCarregando('Abrindo os bancos…'); await aposConectar(); return; }
    mostrarIdentificacao(() => aposConectar()); return;
  }
  mostrarTelaConexao(restaurada ? restaurada.precisaPermissao : null, await pasta.recentes());
}

/* Aba aberta pelo menu ("abrir em nova guia") com nome já conhecido neste navegador. */
function abaNovaDoMesmoUsuario() {
  return !!(abaDoEndereco(location.hash) && String(app.usuario || '').trim());
}

function mostrarTelaConexao(handlePendente, recentes) {
  const raiz = document.getElementById('app');
  const campoNome = el('input', { type: 'text', id: 'campo-usuario', placeholder: 'Seu nome (fica registrado nas importações)', value: app.usuario });
  const erro = el('p', { class: 'aviso-erro-texto' });
  /* Mesmo usuário, aba nova: o Chrome ainda exige UM clique para liberar a pasta, mas o nome
     fica implícito no botão ("Continuar como …"); "não sou eu" mostra o campo. */
  const compacta = abaNovaDoMesmoUsuario() && !!handlePendente;
  if (compacta) campoNome.style.display = 'none';
  const trocarNome = compacta ? el('button', { class: 'botao-link', style: 'margin-top:6px',
    onclick: () => { campoNome.style.display = ''; campoNome.value = ''; campoNome.focus(); principal.textContent = 'Reconectar a "' + handlePendente.name + '"'; } },
    'não sou ' + app.usuario + ' — trocar nome') : null;

  const identificar = () => {
    app.usuario = campoNome.value.trim();
    if (!app.usuario) { campoNome.focus(); campoNome.classList.add('campo-erro'); return false; }
    localStorage.setItem('ccih.usuario', app.usuario);
    registrarUsuarioRecente(app.usuario);
    return true;
  };

  const conectar = async escolher => {
    if (!identificar()) return;
    try {
      mostrarCarregando('Abrindo a pasta de dados…');
      await escolher();
      mostrarCarregando('Conferindo os arquivos do banco…');
      /* Pasta vazia quase sempre significa seletor no lugar errado — confirmar antes de
         criar um banco novo evita o susto de achar que os dados sumiram. */
      if (await pasta.ehPastaNova()) {
        const nome = pasta.handle.name;
        if (!confirm(`A pasta "${nome}" não tem nenhum arquivo do banco.\n\n`
          + 'Se você quis abrir um banco que já existe, cancele e escolha a pasta certa.\n\n'
          + `Confirmar criação de um banco novo e vazio em "${nome}"?`)) {
          pasta.handle = null;
          erro.textContent = 'Nada foi criado. Escolha a pasta onde o banco já está.';
          return;
        }
      }
      await aposConectar();
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      pasta.handle = null;
      erro.textContent = e.message;
      mostrarTelaConexao(handlePendente, recentes);
      document.querySelector('.cartao-conexao').append(erro);
    }
  };

  const botoesRecentes = (recentes || []).map(h => el('button', {
    class: 'botao-secundario', style: 'width:100%;margin-top:6px;text-align:left',
    onclick: () => conectar(async () => {
      if (await h.queryPermission({ mode: 'readwrite' }) !== 'granted'
        && await h.requestPermission({ mode: 'readwrite' }) !== 'granted') {
        throw new Error('permissão negada para "' + h.name + '"');
      }
      pasta.handle = h;
      await pasta.memorizar(h);
    })
  }, '📁 ' + h.name));

  const principal = el('button', { class: 'botao-primario', style: 'width:100%;margin-top:10px',
    onclick: () => conectar(async () => {
      if (handlePendente && await pasta.reautorizar(handlePendente)) return;
      await pasta.escolher();
    }) }, compacta ? `Continuar como ${app.usuario} — reconectar a "${handlePendente.name}"`
      : handlePendente ? 'Reconectar a "' + handlePendente.name + '"' : 'Escolher pasta de dados');

  raiz.replaceChildren(el('div', { class: 'tela-central' },
    el('div', { class: 'cartao cartao-conexao' },
      el('h1', {}, 'Aplicativo CCIH'),
      el('p', {}, 'Vigilância de infecções relacionadas à assistência à saúde'),
      campoNome,
      botoesRecentes.length && !compacta
        ? el('div', {}, el('p', { class: 'texto-suave' }, 'Abrir a pasta de sempre:'), botoesRecentes)
        : null,
      el('p', { class: 'texto-suave' }, compacta
        ? 'Aba nova do mesmo usuário: o navegador pede um clique para liberar a pasta de dados.'
        : 'Escolha a pasta de dados da CCIH (na rede do hospital). Na primeira vez, os arquivos do banco são criados automaticamente.'),
      principal, trocarNome, erro)));
}

async function aposConectar() {
  mostrarCarregando('Conferindo a estrutura dos bancos…');
  await garantirEstrutura();
  /* Lixo de gravações interrompidas (<nome>.crswap, do tamanho do banco): enche a pasta e
     derruba as gravações seguintes com "storage quota" (11/11/2026). */
  const swaps = await pasta.limparSwapsAntigos(60).catch(() => []);
  mostrarCarregando('Lendo os bancos (a primeira leitura é a mais demorada)…');
  app.resumoPasta = await pasta.resumo();
  const avisos = [];
  if (swaps.length) avisos.push(`Removidos ${swaps.length} arquivo(s) temporário(s) de gravação interrompida (${swaps.join(', ')}) que ocupavam espaço na pasta de dados.`);
  for (const nome of Object.keys(ESQUEMAS)) avisos.push(...await validarEsquema(nome));
  await config.carregar();
  montarCasca(avisos);
  /* Aba pedida no endereço (#culturas, #paciente=123): é assim que "abrir em nova aba" no
     menu e um link de ficha chegam aqui (28/10/2026). */
  const pedida = abaDoEndereco(location.hash);
  if (pedida) { app.abaAtual = pedida.aba; if (pedida.paciente) app.pacienteAberto = pedida.paciente; }
  else {
    /* "Bom dia, CCIH": abre no PRIMEIRO acesso do dia da pessoa (pelo nome, não pelo computador).
       Só aqui, ao abrir o sistema — nunca no meio do trabalho (decisão de 08/12/2026). */
    try {
      const bi = await lerBanco('inicio');
      const vig = edicaoVigente(bi.edicoes || [], hojeISO());
      if (vig && deveAbrirInicio(bi.leituras || [], app.usuario, hojeISO(), vig.linha.ID_Edicao)) app.abaAtual = 'inicio';
    } catch (e) { /* sem banco do Início: segue a aba de sempre */ }
  }
  navegar(app.abaAtual, { historico: 'substituir' });
  buscarRespostasIAEmSegundoPlano();
}

/* Análise noturna (07/12/2026): as respostas do consultório são buscadas sozinhas — 20 s depois
   de abrir o app e a cada 30 min — sem precisar do botão "Buscar respostas". Só quando a análise
   está configurada; silencioso quando não há nada; avisa quando chegou algo. */
function buscarRespostasIAEmSegundoPlano() {
  if (typeof iaLote === 'undefined' || app._buscaIA) return;
  app._buscaIA = true;
  const tentar = async () => {
    try {
      const cfg = await iaLote.config();
      if (typeof iaLoteConfigurada !== 'function' || !iaLoteConfigurada(cfg)) return;
      const r = await iaLote.buscarRespostas();
      if (r && r.recebidas) {
        /* faixa discreta no alto da tela, que some ao clicar */
        const faixa = el('div', { class: 'cartao', style: 'position:fixed;top:8px;right:8px;z-index:50;max-width:420px;cursor:pointer;background:#e3eef1', onclick: () => faixa.remove() },
          `🤖 ${r.recebidas} análise(s) da IA recebida(s) — veja os cartões em Infecções e Antibióticos.`);
        document.body.append(faixa);
        setTimeout(() => faixa.remove(), 60000);
      }
    } catch (e) { /* sem rede ou sem chave: tenta na próxima */ }
  };
  setTimeout(tentar, 20000);
  setInterval(tentar, 30 * 60000);
}

/* Lê "#aba" ou "#paciente=prontuario" do endereço; só abas existentes e ativas. */
function abaDoEndereco(hash) {
  const m = /^#([a-z_-]+)(?:=(.+))?$/i.exec(String(hash || '').trim());
  if (!m) return null;
  /* A ficha do paciente não está no menu (abre pelo nome em qualquer tela), mas tem endereço. */
  if (m[1] === 'paciente') return m[2] ? { aba: 'paciente', paciente: decodeURIComponent(m[2]) } : null;
  const aba = ABAS.find(a => a.id === m[1] && a.ativa);
  return aba ? { aba: aba.id } : null;
}

function montarCasca(avisosEsquema) {
  const raiz = document.getElementById('app');
  const menu = el('nav', { class: 'menu' },
    el('div', { class: 'menu-titulo' }, 'CCIH',
      el('span', { class: 'menu-subtitulo', title: app.resumoPasta || '' }, pasta.handle.name),
      app.resumoPasta ? el('span', { class: 'menu-subtitulo' }, app.resumoPasta) : null),
    /* Link de verdade (href="#aba"): o botão direito do navegador oferece "abrir em nova
       aba/janela"; o clique normal continua navegando dentro do app. */
    ABAS.map(aba => el('a', {
      class: 'menu-item' + (aba.ativa ? '' : ' menu-item-inativo'),
      'data-aba': aba.id,
      href: aba.ativa ? '#' + aba.id : null,
      title: aba.ativa ? 'Botão direito: abrir em nova aba' : 'Disponível nas próximas fases',
      onclick: e => { e.preventDefault(); if (aba.ativa) navegar(aba.id); }
    }, aba.rotulo)),
    el('button', { class: 'menu-item menu-rodape', title: 'Trocar usuário', onclick: async () => { if (typeof sairDoServidor === 'function') await sairDoServidor(); location.reload(); } },
      app.usuario + ' · trocar'));
  const conteudo = el('main', { id: 'conteudo', class: 'conteudo' });
  const voltar = el('button', {
    id: 'botao-voltar', class: 'botao-voltar', title: 'Voltar à tela anterior (ou use a seta do navegador)',
    onclick: () => history.back()
  }, '← Voltar');
  raiz.replaceChildren(el('div', { class: 'layout' }, menu,
    el('div', { class: 'coluna-conteudo' }, voltar, conteudo)));
  atualizarBotaoVoltar();
  if (avisosEsquema.length) {
    conteudo.append(el('div', { class: 'cartao aviso-alerta' },
      el('strong', {}, 'Atenção: o banco foi alterado fora do aplicativo.'),
      el('ul', {}, avisosEsquema.map(a => el('li', {}, a)))));
  }
}

/* Navegação ligada ao histórico do navegador: clicar num paciente dentro de uma
   investigação de surto leva à aba Culturas, e o caminho de volta precisa existir. O botão
   ← e a seta "voltar" do navegador usam o mesmo mecanismo. O contexto (filtro aplicado,
   surto que estava aberto) viaja junto, senão voltar traria a tela certa sem o recorte. */
/* O botão só aparece quando existe para onde voltar dentro do aplicativo. */
function atualizarBotaoVoltar() {
  const botao = document.getElementById('botao-voltar');
  if (!botao) return;
  botao.style.display = (app.indiceNavegacao || 0) > 0 ? '' : 'none';
}

function contextoAtual() {
  return { filtroCulturas: app.filtroCulturas || null, surtoParaAbrir: app.surtoParaAbrir || null,
    pacienteAberto: app.pacienteAberto || null, cursoAberto: app.cursoAberto || null };
}

/* Regrava o contexto da tela ATUAL no histórico (sem navegar): o que a pessoa abriu dentro
   da tela — ex.: o curso de antibiótico em avaliação — volta aberto quando ela clica
   "voltar" depois de ir à ficha do paciente (pedido de 23/10/2026). */
function guardarContexto() {
  try {
    const estado = history.state || { aba: app.abaAtual, indice: app.indiceNavegacao || 0 };
    history.replaceState({ ...estado, contexto: contextoAtual() }, '', '#' + (estado.aba || app.abaAtual));
  } catch (e) { /* file:// sem histórico */ }
}

function navegar(abaId, opcoes) {
  const modo = (opcoes && opcoes.historico) || 'empilhar';
  /* A posição vai dentro do próprio estado: popstate dispara tanto ao voltar quanto ao
     avançar, então um contador nosso ficaria dessincronizado na primeira vez que ele
     usasse a seta "avançar" do navegador. */
  const atual = (history.state && Number.isFinite(history.state.indice)) ? history.state.indice : 0;
  const indice = modo === 'substituir' ? 0 : atual + 1;
  const estado = { aba: abaId, indice, contexto: contextoAtual() };
  /* A ficha leva o prontuário no endereço para poder ser aberta/copiada como link. */
  const endereco = '#' + abaId + (abaId === 'paciente' && app.pacienteAberto ? '=' + encodeURIComponent(app.pacienteAberto) : '');
  try {
    if (modo === 'substituir') history.replaceState(estado, '', endereco);
    else if (modo === 'empilhar') history.pushState(estado, '', endereco);
    app.indiceNavegacao = indice;
  } catch (e) { /* file:// sem histórico — a navegação segue sem o botão voltar */ }
  renderizarAba(abaId);
}

window.addEventListener('popstate', evento => {
  const estado = evento.state;
  if (!estado || !estado.aba) return;
  app.filtroCulturas = (estado.contexto || {}).filtroCulturas || null;
  app.surtoParaAbrir = (estado.contexto || {}).surtoParaAbrir || null;
  app.pacienteAberto = (estado.contexto || {}).pacienteAberto || null;
  app.cursoAberto = (estado.contexto || {}).cursoAberto || null;
  app.indiceNavegacao = Number.isFinite(estado.indice) ? estado.indice : 0;
  renderizarAba(estado.aba);
});

function renderizarAba(abaId) {
  app.abaAtual = abaId;
  atualizarBotaoVoltar();
  document.querySelectorAll('.menu-item').forEach(b =>
    b.classList.toggle('menu-item-atual', b.dataset.aba === abaId));
  const raiz = document.getElementById('conteudo');
  /* Cada renderização escreve num contêiner próprio: se a pessoa trocar de aba enquanto a
     anterior ainda carrega (as abas leem bancos de milhares de linhas), a renderização
     velha continua num nó órfão e não suja a aba nova. */
  const conteudo = el('div', {});
  raiz.replaceChildren(conteudo);
  /* Aviso imediato de carregamento, removido quando a aba terminar de montar — clicar no
     menu tem de mudar a tela na hora, mesmo quando os bancos levam segundos para ler. */
  const aguarde = el('p', { class: 'texto-suave' }, el('span', { class: 'girando girando-mini' }), ' Carregando…');
  conteudo.append(aguarde);
  const aoTerminar = promessa => Promise.resolve(promessa).catch(() => {}).finally(() => aguarde.remove());
  if (abaId === 'inicio') aoTerminar(montarInicio(conteudo));
  else if (abaId === 'importar') aoTerminar(montarImportar(conteudo));
  else if (abaId === 'painel') aoTerminar(montarPainelNovo(conteudo));
  else if (abaId === 'setores') aoTerminar(montarSetores(conteudo));
  else if (abaId === 'pacientes') aoTerminar(montarPacientes(conteudo));
  else if (abaId === 'culturas') aoTerminar(montarCulturas(conteudo));
  else if (abaId === 'antibioticos') aoTerminar(montarAntibioticosNovo(conteudo));
  else if (abaId === 'cirurgias') aoTerminar(montarCirurgias(conteudo));
  else if (abaId === 'vigilancia') aoTerminar(montarVigilancia(conteudo));
  else if (abaId === 'uti') aoTerminar(montarUti(conteudo));
  else if (abaId === 'isolamentos') aoTerminar(montarIsolamentos(conteudo));
  else if (abaId === 'colonizacao') aoTerminar(montarColonizacao(conteudo));
  else if (abaId === 'pendencias') aoTerminar(montarPendencias(conteudo));
  else if (abaId === 'higiene') aoTerminar(montarHigiene(conteudo));
  else if (abaId === 'iras') aoTerminar(montarInfeccoes(conteudo));
  else if (abaId === 'notificaveis') aoTerminar(montarNotificaveis(conteudo));
  else if (abaId === 'reuniao') aoTerminar(montarReuniao(conteudo));
  else if (abaId === 'atas') aoTerminar(montarAtas(conteudo));
  else if (abaId === 'relatorios') aoTerminar(montarAbaRelatorios(conteudo));
  else if (abaId === 'perfil') aoTerminar(montarPerfilMicro(conteudo));
  else if (abaId === 'decisao') aoTerminar(montarDecisaoATB(conteudo));
  else if (abaId === 'eventos') aoTerminar(montarEventos(conteudo));
  else if (abaId === 'sepse') aoTerminar(montarSepse(conteudo));
  else if (abaId === 'surtos') aoTerminar(montarSurtos(conteudo));
  else if (abaId === 'paciente') aoTerminar(montarPaciente(conteudo));
  else if (abaId === 'configuracoes') aoTerminar(montarConfiguracoes(conteudo));
}

function grafBarras(titulo, pares, aoClicar) {
  const maximo = Math.max(...pares.map(p => p[1]), 1);
  return el('div', { class: 'cartao' }, el('h2', {}, titulo),
    pares.length ? pares.map(([rotulo, n]) => el('div', {
      class: 'barra-linha' + (aoClicar ? ' linha-clicavel' : ''),
      onclick: aoClicar ? () => aoClicar(rotulo) : null
    },
      el('span', { class: 'barra-rotulo', title: rotulo }, rotulo),
      el('div', { class: 'barra-trilho' }, el('div', { class: 'barra', style: `width:${Math.round(n / maximo * 100)}%` })),
      el('span', { class: 'barra-num' }, fmtInt(n))))
    : el('p', { class: 'texto-suave' }, 'sem dados no período'));
}

function contarPor(linhas, campo, limite) {
  const contagem = {};
  linhas.forEach(l => { const v = String(l[campo] || '').trim(); if (v) contagem[v] = (contagem[v] || 0) + 1; });
  return Object.entries(contagem).sort((a, b) => b[1] - a[1]).slice(0, limite || 8);
}

/* Painel anterior: desde 09/12/2026 vive em "Mais detalhes" do Painel novo (ui-painel.js),
   que o chama com opcoes.embutido (sem o título). */
async function montarPainel(conteudo, opcoes) {
  if (!(opcoes && opcoes.embutido)) conteudo.append(el('h1', {}, 'Painel'));
  let culturas, antibioticos, pacientes, cirurgias, iras;
  try {
    [culturas, antibioticos, pacientes, cirurgias, iras] = await Promise.all(
      ['culturas', 'antibioticos', 'pacientes', 'cirurgias', 'iras'].map(n => lerBanco(n)));
  } catch (e) {
    conteudo.append(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco: ' + e.message));
    return;
  }
  /* hora LOCAL (toISOString é UTC: depois das 21h o painel já contava o dia seguinte) */
  const hoje = hojeISO();
  /* Passagens (quem está internado agora) e atendimentos de outro hospital: selo dos alertas e
     critério do cartão de cirurgias. Sem o banco, os alertas saem sem selo. */
  let denominadores = { passagem_setor: [], atendimentos_fora: [] };
  try { denominadores = await lerBanco('denominadores'); } catch (e) { /* banco novo */ }

  /* Identidade do paciente (nome) para o surto contar paciente real, não prontuário: o mesmo
     paciente com vários números de prontuário/atendimento inflava a contagem (surtos falsos). */
  const nomePorProntuario = new Map(pacientes.pacientes.map(p =>
    [normalizarProntuario(p.Prontuario), normalizarTexto(p.Nome)]));
  const identidadeDe = pr => nomePorProntuario.get(pr) || pr;
  let investigacoes = [];
  try { investigacoes = (await lerBanco('surtos')).investigacoes || []; } catch (e) { /* banco novo */ }
  const todosSurtos = detectarSurtos(culturas.culturas,
    { sensibilidade: culturas.sensibilidade, cirurgias: cirurgias.cirurgias, identidadeDe, investigacoes, germesSoComResistencia: config.rotina.germesSoComResistencia, desde: surtosDesdeConfigurado() });
  /* Suspeita marcada como "não é surto" sai do painel, mas continua registrada na aba Surtos;
     suspeita ANTIGA (mais de 6 meses) sem avaliação também sai — vive na aba Surtos, com
     descarte em lote. */
  let antigos = 0;
  const surtos = todosSurtos.filter(s => {
    const inv = investigacoes.find(i => mesmaSuspeita(s, i));
    if (inv) return inv.Situacao !== 'descartado';
    if (ehSurtoAntigo(s, hoje)) { antigos++; return false; }
    return true;
  });
  const descartados = todosSurtos.length - surtos.length - antigos;
  /* Composição do surto pela classificação da CCIH: IRAS × presente na admissão × ainda sem
     classificação — 3 culturas "da admissão" no mesmo setor pedem outra conduta que 3 IRAS. */
  const avaliacaoPorCultura = new Map(culturas.culturas.map(c => [c.ID_Cultura, normalizarTexto(c.AvaliacaoCCIH)]));
  const composicaoSurto = s => {
    const n = { iras: 0, admissao: 0, outra: 0 };
    for (const c of s.Culturas || []) {
      const a = avaliacaoPorCultura.get(c.ID_Cultura) || '';
      /* "IRAS" e as variantes com a topografia ("IRAS — IPCS com confirmação laboratorial") */
      if (a.startsWith('iras') || a === 'bacteremiasecundaria') n.iras++;
      else if (a === 'presentenaadmissao') n.admissao++;
      else n.outra++;
    }
    return ` · ${n.iras} IRAS / ${n.admissao} da admissão${n.outra ? ' / ' + n.outra + ' sem classificação' : ''}`;
  };
  /* Multirresistentes: TODOS continuam (a internação não é 100% certa — decisão de 07/12/2026);
     quem está internado agora vem primeiro, com setor/leito; a preliminar "BGN não identificado"
     some quando o germe final do mesmo paciente e coleta já saiu. */
  const mapaInternados = mapaInternadosAgora({ pacientes, denominadores }, identidadeDe);
  const mdr = marcarInternados(juntarPreliminaresMDR(detectarMultirresistentes(culturas.culturas, culturas.sensibilidade, hoje,
    MDR_JANELA_PAINEL_DIAS, config.rotina.mdrMonitorados)), mapaInternados, identidadeDe);
  const mdrInternados = mdr.filter(m => m.Internado).length;
  const areaAlertas = el('div', {});
  if (surtos.length) {
    areaAlertas.append(el('div', { class: 'aviso-erro' },
      el('div', { class: 'alerta-titulo' }, `Suspeita de surto (${surtos.length})`),
      surtos.map(s => {
        const inv = investigacoes.find(i => mesmaSuspeita(s, i));
        const caixa = el('input', { type: 'checkbox', title: 'Desconsiderar — não é surto' });
        caixa.addEventListener('change', async () => {
          caixa.disabled = true;
          try {
            await salvarInvestigacao({
              ID_Surto: inv ? inv.ID_Surto : '', Setor: s.Setor, Microrganismo: s.Microrganismo, Mecanismo: s.Mecanismo || '',
              DataInicio: s.Inicio, DataFim: s.Fim, PacientesEnvolvidos: String(s.Pacientes),
              Situacao: caixa.checked ? 'descartado' : 'em investigação'
            });
            /* 'substituir': marcar cinco caixas não pode exigir cinco Voltar para sair. */
            navegar('painel', { historico: 'substituir' });
          } catch (e) { caixa.disabled = false; caixa.checked = false; alert(e.message); }
        });
        return el('div', { class: 'alerta-item linha-surto' + (s.Mecanismo ? ' surto-mdr' : '') },
          el('label', { class: 'rotulo-descartar', title: 'Desconsiderar — não é surto' },
            caixa, el('span', {}, 'não é surto')),
          s.Mecanismo ? el('span', { class: 'selo-mdr' }, 'MDR') : null,
          /* Clicar na linha abre a INVESTIGAÇÃO daquele surto (pedido de 23/09/2026); as
             culturas filtradas ficam num link menor. */
          el('span', { class: 'linha-clicavel', style: 'flex:1', title: 'Abrir a investigação deste surto', onclick: () => {
            app.surtoParaAbrir = { Setor: s.Setor, Microrganismo: s.Microrganismo, Mecanismo: s.Mecanismo || '', Inicio: s.Inicio };
            navegar('surtos');
          } }, `${s.Setor}: ${s.Microrganismo}${s.Mecanismo ? ' (' + s.Mecanismo + ')' : ''} — ${s.Pacientes} pacientes entre ${s.Inicio} e ${s.Fim}`
            + (notaDoLimite(s) ? ' · ' + notaDoLimite(s) : '')
            + composicaoSurto(s)),
          el('button', { class: 'botao-secundario', title: 'Ver as culturas deste germe no setor', onclick: () => {
            /* Alerta por procedimento não tem setor para filtrar — vai só pelo germe. */
            app.filtroCulturas = { status: 'todas', busca: s.Microrganismo };
            if (s.Criterio !== 'procedimento') app.filtroCulturas.setor = s.Setor;
            navegar('culturas');
          } }, 'Culturas'),
          el('button', { class: 'botao-secundario botao-investigar', onclick: () => {
            app.surtoParaAbrir = { Setor: s.Setor, Microrganismo: s.Microrganismo, Mecanismo: s.Mecanismo || '', Inicio: s.Inicio };
            navegar('surtos');
          } }, inv ? 'Ver investigação' : 'Investigar'));
      }),
      descartados || antigos ? el('p', { class: 'texto-suave' },
        (descartados ? `${fmtInt(descartados)} suspeita(s) marcada(s) como "não é surto"` : '')
        + (descartados && antigos ? '; ' : '')
        + (antigos ? `${fmtInt(antigos)} antiga(s) (mais de ${SURTO_ANTIGO_DIAS} dias) sem avaliação` : '')
        + ' — visíveis na aba Surtos.') : null));
  }
  if (mdr.length) {
    areaAlertas.append(el('div', { class: 'aviso-alerta' },
      el('div', { class: 'alerta-titulo' }, `Multirresistentes nos últimos ${MDR_JANELA_PAINEL_DIAS} dias (${mdr.length}; ${mdrInternados} internado${mdrInternados === 1 ? '' : 's'} agora)`),
      /* Clicar abre a FICHA do paciente (pedido de 23/09/2026): é lá que se vê internação,
         isolamento e as outras culturas dele. */
      mdr.slice(0, 12).map(m => el('div', { class: 'linha-clicavel alerta-item', title: 'Abrir a ficha do paciente',
        onclick: () => abrirPaciente(m.Prontuario) },
        `${m.Internado ? '🛏 ' : ''}${m.DataColeta} · ${m.Microrganismo}${m.Quantidade > 1 ? ' ×' + m.Quantidade : ''} (${m.Mecanismo}${m.Origem === 'antibiograma' ? ', inferido do antibiograma' : ''}) · coleta em ${m.Setor || 'sem setor'} · prontuário ${m.Prontuario} · ${m.Internado ? 'internado agora — ' + (m.SetorAgora || 'setor ?') + (m.LeitoAgora ? ', leito ' + m.LeitoAgora : '') : 'saiu'}`)),
      mdr.length > 12 ? el('p', { class: 'texto-suave' }, `… e mais ${fmtInt(mdr.length - 12)}.`) : null));
  }
  if (!surtos.length && descartados) {
    areaAlertas.append(el('div', { class: 'aviso-sucesso' },
      `Nenhuma suspeita de surto ativa (${fmtInt(descartados)} marcada(s) como "não é surto").`));
  }
  if (!surtos.length && !mdr.length && !descartados) {
    areaAlertas.append(el('div', { class: 'aviso-sucesso' }, 'Sem alertas ativos de surto ou multirresistência.'));
  }
  conteudo.append(areaAlertas);

  /* Registros provisórios do laboratório que já casam com um paciente real: aparecem aqui
     porque o relatório de internações costuma chegar dias depois da cultura, e sem um aviso
     o vínculo só seria notado por acaso. */
  const casaveis = sugerirUnificacoes(pacientes.pacientes || [], pacientes.internacoes || []);
  if (casaveis.length) {
    areaAlertas.append(el('div', { class: 'aviso-alerta' },
      el('div', { class: 'alerta-titulo' }, `${fmtInt(casaveis.length)} registro(s) de paciente podem ser unificados`),
      el('div', { class: 'texto-suave' }, 'Registros provisórios (nascimento + iniciais) que agora casam com um paciente real, '
        + 'ou registros criados com o nº do ATENDIMENTO no lugar do prontuário.'),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-secundario', onclick: () => navegar('pacientes') }, 'Revisar e unificar'))));
  }

  const suspeitasIras = (iras.casos || []).filter(k => k.StatusInvestigacao === 'em investigação');
  if (suspeitasIras.length) {
    /* De onde vieram (CriterioDiagnostico é gravado por cada caminho: revisão de culturas,
       vigilância pós-alta, visita da UTI, ficha, avaliação remota, importação). */
    const origemDe = k => {
      const c = normalizarTexto(k.CriterioDiagnostico);
      if (c.includes('cultura')) return 'revisão de culturas';
      if (c.includes('posalta') || c.includes('cirurg')) return 'vigilância cirúrgica';
      if (c.includes('uti')) return 'visita da UTI';
      if (c.includes('remota')) return 'avaliação remota';
      if (c.includes('ficha')) return 'ficha do paciente';
      return c ? 'importação/outros' : 'sem origem registrada';
    };
    const porOrigem = {};
    suspeitasIras.forEach(k => { const o = origemDe(k); porOrigem[o] = (porOrigem[o] || 0) + 1; });
    areaAlertas.append(el('div', { class: 'aviso-alerta' },
      el('div', { class: 'alerta-titulo' }, `${fmtInt(suspeitasIras.length)} suspeita(s) de IRAS aguardando confirmação`),
      el('div', { class: 'texto-suave' }, 'A notificação oficial precisa da segunda análise, por outro profissional. Origem: '
        + Object.entries(porOrigem).sort((a, b) => b[1] - a[1]).map(([o, n]) => `${o} ${fmtInt(n)}`).join(' · ') + '.'),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-secundario', onclick: () => navegar('iras') }, 'Abrir a fila de confirmação'))));
  }

  /* Alertas de antimicrobianos (resistência ao ATB em uso, dose, duração) no topo,
     junto dos surtos — é acionável hoje, não estatística. */
  const alertasATB = alertasDeAntibioticos({ antibioticos, culturas }, hoje);
  if (alertasATB.length) {
    areaAlertas.append(el('div', { class: 'aviso-alerta' },
      el('div', { class: 'alerta-titulo' }, `Antimicrobianos: ${alertasATB.length} alerta(s)`),
      alertasATB.slice(0, 5).map(a => el('div', { class: 'alerta-item linha-clicavel',
        onclick: () => navegar('antibioticos') },
        ({ resistencia: '🦠 ', dose: '💊 ', duracao: '⏱ ' })[a.tipo] + a.detalhe)),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-secundario', onclick: () => navegar('antibioticos') }, 'Abrir a fila de avaliação'))));
  }

  const pendentes = culturas.culturas.filter(c => c.StatusRevisao === 'pendente').length;
  /* Mesmo critério da Pós-alta (auditoria de 07/12/2026: o cartão mostrava 3.022, quase todas
     com mais de 150 dias): só atendimento do censo, fora do outro hospital, pendente e dentro da
     janela de vigilância (até JANELA_VIGILANCIA.fimDias de pós-operatório). */
  const censoAtd = atendimentosDoCenso(pacientes.internacoes);
  const foraAtd = new Set((denominadores.atendimentos_fora || []).map(x => normalizarProntuario(x.Atendimento)));
  const emVigilancia = cirurgias.cirurgias.filter(c => c.StatusVigilancia === 'pendente'
    && !foraAtd.has(normalizarProntuario(c.Atendimento)) && cirurgiaNaVigilancia(c, censoAtd)
    && (d => d !== null && d >= 0 && d <= JANELA_VIGILANCIA.fimDias)(diasDesde(c.DataCirurgia, hoje))).length;
  const cartoes = [
    ['Pacientes', pacientes.pacientes.length, null],
    ['Culturas pendentes de revisão', pendentes, () => { app.filtroCulturas = { status: 'pendente' }; navegar('culturas'); }],
    ['Prescrições de antibióticos', antibioticos.prescricoes.length, () => navegar('antibioticos')],
    ['Cirurgias em vigilância', emVigilancia, () => navegar('cirurgias')],
    ['Casos de IRAS', iras.casos.length, null]
  ];
  try {
    const isolamentos = await lerBanco('isolamentos');
    /* agrupado como na aba Isolamentos (amostras repetidas do mesmo germe = 1 pendência) */
    const pendIso = marcarInternados(agruparPendenciasIsolamento(pendenciasIsolamento(culturas.culturas, culturas.sensibilidade,
      isolamentos.precaucoes, isolamentos.decisoes, hoje, null, config.rotina.mdrMonitorados), identidadeDe), mapaInternados, identidadeDe);
    const nInt = pendIso.filter(m => m.Internado).length;
    cartoes.push([`Pendências de isolamento (${nInt} internado${nInt === 1 ? '' : 's'} agora)`, pendIso.length, () => navegar('isolamentos')]);
  } catch (e) { /* banco ainda não criado */ }
  conteudo.append(el('div', { class: 'grade-cartoes' }, ...cartoes.map(([rotulo, n, acao]) =>
    el('div', { class: 'cartao cartao-numero' + (acao ? ' linha-clicavel' : ''), onclick: acao },
      el('div', { class: 'numero-grande' }, fmtInt(n)), el('div', { class: 'texto-suave' }, rotulo)))));

  /* Rotina da equipe: só aparece quando há gente cadastrada com função (Configurações →
     Equipe e funções). Diz, por função, se a fila está em dia ou atrasada para o prazo. */
  if ((config.profissionais || []).length) {
    let uti = { visitas: [] }, higiene = { observacoes: [] }, bancoSurtos = { investigacoes: [] }, isol = { precaucoes: [], decisoes: [] };
    try {
      [uti, higiene, bancoSurtos, isol] = await Promise.all([
        lerBanco('uti').catch(() => ({ visitas: [] })),
        lerBanco('higiene_maos').catch(() => ({ observacoes: [] })),
        lerBanco('surtos').catch(() => ({ investigacoes: [] })),
        lerBanco('isolamentos').catch(() => ({ precaucoes: [], decisoes: [] }))
      ]);
    } catch (e) { /* bancos ainda não criados */ }
    /* Relógio dos indicadores de processo = data da última carga semanal (o painel congela
       nela entre cargas). Detectada pelos carimbos de importação dos dados alimentados. */
    const dataRef = dataDaUltimaCarga([].concat(
      culturas.culturas.map(c => c.CriadoEm),
      antibioticos.prescricoes.map(p => p.CriadoEm))) || hoje;
    const rotina = rotinaDaEquipe(config.profissionais, {
      culturas: culturas.culturas, sensibilidade: culturas.sensibilidade,
      casosIras: iras.casos, precaucoes: isol.precaucoes, decisoes: isol.decisoes,
      cirurgias: cirurgias.cirurgias, visitasUti: uti.visitas,
      observacoesHigiene: higiene.observacoes, investigacoesSurto: bancoSurtos.investigacoes,
      avaliacoesAtb: antibioticos.avaliacoes
    }, dataRef, { mdrMonitorados: config.rotina.mdrMonitorados, germesSoComResistencia: config.rotina.germesSoComResistencia, hoje });
    const rotuloFuncao = Object.fromEntries(FUNCOES_CCIH);
    const corStatus = { atrasado: '#b91c1c', 'em dia': '#15803d', 'sem dados': '#a16207' };
    const seloStatus = st => el('span', { style: `font-weight:600;color:${corStatus[st] || '#6b7280'}` },
      st === 'em dia' ? '✓ em dia' : st === 'atrasado' ? '⚠ atrasado' : st);
    const situacaoTexto = r => {
      if (r.tipo === 'fila') return r.pendentes
        ? `${fmtInt(r.pendentes)} na fila · mais antiga há ${fmtInt(r.atrasoDias)} dia(s) útil(eis)` : 'fila zerada';
      if (r.tipo === 'cadencia') return r.semDados ? 'sem registro' : `última há ${fmtInt(r.atrasoDias)} dia(s) útil(eis)`;
      if (r.tipo === 'sem_medidor') return 'medidor automático em breve';
      return '—';
    };
    const atrasadas = rotina.filter(r => r.status === 'atrasado').length;
    const dataRefBR = dataRef.split('-').reverse().join('/');
    conteudo.append(el('div', { class: 'cartao' },
      el('h2', {}, 'Rotina da equipe' + (atrasadas ? ` — ${fmtInt(atrasadas)} atrasada(s)` : '')),
      el('p', { class: 'texto-suave' },
        `Referência: dados de ${dataRefBR} (última carga). As filas envelhecem até o dia da última carga `
        + '(a carga é diária — conferência na aba Importar); o prazo é contado em dias úteis (fim de semana é sobreaviso). Cada função tem uma fila '
        + 'a zerar dentro da periodicidade do cadastro (Configurações → Equipe e funções). '
        + 'Vermelho = passou do prazo.'),
      el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, ['Função', 'Responsável(is)', 'Situação', 'Prazo', 'Status'].map(c => el('th', {}, c)))),
        el('tbody', {}, rotina.map(r => el('tr', {
          class: r.naveg ? 'linha-clicavel' : '', onclick: r.naveg ? () => navegar(r.naveg) : null },
          el('td', {}, rotuloFuncao[r.funcao] || r.funcao),
          el('td', {}, r.responsaveis.join(', ') || '—'),
          el('td', {}, situacaoTexto(r)),
          el('td', {}, r.cadaDias ? `a cada ${fmtInt(r.cadaDias)}d` : '—'),
          el('td', {}, seloStatus(r.status))))))));
  }

  const selPeriodo = el('select', {}, [['30', '30 dias'], ['90', '90 dias'], ['180', '180 dias'], ['365', '1 ano'], ['', 'tudo']]
    .map(([v, r]) => el('option', { value: v, selected: v === '90' ? '' : null }, r)));
  const areaGraficos = el('div', { class: 'grade-graficos' });
  selPeriodo.addEventListener('change', desenhar);
  conteudo.append(el('div', { class: 'linha-campos' }, el('label', {}, 'Período dos gráficos: ', selPeriodo)), areaGraficos);

  function desenhar() {
    const dias = Number(selPeriodo.value);
    const corte = dias ? new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10) : '';
    /* Só o que pode ser infecção: sem as negativas, os swabs de vigilância e os controles
       de água/leite, que juntos são a maior parte do banco e distorceriam os gráficos; sem
       contaminação/repetição e sem SCN que não seja IRAS (culturaNoPerfil, 08/12/2026). */
    const noPeriodo = culturas.culturas.filter(c => culturaNoPerfil(c) && (!corte || String(c.DataColeta) >= corte));
    const aoClicarMicro = micro => { app.filtroCulturas = { status: 'todas', busca: micro }; navegar('culturas'); };
    const aoClicarSetor = setor => { app.filtroCulturas = { status: 'todas', setor }; navegar('culturas'); };
    areaGraficos.replaceChildren(
      grafBarras('Microrganismos mais isolados', contarPor(noPeriodo, 'Microrganismo'), aoClicarMicro),
      grafBarras('Culturas com possível infecção por setor', contarPor(noPeriodo, 'Setor'), aoClicarSetor));
  }
  desenhar();
}

/* Termos "oficiais" de um vocabulário (base das sugestões de unificação): a semente do
   esquema e, para procedimentos, as categorias do classificador (próprias e por
   especialidade não estão na semente — só as NHSN com tempo de corte). */
function vocabularioOficial(vocab) {
  const base = (VOCABULARIO_INICIAL[vocab] || []).map(x => typeof x === 'string' ? x : x.Nome);
  if (vocab !== 'procedimentos_nhsn') return base;
  return [...new Set([...base, ...categoriasDeProcedimento().map(c => c.Nome)])];
}

async function montarConfiguracoes(conteudo) {
  conteudo.append(el('h1', {}, 'Configurações'));
  const campoNome = el('input', { type: 'text', value: app.usuario });
  conteudo.append(el('div', { class: 'cartao' },
    el('h2', {}, 'Usuário'),
    el('div', { class: 'linha-campos' }, campoNome,
      el('button', { class: 'botao-secundario', onclick: async () => {
        const novo = campoNome.value.trim();
        if (!novo) return;
        /* modo servidor: trocar de nome é entrar como outra pessoa — pede a senha dela */
        let confirmado = true;
        if (typeof autenticarUsuarioServidor === 'function' && novo !== app.usuario) confirmado = await autenticarUsuarioServidor(novo);
        if (!confirmado) { campoNome.value = app.usuario; return; }
        app.usuario = typeof confirmado === 'string' ? confirmado : novo;
        campoNome.value = app.usuario;
        localStorage.setItem('ccih.usuario', app.usuario);
        document.querySelector('.menu-rodape').textContent = app.usuario;
      } }, 'Salvar'))));
  if (typeof cartaoRenotificacao === 'function') conteudo.append(cartaoRenotificacao());
  /* ---- Equipe e funções ----
     Quem faz o quê, e de quanto em quanto tempo. Os nomes cadastrados viram os botões da
     tela de entrada (padroniza o log: acaba o "Rogerio"/"Rogério" como pessoas diferentes)
     e as funções+periodicidade alimentarão a lista de pendências por profissional. */
  const areaEquipe = el('div', {});
  function desenharEquipe(nomeEmEdicao) {
    const nomes = config.nomesDaEquipe();
    const rotuloFuncao = Object.fromEntries(FUNCOES_CCIH);
    const tabelaEquipe = nomes.length ? el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['Profissional', 'Funções (a cada N dias)'].map(c => el('th', {}, c)))),
      el('tbody', {}, nomes.map(n => el('tr', { class: 'linha-clicavel', title: 'Clique para editar', onclick: () => desenharEquipe(n) },
        el('td', {}, el('strong', {}, n)),
        el('td', { class: 'texto-suave' }, config.funcoesDe(n)
          .map(f => (rotuloFuncao[f.Funcao] || f.Funcao) + (String(f.CadaDias).trim() ? ` (a cada ${f.CadaDias}d)` : ''))
          .join(' · ') || '—')))))
      : el('p', { class: 'texto-suave' }, 'Ninguém cadastrado ainda. A tela de entrada continua aceitando nome livre até o primeiro cadastro.');

    const editando = nomeEmEdicao !== undefined;
    const campoNomeProf = el('input', { type: 'text', placeholder: 'nome do profissional', value: editando ? nomeEmEdicao : '' });
    const funcoesAtuais = new Map(editando ? config.funcoesDe(nomeEmEdicao).map(f => [f.Funcao, String(f.CadaDias || '')]) : []);
    const linhasFuncao = new Map();
    const gradeFuncoes = el('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:4px 18px;margin:8px 0' },
      FUNCOES_CCIH.map(([chave, rotulo]) => {
        const cb = el('input', { type: 'checkbox', checked: funcoesAtuais.has(chave) ? '' : null });
        const dias = el('input', { type: 'number', min: '1', style: 'width:64px', placeholder: 'dias',
          value: funcoesAtuais.get(chave) || '', disabled: funcoesAtuais.has(chave) ? null : '' });
        cb.addEventListener('change', () => { dias.disabled = !cb.checked; if (!cb.checked) dias.value = ''; });
        linhasFuncao.set(chave, { cb, dias });
        return el('label', { style: 'font-size:13px;display:flex;align-items:center;gap:6px' },
          cb, el('span', { style: 'flex:1' }, rotulo), 'a cada ', dias, ' dias');
      }));
    const msgEquipe = el('p', { class: 'aviso-erro-texto' });

    const salvarProfissional = async () => {
      try {
        const nome = campoNomeProf.value.trim();
        if (!nome) { msgEquipe.textContent = 'Informe o nome.'; return; }
        const linhas = [...linhasFuncao.entries()]
          .filter(([, { cb }]) => cb.checked)
          .map(([chave, { dias }]) => ({ Nome: nome, Funcao: chave, CadaDias: String(dias.value || '').trim() }));
        if (!linhas.length) { msgEquipe.textContent = 'Marque ao menos uma função.'; return; }
        const outros = config.profissionais.filter(pr =>
          normalizarTexto(pr.Nome) !== normalizarTexto(nome)
          && (!editando || normalizarTexto(pr.Nome) !== normalizarTexto(nomeEmEdicao)));
        config.profissionais = outros.concat(linhas);
        await config.salvar();
        desenharEquipe();
      } catch (e) { msgEquipe.textContent = e.message; }
    };

    const removerProfissional = async () => {
      try {
        if (!confirm(`Remover ${nomeEmEdicao} da equipe? O histórico do que a pessoa já fez não é alterado.`)) return;
        config.profissionais = config.profissionais.filter(pr => normalizarTexto(pr.Nome) !== normalizarTexto(nomeEmEdicao));
        await config.salvar();
        desenharEquipe();
      } catch (e) { msgEquipe.textContent = e.message; }
    };

    areaEquipe.replaceChildren(
      tabelaEquipe,
      el('div', { class: 'secao-termos' },
        el('h3', {}, editando ? `Editando: ${nomeEmEdicao}` : 'Novo profissional'),
        el('div', { class: 'linha-campos' }, campoNomeProf),
        gradeFuncoes,
        el('p', { class: 'texto-suave' }, 'Deixe "dias" em branco quando a função não tem periodicidade fixa.'),
        el('div', { class: 'linha-botoes' },
          el('button', { class: 'botao-primario', onclick: salvarProfissional },
            editando ? 'Salvar alterações' : 'Adicionar profissional'),
          editando ? el('button', { class: 'botao-secundario', onclick: removerProfissional }, 'Remover da equipe') : null,
          editando ? el('button', { class: 'botao-secundario', onclick: () => desenharEquipe() }, 'Cancelar') : null),
        msgEquipe));
  }
  desenharEquipe();
  conteudo.append(el('div', { class: 'cartao' }, el('h2', {}, 'Equipe e funções'), areaEquipe));

  /* ---- Grupos de setores ----
     Usados pelos relatórios padrão: em vez de escolher setor a setor, o relatório sai por
     "UTIs", "Clínicas cirúrgicas"… Cada grupo é uma lista de setores do vocabulário. */
  const areaGrupos = el('div', {});
  function desenharGrupos(grupoEmEdicao) {
    const grupos = config.gruposDeSetores();
    const tabelaGrupos = grupos.size ? el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, ['Grupo', 'Setores'].map(c => el('th', {}, c)))),
      el('tbody', {}, [...grupos.entries()].map(([g, setoresDoGrupo]) =>
        el('tr', { class: 'linha-clicavel', title: 'Clique para editar', onclick: () => desenharGrupos(g) },
          el('td', {}, el('strong', {}, g)),
          el('td', { class: 'texto-suave' }, setoresDoGrupo.join(' · '))))))
      : el('p', { class: 'texto-suave' }, 'Nenhum grupo ainda — os relatórios já funcionam por setor único ou hospital inteiro.');

    const editando = grupoEmEdicao !== undefined;
    const campoGrupo = el('input', { type: 'text', placeholder: 'nome do grupo (ex.: UTIs)',
      value: editando ? grupoEmEdicao : '' });
    const membros = new Set((editando ? grupos.get(grupoEmEdicao) || [] : []).map(normalizarTexto));
    const caixasSetor = new Map();
    const gradeSetores = el('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:2px 14px;margin:8px 0' },
      (config.vocabulario.setores || []).slice().sort().map(s => {
        const cb = el('input', { type: 'checkbox', checked: membros.has(normalizarTexto(s)) ? '' : null });
        caixasSetor.set(s, cb);
        return el('label', { style: 'font-size:13px;display:flex;align-items:center;gap:6px' }, cb, s);
      }));
    const msgGrupos = el('p', { class: 'aviso-erro-texto' });

    const salvarGrupo = async () => {
      try {
        const nome = campoGrupo.value.trim();
        if (!nome) { msgGrupos.textContent = 'Informe o nome do grupo.'; return; }
        const escolhidos = [...caixasSetor.entries()].filter(([, cb]) => cb.checked).map(([s]) => s);
        if (!escolhidos.length) { msgGrupos.textContent = 'Marque ao menos um setor.'; return; }
        config.gruposSetores = config.gruposSetores.filter(l =>
          normalizarTexto(l.Grupo) !== normalizarTexto(nome)
          && (!editando || normalizarTexto(l.Grupo) !== normalizarTexto(grupoEmEdicao)))
          .concat(escolhidos.map(s => ({ Grupo: nome, Setor: s })));
        await config.salvar();
        desenharGrupos();
      } catch (e) { msgGrupos.textContent = e.message; }
    };

    const removerGrupo = async () => {
      try {
        if (!confirm(`Remover o grupo ${grupoEmEdicao}? Os setores continuam existindo.`)) return;
        config.gruposSetores = config.gruposSetores.filter(l =>
          normalizarTexto(l.Grupo) !== normalizarTexto(grupoEmEdicao));
        await config.salvar();
        desenharGrupos();
      } catch (e) { msgGrupos.textContent = e.message; }
    };

    areaGrupos.replaceChildren(
      tabelaGrupos,
      el('div', { class: 'secao-termos' },
        el('h3', {}, editando ? `Editando: ${grupoEmEdicao}` : 'Novo grupo'),
        el('div', { class: 'linha-campos' }, campoGrupo),
        gradeSetores,
        el('div', { class: 'linha-botoes' },
          el('button', { class: 'botao-primario', onclick: salvarGrupo },
            editando ? 'Salvar alterações' : 'Adicionar grupo'),
          editando ? el('button', { class: 'botao-secundario', onclick: removerGrupo }, 'Remover grupo') : null,
          editando ? el('button', { class: 'botao-secundario', onclick: () => desenharGrupos() }, 'Cancelar') : null),
        msgGrupos));
  }
  desenharGrupos();
  conteudo.append(el('div', { class: 'cartao' }, el('h2', {}, 'Grupos de setores'),
    el('p', { class: 'texto-suave' },
      'Grupos como "UTIs" ou "Clínicas cirúrgicas" aparecem no seletor de escopo dos relatórios padrão '
      + '(aba Relatórios), junto dos setores individuais e do hospital inteiro.'),
    areaGrupos));

  /* ---- Rotina da instituição ----
     Nem toda CCIH avalia todos os antibióticos nem isola todo mecanismo de resistência.
     Cada lista tem um interruptor: desligado = comportamento completo (padrão de fábrica);
     ligado = só o que estiver marcado entra na fila/nos alertas. */
  /* opcoes: lista de strings OU de pares [valor, rótulo]. `textoPadrao` descreve o que
     acontece com a lista desligada — "tudo entra" nos vocabulários, o trio de fábrica nas
     cirurgias vigiadas. */
  const grupoRotina = (titulo, explicacao, opcoes, selecionados, aoSalvar, textoPadrao) => {
    const usarLista = el('input', { type: 'checkbox', checked: selecionados.length ? '' : null });
    const caixas = new Map();
    const grade = el('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:2px 14px;margin:8px 0;'
      + (selecionados.length ? '' : 'opacity:.45;pointer-events:none') });
    const marcados = new Set(selecionados.map(normalizarTexto));
    for (const opcao of opcoes) {
      const [valor, rotulo] = Array.isArray(opcao) ? opcao : [opcao, opcao];
      const cb = el('input', { type: 'checkbox', checked: marcados.has(normalizarTexto(valor)) ? '' : null });
      caixas.set(valor, cb);
      grade.append(el('label', { style: 'font-size:13px' }, cb, ' ', rotulo));
    }
    usarLista.addEventListener('change', () => {
      grade.style.opacity = usarLista.checked ? '' : '.45';
      grade.style.pointerEvents = usarLista.checked ? '' : 'none';
    });
    const msg = el('span', { class: 'texto-suave' });
    const padrao = textoPadrao || 'tudo entra, como de fábrica';
    return el('div', { class: 'secao-termos' },
      el('h3', {}, titulo),
      el('label', {}, usarLista, ` usar lista personalizada (desligado = ${padrao})`),
      el('p', { class: 'texto-suave' }, explicacao),
      grade,
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-secundario', onclick: async () => {
          try {
            const lista = usarLista.checked
              ? [...caixas.entries()].filter(([, cb]) => cb.checked).map(([o]) => o)
              : [];
            await aoSalvar(lista);
            msg.textContent = usarLista.checked ? `Salvo: ${lista.length} selecionado(s).` : `Salvo: ${padrao}.`;
          } catch (e) { msg.textContent = e.message; }
        } }, 'Salvar rotina'), msg));
  };

  let mecanismosConhecidos = ['MRSA', 'VRE', 'ERC', 'Resistente a carbapenêmicos', 'ESBL'];
  try {
    const bancoCul = await lerBanco('culturas');
    const doBanco = [...new Set((bancoCul.culturas || []).map(c => String(c.MecanismoResistencia || '').trim()).filter(Boolean))];
    mecanismosConhecidos = [...new Set(mecanismosConhecidos.concat(doBanco))].sort();
  } catch (e) { /* banco ainda não existe */ }

  const campoConciliacao = el('input', { type: 'date', value: config.conciliacaoDesde || '' });
  const msgConciliacao = el('span', { class: 'texto-suave' });
  conteudo.append(el('div', { class: 'cartao' },
    el('h2', {}, 'Rotina da instituição'),
    el('div', { class: 'secao-termos' },
      el('h3', {}, 'Conciliação de IRAS com o Tasy'),
      el('p', { class: 'texto-suave' }, 'A partir desta data, só a infecção DIGITADA no Tasy (conciliada pela importação do export) conta nos relatórios; antes dela, a confirmada vale. Evita divergência entre os dois sistemas.'),
      el('div', { class: 'linha-campos' }, el('label', {}, 'Início da conciliação: ', campoConciliacao),
        el('button', { class: 'botao-secundario', onclick: async () => {
          try {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(campoConciliacao.value)) throw new Error('Informe uma data.');
            config.conciliacaoDesde = campoConciliacao.value;
            await config.salvar();
            msgConciliacao.textContent = `Salvo: conciliação desde ${campoConciliacao.value.split('-').reverse().join('/')}.`;
          } catch (e) { msgConciliacao.textContent = e.message; }
        } }, 'Salvar'), msgConciliacao)),
    el('div', { class: 'secao-termos' },
      el('h3', {}, 'Observação da emergência'),
      el('p', { class: 'texto-suave' }, 'Leito de observação na Emergência/Pronto Atendimento não é internação para o IMAS (50023) e, por padrão, não conta pacientes-dia nem DOT — o app conta o mesmo que o Tasy. '
        + 'Ligue aqui para incluir esses leitos na vigilância (quem espera vaga por dias e adquire infecção passa a contar).'),
      el('label', {}, (() => { const cb = el('input', { type: 'checkbox' }); if (config.vigiarObservacao) cb.checked = true;
        cb.addEventListener('change', async () => { try { config.vigiarObservacao = cb.checked; await config.salvar(); } catch (e) { alert('Não foi possível salvar: ' + e.message); } });
        return cb; })(), ' Vigiar a observação da emergência (contar nos denominadores)')),
    grupoRotina('Antibióticos avaliados rotineiramente',
      'Só os marcados entram na fila de avaliação e na página remota dos médicos. Os demais seguem nos indicadores de uso normalmente.',
      (config.vocabulario.antibioticos || []).slice().sort(),
      config.rotina.atbAvaliados,
      async lista => { config.rotina.atbAvaliados = lista; await config.salvar(); }),
    grupoRotina('Multirresistentes isolados rotineiramente',
      'Só os mecanismos marcados geram alerta de MDR no painel e pendência de isolamento. Vale para o painel, a aba Isolamentos e o resumo da visita à UTI.',
      mecanismosConhecidos,
      config.rotina.mdrMonitorados,
      async lista => { config.rotina.mdrMonitorados = lista; await config.salvar(); }),
    grupoRotina('Germes que só viram surto com resistência',
      'Bactérias muito frequentes (ex.: E. coli) só geram suspeita de surto quando há marcador de resistência — evita o ruído de flora comum sensível. As com marcador (ESBL, carbapenem-R…) continuam. Vazio = padrão.',
      (config.vocabulario.microrganismos || []).slice().sort(),
      config.rotina.germesSoComResistencia,
      async lista => { config.rotina.germesSoComResistencia = lista; await config.salvar(); },
      'padrão de fábrica: Escherichia coli'),
    grupoRotina('Cirurgias com vigilância pós-alta',
      'Quais categorias entram PRÉ-MARCADAS na triagem da aba Pós-alta. As demais aparecem esmaecidas e podem ser marcadas à mão, caso a caso. Prótese e cesariana são reconhecidas pelo nome do procedimento; as categorias de contaminação dependem do campo vir preenchido no relatório do centro cirúrgico.',
      CATEGORIAS_VIGILANCIA,
      config.rotina.vigilanciaCategorias,
      async lista => { config.rotina.vigilanciaCategorias = lista; await config.salvar(); },
      'padrão de fábrica: próteses/implantes + cesarianas + limpas')));

  const listaPerfis = config.perfis.length
    ? el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, ['Nome', 'Tipo', 'Criado por', 'Em'].map(c => el('th', {}, c)))),
        el('tbody', {}, config.perfis.map(p => el('tr', {},
          el('td', {}, p.Nome), el('td', {}, (TIPOS_RELATORIO[p.Tipo] || {}).rotulo || p.Tipo),
          el('td', {}, p.CriadoPor), el('td', {}, p.CriadoEm)))))
    : el('p', { class: 'texto-suave' }, 'Nenhum perfil ainda — o primeiro é criado ao importar um relatório novo.');
  conteudo.append(el('div', { class: 'cartao' }, el('h2', {}, 'Perfis de importação'), listaPerfis));
  /* modo servidor: pasta onde o servidor procura os relatórios (18/12/2026) */
  if (typeof cartaoPastaRelatoriosServidor === 'function') conteudo.append(cartaoPastaRelatoriosServidor());

  /* ---- Auditoria de vocabulário ----
     Varre vocabulários + dados gravados atrás de termos quase iguais. Pares descartados
     ("são coisas diferentes") ficam memorizados na meta do config para não voltarem. */
  const CHAVE_PARES_IGNORADOS = 'auditoria_vocab_ignorados';
  const chavePar = (vocab, a, b) => [vocab, normalizarTexto(a), normalizarTexto(b)].sort().join('|');
  const lerParesIgnorados = async () => {
    try {
      const meta = (await lerBanco('config')).meta || [];
      const linha = meta.find(l => l.Chave === CHAVE_PARES_IGNORADOS);
      return linha ? JSON.parse(linha.Valor) : [];
    } catch (e) { return []; }
  };
  const ignorarPar = async (vocab, a, b) => {
    await comTrava(['config'], async () => {
      const banco = await lerBanco('config');
      const meta = banco.meta || [];
      const linha = meta.find(l => l.Chave === CHAVE_PARES_IGNORADOS);
      const lista = [...new Set((linha ? JSON.parse(linha.Valor) : []).concat(chavePar(vocab, a, b)))];
      banco.meta = meta.filter(l => l.Chave !== CHAVE_PARES_IGNORADOS)
        .concat({ Chave: CHAVE_PARES_IGNORADOS, Valor: JSON.stringify(lista) });
      await gravarBanco('config', banco);
    });
  };
  const resultadoAuditoria = el('div');
  const msgAuditoria = el('p', { class: 'texto-suave' });
  /* Botão de desfazer a última unificação (aparece só quando há um backup). */
  const areaDesfazer = el('div', { class: 'cartao', style: 'display:none' });
  const atualizarDesfazer = async () => {
    const man = await lerManifestoBackup('ultima-unificacao').catch(() => null);
    if (!man || man.operacao !== 'unificar') { areaDesfazer.style.display = 'none'; areaDesfazer.replaceChildren(); return; }
    areaDesfazer.style.display = '';
    areaDesfazer.replaceChildren(el('h2', {}, 'Desfazer'),
      el('div', { class: 'linha-campos' },
        el('button', { class: 'botao-secundario', onclick: async ev => {
          ev.target.disabled = true;
          try {
            await desfazerUltimaUnificacao();
            msgAuditoria.textContent = `Desfeito: "${man.de}" → "${man.para}" — os dados voltaram ao estado anterior.`;
            navegar('configuracoes');
          } catch (e) { ev.target.disabled = false; msgAuditoria.textContent = e.message; }
        } }, '↩ Desfazer última unificação'),
        el('p', { class: 'texto-suave', style: 'margin:0;flex:1' },
          `Última unificação: "${man.de}" → "${man.para}" (${VOCAB_ROTULOS[man.vocab] || man.vocab}). `
          + 'Restaura os arquivos do backup feito antes da operação. É um nível só.')));
  };
  const rodarAuditoria = async () => {
    botaoAuditar.disabled = true;
    botaoAuditar.textContent = 'Auditando…';
    try {
      const ignorados = new Set(await lerParesIgnorados());
      const nomesBancos = [...new Set(Object.values(VOCAB_APLICACAO).flat().map(([b]) => b))];
      const bancos = {};
      await Promise.all(nomesBancos.map(async n => {
        try { bancos[n] = await lerBanco(n); } catch (e) { bancos[n] = {}; }
      }));
      const grupos = [];
      let totalPares = 0;
      for (const [vocab, aplicacoes] of Object.entries(VOCAB_APLICACAO)) {
        const frequencias = {};
        for (const [b, aba, campo] of aplicacoes) {
          for (const linha of (bancos[b] || {})[aba] || []) {
            const t = String(linha[campo] || '').trim();
            if (t) frequencias[t] = (frequencias[t] || 0) + 1;
          }
        }
        const termos = [...new Set([...(config.vocabulario[vocab] || []), ...Object.keys(frequencias)])];
        const oficiais = vocabularioOficial(vocab);
        const pares = auditarVocabulario(termos, oficiais, frequencias)
          .filter(p => !ignorados.has(chavePar(vocab, p.de, p.para)));
        if (pares.length) { grupos.push([vocab, pares, frequencias]); totalPares += pares.length; }
      }
      const usos = (freq, t) => `${fmtInt(freq[t] || 0)} uso${(freq[t] || 0) === 1 ? '' : 's'}`;
      resultadoAuditoria.replaceChildren(...(grupos.length ? grupos.map(([vocab, pares, freq]) =>
        el('div', { class: 'secao-termos' },
          el('h3', {}, VOCAB_ROTULOS[vocab] || vocab),
          pares.map(p => el('div', { class: 'linha-termo' },
            el('strong', {}, p.de),
            el('span', { class: 'texto-suave' }, ` (${usos(freq, p.de)}) → ${p.para} (${usos(freq, p.para)}) — ${p.regra}`),
            el('button', { class: 'botao-secundario', onclick: async ev => {
              ev.target.disabled = true;
              try {
                const n = await unificarVocabulario(vocab, p.de, p.para);
                msgAuditoria.textContent = `Unificado: "${p.de}" → "${p.para}" (${fmtInt(n)} registros atualizados).`;
                await rodarAuditoria();
                await atualizarDesfazer();
              } catch (e) { ev.target.disabled = false; msgAuditoria.textContent = e.message; }
            } }, 'Unificar'),
            el('button', { class: 'botao-secundario', title: 'O par não aparece mais nas próximas auditorias',
              onclick: async ev => { ev.target.disabled = true; await ignorarPar(vocab, p.de, p.para); await rodarAuditoria(); } },
              'São coisas diferentes')))))
        : [el('p', { class: 'texto-suave' }, 'Nenhum termo suspeito — vocabulários e dados limpos. 🎉')]));
      if (grupos.length) msgAuditoria.textContent = `${fmtInt(totalPares)} par(es) suspeito(s). Nada é unificado sem a sua confirmação.`;
    } finally {
      botaoAuditar.disabled = false;
      botaoAuditar.textContent = '🔍 Auditar agora';
    }
  };
  const botaoAuditar = el('button', { onclick: rodarAuditoria }, '🔍 Auditar agora');
  conteudo.append(el('div', { class: 'cartao' },
    el('h2', {}, 'Auditoria de vocabulário'),
    el('div', { class: 'linha-campos' }, botaoAuditar,
      el('p', { class: 'texto-suave', style: 'margin:0;flex:1' },
        'Procura termos quase iguais nos vocabulários e nos dados já gravados — grafias diferentes e erros de '
        + 'digitação que fazem a mesma coisa contar duas vezes nos painéis (ex.: "Linezolida" e "Linezolide"). '
        + 'Nada é alterado sozinho: cada par encontrado tem um botão para unificar (corrige todos os registros '
        + 'e memoriza o sinônimo para as próximas importações) ou para marcar que são coisas diferentes.')),
    resultadoAuditoria, msgAuditoria));
  conteudo.append(areaDesfazer);
  atualizarDesfazer();

  const vocabDiv = el('div', { class: 'cartao' }, el('h2', {}, 'Vocabulários'),
    el('p', { class: 'texto-suave' }, 'Unificar termo: o termo de origem é substituído em todos os dados, removido da lista e memorizado como sinônimo — importações futuras já normalizam.'));
  const msgVocab = el('p', { class: 'aviso-erro-texto' });
  const executarUnificacao = async (nome, de, para) => {
    if (!de || !para || de === para) return;
    try {
      const n = await unificarVocabulario(nome, de, para);
      msgVocab.className = 'texto-suave';
      msgVocab.textContent = `Unificado: "${de}" → "${para}" (${fmtInt(n)} registros atualizados).`;
      navegar('configuracoes');
    } catch (e) { msgVocab.className = 'aviso-erro-texto'; msgVocab.textContent = e.message; }
  };
  for (const [nome, termos] of Object.entries(config.vocabulario)) {
    const oficiais = vocabularioOficial(nome);
    const sugestoes = (VOCAB_APLICACAO[nome] ? sugerirUnificacoesVocabulario(termos, oficiais) : []);
    const selDe = el('select', {}, termos.map(t => el('option', { value: t }, t)));
    const selPara = el('select', {}, termos.map(t => el('option', { value: t }, t)));
    vocabDiv.append(el('details', {},
      el('summary', {}, `${VOCAB_ROTULOS[nome] || nome} (${termos.length})` + (sugestoes.length ? ` — ${sugestoes.length} unificações sugeridas` : '')),
      sugestoes.length ? el('div', { class: 'secao-termos' },
        el('h3', {}, 'Unificações sugeridas'),
        sugestoes.map(s => el('div', { class: 'linha-termo' },
          el('strong', {}, s.de), el('span', { class: 'texto-suave' }, `→ ${s.para} (${s.regra})`),
          el('button', { class: 'botao-secundario', onclick: () => executarUnificacao(nome, s.de, s.para) }, 'Unificar')))) : null,
      VOCAB_APLICACAO[nome] ? el('div', { class: 'linha-campos' },
        el('label', {}, 'Unificar: ', selDe), el('label', {}, ' em: ', selPara),
        el('button', { class: 'botao-secundario', onclick: () => executarUnificacao(nome, selDe.value, selPara.value) }, 'Unificar manualmente')) : null,
      el('p', { class: 'texto-suave' }, termos.join(' · ') || 'vazio')));
  }
  vocabDiv.append(msgVocab);
  const aliasesDiv = config.aliases.length
    ? el('p', { class: 'texto-suave' }, config.aliases.map(a => `${a.De} → ${a.Para}`).join(' · '))
    : el('p', { class: 'texto-suave' }, 'Nenhum sinônimo registrado ainda.');
  conteudo.append(vocabDiv, el('div', { class: 'cartao' }, el('h2', {}, 'Sinônimos (aliases)'), aliasesDiv));
  /* Os cartões de miniapp (QR) agora ficam em CADA ABA (higiene na aba Higiene, decisão de
     ATB na aba Decisão ATB, etc.). Em Configurações ficam só as configurações deles. */
  conteudo.append(montarArquivoMorto());
  conteudo.append(montarReconciliarInternacoes());
  conteudo.append(montarRepararCodigoPessoa());
  conteudo.append(montarRemoverOutroEstabelecimento());
  if (typeof montarAnaliseNoturna === 'function') conteudo.append(await montarAnaliseNoturna());
  conteudo.append(await montarPlanilhaGoogle());
  conteudo.append(montarMiniappsNaPasta());
  /* GitHub Pages é o plano B para o iPhone: com a planilha do Google configurada, o
     próprio Apps Script serve os miniapps por https (?app=…), e este cartão só confunde. */
  if (!(await sincronizacaoGoogle.configurada())) conteudo.append(montarPublicacaoWeb());
}

/* ---- Arquivo morto (27/11/2026) ----
   Tira do banco do dia a dia o que é anterior ao ano passado (regras em arquivo-morto.js) e
   guarda em arquivo/<banco>-ate-AAAA.xlsx, só para consulta. Uma vez por ano, em março,
   depois de fechado o relatório anual. Backup completo antes, em backups/arquivo-morto. */
const BANCOS_DA_SEPARACAO = ['pacientes', 'culturas', 'iras', 'cirurgias', 'antibioticos', 'isolamentos',
  'sepse', 'surtos', 'uti', 'evolucoes', 'dispositivos', 'sinan', 'denominadores'];
function montarArquivoMorto() {
  const corte = corteArquivoMorto(hojeISO());
  const lote = 'ate-' + (Number(corte.slice(0, 4)) - 1);
  const area = el('div', {});
  const carta = el('div', { class: 'cartao' }, el('h2', {}, 'Arquivo morto (anos antigos)'),
    el('p', { class: 'texto-suave' }, `O banco do dia a dia fica com ${corte.slice(0, 4)} em diante; culturas, internações e cadastros `
      + `anteriores vão para a pasta "arquivo/" e continuam aparecendo na ficha do paciente, no perfil e no relatório microbiológico e na busca `
      + `de pacientes — só não podem mais ser editados. Nunca saem: cultura pendente ou ligada a IRAS, surto ou isolamento; internação sem alta; `
      + `cadastro de quem aparece em qualquer outra tabela. Faça uma vez por ano, em março. Todos devem fechar o aplicativo antes.`),
    area);
  const lotes = async () => {
    const partes = [];
    for (const nome of ['pacientes', 'culturas']) {
      for (const l of await lerArquivoMorto(nome)) {
        partes.push(`${l.nome}: ` + Object.entries(l.abas).filter(([, v]) => v.length).map(([a, v]) => `${fmtInt(v.length)} ${a}`).join(', '));
      }
    }
    return partes;
  };
  const desenhar = async () => {
    const existentes = await lotes().catch(() => []);
    area.replaceChildren(
      el('p', {}, existentes.length ? 'Já arquivado: ' + existentes.join(' · ') : 'Nada arquivado ainda.'),
      el('button', { class: 'botao-secundario', onclick: simular }, `Simular arquivamento até 31/12/${corte.slice(0, 4) - 1}`));
  };
  const lerTudo = async () => {
    const lidos = await Promise.all(BANCOS_DA_SEPARACAO.map(n => lerBanco(n).catch(() => ({}))));
    return Object.fromEntries(BANCOS_DA_SEPARACAO.map((n, i) => [n, lidos[i]]));
  };
  async function simular() {
    area.replaceChildren(el('p', {}, 'Lendo os bancos…'));
    try {
      const r = separarArquivoMorto(await lerTudo(), corte);
      const c = r.contagem;
      if (!c.pacientes && !c.internacoes && !c.culturas) { area.replaceChildren(el('p', {}, 'Nada anterior ao corte para arquivar.')); return; }
      area.replaceChildren(
        el('p', {}, `Sairiam do banco do dia a dia: ${fmtInt(c.internacoes)} internações, ${fmtInt(c.pacientes)} cadastros, `
          + `${fmtInt(c.culturas)} culturas (${fmtInt(c.sensibilidade)} linhas de antibiograma), anteriores a ${corte.split('-').reverse().join('/')}.`),
        el('div', { class: 'linha-botoes' },
          el('button', { class: 'botao-primario', onclick: executar }, 'Arquivar agora (com backup)'),
          el('button', { class: 'botao-secundario', onclick: desenhar }, 'Cancelar')));
    } catch (e) { area.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Erro: ' + e.message)); }
  }
  async function executar() {
    if (!confirm('Arquivar os anos antigos agora? Confirme que mais ninguém está com o aplicativo aberto.')) return;
    area.replaceChildren(el('p', {}, 'Arquivando… não feche a página.'));
    try {
      const r = await comTrava(['pacientes', 'culturas'], async () => {
        const bancos = await lerTudo();
        const sep = separarArquivoMorto(bancos, corte);
        await salvarBackup(['pacientes', 'culturas'], 'arquivo-morto',
          { operacao: 'arquivo morto', corte, por: app.usuario, em: agoraCurto(), contagem: sep.contagem });
        /* arquivo morto PRIMEIRO: se algo falhar no meio, o pior caso é linha repetida
           (ativo + arquivo), nunca linha perdida */
        await gravarArquivoMorto('pacientes', lote, sep.morto.pacientes);
        await gravarArquivoMorto('culturas', lote, sep.morto.culturas);
        await gravarBanco('pacientes', Object.assign({}, bancos.pacientes, sep.ativo.pacientes));
        await gravarBanco('culturas', Object.assign({}, bancos.culturas, sep.ativo.culturas));
        return sep.contagem;
      });
      area.replaceChildren(el('p', {}, `Arquivado: ${fmtInt(r.internacoes)} internações, ${fmtInt(r.pacientes)} cadastros e `
        + `${fmtInt(r.culturas)} culturas foram para arquivo/ (lote ${lote}). Backup em backups/arquivo-morto/.`));
    } catch (e) { area.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Não arquivado: ' + e.message)); }
  }
  desenhar();
  return carta;
}

/* Reconciliação das internações pelas passagens (05/12/2026): altas inferidas e data de
   internação pela 1ª passagem/cirurgia — ver reconciliarInternacoes (importacao.js). Roda
   sozinha a cada importação do 2536 e da foto; aqui dá para simular e aplicar de uma vez. */
function montarReconciliarInternacoes() {
  const area = el('div', {});
  const carta = el('div', { class: 'cartao' },
    el('h2', {}, '🧹 Internações: altas e datas pelas passagens'),
    el('p', { class: 'texto-suave' },
      'Nenhum relatório da rotina traz a alta, e a foto grava a internação com a data da foto. Com as passagens por setor (2536 e foto), o app infere: '
      + 'internação começa na 1ª passagem (ou na cirurgia do atendimento, se anterior); alta registrada antes da última passagem fechada é adiada; '
      + 'sem alta, a saída da última unidade há 2+ dias vira alta ("inferida: saída da última unidade"), e ausência do censo há 7+ dias (3+ se o paciente reinternou) também ("inferida: ausente do censo"). '
      + 'Óbitos não mudam. Isso passa a rodar a cada importação do 2536 e da foto; aqui você simula e aplica no banco inteiro, com backup.'),
    el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-secundario', onclick: simular }, 'Simular')), area);
  const resumo = r => `${fmtInt(r.dataInternacaoCorrigida)} data(s) de internação recuada(s) · ${fmtInt(r.altasAdiadas)} alta(s) adiada(s) · ${fmtInt(r.altasPorSaida)} alta(s) pela saída da última unidade · ${fmtInt(r.altasPorAusencia)} pela ausência do censo`;
  const lerTudo = async () => ({ pac: await lerBanco('pacientes'), den: await lerBanco('denominadores').catch(() => ({ passagem_setor: [] })), cir: await lerBanco('cirurgias').catch(() => ({ cirurgias: [] })) });
  async function simular() {
    area.replaceChildren(el('p', {}, 'Lendo os bancos…'));
    try {
      const b = await lerTudo();
      const r = reconciliarInternacoes(b.pac.internacoes || [], b.den.passagem_setor || [], { hoje: hojeISO(), cirurgias: b.cir.cirurgias || [] });
      const abertasAntes = (b.pac.internacoes || []).filter(i => !String(i.DataAlta || '').trim()).length;
      const abertasDepois = r.internacoes.filter(i => !String(i.DataAlta || '').trim()).length;
      area.replaceChildren(
        el('p', {}, `Faria: ${resumo(r)}. Internações abertas: ${fmtInt(abertasAntes)} → ${fmtInt(abertasDepois)}.`),
        r.exemplos.length ? el('details', {}, el('summary', {}, 'Exemplos'), el('ul', { class: 'texto-suave' }, r.exemplos.map(x => el('li', {}, x)))) : null,
        el('div', { class: 'linha-botoes' },
          el('button', { class: 'botao-primario', onclick: executar }, 'Aplicar agora (com backup)'),
          el('button', { class: 'botao-secundario', onclick: () => area.replaceChildren() }, 'Cancelar')));
    } catch (e) { area.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Erro: ' + e.message)); }
  }
  async function executar() {
    if (!confirm('Aplicar a reconciliação das internações agora? Confirme que mais ninguém está gravando no aplicativo.')) return;
    area.replaceChildren(el('p', {}, 'Aplicando… não feche a página.'));
    try {
      const r = await comTrava(['pacientes'], async () => {
        const b = await lerTudo();
        const rr = reconciliarInternacoes(b.pac.internacoes || [], b.den.passagem_setor || [], { hoje: hojeISO(), cirurgias: b.cir.cirurgias || [] });
        await salvarBackup(['pacientes'], 'reconciliar-internacoes', { operacao: 'reconciliar internações', por: app.usuario, em: agoraCurto(), contagem: { dataInternacaoCorrigida: rr.dataInternacaoCorrigida, altasAdiadas: rr.altasAdiadas, altasPorSaida: rr.altasPorSaida, altasPorAusencia: rr.altasPorAusencia } });
        await gravarBanco('pacientes', Object.assign({}, b.pac, { internacoes: rr.internacoes }));
        return rr;
      });
      area.replaceChildren(el('p', {}, `Aplicado: ${resumo(r)}. Backup em backups/reconciliar-internacoes/.`));
    } catch (e) { area.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Não aplicado: ' + e.message)); }
  }
  return carta;
}

/* Reparo do código de pessoa do 2536 gravado como prontuário (06/12/2026) — ver
   repararCodigoPessoa em importacao.js. Lê todos os bancos com coluna Prontuario, simula e
   aplica com backup. Fica pendente o que ainda não tem censo (50023/391): rodar de novo depois. */
function montarRepararCodigoPessoa() {
  const area = el('div', {});
  const BANCOS = ['pacientes', 'denominadores', 'culturas', 'antibioticos', 'iras', 'cirurgias', 'isolamentos', 'sepse', 'dispositivos', 'evolucoes', 'evolucoes_historico', 'uti', 'sinan'];
  const carta = el('div', { class: 'cartao' },
    el('h2', {}, '🪪 Prontuário × código de pessoa (2536)'),
    el('p', { class: 'texto-suave' },
      'A coluna "Prontuário" do relatório 2536 não é o prontuário: é outro identificador do Tasy (código da pessoa). Até 06/12/2026 o app a tratou como prontuário — '
      + 'criou cadastros com o número errado e, pela foto 2396, internações, culturas e prescrições ligadas a eles. Este reparo move o código para a coluna própria das passagens, '
      + 'religa cada registro ao prontuário verdadeiro (pelo atendimento no censo), funde as internações duplicadas e remove os cadastros errados. '
      + 'O que ainda não tem censo fica pendente: importe o 2655 por período e o 391 e rode de novo.'),
    el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-secundario', onclick: simular }, 'Simular')), area);
  const resumo = r => `${fmtInt(r.codigos)} código(s) do 2536 · ${fmtInt(r.passagensMovidas)} passagem(ns) corrigida(s) · internações: ${fmtInt(r.internacoesFundidas)} fundida(s), ${fmtInt(r.internacoesRenumeradas)} renumerada(s), ${fmtInt(r.internacoesProvisorias)} provisória(s) AT- · `
    + `cadastro: ${fmtInt(r.cadastrosRemovidos)} removido(s), ${fmtInt(r.cadastrosRenumerados)} renumerado(s), ${fmtInt(r.cadastrosSemUso || 0)} sem uso retirado(s), ${fmtInt(r.cadastrosPendentes)} pendente(s) · registros religados: ${Object.entries(r.registros).map(([k, v]) => k + ' ' + fmtInt(v)).join(', ') || 'nenhum'} · ${fmtInt(r.registrosPendentes)} pendente(s)`;
  const lerTudo = async () => { const b = {}; for (const n of BANCOS) b[n] = await lerBanco(n).catch(() => null); for (const n of Object.keys(b)) if (!b[n]) delete b[n]; return b; };
  async function simular() {
    area.replaceChildren(el('p', {}, 'Lendo os bancos…'));
    try {
      const b = await lerTudo();
      const r = repararCodigoPessoa(JSON.parse(JSON.stringify(b)));
      area.replaceChildren(el('p', {}, 'Faria: ' + resumo(r) + '.'),
        r.exemplos.length ? el('details', {}, el('summary', {}, 'Exemplos'), el('ul', { class: 'texto-suave' }, r.exemplos.map(x => el('li', {}, x)))) : null,
        el('div', { class: 'linha-botoes' },
          el('button', { class: 'botao-primario', onclick: executar }, 'Aplicar agora (com backup)'),
          el('button', { class: 'botao-secundario', onclick: () => area.replaceChildren() }, 'Cancelar')));
    } catch (e) { area.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Erro: ' + e.message)); }
  }
  async function executar() {
    if (!confirm('Aplicar o reparo do código de pessoa agora? Confirme que mais ninguém está gravando no aplicativo.')) return;
    area.replaceChildren(el('p', {}, 'Aplicando… não feche a página.'));
    try {
      const r = await comTrava(BANCOS, async () => {
        const b = await lerTudo();
        const rr = repararCodigoPessoa(b);
        const tocados = ['pacientes', 'denominadores', ...new Set(Object.keys(rr.registros).map(k => k.split('.')[0]))].filter(n => b[n]);
        await salvarBackup(tocados, 'reparar-codigo-pessoa', { operacao: 'reparar código de pessoa do 2536', por: app.usuario, em: agoraCurto(), contagem: { ...rr, exemplos: undefined } });
        for (const n of tocados) await gravarBanco(n, b[n]);
        return rr;
      });
      area.replaceChildren(el('p', {}, 'Aplicado: ' + resumo(r) + '. Backup em backups/reparar-codigo-pessoa/.'));
    } catch (e) { area.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Não aplicado: ' + e.message)); }
  }
  return carta;
}

/* Outro estabelecimento (07/12/2026): o Tasy atende três hospitais e os relatórios vêm sem filtro;
   até a TI filtrar, o app retira do banco o que entrou com setor de outro hospital. */
function montarRemoverOutroEstabelecimento() {
  const area = el('div', {});
  const BANCOS = ['pacientes', 'denominadores', 'antibioticos', 'culturas', 'iras', 'cirurgias', 'isolamentos', 'sepse', 'dispositivos', 'evolucoes', 'evolucoes_historico', 'uti', 'sinan'];
  const carta = el('div', { class: 'cartao' },
    el('h2', {}, '🏥 Pacientes de outro estabelecimento'),
    el('p', { class: 'texto-suave' }, 'O 2536, a foto 2396 e o 2365 trazem também os outros hospitais do mesmo Tasy ("Unidade 01 - Guarita", "UTI", "Pronto Socorro - SUS", "CLINICA CIRURGICA"…). '
      + 'Este reparo retira passagens, internações e prescrições com setor de outro estabelecimento, e o cadastro desses pacientes quando nada mais os referencia. As importações novas já deixam esses setores de fora.'),
    el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-secundario', onclick: simular }, 'Simular')), area);
  const resumo = r => `${fmtInt(r.passagens)} passagem(ns), ${fmtInt(r.internacoes)} internação(ões), ${fmtInt(r.prescricoes)} prescrição(ões), ${fmtInt(r.outros || 0)} evolução(ões)/sinais vitais/consumo e ${fmtInt(r.cadastros)} cadastro(s) retirados (${fmtInt(r.cadastrosMantidos)} cadastro(s) mantidos por terem outros registros)`;
  const lerTudo = async () => { const b = {}; for (const n of BANCOS) b[n] = await lerBanco(n).catch(() => null); for (const n of Object.keys(b)) if (!b[n]) delete b[n]; return b; };
  async function simular() {
    area.replaceChildren(el('p', {}, 'Lendo os bancos…'));
    try {
      const r = removerOutroEstabelecimento(JSON.parse(JSON.stringify(await lerTudo())));
      area.replaceChildren(el('p', {}, 'Faria: ' + resumo(r) + '.'),
        r.exemplos.length ? el('details', {}, el('summary', {}, 'Exemplos'), el('ul', { class: 'texto-suave' }, r.exemplos.map(x => el('li', {}, x)))) : null,
        el('div', { class: 'linha-botoes' }, el('button', { class: 'botao-primario', onclick: executar }, 'Aplicar agora (com backup)'),
          el('button', { class: 'botao-secundario', onclick: () => area.replaceChildren() }, 'Cancelar')));
    } catch (e) { area.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Erro: ' + e.message)); }
  }
  async function executar() {
    if (!confirm('Retirar do banco os registros de outro estabelecimento? Confirme que mais ninguém está gravando no aplicativo.')) return;
    area.replaceChildren(el('p', {}, 'Aplicando… não feche a página.'));
    try {
      const GRAVA = ['pacientes', 'denominadores', 'antibioticos', 'evolucoes', 'evolucoes_historico'];
      const r = await comTrava(GRAVA, async () => {
        const b = await lerTudo();
        const rr = removerOutroEstabelecimento(b);
        await salvarBackup(GRAVA, 'outro-estabelecimento', { operacao: 'retirar outro estabelecimento', por: app.usuario, em: agoraCurto(), contagem: { ...rr, exemplos: undefined } });
        for (const n of GRAVA) if (b[n]) await gravarBanco(n, b[n]);
        return rr;
      });
      area.replaceChildren(el('p', {}, 'Aplicado: ' + resumo(r) + '. Backup em backups/outro-estabelecimento/.'));
    } catch (e) { area.replaceChildren(el('p', { class: 'aviso-erro-texto' }, 'Não aplicado: ' + e.message)); }
  }
  return carta;
}

/* Planilha do Google dos miniapps (decisão de 03/10/2026): higiene das mãos e decisão de
   ATB vão do celular direto para uma planilha no Drive da CCIH (Apps Script), e o
   aplicativo puxa de lá — sem importar arquivo. URL e segredo ficam na aba meta do
   config.xlsx, como o e-mail da CCIH. */
async function montarPlanilhaGoogle() {
  const cfg = await sincronizacaoGoogle.config();
  const meta = (await lerBanco('config').catch(() => ({}))).meta || [];
  const campo = (rotulo, valor, attrs) => {
    const input = el('input', Object.assign({ type: 'text', value: valor || '' }, attrs || {}));
    return [el('label', {}, rotulo, input), input];
  };
  const [lUrl, iUrl] = campo('URL do app da Web (termina em /exec)', cfg.url, { placeholder: 'https://script.google.com/macros/s/…/exec' });
  const [lSeg, iSeg] = campo('Segredo (o mesmo da propriedade SEGREDO do script)', cfg.segredo, { type: 'password', autocomplete: 'new-password' });
  const [lEmail, iEmail] = campo('E-mail da CCIH (destino quando o envio direto falha)', cfg.email, { placeholder: 'ccih@…' });
  const status = el('p', { class: 'texto-suave' }, sincronizacaoConfigurada(cfg) ? 'Configurado.' : 'Ainda não configurado — os miniapps saem por CSV + e-mail e a entrada é pela aba Importar.');
  /* Médicos no celular: o script serve o miniapp por https (iPhone inclusive) e responde
     à busca do paciente na lista de internados publicada daqui. */
  const urlMedicos = sincronizacaoConfigurada(cfg) ? urlAppMedicos(cfg, 'decisao-atb') : '';
  const internadosEm = (meta.find(l => l.Chave === 'internados_publicados_em') || {}).Valor || '';
  const statusInternados = el('span', { class: 'texto-suave' }, internadosEm ? `lista publicada em ${internadosEm}` : 'lista de internados ainda não publicada');
  const blocoMedicos = urlMedicos ? el('div', { style: 'display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-top:8px' },
    qrDe(urlMedicos, 'Decisão ATB para os médicos'),
    el('div', { style: 'max-width:520px' },
      el('strong', {}, 'Decisão de ATB para os médicos (abre no navegador do celular, iPhone inclusive) — um link por protocolo'),
      el('ul', { class: 'texto-suave', style: 'word-break:break-all;margin:4px 0' },
        (typeof MINIAPPS_PARA_PASTA !== 'undefined' ? MINIAPPS_PARA_PASTA : []).filter(m => m.protocolo).map(m =>
          el('li', {}, m.titulo + ': ', el('a', { href: urlAppMedicos(cfg, m.arquivo.replace(/\.html$/, '')), target: '_blank' }, urlAppMedicos(cfg, m.arquivo.replace(/\.html$/, '')))))),
      el('p', { class: 'texto-suave' }, 'O médico entra com CRM + senha cadastrados pela CCIH na aba "medicos" da planilha (colunas CRM, Nome, Senha, Ativo — o cabeçalho nasce no "Testar conexão"); '
        + 'o CRM vai em cada decisão registrada, junto com o ID do fluxo e as versões do protocolo e do miniapp. '
        + 'A busca do paciente usa a lista de internados publicada daqui (automática a cada foto 2396). Requer "☁ Publicar miniapps" com decisao-atb.html na pasta do Drive.'),
      el('div', { class: 'linha-botoes' },
        el('button', { class: 'botao-secundario', onclick: async e => {
          e.target.disabled = true; statusInternados.textContent = 'Publicando…';
          try { const r = await sincronizacaoGoogle.publicarInternados(); statusInternados.textContent = `lista de ${fmtInt(r.total)} internados publicada em ${r.atualizadoEm}`; }
          catch (err) { statusInternados.className = 'aviso-erro-texto'; statusInternados.textContent = 'Erro: ' + err.message; }
          e.target.disabled = false;
        } }, 'Publicar lista de internados agora'), statusInternados))) : null;
  const ultimas = el('ul', { class: 'texto-suave' }, TIPOS_SINCRONIZAVEIS.map(t => {
    const em = (meta.find(l => l.Chave === 'sync_' + t.tipo + '_em') || {}).Valor || '';
    return el('li', {}, `${t.rotulo}: ${em ? 'última sincronização ' + em : 'nunca sincronizado'}`);
  }));
  const salvar = async () => {
    await sincronizacaoGoogle.gravarMeta({ envio_url: iUrl.value.trim(), envio_segredo: iSeg.value.trim(), email_ccih: iEmail.value.trim() });
    status.className = 'texto-suave';
    status.textContent = sincronizacaoConfigurada(await sincronizacaoGoogle.config())
      ? 'Salvo no config.xlsx. Grave de novo os miniapps na pasta espelhada para levarem a URL e o segredo.'
      : 'Salvo, mas incompleto: a URL precisa terminar em /exec e o segredo não pode ficar vazio.';
  };
  const resultado = el('div', {});
  return el('div', { class: 'cartao' },
    el('h2', {}, '☁ Planilha do Google (miniapps)'),
    el('p', { class: 'texto-suave' },
      'Higiene das mãos e decisão de ATB não carregam dado sensível: os miniapps enviam direto para um Apps Script que grava numa planilha do Google '
      + 'no Drive da CCIH (espelhada, legível pela equipe), e o aplicativo puxa de lá o que chegou — mesma deduplicação da importação, sem arquivo. '
      + 'O script está em scripts/apps-script-recebimento.gs, com o passo a passo de implantação no cabeçalho.'),
    el('div', { class: 'linha-campos', style: 'flex-direction:column;align-items:stretch;gap:6px' }, lUrl, lSeg, lEmail),
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: salvar }, 'Salvar'),
      el('button', { class: 'botao-secundario', onclick: async () => {
        await salvar(); status.textContent = 'Testando…';
        try { const r = await sincronizacaoGoogle.testar(); status.className = r.ok ? 'texto-suave' : 'aviso-erro-texto'; status.textContent = r.mensagem; }
        catch (e) { status.className = 'aviso-erro-texto'; status.textContent = 'Sem resposta do Apps Script: ' + e.message; }
      } }, 'Testar conexão'),
      el('button', { class: 'botao-secundario', onclick: async () => {
        resultado.replaceChildren(el('p', { class: 'texto-suave' }, 'Sincronizando…'));
        const r = await sincronizacaoGoogle.sincronizar();
        resultado.replaceChildren(el('ul', {}, r.map(x => el('li', { class: x.ok ? '' : 'aviso-erro-texto' }, x.texto))));
      } }, '☁ Sincronizar agora')),
    status, ultimas, resultado, blocoMedicos);
}

/* Botão de sincronização para a aba de cada miniapp (Higiene, Decisão ATB): puxa da
   planilha do Google e recarrega a aba. Só aparece com a planilha configurada. */
async function cartaoSincronizarMiniapp(tipo, abaId) {
  if (!(await sincronizacaoGoogle.configurada())) return null;
  const info = TIPOS_SINCRONIZAVEIS.find(t => t.tipo === tipo) || { rotulo: tipo };
  const status = el('span', { class: 'texto-suave' });
  const meta = (await lerBanco('config').catch(() => ({}))).meta || [];
  const em = (meta.find(l => l.Chave === 'sync_' + tipo + '_em') || {}).Valor || '';
  status.textContent = em ? 'última sincronização ' + em : 'nunca sincronizado';
  return el('div', { class: 'cartao', style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap' },
    el('button', { class: 'botao-primario', onclick: async e => {
      e.target.disabled = true; status.textContent = 'Sincronizando…';
      const [r] = await sincronizacaoGoogle.sincronizar([tipo]);
      if (r.ok) navegar(abaId);
      else { status.className = 'aviso-erro-texto'; status.textContent = r.texto; e.target.disabled = false; }
    } }, `☁ Sincronizar ${info.rotulo.toLowerCase()} com a planilha do Google`),
    status);
}

/* Pasta espelhada + tablet Android da CCIH (decisão de 03/10/2026): os miniapps são
   gravados pelo próprio aplicativo na pasta de publicação, com os vocabulários do hospital,
   e abertos no tablet pelo Chrome — sem hospedagem. */
function montarMiniappsNaPasta() {
  const status = el('p', { class: 'texto-suave' });
  const infoPasta = el('span', { class: 'texto-suave' });
  publicacao.restaurar().then(h => { infoPasta.textContent = h ? `pasta: ${h.name}` : 'pasta ainda não definida'; }).catch(() => {});
  const gravarTodos = async () => {
    status.className = 'texto-suave';
    try {
      /* URL do Apps Script e segredo (Planilha do Google) vão dentro dos miniapps: é o que
         faz o envio cair direto na planilha em vez de pedir e-mail. E, com a planilha
         configurada, o destino dos arquivos é o Drive da CCIH pelo próprio script — os
         terminais da CCIH não têm cliente do Drive para espelhar pasta. */
      const cfgSync = await sincronizacaoGoogle.config();
      const viaDrive = sincronizacaoConfigurada(cfgSync);
      if (!viaDrive && !publicacao.handle) await publicacao.restaurar();
      if (!viaDrive && !publicacao.handle) await publicacao.escolher();
      if (!viaDrive) infoPasta.textContent = 'pasta: ' + publicacao.handle.name;
      const vocab = { setores: config.vocabulario.setores, antibioticos: config.vocabulario.antibioticos };
      const instalacao = instalacaoParaMiniapps(cfgSync);
      const gravados = [];
      let pastaDrive = '';
      for (const m of MINIAPPS_PARA_PASTA) {
        const html = montarMiniappParaPasta(m.arquivo, vocab, instalacao);
        if (viaDrive) { status.textContent = `Enviando ${m.arquivo} para o Drive da CCIH…`; pastaDrive = (await sincronizacaoGoogle.publicarNoDrive(m.arquivo, html)).pasta; }
        else await publicacao.gravar(m.arquivo, html);
        gravados.push(m.arquivo);
      }
      status.textContent = (viaDrive ? `Publicados no Drive da CCIH (pasta "${pastaDrive}"): ` : `Gravados em "${publicacao.handle.name}": `)
        + `${gravados.join(', ')} — com ${config.vocabulario.setores.length} setores e ${config.vocabulario.antibioticos.length} antibióticos do hospital`
        + (viaDrive ? ', enviando direto para a planilha do Google. ' : '. Sem planilha do Google configurada: o envio sai por CSV + e-mail. ')
        + 'No tablet, abra pelo app do Drive → ⋮ → Abrir com → Chrome.';
    } catch (e) {
      if (e && e.name !== 'AbortError') { status.className = 'aviso-erro-texto'; status.textContent = 'Erro ao gravar: ' + e.message; }
    }
  };
  return el('div', { class: 'cartao' },
    el('h2', {}, '📁 Miniapps no Drive da CCIH (tablet)'),
    el('p', { class: 'texto-suave' },
      'Publica os miniapps na pasta "Miniapps" do Drive da CCIH através do Apps Script (com a planilha do Google configurada acima) — '
      + 'sem precisar de cliente do Drive no computador, que nos terminais da CCIH não existe. Sem a planilha configurada, grava na pasta de publicação local. '
      + 'É a mesma pasta onde vão a visita à UTI com a lista cifrada e a avaliação de antimicrobianos. Um tablet Android dedicado abre os arquivos pelo Chrome e funciona offline; '
      + 'nenhum arquivo fica em site público. Repita quando o vocabulário de setores/antibióticos mudar ou o aplicativo for atualizado.'),
    el('ul', { class: 'texto-suave' }, MINIAPPS_PARA_PASTA.map(m => el('li', {}, `${m.titulo} — ${m.arquivo}`)),
      el('li', {}, 'Visita à UTI com a lista cifrada — visita-uti-cifrada.html (aba UTI, "Gerar e publicar")'),
      el('li', {}, 'Avaliação de antimicrobianos — avaliacao-antimicrobianos.html (aba Antibióticos, "Gerar e publicar")')),
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: gravarTodos }, '☁ Publicar miniapps'),
      el('button', { class: 'botao-secundario', onclick: async () => {
        try { const h = await publicacao.escolher(); infoPasta.textContent = 'pasta: ' + h.name; } catch (e) { /* cancelado */ }
      } }, 'Escolher pasta local (sem planilha)'),
      infoPasta),
    status);
}

/* Destino na web das páginas cifradas (miniapp da visita com a lista, avaliação remota):
   repositório do GitHub com Pages ligado. O token fica só neste navegador. */
function montarPublicacaoWeb() {
  const cfg = publicacaoWeb.ler();
  const campo = (rotulo, valor, attrs) => {
    const input = el('input', Object.assign({ type: 'text', value: valor || '' }, attrs || {}));
    return [el('label', {}, rotulo, input), input];
  };
  const [lRepo, iRepo] = campo('Repositório (dono/nome)', cfg.repo, { placeholder: 'ex.: Rog7207/ccih-miniapps' });
  const [lBranch, iBranch] = campo('Branch', cfg.branch);
  const [lPasta, iPasta] = campo('Pasta no repositório (opcional)', cfg.pasta, { placeholder: 'ex.: miniapps' });
  const [lUrl, iUrl] = campo('URL base das páginas (opcional)', cfg.urlBase, { placeholder: 'vazio = https://dono.github.io/nome' });
  const [lToken, iToken] = campo('Token do GitHub (granularidade fina, só "Contents: read and write" neste repositório)', cfg.token, { type: 'password', autocomplete: 'new-password' });
  const status = el('p', { class: 'texto-suave' }, publicacaoWeb.configurada() ? `Configurado. Páginas em ${cfg.urlBase}/${cfg.pasta ? cfg.pasta + '/' : ''}` : 'Ainda não configurado — o botão "Gerar e publicar" da aba UTI grava na pasta de publicação local.');
  const salvar = () => {
    const c = publicacaoWeb.gravar({ repo: iRepo.value, branch: iBranch.value, pasta: iPasta.value, urlBase: iUrl.value, token: iToken.value });
    iUrl.value = c.urlBase;
    status.className = 'texto-suave';
    status.textContent = publicacaoWeb.configurada() ? `Salvo neste navegador. Páginas em ${c.urlBase}/${c.pasta ? c.pasta + '/' : ''}` : 'Salvo, mas incompleto: faltam repositório (dono/nome) e/ou token.';
  };
  return el('div', { class: 'cartao' },
    el('h2', {}, '🌐 Publicação na web (abre no iPhone)'),
    el('p', { class: 'texto-suave' },
      'No iPhone um arquivo HTML baixado não roda — só funciona servido por https. Com isto configurado, "Gerar e publicar" na aba UTI '
      + 'envia o miniapp da visita (com a lista dos leitos CIFRADA) para um site estático de endereço fixo: o celular abre o link e digita a senha. '
      + 'O repositório só recebe páginas cifradas ou miniapps sem dado de paciente, por isso pode ser público. O token fica só neste navegador.'),
    el('div', { class: 'linha-campos', style: 'flex-direction:column;align-items:stretch;gap:6px' }, lRepo, lBranch, lPasta, lUrl, lToken),
    el('div', { class: 'linha-botoes' },
      el('button', { class: 'botao-primario', onclick: salvar }, 'Salvar'),
      el('button', { class: 'botao-secundario', onclick: async () => {
        salvar();
        status.textContent = 'Testando…';
        try { const r = await publicacaoWeb.testar(); status.className = r.ok ? 'texto-suave' : 'aviso-erro-texto'; status.textContent = r.mensagem; }
        catch (e) { status.className = 'aviso-erro-texto'; status.textContent = 'Sem resposta do GitHub: ' + e.message; }
      } }, 'Testar conexão')),
    status,
    el('details', {}, el('summary', { class: 'texto-suave' }, 'Como preparar (uma vez)'),
      el('ol', { class: 'texto-suave' },
        el('li', {}, 'No GitHub, criar um repositório (pode ser público) só para estas páginas, ex.: ccih-miniapps.'),
        el('li', {}, 'Settings → Pages → Source: "Deploy from a branch", branch main, pasta /(root). O site fica em https://dono.github.io/nome/.'),
        el('li', {}, 'Settings → Developer settings → Fine-grained tokens → Generate: só este repositório, permissão Contents: Read and write. Colar acima.'),
        el('li', {}, 'Opcional: colocar nesse repositório também os miniapps públicos (node scripts/montar-miniapps.js --publico) — assim higiene, decisão de ATB e visita também abrem no iPhone.'))));
}

/* Os links apontam para os arquivos DENTRO da pasta do projeto sincronizada com o Drive
   (Aplicativo CCIH online/miniapps), e não para cópias avulsas: assim, toda vez que os
   miniapps são reconstruídos aqui, a sincronização publica a versão nova sozinha e o
   mesmo QR code continua valendo. Nada de subir arquivo à mão. */
/* O catálogo vive em js/miniapps-catalogo.js — mesma fonte da página de QR codes
   (miniapps/apps.html). Acrescentar um miniapp lá o faz aparecer nos dois lugares. */
const APPS_DISTRIBUICAO = CATALOGO_MINIAPPS;

/* Endereço que o Android resolve abrindo o Chrome, e não o aplicativo do Drive — é o que
   tira a página da pré-visualização, onde o JavaScript não roda. Fora do Android o
   endereço não significa nada, por isso continua sendo uma opção e não o padrão. */
function linkForcandoChrome(url) {
  return 'intent://' + url.replace(/^https:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;end';
}

function qrDe(url, rotulo) {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return el('img', { src: qr.createDataURL(4, 8), alt: 'QR ' + rotulo,
      style: 'width:160px;height:160px;image-rendering:pixelated' });
  } catch (e) {
    return el('p', { class: 'aviso-erro-texto' }, 'QR indisponível: ' + e.message);
  }
}

/* Cartão de UM miniapp (QR + WhatsApp + link), para ficar na ABA correspondente — cada
   miniapp mora no seu painel (higiene na aba Higiene, etc.), não mais em Configurações.
   `item` é uma entrada de CATALOGO_MINIAPPS. */
function cartaoMiniapp(item) {
  if (!item) return null;
  const cabecalho = [el('h2', {}, '📱 ' + item.titulo + ' (celular)'),
    el('p', { class: 'texto-suave' }, item.descricao || '')];
  if (!item.url) {
    return el('div', { class: 'cartao' }, ...cabecalho,
      el('p', { class: 'texto-suave' }, 'Ainda não publicado. Gere e publique o miniapp em '
        + 'Configurações → "Miniapps na pasta espelhada" e o QR code aparece aqui.'));
  }
  const aviso = el('span', { class: 'texto-suave' });
  const caixaQR = el('div', {}, qrDe(item.url, item.titulo));
  const legenda = el('p', { class: 'texto-suave', style: 'margin:2px 0' }, 'abre a página de download');
  let forcando = false;
  const alternarChrome = el('button', { class: 'botao-secundario', style: 'margin:4px;font-size:13px',
    onclick: e => {
      forcando = !forcando;
      caixaQR.replaceChildren(qrDe(forcando ? linkForcandoChrome(item.url) : item.url, item.titulo));
      legenda.textContent = forcando ? 'abre direto no Chrome (só Android)' : 'abre a página de download';
      e.target.textContent = forcando ? 'Usar QR comum' : 'QR que abre no Chrome';
    } }, 'QR que abre no Chrome');
  return el('div', { class: 'cartao' }, ...cabecalho,
    el('p', { class: 'texto-suave' }, 'Aponte a câmera do celular para o QR, ou envie o link pelo WhatsApp. '
      + 'No celular, o arquivo precisa ser BAIXADO e aberto no navegador (⋮ → Abrir com → Chrome) — a '
      + 'pré-visualização do Drive não executa nada.'),
    el('div', { style: 'text-align:center;max-width:220px' },
      caixaQR, legenda,
      el('div', {},
        el('button', { class: 'botao-secundario', style: 'margin:4px', onclick: () =>
          window.open('https://wa.me/?text=' + encodeURIComponent(item.mensagem + '\n' + item.url), '_blank') }, 'Enviar pelo WhatsApp'),
        item.arquivo === false ? null : alternarChrome,
        el('button', { class: 'botao-secundario', style: 'margin:4px', onclick: async () => {
          try { await navigator.clipboard.writeText(item.url); aviso.textContent = 'Link copiado.'; }
          catch (e) { aviso.textContent = item.url; }
        } }, 'Copiar link'), aviso)));
}
/* Acha a entrada do catálogo pelo título e devolve o cartão (ou null). */
function cartaoMiniappPorTitulo(titulo) {
  const cat = (typeof CATALOGO_MINIAPPS !== 'undefined' ? CATALOGO_MINIAPPS : []);
  return cartaoMiniapp(cat.find(m => m.titulo === titulo));
}

window.addEventListener('DOMContentLoaded', iniciar);
