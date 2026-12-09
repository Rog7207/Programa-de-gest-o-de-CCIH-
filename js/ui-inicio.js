/* Aba "Início" — "Bom dia, CCIH" (08/12/2026). Lê a edição vigente de inicio.edicoes e a
   desenha; registra a leitura do dia (é ela que decide se o Início abre sozinho no próximo
   acesso), as reações, a resposta da pergunta rápida e os comentários. Núcleo em inicio.js.
   Todo texto entra por el() (nó de texto, nunca HTML): o conteúdo da edição não executa nada. */

async function montarInicio(conteudo) {
  let banco;
  try { banco = await lerBanco('inicio'); }
  catch (e) { conteudo.append(el('div', { class: 'cartao aviso-erro' }, 'Erro ao ler o banco do Início: ' + e.message)); return; }
  const hoje = hojeISO();
  const vig = edicaoVigente(banco.edicoes || [], hoje);
  const area = el('div', { class: 'bd' });
  conteudo.append(area);

  if (!vig) {
    area.append(el('div', { class: 'bd-vazio' },
      el('h1', { class: 'bd-titulo' }, 'Bom dia, CCIH'),
      el('p', {}, 'Ainda não há edição publicada. Quando houver, ela aparece aqui no primeiro acesso de cada dia.')),
      blocoPublicar(conteudo));
    return;
  }
  const ed = vig.edicao;
  const idEd = vig.linha.ID_Edicao;

  /* leitura do dia: grava uma vez por pessoa, edição e dia */
  if (deveAbrirInicio(banco.leituras || [], app.usuario, hoje, idEd)) {
    comTrava(['inicio'], async () => {
      const b = await lerBanco('inicio');
      if (!deveAbrirInicio(b.leituras || [], app.usuario, hoje, idEd)) return;
      b.leituras = (b.leituras || []).concat([{ ID_Edicao: idEd, Usuario: app.usuario, Data: hoje, Em: agoraCurto() }]);
      await gravarBanco('inicio', b);
    }).catch(() => { /* trava de outro usuário: tenta no próximo acesso */ });
  }

  const estado = { reacoes: banco.reacoes || [], respostas: banco.respostas || [], comentarios: banco.comentarios || [] };
  const blocos = ed.blocos || [];
  const doTipo = t => blocos.filter(b => b.tipo === t);

  const fonte = f => f && (f.rotulo || f.url) ? el('div', { class: 'bd-fonte' }, 'Fonte: ',
    f.url ? el('a', { href: f.url, target: '_blank', rel: 'noopener' }, f.rotulo || f.url) : f.rotulo) : null;

  const reacoes = (bloco, tipos) => el('div', { class: 'bd-reacoes' }, tipos.map(tipo => {
    const cont = () => contarReacoes(estado.reacoes, idEd, bloco.id)[tipo] || 0;
    const rotulo = el('span', {}, String(cont()));
    const botao = el('button', { class: 'bd-reacao' + (reagiu(estado.reacoes, idEd, bloco.id, tipo, app.usuario) ? ' feita' : ''), type: 'button',
      onclick: async () => {
        botao.disabled = true;
        try {
          await comTrava(['inicio'], async () => {
            const b = await lerBanco('inicio');
            b.reacoes = alternarReacao(b.reacoes || [], idEd, bloco.id, tipo, app.usuario, agoraCurto());
            await gravarBanco('inicio', b);
            estado.reacoes = b.reacoes;
          });
          botao.classList.toggle('feita', reagiu(estado.reacoes, idEd, bloco.id, tipo, app.usuario));
          rotulo.textContent = String(cont());
        } catch (e) { alert('Não foi possível registrar: ' + e.message); }
        botao.disabled = false;
      } }, INICIO_REACOES[tipo] + ' · ', rotulo);
    return botao;
  }));

  const desenhar = {
    alerta: b => el('section', { class: 'bd-alerta', id: 'bd-' + b.id },
      el('div', { class: 'bd-selo' }, '!'),
      el('div', {},
        el('div', { class: 'bd-chapeu' }, b.chapeu || 'Alerta'),
        el('h2', {}, b.titulo),
        b.texto ? el('p', {}, b.texto) : null,
        (b.itens || []).length ? el('ul', {}, b.itens.map(i => el('li', {}, i))) : null,
        fonte(b.fonte))),
    artigo: b => el('article', { class: 'bd-cartao bd-artigo', id: 'bd-' + b.id },
      el('div', { class: 'bd-chapeu' }, b.chapeu || 'Você sabe?'),
      el('h2', {}, b.titulo),
      b.linhaFina ? el('p', { class: 'bd-linha-fina' }, b.linhaFina) : null,
      (b.paragrafos || []).map((p, i) => el('p', { class: i === 0 ? 'bd-abre' : '' }, p)),
      b.quadro ? el('div', { class: 'bd-quadro' }, el('b', {}, b.quadro.titulo || ''),
        el('ol', {}, (b.quadro.itens || []).map(i => el('li', {}, i)))) : null,
      fonte(b.fonte),
      reacoes(b, ['aprendi', 'cafe'])),
    pergunta: b => {
      const caixa = el('section', { class: 'bd-cartao', id: 'bd-' + b.id }, el('div', { class: 'bd-chapeu' }, 'Pergunta rápida'), el('h3', {}, b.pergunta));
      const explica = el('div', { class: 'bd-explica' });
      const botoes = b.opcoes.map((o, i) => el('button', { class: 'bd-opcao', type: 'button', onclick: () => responder(i) }, o));
      const mostrar = escolhida => {
        botoes.forEach((x, i) => { x.disabled = true; if (i === b.certa) x.classList.add('certa'); else if (i === escolhida) x.classList.add('errada'); });
        const pl = placarPergunta(estado.respostas, idEd, b.id);
        explica.replaceChildren(el('p', {}, b.explicacao || ''),
          el('p', { class: 'bd-meta' }, `${pl.certas} de ${pl.total} pessoa(s) da equipe acertaram.`));
      };
      const responder = async i => {
        botoes.forEach(x => { x.disabled = true; });
        try {
          await comTrava(['inicio'], async () => {
            const bb = await lerBanco('inicio');
            if (!respostaDe(bb.respostas || [], idEd, b.id, app.usuario)) {
              bb.respostas = (bb.respostas || []).concat([{ ID_Edicao: idEd, Bloco: b.id, Usuario: app.usuario, Opcao: String(i), Certa: i === b.certa ? 'S' : 'N', Em: agoraCurto() }]);
              await gravarBanco('inicio', bb);
            }
            estado.respostas = bb.respostas || [];
          });
        } catch (e) { /* mostra a resposta mesmo sem gravar */ }
        const r = respostaDe(estado.respostas, idEd, b.id, app.usuario);
        mostrar(r ? Number(r.Opcao) : i);
      };
      caixa.append(...botoes, explica);
      const ja = respostaDe(estado.respostas, idEd, b.id, app.usuario);
      if (ja) mostrar(Number(ja.Opcao));
      return caixa;
    },
    tabela: b => el('section', { class: 'bd-cartao bd-tabela', id: 'bd-' + b.id },
      el('div', { class: 'bd-chapeu' }, b.chapeu || ''),
      el('h3', {}, b.titulo),
      b.texto ? el('p', { class: 'bd-meta' }, b.texto) : null,
      el('div', { class: 'bd-rolagem' }, el('table', {},
        el('thead', {}, el('tr', {}, (b.colunas || []).map(c => el('th', {}, c)))),
        el('tbody', {}, (b.linhas || []).map(l => el('tr', {}, l.map(c => el('td', {}, String(c).split('\n').flatMap((t, i) => i ? [el('br', {}), t] : [t])))))))),
      b.nota ? el('div', { class: 'bd-tarefa' }, b.nota) : null,
      fonte(b.fonte)),
    noticia: b => el('article', { class: 'bd-cartao bd-noticia bd-' + (b.tom || 'neutra'), id: 'bd-' + b.id },
      el('div', { class: 'bd-chapeu' }, b.chapeu || ''),
      el('h3', {}, b.titulo),
      b.numero ? el('div', { class: 'bd-numero' }, b.numero) : null,
      b.numeroLegenda ? el('p', { class: 'bd-meta', style: 'margin-top:0' }, b.numeroLegenda) : null,
      (b.paragrafos || []).map(p => el('p', {}, p)),
      b.nota ? el('p', { class: 'bd-meta' }, b.nota) : null,
      fonte(b.fonte),
      reacoes(b, ['util']))
  };

  const cabecalho = el('header', {},
    el('div', { class: 'bd-cabeca' },
      xicaraSVG(),
      el('div', {}, el('h1', { class: 'bd-titulo' }, ed.titulo || 'Bom dia, CCIH'),
        el('div', { class: 'bd-sub' }, ed.subtitulo || 'Cinco minutos de leitura para começar o dia, com o café ainda quente.')),
      el('div', { class: 'bd-edicao' }, el('b', {}, dataPorExtenso(ed.data)),
        el('br', {}), (ed.numero ? `Edição nº ${ed.numero}` : 'Edição') + (ed.proxima ? ` · a próxima sai ${dataCurta(ed.proxima)}` : ''))),
    el('nav', { class: 'bd-indice' }, el('span', {}, 'Nesta edição:'),
      blocos.filter(b => b.tipo !== 'pergunta').map(b => el('a', { href: '#', onclick: e => { e.preventDefault(); const alvo = document.getElementById('bd-' + b.id); if (alvo) alvo.scrollIntoView({ behavior: 'smooth' }); } }, b.indice || b.titulo))));

  const lateral = [...doTipo('pergunta'), ...doTipo('tabela')];
  area.append(cabecalho,
    ...doTipo('alerta').map(desenhar.alerta),
    el('div', { class: lateral.length ? 'bd-grade' : '' },
      el('div', {}, doTipo('artigo').map(desenhar.artigo)),
      lateral.length ? el('aside', {}, lateral.map(b => desenhar[b.tipo](b))) : null),
    doTipo('noticia').length ? el('div', { class: 'bd-dupla' }, doTipo('noticia').map(desenhar.noticia)) : null,
    el('section', { class: 'bd-cartao bd-mural' },
      el('div', { class: 'bd-moldura' }, camaraSVG()),
      el('div', {},
        el('div', { class: 'bd-chapeu' }, 'Da nossa equipe'),
        el('h3', {}, 'Este espaço é de vocês'),
        el('p', {}, 'Uma visita a um setor, uma auditoria, uma reunião, uma conquista. Uma foto e duas linhas já bastam. Lembrete: nenhum paciente na foto, nem ao fundo, e só quem concordou em aparecer.'),
        el('button', { class: 'botao-primario', type: 'button', disabled: '' }, 'Postar uma foto (em breve)'))),
    blocoComentarios(),
    el('footer', { class: 'bd-pe' },
      el('span', {}, `Edição preparada a partir de fontes oficiais${ed.fontes ? ': ' + ed.fontes : ''}.`),
      el('a', { href: '#', onclick: e => { e.preventDefault(); navegar('painel'); } }, 'Ir para o Painel →')),
    blocoPublicar(conteudo));

  function blocoComentarios() {
    const lista = el('div', {});
    const desenharLista = () => lista.replaceChildren(...estado.comentarios.filter(c => String(c.ID_Edicao) === String(idEd))
      .map(c => el('div', { class: 'bd-comentario' }, el('b', {}, c.Usuario + ': '), c.Texto, el('span', { class: 'bd-meta' }, '  ' + emLocal(c.Em)))));
    desenharLista();
    const campo = el('input', { type: 'text', placeholder: 'Escreva um comentário sobre esta edição…', maxlength: '500' });
    const enviar = async () => {
      const texto = campo.value.trim();
      if (!texto) return;
      campo.disabled = true;
      try {
        await comTrava(['inicio'], async () => {
          const b = await lerBanco('inicio');
          b.comentarios = (b.comentarios || []).concat([{ ID_Edicao: idEd, Usuario: app.usuario, Texto: texto, Em: agoraCurto() }]);
          await gravarBanco('inicio', b);
          estado.comentarios = b.comentarios;
        });
        campo.value = '';
        desenharLista();
      } catch (e) { alert('Não foi possível gravar o comentário: ' + e.message); }
      campo.disabled = false;
    };
    campo.addEventListener('keydown', e => { if (e.key === 'Enter') enviar(); });
    return el('section', { class: 'bd-cartao' }, el('div', { class: 'bd-chapeu' }, 'Comentários'),
      lista, el('div', { class: 'bd-campo-comentario' }, campo, el('button', { class: 'botao-primario', type: 'button', onclick: enviar }, 'Enviar')));
  }
}

/* Carregar o arquivo .json de uma edição (preparado a cada 48–72 h). Edição com o mesmo id
   é substituída (correção de texto); as leituras e reações continuam. */
function blocoPublicar(conteudo) {
  const msg = el('p', { class: 'texto-suave' });
  const entrada = el('input', { type: 'file', accept: '.json,application/json' });
  entrada.addEventListener('change', async () => {
    const arq = entrada.files && entrada.files[0];
    if (!arq) return;
    msg.className = 'texto-suave'; msg.textContent = 'Lendo…';
    let ed;
    try { ed = JSON.parse(await arq.text()); } catch (e) { msg.className = 'aviso-erro-texto'; msg.textContent = 'O arquivo não é um JSON válido: ' + e.message; return; }
    const v = validarEdicao(ed);
    if (!v.ok) { msg.className = 'aviso-erro-texto'; msg.textContent = 'Edição com problemas: ' + v.erros.join('; ') + '.'; return; }
    try {
      await comTrava(['inicio'], async () => {
        const b = await lerBanco('inicio');
        b.edicoes = (b.edicoes || []).filter(l => String(l.ID_Edicao) !== String(ed.id))
          .concat([{ ID_Edicao: ed.id, Data: ed.data, ProximaEm: ed.proxima || '', Conteudo: JSON.stringify(ed), PublicadoPor: app.usuario, PublicadoEm: agoraCurto() }]);
        await gravarBanco('inicio', b);
      });
      navegar('inicio', { historico: 'substituir' });
    } catch (e) { msg.className = 'aviso-erro-texto'; msg.textContent = 'Não foi possível gravar: ' + e.message; }
  });
  return el('details', { class: 'bd-publicar' }, el('summary', {}, 'Publicar uma edição'),
    el('p', { class: 'texto-suave' }, 'Escolha o arquivo .json da edição. Ela passa a valer na data dela; uma edição com o mesmo código substitui a anterior.'),
    entrada, msg);
}

/* agoraCurto() grava em UTC ("AAAA-MM-DD HH:MM"); na tela vai a data e a hora locais */
function emLocal(em) {
  const d = new Date(String(em || '').replace(' ', 'T') + ':00Z');
  if (isNaN(d)) return String(em || '');
  return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function dataPorExtenso(iso) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(iso || ''))) return '';
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
  const s = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function dataCurta(iso) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(iso || ''))) return '';
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00');
  return d.toLocaleDateString('pt-BR', { weekday: 'long' }).replace('-feira', '') + ', ' + String(iso).slice(8, 10) + '/' + String(iso).slice(5, 7);
}

function _svg(tag, attrs, ...filhos) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  filhos.forEach(f => e.append(f));
  return e;
}
function xicaraSVG() {
  return _svg('svg', { class: 'bd-xicara', viewBox: '0 0 64 64', 'aria-hidden': 'true' },
    _svg('path', { d: 'M22 8c-3 4 3 6 0 10M32 6c-3 4 3 6 0 10M42 8c-3 4 3 6 0 10', stroke: '#9aa8b6', 'stroke-width': '2.2', fill: 'none', 'stroke-linecap': 'round' }),
    _svg('path', { d: 'M12 24h40v14a16 16 0 0 1-16 16h-8a16 16 0 0 1-16-16z', fill: '#6b4a32' }),
    _svg('path', { d: 'M52 28h3a7 7 0 0 1 0 14h-4', stroke: '#6b4a32', 'stroke-width': '4', fill: 'none' }),
    _svg('path', { d: 'M16 28h32', stroke: '#8c6a4f', 'stroke-width': '2' }),
    _svg('rect', { x: '6', y: '56', width: '52', height: '3', rx: '1.5', fill: '#0d3f7a' }));
}
function camaraSVG() {
  return _svg('svg', { width: '46', height: '46', viewBox: '0 0 48 48', 'aria-hidden': 'true' },
    _svg('rect', { x: '5', y: '12', width: '38', height: '28', rx: '5', fill: 'none', stroke: '#0d3f7a', 'stroke-width': '2.5' }),
    _svg('circle', { cx: '24', cy: '26', r: '7.5', fill: 'none', stroke: '#0d3f7a', 'stroke-width': '2.5' }),
    _svg('path', { d: 'M16 12l3-5h10l3 5', fill: 'none', stroke: '#0d3f7a', 'stroke-width': '2.5', 'stroke-linejoin': 'round' }));
}
