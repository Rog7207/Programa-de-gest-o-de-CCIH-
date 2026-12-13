/* Relatórios padrão: núcleo puro (roda em Node, testável). Cada relatório recebe
   (bancos, setoresEscopo, inicio, fim) e devolve { titulo, secoes, resumo }:
   - secoes: [{ titulo, tipo: 'numeros'|'tabela'|'texto', itens|colunas+linhas|corpo }]
   - resumo: [[rotulo, valor]] — os números-chave que o Resumo executivo reaproveita.
   `setoresEscopo` é uma lista de nomes de setor (vinda de um setor único ou de um grupo
   configurado) ou null para o hospital inteiro. A UI desenha as seções na tela e gera a
   impressão a partir da MESMA estrutura — relatório e papel nunca divergem. */

function relPeriodo(data, inicio, fim) {
  const d = String(data || '').slice(0, 10);
  return /^\d{4}-/.test(d) && d >= inicio && d <= fim;
}

function relEscopo(setor, setoresEscopo) {
  if (!setoresEscopo || !setoresEscopo.length) return true;
  return setoresEscopo.includes(String(setor || '').trim());
}

function relContar(lista, chaveDe) {
  const mapa = new Map();
  for (const item of lista) {
    const chave = String(chaveDe(item) || '').trim();
    if (!chave) continue;
    mapa.set(chave, (mapa.get(chave) || 0) + 1);
  }
  return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
}

function relPct(parte, todo) {
  return todo ? Math.round(parte / todo * 100) + '%' : '—';
}

function relMediana(valores) {
  const v = valores.filter(x => isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}

function relDiasEntre(de, ate) {
  const a = Date.parse(String(de || '').slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(ate || '').slice(0, 10) + 'T00:00:00Z');
  return isFinite(a) && isFinite(b) ? Math.round((b - a) / 86400000) : null;
}

const TEXTO_SEM_DENSIDADE_SETOR = 'Densidade e DOT por setor indisponíveis: o censo registra o '
  + 'setor de ENTRADA do paciente, não onde ele ficou. As taxas por 1.000 pacientes-dia só valem '
  + 'para o hospital inteiro; com escopo de setor/grupo o relatório traz contagens.';

/* Pacientes-dia no intervalo: para cada internação, quantos dias dela caem dentro do
   período. Internação sem alta é contada até o fim do período. É o denominador da
   densidade — sem ele só dá para contar infecções, não medir risco.

   Só o total. Repartir por setor daria número errado: o censo traz em `SetorAtual` o setor
   por onde o paciente ENTROU (62% das internações caem em "Emergência"), não onde ele ficou.
   Dividir as infecções do CTI pelos poucos pacientes-dia que sobram no CTI produzia taxas
   como 1.870 por mil — trezentas vezes o real. Enquanto o censo não trouxer as passagens de
   setor, os relatórios mostram contagem por setor e não fingem uma taxa. */
function pacientesDia(internacoes, de, ate) {
  const inicio = Date.parse(de + 'T00:00:00Z');
  const fim = Date.parse(ate + 'T00:00:00Z');
  if (!isFinite(inicio) || !isFinite(fim) || fim < inicio) return 0;
  let total = 0;
  for (const i of (internacoes || [])) {
    const entrada = Date.parse(String(i.DataInternacao || '').slice(0, 10) + 'T00:00:00Z');
    if (!isFinite(entrada)) continue;
    const altaBruta = String(i.DataAlta || '').slice(0, 10);
    const saida = /^\d{4}-/.test(altaBruta) ? Date.parse(altaBruta + 'T00:00:00Z') : fim;
    if (!isFinite(saida)) continue;
    const a = Math.max(entrada, inicio), b = Math.min(saida, fim);
    if (b < a) continue;
    total += (b - a) / 86400000 + 1;
  }
  return total;
}

/* Pacientes-dia vindos do CENSO MENSAL AGREGADO (banco `denominadores`), quando a
   instituição o importa. É a única fonte que dá o denominador POR SETOR: o censo
   individual registra o setor de entrada, não onde o paciente ficou. Conta o mês inteiro
   quando a competência cai dentro do período — mês pela metade não é rateado, porque o
   relatório não diz quanto de cada dia foi de quem. */
function pacientesDiaDoCenso(bancos, inicio, fim, setoresEscopo) {
  const linhas = ((bancos.denominadores || {}).censo_setor || []);
  if (!linhas.length) return pacientesDiaDasPassagens(bancos, inicio, fim, setoresEscopo);
  const de = String(inicio).slice(0, 7), ate = String(fim).slice(0, 7);
  let total = 0, meses = new Set();
  for (const l of linhas) {
    const competencia = String(l.Competencia || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(competencia) || competencia < de || competencia > ate) continue;
    if (!relEscopo(l.Setor, setoresEscopo)) continue;
    const dias = Number(String(l.PacientesDia == null ? '' : l.PacientesDia).replace(',', '.'));
    if (!isFinite(dias) || dias <= 0) continue;
    total += dias;
    meses.add(competencia);
  }
  if (total > 0) return { dias: total, meses: meses.size };
  return pacientesDiaDasPassagens(bancos, inicio, fim, setoresEscopo);
}

/* Pacientes-dia POR SETOR a partir da passagem por setores (fotos diárias dos internados,
   relatório 2396 do Tasy): cada passagem conta os dias em que esteve dentro do período;
   passagem aberta conta até o fim do período. Só entra quando o censo agregado não cobre. */
function pacientesDiaDasPassagens(bancos, inicio, fim, setoresEscopo) {
  const passagens = ((bancos.denominadores || {}).passagem_setor || []);
  if (!passagens.length) return null;
  const a = Date.parse(String(inicio).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(fim).slice(0, 10) + 'T00:00:00Z');
  if (!isFinite(a) || !isFinite(b)) return null;
  let total = 0;
  const meses = new Set();
  const vigiar = { vigiarObservacao: typeof vigiarObservacaoConfigurado === 'function' && vigiarObservacaoConfigurado() };
  for (const p of passagens) {
    if (!relEscopo(p.Setor, setoresEscopo)) continue;
    /* só setor que é internação para o IMAS (07/12/2026): observação da emergência, berçário,
       apoio e outro estabelecimento não entram, salvo o interruptor da CCIH para a emergência */
    if (typeof contaComoInternacao === 'function' && !contaComoInternacao(p.Setor, vigiar)) continue;
    const e = Date.parse(String(p.EntradaSetor || '').slice(0, 10) + 'T00:00:00Z');
    const sTexto = String(p.SaidaSetor || '').slice(0, 10);
    const saida = sTexto ? Date.parse(sTexto + 'T00:00:00Z') : null;
    if (!isFinite(e)) continue;
    /* Paciente-dia = censo de meia-noite: conta os dias de permanência, o dia da ALTA NÃO
       conta (presente de entrada até a véspera da alta); passagem aberta (sem alta) conta até
       o fim do período; estada no mesmo dia = 0. Convenção VERIFICADA contra o censo NISS em
       11/10/2026 (CTI, 36 dias: NISS 928 × 2536 927; com "+1" dava 1083). */
    const ini = Math.max(e, a);
    const ultimoPresente = Math.min(saida != null ? saida - 86400000 : b, b);
    if (ultimoPresente < ini) continue;
    total += Math.round((ultimoPresente - ini) / 86400000) + 1;
    meses.add(String(inicio).slice(0, 7));
  }
  return total > 0 ? { dias: total, meses: meses.size, origem: 'passagens' } : null;
}

/* Pacientes-dia do HOSPITAL (decisão de 18/11/2026): pelas passagens por setor (2536 + foto
   2396), que trazem entrada e saída. O censo individual de internações não serve desde out/2026:
   a rotina não traz as altas, e internação sem alta conta como internada até o fim do período
   (outubro dava 18.595 contra ~10.000). O censo individual só entra para período anterior ao
   início das passagens. Devolve { dias, origem }. */
const _inicioPassagensCache = new WeakMap();
function pacientesDiaHospital(bancos, inicio, fim) {
  const passagens = ((bancos.denominadores || {}).passagem_setor || []);
  let primeira = _inicioPassagensCache.get(passagens);
  if (primeira === undefined) {
    primeira = passagens.reduce((m, p) => { const e = String(p.EntradaSetor || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(e) && (!m || e < m) ? e : m; }, '');
    _inicioPassagensCache.set(passagens, primeira);
  }
  if (primeira && primeira <= String(inicio).slice(0, 10)) {
    const r = pacientesDiaDasPassagens(bancos, inicio, fim, null);
    if (r && r.dias) return { dias: r.dias, origem: 'passagens por setor (2536)' };
  }
  return { dias: pacientesDia((bancos.pacientes || {}).internacoes, inicio, fim), origem: 'censo individual de internações' };
}

/* Dias de dispositivo no período, do banco `denominadores`. É o denominador das taxas que
   a CCIH de fato reporta: PAV por 1.000 dias de ventilação, ICS por 1.000 dias de cateter
   central, ITU por 1.000 dias de sonda vesical.

   O cateter central é somado como o NHSN manda — CVC, PICC, femoral e cateter de
   hemodiálise são todos linha central, e a infecção de corrente sanguínea não distingue
   qual deles estava lá. Separar daria quatro taxas pequenas e nenhuma comparável. */
/* Atenção ao escrever estes padrões: normalizarTexto COLA as palavras (tira espaço e
   pontuação), então alternativa com espaço — "sonda vesical" — nunca casaria, e a infecção
   assim rotulada sairia da taxa sem ninguém notar. Tudo aqui é sem espaço, de propósito. */
const GRUPOS_DISPOSITIVO = [
  { grupo: 'Cateter central', casa: /^(cvc|picc|cateter(venoso)?central|acessocentral|hemodialise|cateterdehemodialise)/ },
  { grupo: 'Ventilação mecânica', casa: /^(vm|ventila|tot|tubo)/ },
  { grupo: 'Sonda vesical', casa: /^(svd|sondavesical|sondadedemora)/ }
];

function grupoDoDispositivo(nome) {
  const t = normalizarTexto(nome);
  const achado = GRUPOS_DISPOSITIVO.find(g => g.casa.test(t));
  return achado ? achado.grupo : '';
}

function diasDeDispositivo(bancos, inicio, fim, setoresEscopo) {
  const linhas = ((bancos.denominadores || {}).dispositivos_dia || []);
  if (!linhas.length) return null;
  const porGrupo = new Map(), diasContados = new Set();
  for (const l of linhas) {
    const data = String(l.Data || '').slice(0, 10);
    if (!/^\d{4}-/.test(data) || data < inicio || data > fim) continue;
    if (!relEscopo(l.Setor, setoresEscopo)) continue;
    const n = Number(String(l.Contagem == null ? '' : l.Contagem).replace(',', '.'));
    if (!isFinite(n) || n <= 0) continue;
    /* O dia entra na cobertura mesmo vindo da linha de pacientes-dia: dia em que a
       enfermagem passou nos leitos e não havia nenhum dispositivo é dia CONTADO, e contá-lo
       só quando há dispositivo subestimaria a cobertura da vigilância. */
    diasContados.add(data + '|' + l.Setor);
    const grupo = grupoDoDispositivo(l.Dispositivo);
    if (!grupo) continue;   /* pacientes-dia não é dispositivo: entra na cobertura, não no numerador */
    porGrupo.set(grupo, (porGrupo.get(grupo) || 0) + n);
  }
  return porGrupo.size ? { porGrupo, diasContados: diasContados.size } : null;
}

/* Taxa de infecção por 1.000 dias de dispositivo. Só sai a linha do dispositivo que TEM
   denominador: taxa sem denominador não é taxa, é contagem disfarçada. */
/* Grupo de dispositivo de UM caso de IRAS: usa o campo DispositivoAssociado quando
   preenchido, senão infere pela TOPOGRAFIA (PAV→VM, IPCS→cateter central, ITU→SVD) —
   no banco real o campo vem vazio em ~98% das notificações, e sem o fallback as taxas
   por 1.000 dias de dispositivo ficavam com numerador quase zero. */
function grupoDispositivoDaIRAS(caso) {
  const doCampo = grupoDoDispositivo(caso.DispositivoAssociado);
  if (doCampo) return doCampo;
  const topo = normalizarTexto(caso.Topografia);
  if (/pav|ventila/.test(topo)) return 'Ventilação mecânica';
  if (/ipcs|correntesanguinea/.test(topo)) return 'Cateter central';
  if (/itu|urinar/.test(topo)) return 'Sonda vesical';
  return '';
}

function taxasPorDispositivo(bancos, casos, inicio, fim, setoresEscopo) {
  const denominador = diasDeDispositivo(bancos, inicio, fim, setoresEscopo);
  if (!denominador) return null;
  const linhas = [];
  for (const [grupo, dias] of [...denominador.porGrupo.entries()].sort()) {
    const infeccoes = casos.filter(k => grupoDispositivoDaIRAS(k) === grupo).length;
    linhas.push([grupo, Math.round(dias), infeccoes, (infeccoes / dias * 1000).toFixed(2)]);
  }
  return { linhas, diasContados: denominador.diasContados };
}

/* Casos que VALEM para relatório (decisão da CCIH do HNSC, 22/09/2026): a partir da data de
   início da conciliação com o Tasy só conta o caso DIGITADO lá — é o que impede os dois
   sistemas de divergirem; antes dela, o confirmado (sistema anterior) vale. Sem data, o
   comportamento antigo (confirmado ou digitado). */
/* Caso indeterminado (sistema antigo, não verificado — 21/10/2026) fica fora de toda contagem. */
function _indeterminado(k) { return normalizarTexto((k || {}).StatusInvestigacao) === 'indeterminado'; }

function casosParaRelatorio(casos, conciliacaoDesde) {
  const desde = String(conciliacaoDesde || '').slice(0, 10);
  return (casos || []).filter(k => {
    const s = normalizarTexto(k.StatusInvestigacao);
    if (s === 'digitado') return true;
    const confirmado = s === 'confirmado' || (!s && String(k.ConfirmadoPor || '').trim());
    if (!confirmado) return false;
    return !desde || String(k.DataInfeccao || '').slice(0, 10) < desde;
  });
}

/* ---- 1. IRAS do período ---- */
function relatorioIRAS(bancos, setoresEscopo, inicio, fim) {
  /* Indeterminados (sistema antigo, não verificados) ficam fora de toda contagem. */
  const casos = ((bancos.iras || {}).casos || [])
    .filter(k => !_indeterminado(k))
    .filter(k => relPeriodo(k.DataInfeccao, inicio, fim) && relEscopo(k.Setor, setoresEscopo));
  const validas = casosParaRelatorio(casos, bancos.conciliacaoDesde);
  const status = k => normalizarTexto(k.StatusInvestigacao);
  const confirmadas = casos.filter(k => status(k) === 'confirmado' || status(k) === 'digitado');
  const digitadas = casos.filter(k => status(k) === 'digitado');
  const emInvestigacao = casos.filter(k => status(k) === 'em investigacao' || status(k) === normalizarTexto('em investigação'));
  /* "Associada a dispositivo" = dispositivo de verdade (não "Nenhum") E topografia que não
     diga o contrário: "Pneumonia não associada à VM" com VM anotado é inconsistência, não
     associação (achado do ensaio de 23/09/2026). As inconsistências são listadas para a CCIH. */
  const dispositivoReal = k => { const d = normalizarTexto(k.DispositivoAssociado); return d && !/^(nenhum|nao|n|sem)$/.test(d); };
  const topografiaNega = k => /naoassociad/.test(normalizarTexto(k.Topografia));
  const comDispositivo = casos.filter(k => dispositivoReal(k) && !topografiaNega(k));
  const inconsistentes = casos.filter(k => dispositivoReal(k) && topografiaNega(k));
  /* O censo agregado dá o denominador POR SETOR; sem ele, só o total do hospital, a
     partir do censo individual (ver pacientesDia). */
  const doCenso = pacientesDiaDoCenso(bancos, inicio, fim, setoresEscopo);
  const pd = doCenso ? doCenso.dias
    : (setoresEscopo ? 0 : pacientesDiaHospital(bancos, inicio, fim).dias);
  const densidade = pd ? (casos.length / pd * 1000).toFixed(2) : null;
  const fonteDenominador = doCenso
    ? `censo mensal por setor (${doCenso.meses} mês(es) de competência)`
    : 'censo individual — total do hospital';

  const secoes = [
    { titulo: 'Panorama', tipo: 'numeros', itens: [
      ['IRAS no período', casos.length],
      ['Confirmadas (dupla assinatura)', confirmadas.length],
      ['Digitadas no Tasy', digitadas.length],
      ['Válidas para os indicadores', validas.length + (bancos.conciliacaoDesde
        ? ` (até ${String(bancos.conciliacaoDesde).split('-').reverse().join('/')}: confirmadas; depois: só digitadas)` : '')],
      ['Em investigação', emInvestigacao.length],
      ['Associadas a dispositivo', `${comDispositivo.length} (${relPct(comDispositivo.length, casos.length)})`],
      ['Densidade por 1.000 pacientes-dia', densidade || '—'],
      ...(densidade ? [['Pacientes-dia no período', Math.round(pd)],
        ['Fonte do denominador', fonteDenominador]] : [])
    ] },
    { titulo: 'Por topografia', tipo: 'tabela', colunas: ['Topografia', 'Casos'],
      linhas: relContar(casos, k => k.Topografia) },
    { titulo: 'Por setor', tipo: 'tabela', colunas: ['Setor', 'Casos'],
      linhas: relContar(casos, k => k.Setor) },
    { titulo: 'Microrganismos (top 10)', tipo: 'tabela', colunas: ['Microrganismo', 'Casos'],
      linhas: relContar(casos, k => k.Microrganismo).slice(0, 10) }
  ];
  /* A taxa que a CCIH de fato reporta. Só aparece quando existe denominador: sem os dias
     de dispositivo, "3 PAV" é contagem, não indicador. */
  const porDispositivo = taxasPorDispositivo(bancos, casos, inicio, fim, setoresEscopo);
  if (porDispositivo) {
    secoes.push({ titulo: 'Taxas por 1.000 dias de dispositivo', tipo: 'tabela',
      colunas: ['Dispositivo', 'Dias de dispositivo', 'Infecções', 'Taxa/1.000'],
      linhas: porDispositivo.linhas });
    secoes.push({ titulo: 'Sobre o denominador dos dispositivos', tipo: 'texto',
      corpo: `Base: ${porDispositivo.diasContados} dia(s) de contagem registrada `
        + '(dia × setor). A contagem é feita passando de leito em leito; dia em que ela não '
        + 'foi feita não entra em nenhum dos dois lados da divisão. Cateter central soma '
        + 'CVC, PICC, femoral e cateter de hemodiálise, como o NHSN define linha central.' });
  }
  if (inconsistentes.length) {
    secoes.push({ titulo: 'Inconsistências a corrigir', tipo: 'tabela',
      colunas: ['Data', 'Prontuário', 'Topografia', 'Dispositivo anotado'],
      linhas: inconsistentes.map(k => [String(k.DataInfeccao || '').slice(0, 10), k.Prontuario, k.Topografia, k.DispositivoAssociado]) });
    secoes.push({ titulo: 'Sobre as inconsistências', tipo: 'texto',
      corpo: 'A topografia diz "não associada" mas há dispositivo anotado no caso. Estes casos NÃO foram contados como associados a dispositivo; corrija o dispositivo (ou a topografia) na aba Infecções.' });
  }
  if (setoresEscopo && !doCenso) secoes.push({ titulo: 'Nota', tipo: 'texto', corpo: TEXTO_SEM_DENSIDADE_SETOR });
  return { titulo: 'IRAS do período', secoes,
    resumo: [['IRAS', casos.length], ['IRAS confirmadas', confirmadas.length], ['Válidas para os indicadores', validas.length],
      ['Densidade IRAS/1.000 pac-dia', densidade || '—']] };
}

/* ---- 2. Perfil microbiológico e resistência ---- */
function relatorioMicrobiologico(bancos, setoresEscopo, inicio, fim) {
  const todas = ((bancos.culturas || {}).culturas || [])
    .filter(c => relPeriodo(c.DataColeta, inicio, fim) && relEscopo(c.Setor, setoresEscopo));
  /* Perfil só com o que a CCIH olha: fora negativas, colonização, controles (água/leite),
     swabs de vigilância, contaminação/repetição e SCN que não seja IRAS (culturaNoPerfil). */
  const comGerme = todas.filter(culturaNoPerfil);
  /* O laboratório raramente preenche o mecanismo — quase todos são inferidos do
     antibiograma (mesma regra dos alertas de MDR do painel). */
  const sensPorCultura = indiceSensibilidade(bancos);
  const mecanismoDe = c => mecanismoDaCultura(c, sensPorCultura);
  const mdr = comGerme.filter(mecanismoDe);
  const porMes = relContar(mdr, c => String(c.DataColeta).slice(0, 7));
  porMes.sort((a, b) => a[0].localeCompare(b[0]));

  return { titulo: 'Perfil microbiológico e resistência', secoes: [
    { titulo: 'Panorama', tipo: 'numeros', itens: [
      ['Culturas coletadas', todas.length],
      ['Com microrganismo (perfil)', `${comGerme.length} (${relPct(comGerme.length, todas.length)})`],
      ['Com mecanismo de resistência', `${mdr.length} (${relPct(mdr.length, comGerme.length)} do perfil)`]
    ] },
    { titulo: 'Microrganismos mais frequentes', tipo: 'tabela', colunas: ['Microrganismo', 'Culturas', '%'],
      linhas: relContar(comGerme, c => c.Microrganismo).slice(0, 10)
        .map(([g, n]) => [g, n, relPct(n, comGerme.length)]) },
    { titulo: 'Por material', tipo: 'tabela', colunas: ['Material', 'Culturas com germe'],
      linhas: relContar(comGerme, c => c.Material).slice(0, 8) },
    { titulo: 'Multirresistentes por mecanismo', tipo: 'tabela', colunas: ['Mecanismo', 'Culturas'],
      linhas: relContar(mdr, mecanismoDe) },
    { titulo: 'Multirresistentes por mês', tipo: 'tabela', colunas: ['Mês', 'Culturas MDR'],
      linhas: porMes }
  ], resumo: [['Culturas com germe', comGerme.length], ['Culturas MDR', mdr.length]] };
}

/* ---- 3. Higiene das mãos ---- */
function relatorioHigiene(bancos, setoresEscopo, inicio, fim) {
  const obs = ((bancos.higiene_maos || {}).observacoes || [])
    .filter(o => relPeriodo(o.Data, inicio, fim) && relEscopo(o.Setor, setoresEscopo)
      && (o.Acao === 'Higienizou' || o.Acao === 'Não higienizou'));
  const adesaoDe = lista => {
    const sim = lista.filter(o => o.Acao === 'Higienizou').length;
    return relPct(sim, lista.length);
  };
  const porGrupo = chaveDe => relContar(obs, chaveDe).map(([chave, total]) =>
    [chave, total, adesaoDe(obs.filter(o => String(chaveDe(o) || '').trim() === chave))]);
  const porMomento = porGrupo(o => o.Momento);
  const maisFraco = porMomento.filter(([, total]) => total >= 10)
    .sort((a, b) => parseInt(a[2]) - parseInt(b[2]))[0];

  return { titulo: 'Higiene das mãos', secoes: [
    { titulo: 'Panorama', tipo: 'numeros', itens: [
      ['Oportunidades observadas', obs.length],
      ['Adesão geral', adesaoDe(obs)],
      ['Momento mais fraco', maisFraco ? `${maisFraco[0]} (${maisFraco[2]})` : '—']
    ] },
    { titulo: 'Por setor', tipo: 'tabela', colunas: ['Setor', 'Oportunidades', 'Adesão'],
      linhas: porGrupo(o => o.Setor) },
    { titulo: 'Por categoria profissional', tipo: 'tabela', colunas: ['Categoria', 'Oportunidades', 'Adesão'],
      linhas: porGrupo(o => o.Categoria) },
    { titulo: 'Pelos 5 momentos da OMS', tipo: 'tabela', colunas: ['Momento', 'Oportunidades', 'Adesão'],
      linhas: porMomento }
  ], resumo: [['Oportunidades de higiene', obs.length], ['Adesão à higiene', adesaoDe(obs)]] };
}

/* ---- 4. Antibióticos (stewardship) ---- */
function relatorioAntibioticos(bancos, setoresEscopo, inicio, fim) {
  const prescricoes = ((bancos.antibioticos || {}).prescricoes || [])
    .filter(p => relEscopo(p.Setor, setoresEscopo));
  const cursos = cursosDeAntibiotico(prescricoes);
  /* DOT = dias de terapia dentro do período; cursos emendados não contam dia duplicado. */
  let dot = 0;
  const dotPorDroga = new Map();
  const pacientes = new Set();
  const noPeriodo = [];
  for (const c of cursos) {
    const a = c.inicio > inicio ? c.inicio : inicio;
    const b = c.fim < fim ? c.fim : fim;
    const dias = relDiasEntre(a, b);
    if (dias === null || dias < 0) continue;
    noPeriodo.push(c);
    dot += dias + 1;
    dotPorDroga.set(c.Antibiotico, (dotPorDroga.get(c.Antibiotico) || 0) + dias + 1);
    pacientes.add(normalizarProntuario(c.Prontuario));
  }
  /* Mesmo corte de alertasDeAntibioticos: curso com 10+ dias é prolongado. */
  const prolongados = noPeriodo.filter(c => (relDiasEntre(c.inicio, c.fim) || 0) + 1 >= 10);
  /* Mesmo denominador do relatório de IRAS: censo agregado quando existe (único que
     dá por setor), senão o censo individual, que só vale para o hospital inteiro. */
  const doCenso = pacientesDiaDoCenso(bancos, inicio, fim, setoresEscopo);
  const pd = doCenso ? doCenso.dias
    : (setoresEscopo ? 0 : pacientesDiaHospital(bancos, inicio, fim).dias);
  const dotMil = pd ? (dot / pd * 1000).toFixed(0) : null;
  /* Avaliações de TODAS as fontes: a aba própria e as feitas na visita da UTI pelo
     miniapp (uti.avaliacoes_atb) — sem isso as da UTI ficavam órfãs no relatório. */
  const avaliacoesUTI = (((bancos.uti || {}).avaliacoes_atb) || []).map(a => ({
    Prontuario: a.Prontuario, Antibiotico: a.Antibiotico, Indicacao: a.Indicacao,
    Avaliacao: a.Avaliacao, Recomendacao: a.Recomendacao, DataDados: a.Data, CriadoEm: a.CriadoEm }));
  const avaliacoes = ((bancos.antibioticos || {}).avaliacoes || []).concat(avaliacoesUTI)
    .filter(a => relPeriodo(a.DataDados || a.CriadoEm, inicio, fim));
  const corretas = avaliacoes.filter(a => normalizarTexto(a.Avaliacao) === 'correto');
  const daUTINoPeriodo = avaliacoesUTI.filter(a => relPeriodo(a.DataDados || a.CriadoEm, inicio, fim)).length;
  /* Integração pelo prontuário: curso avaliado = alguma avaliação do MESMO paciente e da
     MESMA droga com data dentro do curso (folga de 2 dias após o fim, para o parecer que
     sai logo depois do término). */
  const cursosAvaliados = noPeriodo.filter(c => avaliacoes.some(a => {
    if (normalizarProntuario(a.Prontuario) !== normalizarProntuario(c.Prontuario)) return false;
    if (normalizarTexto(a.Antibiotico) !== normalizarTexto(c.Antibiotico)) return false;
    const d = String(a.DataDados || a.CriadoEm).slice(0, 10);
    const depoisDoInicio = relDiasEntre(c.inicio, d);
    const antesDoFim = relDiasEntre(d, c.fim);
    return depoisDoInicio !== null && depoisDoInicio >= 0 && antesDoFim !== null && antesDoFim >= -2;
  }));

  const secoes = [
    { titulo: 'Panorama', tipo: 'numeros', itens: [
      ['Dias de terapia (DOT) no período', dot],
      ['DOT por 1.000 pacientes-dia', dotMil || '—'],
      ['Cursos em andamento no período', noPeriodo.length],
      ['Cursos prolongados (10+ dias)', `${prolongados.length} (${relPct(prolongados.length, noPeriodo.length)})`],
      ['Pacientes em antibiótico', pacientes.size],
      ['Avaliações de stewardship', avaliacoes.length],
      ...(daUTINoPeriodo ? [['— feitas na visita da UTI (miniapp)', daUTINoPeriodo]] : []),
      ['Avaliadas como "Correto"', `${corretas.length} (${relPct(corretas.length, avaliacoes.length)})`],
      ...(avaliacoes.length ? [['Cursos com avaliação casada (prontuário + droga)',
        `${cursosAvaliados.length} (${relPct(cursosAvaliados.length, noPeriodo.length)})`]] : []),
      ...(dotMil ? [['Fonte do denominador', doCenso
        ? `censo mensal por setor (${doCenso.meses} mês(es) de competência)`
        : 'censo individual — total do hospital']] : [])
    ] },
    { titulo: 'Antibióticos por DOT', tipo: 'tabela', colunas: ['Antibiótico', 'DOT', '% do total'],
      linhas: [...dotPorDroga.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
        .map(([droga, n]) => [droga, n, relPct(n, dot)]) },
    { titulo: 'Resultado das avaliações', tipo: 'tabela', colunas: ['Avaliação', 'Quantidade'],
      linhas: relContar(avaliacoes, a => a.Avaliacao) },
    { titulo: 'Recomendações dadas', tipo: 'tabela', colunas: ['Recomendação', 'Quantidade'],
      linhas: relContar(avaliacoes, a => a.Recomendacao) }
  ];
  /* Análises do Tasy: DiasLiberados/DataFimCCIH preenchidos marcam a prescrição que
     passou pela análise da CCIH (fluxo iniciado em jul/2026). */
  const analisadas = prescricoes.filter(p => relPeriodo(p.DataInicio, inicio, fim)
    && (String(p.DiasLiberados == null ? '' : p.DiasLiberados).trim() || String(p.DataFimCCIH || '').trim()));
  if (analisadas.length) {
    const cortes = analisadas.filter(p => String(p.DiasLiberados).trim() !== ''
      && String(p.DiasSolicitados == null ? '' : p.DiasSolicitados).trim() !== ''
      && Number(p.DiasLiberados) < Number(p.DiasSolicitados));
    const suspensasAntes = analisadas.filter(p => String(p.DataSuspensao || '').trim()
      && String(p.DataFim || '').trim()
      && String(p.DataSuspensao).slice(0, 10) < String(p.DataFim).slice(0, 10));
    secoes.push({ titulo: 'Análises de antibiótico (Tasy)', tipo: 'numeros', itens: [
      ['Prescrições analisadas no período', analisadas.length],
      ['Com dias cortados (liberado < solicitado)', `${cortes.length} (${relPct(cortes.length, analisadas.length)})`],
      ['Suspensas antes do fim previsto', `${suspensasAntes.length} (${relPct(suspensasAntes.length, analisadas.length)})`]
    ] });
    secoes.push({ titulo: 'Antibióticos mais analisados', tipo: 'tabela',
      colunas: ['Antibiótico', 'Análises'], linhas: relContar(analisadas, p => p.Antibiotico).slice(0, 10) });
  }
  if (setoresEscopo && !doCenso) secoes.push({ titulo: 'Nota', tipo: 'texto', corpo: TEXTO_SEM_DENSIDADE_SETOR });
  return { titulo: 'Antibióticos (stewardship)', secoes,
    resumo: [['DOT', dot], ['DOT/1.000 pac-dia', dotMil || '—'],
      ['Cursos prolongados', prolongados.length], ['Avaliações "Correto"', relPct(corretas.length, avaliacoes.length)]] };
}

/* ---- 5. Isolamentos ---- */
function relatorioIsolamentos(bancos, setoresEscopo, inicio, fim) {
  const precaucoes = ((bancos.isolamentos || {}).precaucoes || [])
    .filter(p => relEscopo(p.Setor, setoresEscopo));
  const novos = precaucoes.filter(p => relPeriodo(p.DataInicio, inicio, fim));
  const ativosNoFim = precaucoes.filter(p => String(p.DataInicio).slice(0, 10) <= fim
    && (!String(p.DataFim || '').trim() || String(p.DataFim).slice(0, 10) > fim));

  /* Oportunidade de isolamento: da coleta da cultura MDR até a decisão de isolar,
     registrada na revisão de pendências. Indicador que só existe porque a decisão
     fica gravada com a cultura que a motivou. */
  const culturasPorID = new Map((((bancos.culturas || {}).culturas) || []).map(c => [c.ID_Cultura, c]));
  const decisoes = ((bancos.isolamentos || {}).decisoes || [])
    .filter(d => relPeriodo(d.CriadoEm, inicio, fim));
  const temposAteIsolar = [];
  for (const d of decisoes) {
    if (normalizarTexto(d.Decisao) !== 'isolado') continue;
    const cultura = culturasPorID.get(d.ID_Cultura);
    if (!cultura || !relEscopo(cultura.Setor, setoresEscopo)) continue;
    const dias = relDiasEntre(cultura.DataColeta, d.CriadoEm);
    if (dias !== null && dias >= 0) temposAteIsolar.push(dias);
  }
  const naoIndicados = decisoes.filter(d => normalizarTexto(d.Decisao) !== 'isolado').length;
  const mediana = relMediana(temposAteIsolar);

  return { titulo: 'Isolamentos e precauções', secoes: [
    { titulo: 'Panorama', tipo: 'numeros', itens: [
      ['Precauções iniciadas no período', novos.length],
      ['Ativas no fim do período', ativosNoFim.length],
      ['Decisões "isolamento não indicado"', naoIndicados],
      ['Tempo coleta → isolamento (mediana)', mediana === null ? '—' : `${mediana} dia(s), em ${temposAteIsolar.length} decisão(ões)`]
    ] },
    { titulo: 'Por tipo de precaução', tipo: 'tabela', colunas: ['Tipo', 'Iniciadas'],
      linhas: relContar(novos, p => p.TipoPrecaucao) },
    { titulo: 'Por motivo', tipo: 'tabela', colunas: ['Motivo', 'Iniciadas'],
      linhas: relContar(novos, p => p.Motivo).slice(0, 8) }
  ], resumo: [['Precauções iniciadas', novos.length], ['Ativas no fim do período', ativosNoFim.length],
    ['Mediana coleta→isolamento', mediana === null ? '—' : mediana + ' d']] };
}

/* ---- 6. Sepse ---- */
function relatorioSepse(bancos, setoresEscopo, inicio, fim) {
  const todos = ((bancos.sepse || {}).casos || []).map(c => typeof regraAtbJaEmUso === 'function' ? regraAtbJaEmUso(c) : c)
    .filter(s => relPeriodo(s.DataProtocolo, inicio, fim) && relEscopo(s.Setor, setoresEscopo));
  /* Indicadores só com os casos válidos; os excluídos aparecem na contagem, não nas taxas. */
  const casos = todos.filter(s => s.ExcluidoIndicadores !== 'S');
  const sim = campo => casos.filter(s => s[campo] === 'S');
  const minutosATB = relMediana(casos.map(s => Number(s.MinutosAntibiotico)).filter(n => isFinite(n) && n >= 0));

  return { titulo: 'Protocolo de sepse', secoes: [
    { titulo: 'Panorama', tipo: 'numeros', itens: [
      ['Protocolos abertos', todos.length],
      ['Excluídos dos indicadores', todos.length - casos.length],
      ['Sepse confirmada', `${sim('SepseConfirmada').length} (${relPct(sim('SepseConfirmada').length, casos.length)})`],
      ['Antibiótico em até 1h', `${sim('AntibioticoAte1h').length} (${relPct(sim('AntibioticoAte1h').length, casos.length)})`],
      ['Hemocultura antes do ATB', `${sim('HemoculturaAntesATB').length} (${relPct(sim('HemoculturaAntesATB').length, casos.length)})`],
      ['Bundle completo', `${sim('BundleCompleto').length} (${relPct(sim('BundleCompleto').length, casos.length)})`],
      ['Minutos até o antibiótico (mediana)', minutosATB === null ? '—' : minutosATB + ' min']
    ] },
    { titulo: 'Por setor', tipo: 'tabela', colunas: ['Setor', 'Protocolos'],
      linhas: relContar(casos, s => s.Setor) },
    { titulo: 'Por foco infeccioso', tipo: 'tabela', colunas: ['Foco', 'Protocolos'],
      linhas: relContar(casos, s => s.FocoInfeccioso) },
    { titulo: 'Desfecho', tipo: 'tabela', colunas: ['Desfecho', 'Casos'],
      linhas: relContar(casos, s => s.Desfecho) }
  ], resumo: [['Protocolos de sepse', todos.length],
    ['ATB ≤ 1h na sepse', relPct(sim('AntibioticoAte1h').length, casos.length)]] };
}

/* ---- 7. ISC e vigilância pós-alta ---- */
function relatorioPosAlta(bancos, setoresEscopo, inicio, fim, opcoes) {
  /* opcoes.soConfirmadas (Reunião): ISC só quando o caso tem segunda assinatura. */
  const temIsc = opcoes && opcoes.soConfirmadas ? _indiceIscConfirmada((bancos.iras || {}).casos || []) : (c => c.ISC === 'S');
  /* só cirurgia de atendimento do censo entra na vigilância pós-alta (07/12/2026) */
  const censoPA = typeof atendimentosDoCenso === 'function' ? atendimentosDoCenso((bancos.pacientes || {}).internacoes) : null;
  const doPeriodo = ((bancos.cirurgias || {}).cirurgias || [])
    .filter(c => relPeriodo(c.DataCirurgia, inicio, fim) && (!censoPA || !censoPA.size || cirurgiaNaVigilancia(c, censoPA)));
  /* Cateter, bloqueio anestésico, endoscopia diagnóstica: passam pelo centro cirúrgico,
     mas não são cirurgia — fora da conta e da taxa (o total exclui-os declaradamente). */
  const naoCirurgicos = doPeriodo.filter(c => categoriaDeVigilancia(c) === 'nao_cirurgico');
  const cirurgias = doPeriodo.filter(c => categoriaDeVigilancia(c) !== 'nao_cirurgico');
  const st = c => String(c.StatusVigilancia || 'pendente');
  /* Resposta = alguém do outro lado atendeu e houve desfecho clínico. */
  const RESPOSTAS_VIGILANCIA = ['sem infecção', 'em investigação', 'infecção confirmada'];
  const ENTROU_NA_VIGILANCIA = RESPOSTAS_VIGILANCIA
    .concat(['sob vigilância', 'mensagem enviada', 'encerrada sem contato', 'encerrada — óbito',
      'encerrada — número incorreto']);
  const isc = cirurgias.filter(temIsc);
  const semInfeccao = cirurgias.filter(c => normalizarTexto(c.StatusVigilancia) === 'seminfeccao');
  const comDesfecho = semInfeccao.length + isc.length;

  /* Contagem por tipo de cirurgia — o que a enfermeira contava à mão. */
  const porTipo = new Map();
  for (const c of cirurgias) {
    const tipo = String(c.ProcedimentoNHSN || c.Procedimento || '').trim() || '(sem tipo)';
    if (!porTipo.has(tipo)) porTipo.set(tipo, []);
    porTipo.get(tipo).push(c);
  }
  const linhaTipo = (rotulo, lista) => {
    const vigiadas = lista.filter(c => ENTROU_NA_VIGILANCIA.includes(st(c)));
    const respostas = lista.filter(c => RESPOSTAS_VIGILANCIA.includes(st(c)));
    const semInf = lista.filter(c => normalizarTexto(c.StatusVigilancia) === 'seminfeccao').length;
    const comIsc = lista.filter(temIsc).length;
    return [rotulo, lista.length, vigiadas.length, respostas.length, semInf, comIsc,
      relPct(comIsc, semInf + comIsc)];
  };
  let linhasTipo = [...porTipo.entries()].sort((a, b) => b[1].length - a[1].length)
    .map(([tipo, lista]) => linhaTipo(tipo, lista));
  if (linhasTipo.length > 30) {
    const resto = [...porTipo.entries()].sort((a, b) => b[1].length - a[1].length).slice(30)
      .flatMap(([, lista]) => lista);
    linhasTipo = linhasTipo.slice(0, 30).concat([linhaTipo(`Outros (${linhasTipo.length - 30} tipos)`, resto)]);
  }
  if (porTipo.size > 1) linhasTipo.push(linhaTipo('TOTAL', cirurgias));

  /* Desempenho da operação de vigilância: quantas buscas deram certo. */
  const respostas = cirurgias.filter(c => RESPOSTAS_VIGILANCIA.includes(st(c)));
  const semContato = cirurgias.filter(c => st(c) === 'encerrada sem contato');
  const contatosTentados = respostas.length + semContato.length;

  const secoes = [
    { titulo: 'Panorama', tipo: 'numeros', itens: [
      ['Cirurgias no período', cirurgias.length],
      ['Procedimentos não cirúrgicos (fora da conta)', naoCirurgicos.length],
      ['Com desfecho conhecido', comDesfecho],
      ['ISC identificadas', isc.length],
      ['Taxa de ISC (entre desfechos conhecidos)', relPct(isc.length, comDesfecho)]
    ] },
    { titulo: 'Desempenho da vigilância', tipo: 'numeros', itens: [
      ['Entraram na vigilância', cirurgias.filter(c => ENTROU_NA_VIGILANCIA.includes(st(c))).length],
      ['Aguardando contato (sob vigilância)', cirurgias.filter(c => st(c) === 'sob vigilância').length],
      ['Mensagens aguardando resposta', cirurgias.filter(c => st(c) === 'mensagem enviada').length],
      ['Respostas obtidas', respostas.length],
      ['Sucesso do contato', `${relPct(respostas.length, contatosTentados)} (${respostas.length} de ${contatosTentados} buscas concluídas)`],
      ['Encerradas sem contato', semContato.length],
      /* Erro de cadastro, não falha da busca: fora do denominador do sucesso do contato. */
      ['Descartadas por número incorreto/inexistente', cirurgias.filter(c => st(c) === 'encerrada — número incorreto').length],
      ['Encerradas por óbito', cirurgias.filter(c => st(c) === 'encerrada — óbito').length],
      ['Dispensadas na triagem', cirurgias.filter(c => st(c) === 'dispensada').length],
      ['Ainda pendentes de triagem', cirurgias.filter(c => st(c) === 'pendente').length]
    ] },
    { titulo: 'Por tipo de cirurgia', tipo: 'tabela',
      colunas: ['Tipo de cirurgia', 'Cirurgias', 'Vigiadas', 'Respostas', 'Sem infecção', 'ISC', 'Taxa ISC'],
      linhas: linhasTipo },
    { titulo: 'Situação da vigilância', tipo: 'tabela', colunas: ['Situação', 'Cirurgias'],
      linhas: relContar(cirurgias, c => c.StatusVigilancia || 'pendente') },
    { titulo: 'ISC por tipo', tipo: 'tabela', colunas: ['Tipo de ISC', 'Casos'],
      linhas: relContar(isc, c => c.TipoISC) }
  ];
  if (setoresEscopo && setoresEscopo.length) {
    secoes.push({ titulo: 'Nota', tipo: 'texto',
      corpo: 'O relatório do centro cirúrgico não traz setor de internação — este relatório sempre cobre o hospital inteiro.' });
  }
  /* Números crus para a reunião: contato realizado = houve tentativa (mensagem enviada,
     resposta obtida ou encerrada sem contato). */
  const indicadores = { cirurgias: cirurgias.length,
    sobVigilancia: cirurgias.filter(c => ENTROU_NA_VIGILANCIA.includes(st(c))).length,
    contatos: contatosTentados + cirurgias.filter(c => st(c) === 'mensagem enviada').length,
    respostas: respostas.length, isc: isc.length, taxaISC: relPct(isc.length, comDesfecho) };
  return { titulo: 'ISC e vigilância pós-alta', secoes, indicadores,
    resumo: [['Cirurgias', cirurgias.length], ['ISC', isc.length],
      ['Sucesso do contato pós-alta', relPct(respostas.length, contatosTentados)],
      ['Taxa de ISC', relPct(isc.length, comDesfecho)]] };
}

/* ---- 7b. ISC — procedimentos de notificação mensal à Anvisa (05/11/2026) ----
   Para cada um dos 6 procedimentos: quantas cirurgias no período, se estão na vigilância
   pós-alta (e com que prazo), se a vigilância foi efetiva (desfecho conhecido quando a janela
   venceu) e ISC por tipo. Lista os PROBLEMAS que fariam a notificação sair errada: cirurgia
   candidata classificada em outra categoria, dispensada na triagem, pendente de triagem,
   janela errada, nome ambíguo. */
function relatorioISCAnvisa(bancos, setoresEscopo, inicio, fim) {
  const hoje = String(bancos.hoje || (typeof hojeISO === 'function' ? hojeISO() : fim)).slice(0, 10);
  const todas = ((bancos.cirurgias || {}).cirurgias || []).filter(c => relPeriodo(c.DataCirurgia, inicio, fim));
  const casosIras = ((bancos.iras || {}).casos || []);
  const st = c => String(c.StatusVigilancia || 'pendente');
  const RESPOSTAS = ['sem infecção', 'em investigação', 'infecção confirmada'];
  const janelaDe = c => categoriaDeVigilancia(c) === 'implante' ? ISC_JANELA_IMPLANTE_DIAS : ISC_JANELA_DIAS;
  const addDias = (iso, n) => new Date(Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const casoDe = c => casosIras.find(k => k.ID_IRAS === c.ID_IRAS) || null;
  const tipoIsc = c => {
    const t = normalizarTexto(c.TipoISC) + ' ' + normalizarTexto((casoDe(c) || {}).Topografia);
    return /orgao|espaco|cavidade/.test(t) ? 'órgão/espaço' : /profund/.test(t) ? 'profunda' : /superfic/.test(t) ? 'superficial' : 'tipo não informado';
  };
  /* NT 03/2026 (tabela de procedimentos): nos procedimentos de 90 dias, os três tipos de ISC
     (superficial, profunda, órgão/cavidade) contam até 90 dias — decisão da CCIH de 03/12/2026
     (a NT 03/2025 limitava a superficial a 30 dias). */
  /* O período é julgado pela DATA DA INFECÇÃO (início), nunca pela data de detecção: na pós-alta
     o contato acontece a partir do 30º dia e o início quase nunca é informado — o app grava a
     data da infecção = data da cirurgia e o contato em DataDeteccao (03/12/2026: usar a detecção
     apontava toda ISC de cesárea vista no contato do 33º dia como "fora do período"). */
  const diasAteDeteccao = c => { const k = casoDe(c); const d = k ? String(k.DataInfeccao || '').slice(0, 10) : ''; return /^\d{4}-/.test(d) ? Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(String(c.DataCirurgia).slice(0, 10) + 'T00:00:00Z')) / 864e5) : null; };
  const classificadas = todas.map(c => ({ c, a: procedimentoAnvisa(c) }));
  const dentro = classificadas.filter(x => x.a.codigo);
  const candidatasFora = classificadas.filter(x => !x.a.codigo && x.a.candidato);

  const linhasPanorama = [], problemas = [], mensal = new Map();
  for (const [codigo, rotulo] of PROCEDIMENTOS_ANVISA) {
    const lista = dentro.filter(x => x.a.codigo === codigo);
    const cir = lista.map(x => x.c);
    const janelaVencida = cir.filter(c => addDias(c.DataCirurgia, janelaDe(c)) <= hoje);
    /* Nos procedimentos de 90 dias, "sem infecção" aos 30 d não é desfecho: precisa do
       contato de 90 dias (Contato90Em). */
    const desfechoDe = c => c.ISC === 'S' || (normalizarTexto(c.StatusVigilancia) === 'seminfeccao' && (janelaDe(c) === ISC_JANELA_DIAS || (typeof contato90Respondido === 'function' && contato90Respondido(c))));
    const comDesfecho = janelaVencida.filter(desfechoDe);
    const isc = cir.filter(c => c.ISC === 'S');
    const porTipo = relContar(isc, tipoIsc);
    const janelaEsperada = ['CSEC'].includes(codigo) ? ISC_JANELA_DIAS : ISC_JANELA_IMPLANTE_DIAS;
    linhasPanorama.push([rotulo, cir.length,
      cir.filter(c => ['sob vigilância', 'mensagem enviada'].concat(RESPOSTAS).concat(['encerrada sem contato', 'encerrada — óbito', 'encerrada — número incorreto']).includes(st(c))).length,
      cir.filter(c => st(c) === 'pendente').length, cir.filter(c => st(c) === 'dispensada').length,
      janelaVencida.length, `${comDesfecho.length} (${relPct(comDesfecho.length, janelaVencida.length)})`,
      isc.length ? `${isc.length} (${porTipo.map(([t, n]) => `${n} ${t}`).join(', ')})` : '0',
      relPct(isc.length, comDesfecho.length || cir.length), janelaEsperada + ' d']);
    for (const x of lista) {
      const c = x.c;
      const mes = String(c.DataCirurgia).slice(0, 7);
      const k = mes + '|' + rotulo;
      const m = mensal.get(k) || { mes, rotulo, cirurgias: 0, isc: 0, desfecho: 0 };
      m.cirurgias++; if (c.ISC === 'S') m.isc++; if (c.ISC === 'S' || normalizarTexto(c.StatusVigilancia) === 'seminfeccao') m.desfecho++;
      mensal.set(k, m);
      const base = [String(c.DataCirurgia).slice(0, 10), c.Prontuario, rotulo, String(c.Procedimento || '').slice(0, 60)];
      if (st(c) === 'dispensada') problemas.push([...base, 'dispensada na triagem — procedimento de notificação obrigatória deveria estar em vigilância']);
      else if (st(c) === 'pendente' && addDias(c.DataCirurgia, 7) <= hoje) problemas.push([...base, 'pendente de triagem há mais de 7 dias']);
      else if (['sob vigilância'].includes(st(c)) && addDias(c.DataCirurgia, janelaDe(c)) <= hoje) problemas.push([...base, 'janela de vigilância vencida sem contato registrado']);
      else if (st(c) === 'sem infecção' && janelaDe(c) === ISC_JANELA_IMPLANTE_DIAS && addDias(c.DataCirurgia, janelaDe(c)) <= hoje && !(typeof contato90Respondido === 'function' && contato90Respondido(c)) && !/sem contato/i.test(String(c.Contato90Em || ''))) problemas.push([...base, 'sem infecção aos 30 dias, mas falta o contato de 90 dias (aba Pós-alta → Contato de 90 dias)']);
      if (janelaDe(c) !== janelaEsperada) problemas.push([...base, `janela de ${janelaDe(c)} dias — esperado ${janelaEsperada} (categoria de vigilância "${categoriaDeVigilancia(c)}")`]);
      if (codigo !== 'CSEC' && !String(c.ProcedimentoNHSN || '').trim()) problemas.push([...base, 'sem categoria NHSN — revisar vocabulário de procedimentos']);
      if (c.ISC === 'S' && (diasAteDeteccao(c) || 0) > janelaEsperada) problemas.push([...base, `ISC com início ${diasAteDeteccao(c)} dias após a cirurgia — fora do período de vigilância de ${janelaEsperada} dias (NT 03/2026)`]);
      if (c.ISC === 'S' && tipoIsc(c) === 'tipo não informado') problemas.push([...base, 'ISC sem tipo (superficial/profunda/órgão) — a notificação pede o tipo']);
    }
  }
  const linhasMensal = [...mensal.values()].sort((a, b) => a.mes.localeCompare(b.mes) || a.rotulo.localeCompare(b.rotulo))
    .map(m => [m.mes, m.rotulo, m.cirurgias, m.isc, relPct(m.isc, m.desfecho || m.cirurgias), m.desfecho]);
  const linhasFora = candidatasFora.map(x => [String(x.c.DataCirurgia).slice(0, 10), x.c.Prontuario, x.a.rotulo, String(x.c.Procedimento || '').slice(0, 70), String(x.c.ProcedimentoNHSN || ''), x.a.motivo])
    .sort((a, b) => b[0].localeCompare(a[0]));

  const secoes = [
    { titulo: 'Panorama por procedimento', tipo: 'tabela',
      colunas: ['Procedimento', 'Cirurgias', 'Entraram na vigilância', 'Pendentes de triagem', 'Dispensadas', 'Janela vencida', 'Com desfecho (efetividade)', 'ISC (tipo)', 'Taxa de ISC', 'Janela'],
      linhas: linhasPanorama },
    { titulo: 'Para a notificação mensal (cirurgias × ISC por mês)', tipo: 'tabela',
      colunas: ['Mês', 'Procedimento', 'Cirurgias', 'ISC', 'Taxa', 'Com desfecho conhecido'], linhas: linhasMensal },
    { titulo: `Problemas a resolver antes de notificar (${problemas.length})`, tipo: 'tabela',
      colunas: ['Data', 'Prontuário', 'Procedimento', 'Nome no relatório', 'Problema'], linhas: problemas.sort((a, b) => b[0].localeCompare(a[0])) },
    { titulo: `Parecidas que ficam de fora (${linhasFora.length}) — conferir`, tipo: 'tabela',
      colunas: ['Data', 'Prontuário', 'Procedimento Anvisa', 'Nome no relatório', 'Categoria NHSN', 'Motivo'], linhas: linhasFora },
    { titulo: 'Critérios (NT GVIMS/GGTES/DIRE3/ANVISA nº 03/2026)', tipo: 'texto', corpo: 'Procedimentos de notificação nacional: cesariana; implante de prótese de quadril e de joelho PRIMÁRIA (revisões ficam de fora); implante de prótese mamária (só com menção a prótese/expansor/implante); derivação ventricular interna (DVE/subgaleal fica de fora); revascularização do miocárdio (ponte periférica fica de fora). Prazo (período de vigilância): nos cinco procedimentos com implante, os três tipos de ISC (incisional superficial, incisional profunda e órgão/cavidade) contam até 90 dias; na cesariana, até 30 dias (dia 1 = data da cirurgia; reabordagem do mesmo sítio reinicia o período). Sempre se notifica o plano mais profundo. Efetividade = cirurgias com janela vencida que têm desfecho conhecido (sem infecção ou ISC). Taxa de ISC = ISC ÷ cirurgias com desfecho conhecido.' }
  ];
  const totalCir = dentro.length, totalIsc = dentro.filter(x => x.c.ISC === 'S').length;
  return { titulo: 'ISC — procedimentos de notificação à Anvisa', secoes,
    resumo: [['Cirurgias de notificação', totalCir], ['ISC nelas', totalIsc], ['Problemas a resolver', problemas.length]] };
}

/* ---- 7c. Relatório ANVISA — notificação mensal (05/11/2026) ----
   Só números, no recorte dos formulários da Anvisa (NT 01/2026 e 02/2026). O mês de
   vigilância é o do FIM do período escolhido (padrão: mês anterior). ISC: as cirurgias cuja
   janela VENCEU no mês de vigilância — 30 dias → cirurgias do mês anterior ao de vigilância;
   90 dias (prótese/implante) → cirurgias de três meses antes. UTI adulto e neonatal:
   pacientes-dia, dispositivo-dia, densidades, utilização e agentes com resistência. */
function _mesRelativo(mesISO, delta) {
  const [a, m] = mesISO.split('-').map(Number);
  const total = a * 12 + (m - 1) + delta;
  const ano = Math.floor(total / 12), mes = total % 12 + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const mm = String(mes).padStart(2, '0');
  return { mes: `${ano}-${mm}`, inicio: `${ano}-${mm}-01`, fim: `${ano}-${mm}-${String(ultimo).padStart(2, '0')}` };
}
const RESISTENCIAS_ANVISA = [
  ['carbapenem', /meropenem|imipenem|ertapenem/],
  ['cefalosporina 3ª/4ª', /ceftriaxon|cefotaxim|ceftazidim|cefepim/],
  ['oxacilina', /oxacilin|cefoxitin/],
  ['vancomicina', /vancomicin|teicoplanin/],
  ['polimixina', /polimixin|colistin/]
];
function relatorioAnvisa(bancos, setoresEscopo, inicio, fim) {
  const mesVig = _mesRelativo(String(fim).slice(0, 7), 0);
  const casosTodos = casosQueValem((bancos.iras || {}).casos);
  const cirurgiasTodas = ((bancos.cirurgias || {}).cirurgias || []);
  const st = c => String(c.StatusVigilancia || 'pendente');
  const RESPOSTAS = ['sem infecção', 'em investigação', 'infecção confirmada'];
  const casoDe = c => casosTodos.find(k => k.ID_IRAS === c.ID_IRAS) || null;
  const tipoIsc = c => {
    const t = normalizarTexto(c.TipoISC) + ' ' + normalizarTexto((casoDe(c) || {}).Topografia);
    return /orgao|espaco|cavidade/.test(t) ? 'órgão/cavidade' : /superfic|profund|incisional/.test(t) ? 'incisional' : 'sem tipo';
  };
  const linhaCirurgias = (rotulo, lista, de90) => {
    /* Tabela de 90 dias: a resposta que vale é a do contato de 90 dias (ou a ISC). */
    const respostas = lista.filter(c => de90 ? (c.ISC === 'S' || ['em investigação', 'infecção confirmada'].includes(st(c)) || (typeof contato90Respondido === 'function' && contato90Respondido(c))) : RESPOSTAS.includes(st(c))).length;
    const isc = lista.filter(c => c.ISC === 'S');
    const inc = isc.filter(c => tipoIsc(c) === 'incisional').length, org = isc.filter(c => tipoIsc(c) === 'órgão/cavidade').length;
    return [rotulo, lista.length, respostas, isc.length, relPct(isc.length, lista.length), `${inc} incisional · ${org} órgão/cavidade${isc.length - inc - org ? ' · ' + (isc.length - inc - org) + ' sem tipo' : ''}`];
  };
  const colunasCir = ['Cirurgia', 'Cirurgias realizadas', 'Respostas da pós-alta', 'ISC', '% ISC (ISC ÷ realizadas)', 'ISC por tipo'];
  /* 30 dias: cirurgias do mês anterior ao de vigilância */
  const m30 = _mesRelativo(mesVig.mes, -1);
  const c30 = cirurgiasTodas.filter(c => relPeriodo(c.DataCirurgia, m30.inicio, m30.fim));
  const anvisaDe = c => (typeof procedimentoAnvisa === 'function' ? procedimentoAnvisa(c) : { codigo: '' });
  const cesarianas = c30.filter(c => anvisaDe(c).codigo === 'CSEC');
  const outras30 = c30.filter(c => anvisaDe(c).codigo !== 'CSEC' && categoriaDeVigilancia(c) !== 'implante' && categoriaDeVigilancia(c) !== 'nao_cirurgico'
    && ['sob vigilância', 'mensagem enviada', 'encerrada sem contato', 'encerrada — óbito', 'encerrada — número incorreto'].concat(RESPOSTAS).includes(st(c)));
  const linhas30 = [linhaCirurgias('Cesariana (Anvisa)', cesarianas), linhaCirurgias('Outras cirurgias em vigilância (30 d, uso interno)', outras30)];
  /* 90 dias: cirurgias de três meses antes do mês de vigilância */
  const m90 = _mesRelativo(mesVig.mes, -3);
  const c90 = cirurgiasTodas.filter(c => relPeriodo(c.DataCirurgia, m90.inicio, m90.fim));
  const linhas90 = PROCEDIMENTOS_ANVISA.filter(([cod]) => cod !== 'CSEC').map(([cod, rotulo]) => linhaCirurgias(rotulo, c90.filter(c => anvisaDe(c).codigo === cod), true));

  const rotMes = m => m.mes.split('-').reverse().join('/');
  /* ---- Próteses: contato de 30 E de 90 dias, caso a caso (pedido da enfermeira, 01/12/2026) ----
     30 d: a situação da pós-alta mudou para uma resposta (ou houve ISC); "sem resposta" =
     encerrada sem contato / número incorreto. 90 d: Contato90Em com data (ou ISC já no 30 d);
     "sem contato" registrado = sem resposta. Óbito fica à parte (não é contato perdido). */
  const SEM_RESPOSTA_30 = ['encerrada sem contato', 'encerrada — número incorreto'];
  const contato30 = c => c.ISC === 'S' || RESPOSTAS.includes(st(c)) ? 'feito' : st(c) === 'encerrada — óbito' ? 'óbito'
    : SEM_RESPOSTA_30.includes(st(c)) ? 'sem resposta' : 'pendente';
  const contato90 = c => contato30(c) === 'óbito' ? 'óbito' : (c.ISC === 'S' || ['em investigação', 'infecção confirmada'].includes(st(c))
    || (typeof contato90Respondido === 'function' && contato90Respondido(c))) ? 'feito'
    : /sem contato/i.test(String(c.Contato90Em || '')) || SEM_RESPOSTA_30.includes(st(c)) ? 'sem resposta' : 'pendente';
  const linhaProtese = (rotulo, lista) => {
    const n = (f, v) => lista.filter(c => f(c) === v).length;
    const isc = lista.filter(c => c.ISC === 'S');
    return [rotulo, lista.length, n(contato30, 'feito'), n(contato30, 'sem resposta'), n(contato30, 'pendente'),
      n(contato90, 'feito'), n(contato90, 'sem resposta'), n(contato90, 'pendente'), n(contato30, 'óbito'),
      isc.filter(c => tipoIsc(c) === 'incisional').length, isc.filter(c => tipoIsc(c) === 'órgão/cavidade').length];
  };
  const colunasProtese = ['Procedimento', 'Cirurgias', '30 d: contato feito', '30 d: sem resposta', '30 d: sem registro',
    '90 d: contato feito', '90 d: sem resposta', '90 d: sem registro', 'Óbito', 'ISC incisional', 'ISC órgão/cavidade'];
  const PROTESES = PROCEDIMENTOS_ANVISA.filter(([cod]) => cod !== 'CSEC');
  const c30Proteses = c30.filter(c => anvisaDe(c).codigo && anvisaDe(c).codigo !== 'CSEC');
  const linhasProtese90 = PROTESES.map(([cod, rotulo]) => linhaProtese(rotulo, c90.filter(c => anvisaDe(c).codigo === cod)));
  const linhasProtese30 = PROTESES.map(([cod, rotulo]) => linhaProtese(rotulo, c30Proteses.filter(c => anvisaDe(c).codigo === cod)));

  /* ---- O formulário da Anvisa (ISC), pergunta por pergunta, na ordem do formulário ----
     Cesariana: cirurgias do mês anterior (30 d vencidos); próteses: de três meses antes (90 d
     vencidos). "Em quantas cirurgias foi feita a vigilância pós-alta" = pelo menos um contato
     respondido (nas próteses, 30 OU 90 dias — o detalhe vai entre parênteses). */
  const formulario = () => {
    const grupos = PROCEDIMENTOS_ANVISA.map(([cod, rotulo]) => {
      const lista = cod === 'CSEC' ? cesarianas : c90.filter(c => anvisaDe(c).codigo === cod);
      const isc = lista.filter(c => c.ISC === 'S');
      const f30 = lista.filter(c => contato30(c) === 'feito').length;
      const f90 = lista.filter(c => contato90(c) === 'feito').length;
      const comContato = cod === 'CSEC' ? f30 : lista.filter(c => contato30(c) === 'feito' || contato90(c) === 'feito').length;
      const whats = lista.some(c => String(c.MensagemEnviadaEm || '').trim());
      return { rotulo, mes: cod === 'CSEC' ? rotMes(m30) : rotMes(m90), n: lista.length, comContato, f30, f90, cod,
        inc: isc.filter(c => tipoIsc(c) === 'incisional').length, org: isc.filter(c => tipoIsc(c) === 'órgão/cavidade').length,
        semTipo: isc.filter(c => tipoIsc(c) === 'sem tipo').length,
        tipo: comContato ? (whats ? 'WhatsApp; ligação telefônica (o app não separa o canal da resposta)' : 'ligação telefônica / WhatsApp (o app não separa o canal)') : '—' };
    });
    const simNao = v => v ? 'Sim' : 'Não';
    const linhas = [
      ['Mês das cirurgias (janela vencida)', ...grupos.map(g => g.mes)],
      ['Foi realizada a cirurgia no mês?', ...grupos.map(g => simNao(g.n))],
      ['Foi realizada vigilância desse procedimento?', ...grupos.map(g => g.n ? simNao(g.comContato) : '—')],
      ['Nº de ISC incisional (superficial/profunda) — numerador', ...grupos.map(g => g.n ? String(g.inc) + (g.semTipo ? ` (+${g.semTipo} ISC sem tipo — classificar)` : '') : '—')],
      ['Nº de ISC órgão/cavidade — numerador', ...grupos.map(g => g.n ? String(g.org) : '—')],
      ['Nº total de cirurgias no período — denominador', ...grupos.map(g => String(g.n))],
      ['Fez vigilância pós-alta?', ...grupos.map(g => g.n ? simNao(g.comContato) : '—')],
      ['Tipo de vigilância pós-alta', ...grupos.map(g => g.tipo)],
      ['Em quantas cirurgias foi realizada vigilância pós-alta?', ...grupos.map(g => !g.n ? '—' : g.cod === 'CSEC' ? String(g.comContato)
        : `${g.comContato} (30 d: ${g.f30} · 90 d: ${g.f90})`)]
    ];
    return { colunas: ['Pergunta do formulário', ...grupos.map(g => g.rotulo)], linhas };
  };

  /* UTI: censo NISS + IRAS do mês de vigilância + agentes com resistência */
  const sens = indiceSensibilidade(bancos);
  const culturas = ((bancos.culturas || {}).culturas || []);
  let _indiceAnvisa = null;
  const indiceCulturasAnvisa = () => (_indiceAnvisa = _indiceAnvisa || indiceCulturasPorProntuario(culturas));
  const blocoUTI = (rotulo, filtroSetor) => {
    const setores = [...new Set(((bancos.denominadores || {}).dispositivos_dia || []).map(l => String(l.Setor || '').trim()))].filter(s => s && filtroSetor(s));
    const casos = casosTodos.filter(k => relPeriodo(k.DataInfeccao, mesVig.inicio, mesVig.fim) && filtroSetor(k.Setor));
    const util = setores.length ? utilizacaoDispositivos(bancos, casos, mesVig.inicio, mesVig.fim, setores) : null;
    const linha = disp => { const l = util && util.linhas.find(x => x.dispositivo === disp); return l ? [l.dias, l.iras, l.densidade === null ? '—' : l.densidade, l.utilizacao === null ? '—' : Math.round(l.utilizacao * 100) + '%'] : ['—', casos.filter(k => grupoDispositivoDaIRAS(k) === disp).length, '—', '—']; };
    const indicadores = [
      ['Pacientes-dia na UTI', util ? util.pacientesDia : '— (sem censo NISS)'],
      ['Cateter central-dia · IPCS · densidade/1.000 · utilização', linha('Cateter central').join(' · ')],
      ['Ventilação mecânica-dia · PAV · densidade/1.000 · utilização', linha('Ventilação mecânica').join(' · ')],
      ['Cateter vesical-dia · ITU-AC · densidade/1.000 · utilização', linha('Sonda vesical').join(' · ')]
    ];
    /* agentes: um por caso, pelo campo Microrganismo; resistência pelo antibiograma da cultura-agente */
    const agentes = grupo => {
      const m = new Map();
      for (const k of casos.filter(k => grupoDispositivoDaIRAS(k) === grupo)) {
        const nome = String(k.Microrganismo || '').trim() || '(sem agente informado)';
        const acc = m.get(nome) || { n: 0, testados: 0, r: Object.fromEntries(RESISTENCIAS_ANVISA.map(([r]) => [r, 0])) };
        acc.n++;
        /* cultura do agente: a vinculada no caso; sem vínculo (58% dos casos de jun–nov/2026), a
           melhor cultura do cruzamento IRAS × cultura (mesmo paciente, sítio, ±3 dias) */
        let cultura = k.ID_CulturaAgente ? culturas.find(c => c.ID_Cultura === k.ID_CulturaAgente) : null;
        if (!cultura) { const melhor = melhorCulturaDaIRAS(k, indiceCulturasAnvisa(), JANELA_IRAS_CULTURA, sens); cultura = melhor ? melhor.cultura : null; }
        const painel = cultura ? (sens.get(cultura.ID_Cultura) || []) : [];
        /* mecanismo na grafia única: "ERC", "CRAb", "CRPa" escapavam do teste de carbapenem */
        const mec = normalizarTexto(cultura ? mecanismoDaCultura(cultura, sens) : '');
        if (painel.length || mec) acc.testados++;
        for (const [rot, re] of RESISTENCIAS_ANVISA) {
          const resistente = painel.some(s => s.Resultado === 'R' && re.test(normalizarTexto(s.Antibiotico)))
            || (rot === 'carbapenem' && /carbapen|kpc|ndm/.test(mec)) || (rot === 'oxacilina' && /mrsa|oxacilin/.test(mec)) || (rot === 'vancomicina' && /vre/.test(mec)) || (rot === 'cefalosporina 3ª/4ª' && /esbl/.test(mec));
          if (resistente) acc.r[rot]++;
        }
        m.set(nome, acc);
      }
      return [...m.entries()].sort((a, b) => b[1].n - a[1].n).map(([nome, a]) => [nome, a.n, a.testados, ...RESISTENCIAS_ANVISA.map(([rot]) => a.r[rot])]);
    };
    const colunasAg = ['Microrganismo', 'Nº de casos', 'Com antibiograma', ...RESISTENCIAS_ANVISA.map(([r]) => 'R a ' + r)];
    return [
      { titulo: `${rotulo} — ${mesVig.mes.split('-').reverse().join('/')}${setores.length ? ' (' + setores.join(', ') + ')' : ''}`, tipo: 'numeros', itens: indicadores },
      { titulo: `${rotulo} — agentes da IPCS e resistência`, tipo: 'tabela', colunas: colunasAg, linhas: agentes('Cateter central') },
      { titulo: `${rotulo} — agentes da ITU-AC e resistência`, tipo: 'tabela', colunas: colunasAg, linhas: agentes('Sonda vesical') }
    ];
  };
  const secoes = [
    { titulo: `Formulário da Anvisa (ISC) — campo a campo, mês de vigilância ${rotMes(mesVig)}`, tipo: 'tabela', ...formulario() },
    { titulo: `Próteses — contatos de 30 e de 90 dias (cirurgias de ${rotMes(m90)}, as duas janelas vencidas)`, tipo: 'tabela', colunas: colunasProtese, linhas: linhasProtese90 },
    { titulo: `Próteses — cirurgias de ${rotMes(m30)} (30 dias vencidos; o contato de 90 dias ainda não chegou)`, tipo: 'tabela', colunas: colunasProtese, linhas: linhasProtese30 },
    { titulo: `ISC — vigilância de 30 dias vencida em ${rotMes(mesVig)} (cirurgias de ${rotMes(m30)})`, tipo: 'tabela', colunas: colunasCir, linhas: linhas30 },
    { titulo: `ISC — vigilância de 90 dias vencida em ${rotMes(mesVig)} (cirurgias com prótese/implante de ${rotMes(m90)})`, tipo: 'tabela', colunas: colunasCir, linhas: linhas90 },
    ...blocoUTI('UTI adulto', _setorUTIAdulto),
    ...blocoUTI('UTI neonatal', s => /neonat/i.test(String(s || ''))),
    { titulo: 'Notas', tipo: 'texto', corpo: 'Só números — os formulários da Anvisa não levam nome nem prontuário. ISC incisional = superficial + profunda (a Anvisa pede incisional e órgão/cavidade separadas; nos procedimentos com implante, os três tipos contam até 90 dias — NT 03/2026; sempre o plano mais profundo). % ISC = ISC ÷ cirurgias realizadas, como pedido pela CCIH; a Anvisa usa o mesmo denominador. Pacientes-dia e dispositivo-dia vêm do censo NISS do mês; a UTI neonatal só aparece com NISS próprio e a Anvisa a pede por faixa de peso ao nascer (não disponível no app). Resistência: antibiograma da cultura vinculada ao caso ou mecanismo registrado. Consumo de antimicrobianos (gramas) e de álcool/sabonete ainda não entram neste relatório.' }
  ];
  return { titulo: 'Relatório ANVISA — notificação mensal', secoes,
    resumo: [['Mês de vigilância', mesVig.mes], ['Cesarianas (30 d vencidos)', cesarianas.length], ['Cirurgias com prótese (90 d vencidos)', c90.filter(c => anvisaDe(c).codigo && anvisaDe(c).codigo !== 'CSEC').length]] };
}

/* ---- 8. Resumo executivo ---- */
function relatorioResumoExecutivo(bancos, setoresEscopo, inicio, fim) {
  const partes = [
    relatorioIRAS(bancos, setoresEscopo, inicio, fim),
    relatorioMicrobiologico(bancos, setoresEscopo, inicio, fim),
    relatorioHigiene(bancos, setoresEscopo, inicio, fim),
    relatorioAntibioticos(bancos, setoresEscopo, inicio, fim),
    relatorioIsolamentos(bancos, setoresEscopo, inicio, fim),
    relatorioSepse(bancos, setoresEscopo, inicio, fim),
    relatorioPosAlta(bancos, setoresEscopo, inicio, fim)
  ];
  return { titulo: 'Resumo executivo',
    secoes: partes.map(p => ({ titulo: p.titulo, tipo: 'numeros', itens: p.resumo })),
    resumo: [] };
}

/* ---- Perfil microbiológico das IRAS (anual/semestral) ----
   Reproduz o relatório consolidado que a CCIH entrega à direção: panorama das IRAS por
   setor e período, agentes isolados nas IRAS, agentes por sítio, cepas multirresistentes
   de importância epidemiológica e o perfil de resistência das enterobactérias (%R por
   espécie × antibiótico, em duas versões: só IRAS e todos os isolados). */

function colunasDoPerfil(anoInicial, anoFinal, porSemestre) {
  const colunas = [];
  for (let ano = anoInicial; ano <= anoFinal; ano++) {
    if (porSemestre) {
      colunas.push({ rotulo: `${ano} 1ºsem`, inicio: `${ano}-01-01`, fim: `${ano}-06-30` });
      colunas.push({ rotulo: `${ano} 2ºsem`, inicio: `${ano}-07-01`, fim: `${ano}-12-31` });
    } else {
      colunas.push({ rotulo: String(ano), inicio: `${ano}-01-01`, fim: `${ano}-12-31` });
    }
  }
  return colunas;
}

/* Gram pelo gênero — para o texto "X% Gram-negativos, Y% Gram-positivos, Z% fungos". */
const GENEROS_GRAM_POSITIVOS = ['staphylococcus', 'streptococcus', 'enterococcus',
  'corynebacterium', 'listeria', 'bacillus', 'clostrid'];
const GENEROS_FUNGOS = ['candida', 'aspergillus', 'cryptococcus', 'fusarium', 'trichosporon'];
function classificarGram(microrganismo) {
  const n = normalizarTexto(microrganismo);
  if (!n) return '';
  if (GENEROS_FUNGOS.some(g => n.includes(g)) || n.includes('levedura') || n.includes('fungo')) return 'fungos';
  if (GENEROS_GRAM_POSITIVOS.some(g => n.includes(g)) || n.includes('grampositivo')) return 'Gram-positivos';
  if (GENEROS_GRAM_NEGATIVOS.some(g => n.includes(g)) || n.includes('gramnegativo')
    || n.includes('enterobacteria') || n.includes('haemophilus') || n.includes('moraxella')) return 'Gram-negativos';
  return 'não classificados';
}

/* Espécie canônica para as tabelas de %R. Devolve null quando não é enterobactéria.
   "Enterobactéria (não identificada)" contém "enterobacter" no normalizado — o teste de
   'enterobacteria' vem ANTES para ela não virar Enterobacter spp. */
function especieEnterobacteria(microrganismo) {
  const n = normalizarTexto(microrganismo);
  if (!n) return null;
  if (n.includes('enterobacteria')) return 'Enterobactéria (não identificada)';
  if (n.includes('escherichia')) return 'Escherichia coli';
  if (n.includes('klebsiella')) {
    if (n.includes('pneumoniae')) return 'Klebsiella pneumoniae';
    if (n.includes('oxytoca')) return 'Klebsiella oxytoca';
    return 'Klebsiella spp';
  }
  if (n.includes('enterobacter')) return 'Enterobacter spp';
  if (n.includes('proteus')) return 'Proteus spp';
  if (n.includes('citrobacter')) return 'Citrobacter spp';
  if (n.includes('serratia')) return 'Serratia spp';
  if (n.includes('morganella')) return 'Morganella morganii';
  if (n.includes('providencia') || n.includes('salmonella') || n.includes('shigella')
    || n.includes('hafnia') || n.includes('raoultella')) return 'Outras enterobactérias';
  return null;
}

/* Antibióticos-chave do perfil de resistência; sinônimos já normalizados. */
const ATB_PERFIL = [
  ['Ceftriaxona', ['ceftriaxona']],
  ['Ciprofloxacino', ['ciprofloxacino', 'ciprofloxacina']],
  ['Sulfa/TMP', ['sulfametoxazoltrimetoprima', 'trimetoprimasulfametoxazol', 'sulfametoxazolacidotrimetoprima']],
  ['Amicacina', ['amicacina']],
  ['Pip/Tazo', ['piperacilinatazobactam', 'piperacilinaacidotazobactam']],
  ['Meropenem', ['meropenem']]
];
const _SULFA = ['sulfametoxazoltrimetoprima', 'trimetoprimasulfametoxazol', 'sulfametoxazolacidotrimetoprima'];

/* Espécies canônicas dos demais grupos do antibiograma cumulativo. */
function especieNaoFermentador(microrganismo) {
  const n = normalizarTexto(microrganismo);
  if (!n) return null;
  if (n.includes('pseudomonas')) return n.includes('aeruginosa') ? 'Pseudomonas aeruginosa' : 'Pseudomonas spp';
  if (n.includes('acinetobacter')) return n.includes('baumannii') ? 'Acinetobacter baumannii' : 'Acinetobacter spp';
  if (n.includes('stenotrophomonas')) return 'Stenotrophomonas maltophilia';
  if (n.includes('burkholderia')) return 'Burkholderia spp';
  return null;
}
function especieStaphAureus(microrganismo) {
  const n = normalizarTexto(microrganismo);
  return n.includes('aureus') ? 'Staphylococcus aureus' : null;
}
function especieEnterococo(microrganismo) {
  const n = normalizarTexto(microrganismo);
  if (!n.includes('enterococcus') && !n.includes('enterococo')) return null;
  if (n.includes('faecalis')) return 'Enterococcus faecalis';
  if (n.includes('faecium')) return 'Enterococcus faecium';
  return 'Enterococcus spp';
}

/* Grupos do antibiograma cumulativo: cada um com classificador de espécie e painel de
   antibióticos próprio. A ordem é a de exibição no perfil. */
const GRUPOS_ANTIBIOGRAMA = [
  { chave: 'Enterobactérias', classificar: especieEnterobacteria, rotuloTotal: 'TODAS as enterobactérias',
    atbs: [...ATB_PERFIL,
      ['Cefepime', ['cefepime', 'cefepima']],
      ['Ertapenem', ['ertapenem']],
      ['Gentamicina', ['gentamicina']]] },
  { chave: 'Não fermentadores', classificar: especieNaoFermentador, rotuloTotal: 'TODOS os não fermentadores',
    atbs: [
      ['Cefepime', ['cefepime', 'cefepima']],
      ['Ceftazidima', ['ceftazidima']],
      ['Pip/Tazo', ['piperacilinatazobactam', 'piperacilinaacidotazobactam']],
      ['Meropenem', ['meropenem']],
      ['Ciprofloxacino', ['ciprofloxacino', 'ciprofloxacina']],
      ['Amicacina', ['amicacina']],
      ['Polimixina B', ['polimixinab', 'polimixina', 'colistina']]] },
  { chave: 'Staphylococcus aureus', classificar: especieStaphAureus, rotuloTotal: null,
    atbs: [
      ['Oxacilina', ['oxacilina']],
      ['Vancomicina', ['vancomicina']],
      ['Clindamicina', ['clindamicina']],
      ['Sulfa/TMP', _SULFA]] },
  { chave: 'Enterococcus', classificar: especieEnterococo, rotuloTotal: 'TODOS os enterococos',
    atbs: [
      ['Ampicilina', ['ampicilina']],
      ['Vancomicina', ['vancomicina']],
      ['Teicoplanina', ['teicoplanina']],
      ['Linezolida', ['linezolida']]] }
];

function corDeResistencia(pct) {
  return pct < 20 ? 'verde' : pct < 50 ? 'laranja' : 'vermelho';
}

function indiceSensibilidade(bancos) {
  const indice = new Map();
  for (const s of ((bancos.culturas || {}).sensibilidade || [])) {
    if (!indice.has(s.ID_Cultura)) indice.set(s.ID_Cultura, []);
    indice.get(s.ID_Cultura).push(s);
  }
  return indice;
}

/* Mecanismo na grafia única (fenotipoResistencia): o laboratório escreve o mesmo achado de 10
   jeitos ("ERC", "CRAb", "CRPa", "BGN-NF resistente aos carbapenêmicos", "Resistente a
   carbapenêmicos"…) e os relatórios contavam cada grafia numa linha (auditoria de 08/12/2026). */
function mecanismoDaCultura(cultura, sensPorCultura) {
  const m = String(cultura.MecanismoResistencia || '').trim()
    || inferirMecanismo(cultura.Microrganismo, sensPorCultura.get(cultura.ID_Cultura) || []);
  return m && typeof fenotipoResistencia === 'function' ? fenotipoResistencia(m) : m;
}

/* ---- Antibiograma cumulativo (decisões de 08/12/2026, norma CLSI M39) ----
   - Período: o painel S/I/R só existe no banco desde jun/2026 — antes disso a tabela mediria
     só as culturas com mecanismo no laudo. Vai até o fim do último mês COMPLETO.
   - Primeiro isolado por paciente: cada paciente conta UMA vez por espécie no período (a
     primeira cultura daquela espécie com antibiograma), qualquer que seja o material. O
     paciente grave com várias culturas repetidas inflava a resistência (K. pneumoniae ×
     meropenem: 36,5% com todos os isolados, 32,3% por paciente, jun–nov/2026).
   - Menos de 30 pacientes na espécie: a linha sai marcada (a norma pede ≥30). */
const ANTIBIOGRAMA_DESDE = '2026-06-01';
const ANTIBIOGRAMA_MINIMO = 30;
function periodoDoAntibiograma(inicio, fim, hoje) {
  const h = String(hoje || (typeof hojeISO === 'function' ? hojeISO() : new Date().toISOString().slice(0, 10))).slice(0, 10);
  const fimMesAnterior = new Date(Date.UTC(Number(h.slice(0, 4)), Number(h.slice(5, 7)) - 1, 0)).toISOString().slice(0, 10);
  const de = String(inicio) > ANTIBIOGRAMA_DESDE ? String(inicio) : ANTIBIOGRAMA_DESDE;
  const ate = String(fim) < fimMesAnterior ? String(fim) : fimMesAnterior;
  return { inicio: de, fim: ate, vazio: de > ate };
}
function primeiroIsoladoPorPaciente(culturas, classificar, sensPorCultura, identidadeDe) {
  const idDe = identidadeDe || (p => p);
  const vistos = new Set();
  const saida = [];
  const ordenadas = (culturas || []).slice().sort((a, b) => String(a.DataColeta).localeCompare(String(b.DataColeta)));
  for (const c of ordenadas) {
    const especie = classificar(c.Microrganismo);
    if (!especie || !(sensPorCultura.get(c.ID_Cultura) || []).length) continue;
    const pr = normalizarProntuario(c.Prontuario);
    const chave = (pr ? (idDe(pr) || pr) : 'cultura:' + c.ID_Cultura) + '|' + especie;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(c);
  }
  return saida;
}

/* Tabela %R de UM grupo: espécies × antibióticos do painel do grupo. Cada célula é
   { t: '38% (n=16)', cor } — verde <20%, laranja 20–49%, vermelho ≥50%. */
function tabelaResistencia(culturas, sensPorCultura, grupo, opcoes) {
  const op = opcoes || {};
  if (op.primeiroIsolado) culturas = primeiroIsoladoPorPaciente(culturas, grupo.classificar, sensPorCultura, op.identidadeDe);
  const marcaPequena = (rotulo, n) => op.primeiroIsolado && n < ANTIBIOGRAMA_MINIMO ? `${rotulo} ⚠ n<${ANTIBIOGRAMA_MINIMO}` : rotulo;
  const porEspecie = new Map();
  for (const c of culturas) {
    const especie = grupo.classificar(c.Microrganismo);
    if (!especie) continue;
    if (!porEspecie.has(especie)) porEspecie.set(especie, []);
    porEspecie.get(especie).push(c);
  }
  const linhaDe = (rotulo, lista) => {
    const linha = [rotulo, lista.length];
    for (const [, sinonimos] of grupo.atbs) {
      let testados = 0, resistentes = 0;
      for (const c of lista) {
        const itens = (sensPorCultura.get(c.ID_Cultura) || [])
          .filter(s => sinonimos.includes(normalizarTexto(s.Antibiotico)) && ['R', 'S', 'I'].includes(s.Resultado));
        if (!itens.length) continue;
        testados++;
        if (itens.some(s => s.Resultado === 'R')) resistentes++;
      }
      if (!testados) { linha.push('—'); continue; }
      const pct = Math.round(resistentes / testados * 100);
      linha.push({ t: `${pct}% (n=${testados})`, cor: corDeResistencia(pct) });
    }
    return linha;
  };
  const linhas = [...porEspecie.entries()].sort((a, b) => b[1].length - a[1].length)
    .map(([especie, lista]) => linhaDe(marcaPequena(especie, lista.length), lista));
  const todas = [...porEspecie.values()].flat();
  if (grupo.rotuloTotal && todas.length) linhas.push(linhaDe(grupo.rotuloTotal, todas));
  return { colunas: ['Espécie', op.primeiroIsolado ? 'Pacientes' : 'n', ...grupo.atbs.map(([rotulo]) => rotulo)], linhas };
}

/* Compatibilidade: a tabela original de enterobactérias, agora um caso particular. */
function tabelaResistenciaEnterobacterias(culturas, sensPorCultura) {
  return tabelaResistencia(culturas, sensPorCultura,
    { chave: 'Enterobactérias', classificar: especieEnterobacteria, rotuloTotal: 'TODAS as enterobactérias', atbs: ATB_PERFIL });
}

/* ---- Cruzamento IRAS × cultura (por sítio) --------------------------------------------
   Liga cada IRAS às culturas que a documentam: material do sítio + HEMOCULTURA, que vale para
   qualquer infecção (bacteremia secundária de pneumonia, pielonefrite etc.). Janela de datas
   em torno da data da infecção. Sítios cuja cultura é tipicamente EXTERNA — ISC (centro
   cirúrgico) e ITU (urocultura ambulatorial) — são ligados quando a cultura existe, mas a
   AUSÊNCIA não é cobrada; só IPCS e pneumonia, coletadas no hospital, têm ausência tratada
   como falha a investigar. Regras clínicas validadas com a CCIH (12/09/2026); ver o achado
   no HNSC em PENDENCIAS. */
const HEMOCULTURA_UNIVERSAL = /hemocultura/;
const SITIOS_IRAS = [
  { chave: 'IPCS', topo: /ipcs|correntesanguinea|bacteremia/, materiais: /(?!)/, cobraAusencia: true },
  { chave: 'Respiratória', topo: /pav|pneumonia|traqueo|pulmonar/,
    materiais: /secrecaotraqueal|aspiradotraqueal|escarro|lavadobroncoalveolar|liquidopleural/, cobraAusencia: true },
  { chave: 'ITU', topo: /itu|urinar/, materiais: /urocultura|urina/, cobraAusencia: false },
  { chave: 'ISC', topo: /isc|sitiocirurgico/,
    materiais: /liquor|liquidoarticular|liquidoascitico|liquidopleural|urocultura|urina|fragmentodetecido|partesmoles|feridaoperatoria/, cobraAusencia: false },
  { chave: 'Intra-abdominal', topo: /abdominal|ascitic|periton/, materiais: /liquidoascitico|fragmentodetecido/, cobraAusencia: false }
];
const JANELA_IRAS_CULTURA = 3;

function sitioDaIRAS(topografia) {
  const n = normalizarTexto(topografia);
  return SITIOS_IRAS.find(s => s.topo.test(n)) || null;
}

/* Uma cultura documenta a IRAS se for hemocultura (universal) ou material do próprio sítio. */
function materialCasaSitio(material, sitio) {
  const m = normalizarTexto(material);
  return HEMOCULTURA_UNIVERSAL.test(m) || (!!sitio && sitio.materiais.test(m));
}

function _diasEntreDatas(a, b) {
  const da = Date.parse(String(a || '').slice(0, 10) + 'T00:00:00Z');
  const db = Date.parse(String(b || '').slice(0, 10) + 'T00:00:00Z');
  return (isFinite(da) && isFinite(db)) ? Math.abs(da - db) / 864e5 : Infinity;
}

/* Índice prontuário → culturas COM germe (não varre 38 mil linhas por caso). */
function indiceCulturasPorProntuario(culturas) {
  const idx = new Map();
  for (const c of (culturas || [])) {
    if (!germeDaCultura(c.Microrganismo)) continue;
    const p = normalizarProntuario(c.Prontuario);
    if (!p) continue;
    if (!idx.has(p)) idx.set(p, []);
    idx.get(p).push(c);
  }
  return idx;
}

/* Culturas ligadas a UMA IRAS, ordenadas pela proximidade de data. */
function culturasDaIRAS(caso, indice, janela) {
  const sitio = sitioDaIRAS(caso.Topografia);
  const p = normalizarProntuario(caso.Prontuario);
  if (!p) return [];
  return (indice.get(p) || [])
    .filter(c => _diasEntreDatas(c.DataColeta, caso.DataInfeccao) <= janela && materialCasaSitio(c.Material, sitio))
    .sort((a, b) => _diasEntreDatas(a.DataColeta, caso.DataInfeccao) - _diasEntreDatas(b.DataColeta, caso.DataInfeccao));
}

const _generoDe = s => normalizarTexto(String(s || '').trim().split(/\s+/)[0]);

/* Melhor cultura para definir o agente da IRAS — a mais próxima na data nem sempre é a
   certa (paciente com várias hemoculturas). Ordem dos critérios: gênero que bate com o
   agente do caso > material específico do sítio (hemocultura só é "específica" na IPCS,
   onde É o material do sítio) > menor distância de data > ter antibiograma. Devolve
   { cultura, agenteProvavel }; germes distintos empatados nos três primeiros critérios
   viram "A + B" (infecção polimicrobiana). */
function melhorCulturaDaIRAS(caso, indice, janela, sensPorCultura) {
  const ligadas = culturasDaIRAS(caso, indice, janela);
  if (!ligadas.length) return null;
  const sitio = sitioDaIRAS(caso.Topografia);
  const generoCaso = _generoDe(caso.Microrganismo);
  const nota = c => {
    const m = normalizarTexto(c.Material);
    const especifico = !!sitio && (sitio.materiais.test(m)
      || (sitio.chave === 'IPCS' && HEMOCULTURA_UNIVERSAL.test(m)));
    return [
      generoCaso && _generoDe(c.Microrganismo) === generoCaso ? 0 : 1,
      especifico ? 0 : 1,
      _diasEntreDatas(c.DataColeta, caso.DataInfeccao),
      (sensPorCultura && (sensPorCultura.get(c.ID_Cultura) || []).length) ? 0 : 1
    ];
  };
  const ordenadas = ligadas.map(c => ({ c, n: nota(c) }))
    .sort((a, b) => a.n[0] - b.n[0] || a.n[1] - b.n[1] || a.n[2] - b.n[2] || a.n[3] - b.n[3]);
  const topo = ordenadas[0].n;
  const empatadas = ordenadas.filter(x => x.n[0] === topo[0] && x.n[1] === topo[1] && x.n[2] === topo[2]);
  const germes = [...new Set(empatadas.map(x => String(x.c.Microrganismo || '').trim()).filter(Boolean))];
  return { cultura: ordenadas[0].c, agenteProvavel: germes.join(' + ') };
}

/* Agrega o cruzamento no período: cobertura por sítio, divergências (agente do caso × cultura
   ligada) e ausências reais (IPCS/pneumonia sem cultura). Núcleo puro, testável. */
function cruzarIRAScomCulturas(bancos, inicio, fim, janela, sensPorCultura, filtroCaso) {
  janela = janela == null ? JANELA_IRAS_CULTURA : janela;
  const casos = ((bancos.iras || {}).casos || []).filter(k => !_indeterminado(k) && relPeriodo(k.DataInfeccao, inicio, fim)
    && (!filtroCaso || filtroCaso(k)));
  const indice = indiceCulturasPorProntuario((bancos.culturas || {}).culturas || []);
  const porSitio = new Map();
  const divergencias = [], ausencias = [];
  const ligadasPorId = new Map();
  for (const k of casos) {
    const sitio = sitioDaIRAS(k.Topografia);
    const chave = sitio ? sitio.chave : 'Outro';
    const acc = porSitio.get(chave) || { sitio: chave, casos: 0, ligados: 0, cobraAusencia: sitio ? sitio.cobraAusencia : false };
    acc.casos++;
    const ligadas = culturasDaIRAS(k, indice, janela);
    if (ligadas.length) acc.ligados++;
    ligadas.forEach(c => ligadasPorId.set(c.ID_Cultura, c));
    porSitio.set(chave, acc);
    const agenteCaso = String(k.Microrganismo || '').trim();
    if (agenteCaso && ligadas.length) {
      const generosCultura = new Set(ligadas.map(c => _generoDe(c.Microrganismo)));
      if (!generosCultura.has(_generoDe(agenteCaso))) {
        const melhor = melhorCulturaDaIRAS(k, indice, janela, sensPorCultura);
        divergencias.push({ Prontuario: k.Prontuario, DataInfeccao: k.DataInfeccao, Topografia: k.Topografia,
          agenteCaso, agentesCultura: [...new Set(ligadas.map(c => c.Microrganismo))].join(' / '),
          agenteProvavel: melhor ? melhor.agenteProvavel : '' });
      }
    }
    if (sitio && sitio.cobraAusencia && !ligadas.length) {
      ausencias.push({ Prontuario: k.Prontuario, DataInfeccao: k.DataInfeccao, Topografia: k.Topografia, agenteCaso: agenteCaso || '(sem agente)' });
    }
  }
  return { janela, porSitio: [...porSitio.values()], divergencias, ausencias, totalCasos: casos.length,
    culturasLigadas: [...ligadasPorId.values()] };
}

function perfilMicrobiologico(bancos, anoInicial, anoFinal, porSemestre) {
  const colunas = colunasDoPerfil(anoInicial, anoFinal, porSemestre);
  const inicio = colunas[0].inicio, fim = colunas[colunas.length - 1].fim;
  const naColuna = (data, col) => relPeriodo(data, col.inicio, col.fim);
  const sensPorCultura = indiceSensibilidade(bancos);

  /* Linhas "rótulo × colunas (+Total)" a partir de uma lista com data e chave. */
  const tabelaCruzada = (itens, dataDe, chaveDe, cabecalho, limite) => {
    const porChave = new Map();
    for (const item of itens) {
      const chave = String(chaveDe(item) || '').trim() || '(não informado)';
      if (!porChave.has(chave)) porChave.set(chave, []);
      porChave.get(chave).push(item);
    }
    let linhas = [...porChave.entries()]
      .map(([chave, lista]) => [chave, ...colunas.map(col => lista.filter(i => naColuna(dataDe(i), col)).length), lista.length])
      .sort((a, b) => b[b.length - 1] - a[a.length - 1]);
    if (limite && linhas.length > limite) {
      const resto = linhas.slice(limite);
      const somas = colunas.map((_, i) => resto.reduce((acc, l) => acc + l[i + 1], 0));
      linhas = linhas.slice(0, limite)
        .concat([[`Outros (${resto.length})`, ...somas, somas.reduce((a, b) => a + b, 0)]]);
    }
    if (linhas.length > 1) {
      linhas.push(['TOTAL', ...colunas.map((col, i) => linhas.reduce((acc, l) => acc + l[i + 1], 0)),
        linhas.reduce((acc, l) => acc + l[l.length - 1], 0)]);
    }
    return { colunas: [cabecalho, ...colunas.map(c => c.rotulo), 'Total'], linhas };
  };

  /* 1. Panorama das IRAS: só as que valem (confirmadas/digitadas; antes da dupla assinatura, as
     do sistema antigo) — o perfil de 2026 contava 641 IRAS, com 139 descartadas e 98 suspeitas
     (auditoria de 08/12/2026). */
  const casos = casosQueValem((bancos.iras || {}).casos).filter(k => relPeriodo(k.DataInfeccao, inicio, fim));
  const idsCasosValidos = new Set(((bancos.iras || {}).casos || []).filter(_casoValeReuniao).map(k => String(k.ID_IRAS || '')).filter(Boolean));
  const inicioAss = _inicioSegundaAssinatura();
  const identidadeDe = typeof identidadePorNome === 'function' && ((bancos.pacientes || {}).pacientes || []).length
    ? identidadePorNome(bancos.pacientes.pacientes) : null;
  const internacoes = ((bancos.pacientes || {}).internacoes || []);
  const panorama = tabelaCruzada(casos, k => k.DataInfeccao, k => k.Setor, 'Setor');
  const linhaInternacoes = ['Internações iniciadas', ...colunas.map(col =>
    internacoes.filter(i => naColuna(i.DataInternacao, col)).length)];
  linhaInternacoes.push(linhaInternacoes.slice(1).reduce((a, b) => a + b, 0));
  if (linhaInternacoes[linhaInternacoes.length - 1] > 0) {
    panorama.linhas.push(linhaInternacoes);
    panorama.linhas.push(['IRAS por 100 internações', ...colunas.map((col, i) => {
      const n = casos.filter(k => naColuna(k.DataInfeccao, col)).length;
      const d = linhaInternacoes[i + 1];
      return d ? (n / d * 100).toFixed(2) : '—';
    }), (casos.length / linhaInternacoes[linhaInternacoes.length - 1] * 100).toFixed(2)]);
  }
  const comAgente = casos.filter(k => String(k.Microrganismo || '').trim());
  const textoPositividade = `Foram ${casos.length} IRAS no período. Positividade microbiológica: `
    + `${comAgente.length} de ${casos.length} IRAS com agente identificado (${relPct(comAgente.length, casos.length)}) — `
    + 'o restante é de diagnóstico clínico, sem cultura positiva vinculada.';

  /* 2. Agentes isolados nas IRAS (culturas classificadas como IRAS pela CCIH). Desde a dupla
     assinatura, a cultura ligada a caso descartado ou ainda suspeito não entra (mesma regra da
     Reunião); a classificada como IRAS sem caso ligado entra (histórico). */
  const culturasIRAS = ((bancos.culturas || {}).culturas || [])
    .filter(c => String(c.AvaliacaoCCIH || '').startsWith('IRAS') && relPeriodo(c.DataColeta, inicio, fim)
      && !(String(c.ID_IRAS || '').trim() && String(c.DataColeta || '').slice(0, 10) >= inicioAss && !idsCasosValidos.has(String(c.ID_IRAS))));
  const agentes = tabelaCruzada(culturasIRAS, c => c.DataColeta, c => c.Microrganismo, 'Agente', 20);
  const porGram = relContar(culturasIRAS, c => classificarGram(c.Microrganismo));
  const textoGram = culturasIRAS.length
    ? 'Dos ' + culturasIRAS.length + ' isolados em IRAS no período: '
      + porGram.map(([g, n]) => `${n} ${g} (${relPct(n, culturasIRAS.length)})`).join(', ') + '.'
    : 'Nenhuma cultura classificada como IRAS no período.';

  /* 3. Agentes por sítio de infecção (a partir dos casos notificados). */
  const porSitio = relContar(casos, k => k.Topografia).map(([topografia, n]) => {
    const doSitio = casos.filter(k => String(k.Topografia || '').trim() === topografia);
    const top = relContar(doSitio, k => k.Microrganismo).slice(0, 3)
      .map(([g, q]) => `${g} (${q})`).join(', ');
    return [topografia, n, top || '—'];
  });

  /* 4. Cepas multirresistentes (entre as IRAS), agrupadas germe × resistência × setor —
     "Acinetobacter resistente a carbapenêmicos na UTI: N amostras". */
  const mdrIRAS = culturasIRAS
    .map(c => ({ c, mecanismo: mecanismoDaCultura(c, sensPorCultura) }))
    .filter(x => x.mecanismo);
  const generoRotulo = m => {
    const g = String(m || '').trim().split(/\s+/)[0];
    return g ? g.charAt(0).toUpperCase() + g.slice(1).toLowerCase() : '(não informado)';
  };
  const gruposMDR = new Map();
  for (const { c, mecanismo } of mdrIRAS) {
    const germe = generoRotulo(c.Microrganismo);
    const setor = String(c.Setor || '').trim() || '(não informado)';
    const chave = germe + '|' + mecanismo + '|' + setor;
    const acc = gruposMDR.get(chave) || { germe, mecanismo, setor, amostras: 0 };
    acc.amostras++;
    gruposMDR.set(chave, acc);
  }
  const linhasMDR = [...gruposMDR.values()]
    .sort((a, b) => b.amostras - a.amostras || a.germe.localeCompare(b.germe) || a.setor.localeCompare(b.setor))
    .map(g => [g.germe, g.mecanismo, g.setor, g.amostras]);

  /* Cruzamento IRAS × cultura: cobertura por sítio + conferência (divergências e ausências).
     Vem antes da resistência porque as culturas LIGADAS entram no antibiograma cumulativo. */
  const casosDoCruzamento = new Set(casos);
  const cruz = cruzarIRAScomCulturas(bancos, inicio, fim, undefined, sensPorCultura, k => casosDoCruzamento.has(k));
  const linhasCobertura = cruz.porSitio.sort((a, b) => b.casos - a.casos).map(s =>
    [s.sitio, s.casos, `${s.ligados} (${relPct(s.ligados, s.casos)})`,
      s.cobraAusencia ? 'coletada no hospital — ausência é falha' : 'externa esperada']);
  const linhasDiverg = cruz.divergencias.map(d =>
    [String(d.DataInfeccao).slice(0, 10), d.Prontuario, d.Topografia, d.agenteCaso, d.agentesCultura, d.agenteProvavel]);
  const linhasAusencia = cruz.ausencias.slice(0, 50).map(a =>
    [String(a.DataInfeccao).slice(0, 10), a.Prontuario, a.Topografia, a.agenteCaso]);
  /* Rastro das correções de agente pela cultura (scripts/corrigir-agentes-iras.js): a
     cultura ligada pode ser a ERRADA, então os casos corrigidos ficam sempre à vista. */
  const corrigidos = casos.filter(k => String(k.ID_CulturaAgente || '').trim());
  const linhasCorrigidos = corrigidos.map(k => [String(k.DataInfeccao).slice(0, 10), k.Prontuario, k.Topografia,
    String(k.AgenteOriginal || '').trim() || '(sem agente)', k.Microrganismo, k.ID_CulturaAgente]);

  /* 5. Antibiograma cumulativo por grupos: IRAS (marcadas na revisão ∪ ligadas pelo
     cruzamento, sem contar duas vezes) × todos os isolados (fora água/leite/não-cultura). */
  /* Período, primeiro isolado por paciente e mínimo de 30: ver periodoDoAntibiograma. Swab de
     vigilância (rastreio de colonização) e controles não entram — 146 swabs com antibiograma em
     jun–nov/2026 puxavam a resistência para cima. */
  const perATB = periodoDoAntibiograma(inicio, fim);
  const noPerATB = c => !perATB.vazio && relPeriodo(c.DataColeta, perATB.inicio, perATB.fim);
  const todasComGerme = ((bancos.culturas || {}).culturas || [])
    .filter(c => noPerATB(c) && String(c.Microrganismo || '').trim() && c.StatusRevisao !== 'descartada'
      && !['Água', 'Leite', 'Não é cultura', 'Controle ambiental/alimentar'].includes(String(c.AvaliacaoCCIH || '').trim())
      && !/swab|vigilancia|rastreio/.test(normalizarTexto(c.Material)));
  const porIdInfeccao = new Map();
  culturasIRAS.forEach(c => porIdInfeccao.set(c.ID_Cultura, c));
  cruz.culturasLigadas.forEach(c => porIdInfeccao.set(c.ID_Cultura, c));
  const culturasInfeccoes = [...porIdInfeccao.values()];
  const culturasInfeccoesATB = culturasInfeccoes.filter(noPerATB);
  const opATB = { primeiroIsolado: true, identidadeDe };
  const tabelasResIRAS = GRUPOS_ANTIBIOGRAMA
    .map(g => ({ g, t: tabelaResistencia(culturasInfeccoesATB, sensPorCultura, g, opATB) }))
    .filter(x => x.t.linhas.length);
  const tabelasResTodas = GRUPOS_ANTIBIOGRAMA
    .map(g => ({ g, t: tabelaResistencia(todasComGerme, sensPorCultura, g, opATB) }))
    .filter(x => x.t.linhas.length);
  const rotPerATB = perATB.vazio ? 'sem antibiograma no período'
    : `${perATB.inicio.split('-').reverse().join('/')} a ${perATB.fim.split('-').reverse().join('/')}`;
  /* Cobertura de antibiograma — sem isso as células vazias parecem erro, quando são
     falta de antibiograma vinculado à cultura. */
  const infComATB = culturasInfeccoes.filter(c => (sensPorCultura.get(c.ID_Cultura) || []).length);
  const textoCoberturaIRAS = culturasInfeccoes.length
    ? `Das ${culturasInfeccoes.length} culturas vinculadas às IRAS (marcadas na revisão ou ligadas pelo `
      + `cruzamento), ${infComATB.length} (${relPct(infComATB.length, culturasInfeccoes.length)}) têm antibiograma `
      + 'vinculado — células vazias refletem essa cobertura, não sensibilidade desconhecida no laboratório.'
    : 'Nenhuma cultura vinculada às IRAS no período.';
  const legendaCores = `Período do antibiograma: ${rotPerATB} (o painel S/I/R só existe no banco desde jun/2026; `
    + 'vai até o último mês completo). Primeiro isolado por paciente: cada paciente conta uma vez por espécie, '
    + 'com a primeira cultura daquela espécie que tem antibiograma, de qualquer material (norma CLSI M39). '
    + 'Swabs de vigilância ficam de fora. Célula = % de pacientes com isolado resistente (n = testados para o '
    + 'antibiótico). Cores: verde <20%, laranja 20–49%, vermelho ≥50% de resistência. '
    + `Espécie com menos de ${ANTIBIOGRAMA_MINIMO} pacientes sai marcada "⚠ n<${ANTIBIOGRAMA_MINIMO}": número pequeno, interpretar com cautela.`;

  const rotuloPeriodo = anoInicial === anoFinal ? String(anoInicial) : `${anoInicial}–${anoFinal}`;
  return {
    titulo: `Perfil microbiológico das IRAS — ${rotuloPeriodo}`,
    secoes: [
      { titulo: '1. Escopo e fontes', tipo: 'texto',
        corpo: 'Consolidado a partir do banco da CCIH: casos de IRAS confirmados ou digitados (dupla assinatura), '
          + 'culturas do laboratório classificadas pela CCIH e antibiogramas importados. '
          + `Período: ${inicio.split('-').reverse().join('/')} a ${fim.split('-').reverse().join('/')}.` },
      { titulo: '2. Panorama das IRAS por setor', tipo: 'tabela', colunas: panorama.colunas, linhas: panorama.linhas },
      { titulo: 'Positividade microbiológica', tipo: 'texto', corpo: textoPositividade },
      { titulo: '3. Agentes isolados nas IRAS', tipo: 'tabela', colunas: agentes.colunas, linhas: agentes.linhas },
      { titulo: 'Distribuição por Gram', tipo: 'texto', corpo: textoGram },
      { titulo: '4. Agentes por sítio de infecção', tipo: 'tabela',
        colunas: ['Sítio (topografia)', 'Casos', 'Agentes principais'], linhas: porSitio },
      { titulo: '4b. Cobertura microbiológica por sítio (cultura vinculada)', tipo: 'tabela',
        colunas: ['Sítio', 'IRAS', 'Com cultura vinculada', 'Cultura'], linhas: linhasCobertura },
      { titulo: 'Como o cruzamento funciona', tipo: 'texto',
        corpo: `Cada IRAS é ligada às culturas com germe do MESMO paciente dentro de ±${cruz.janela} dias, cujo `
          + 'material corresponde ao sítio — e a hemocultura vale para qualquer infecção (bacteremia secundária). '
          + 'IPCS e pneumonia são coletadas no hospital: a ausência de cultura é uma falha a investigar. ISC e ITU '
          + 'têm cultura tipicamente externa (centro cirúrgico, ambulatorial), então a ausência é esperada.' },
      ...(linhasDiverg.length ? [{ titulo: '4c. Conferência — agente do caso diverge da cultura vinculada', tipo: 'tabela',
        colunas: ['Data', 'Prontuário', 'Sítio', 'Agente no caso', 'Agente(s) na cultura', 'Agente mais provável (cultura)'],
        linhas: linhasDiverg }] : []),
      (linhasAusencia.length
        ? { titulo: '4d. IPCS/pneumonia sem cultura vinculada (a investigar)', tipo: 'tabela',
            colunas: ['Data', 'Prontuário', 'Sítio', 'Agente no caso'], linhas: linhasAusencia }
        : { titulo: '4d. Cobertura de cultura em IPCS/pneumonia', tipo: 'texto',
            corpo: 'Todas as IPCS e pneumonias do período têm cultura vinculada.' }),
      ...(cruz.ausencias.length > 50 ? [{ titulo: 'Nota', tipo: 'texto',
        corpo: `Mostrando 50 de ${cruz.ausencias.length} IPCS/pneumonias sem cultura vinculada.` }] : []),
      ...(linhasCorrigidos.length ? [{ titulo: '4e. Agentes corrigidos pela cultura vinculada', tipo: 'tabela',
        colunas: ['Data', 'Prontuário', 'Sítio', 'Agente original', 'Agente atual (da cultura)', 'ID da cultura'],
        linhas: linhasCorrigidos },
      { titulo: 'Nota', tipo: 'texto',
        corpo: 'Casos cujo agente foi substituído pelo da cultura vinculada (script de correção, com backup). '
          + 'A cultura ligada pode ser a errada: confira e, se preciso, desfaça — o agente original fica '
          + 'guardado no próprio caso (AgenteOriginal) e o script tem a opção --desfazer.' }] : []),
      { titulo: '5. Cepas multirresistentes nas IRAS — grupos por setor', tipo: 'tabela',
        colunas: ['Microrganismo', 'Resistência', 'Setor', 'Amostras'], linhas: linhasMDR },
      ...(tabelasResIRAS.length
        ? tabelasResIRAS.map((x, i) => ({
            titulo: `6${String.fromCharCode(97 + i)}. Antibiograma cumulativo das IRAS — ${x.g.chave} (${rotPerATB})`,
            tipo: 'tabela', colunas: x.t.colunas, linhas: x.t.linhas }))
        : [{ titulo: '6. Antibiograma cumulativo das IRAS', tipo: 'texto',
            corpo: 'Nenhum isolado dos grupos monitorados vinculado às IRAS no período.' }]),
      { titulo: 'Cobertura de antibiograma nas IRAS', tipo: 'texto', corpo: textoCoberturaIRAS },
      ...tabelasResTodas.map((x, i) => ({
        titulo: `7${String.fromCharCode(97 + i)}. Resistência — todos os isolados clínicos — ${x.g.chave} (${rotPerATB})`,
        tipo: 'tabela', colunas: x.t.colunas, linhas: x.t.linhas })),
      { titulo: 'Como ler as tabelas de resistência', tipo: 'texto', corpo: legendaCores },
      { titulo: '8. Considerações e limitações', tipo: 'texto',
        corpo: 'Grafias de microrganismos e antibióticos são unificadas pela auditoria de vocabulário e pelos '
          + 'sinônimos registrados nas importações. As tabelas de agentes contam amostras; as de resistência '
          + 'contam o primeiro isolado por paciente. Entram só IRAS confirmadas ou digitadas (antes da dupla '
          + 'assinatura, as do sistema antigo). IRAS sem cultura vinculada entram no panorama, mas não nas '
          + 'tabelas de agentes.' }
    ],
    resumo: []
  };
}

/* ---- Indicadores para a reunião da CCIH -----------------------------------------------
   Núcleo puro da tela "Reunião": os principais indicadores CONSISTENTES do banco, prontos
   para virar slides. Referência = último mês fechado; séries de 12 meses; dispositivos e
   MDR no trimestre (mês sozinho tem n pequeno demais para taxa). Reusa os relatórios
   testados em vez de recalcular. */
function _mesesFechados(hoje, quantos) {
  const [inicioRef] = mesAnteriorIntervalo(hoje);
  const [ano0, mes0] = inicioRef.split('-').map(Number);
  const meses = [];
  for (let i = quantos - 1; i >= 0; i--) {
    const total = (ano0 * 12 + (mes0 - 1)) - i;
    const a = Math.floor(total / 12), m = total % 12 + 1;
    const mm = String(m).padStart(2, '0');
    const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    meses.push({ mes: `${a}-${mm}`, inicio: `${a}-${mm}-01`, fim: `${a}-${mm}-${String(ultimo).padStart(2, '0')}` });
  }
  return meses;
}

/* Caso de IRAS que CONTA na reunião: confirmado (dupla assinatura) ou digitado no Tasy.
   Descartados, em investigação e indeterminados ficam fora — a reunião mostra o que a CCIH
   fechou, não a fila de trabalho (pedido de 21/10/2026). */
/* Regra da Reunião e das análises (decisão da CCIH, 18/11/2026): só conta IRAS CONFIRMADA
   com a SEGUNDA ASSINATURA registrada aqui (ConfirmadoPor). Suspeitas, descartadas e
   indeterminadas ficam fora; e caso que entrou "digitado" vindo só do Tasy (reimportação do
   IMAS, sem segunda assinatura) também fica fora — a reimportação não está confiável. A base
   histórica (infecção antes do início da dupla assinatura, 01/07/2026) foi validada no
   sistema antigo, que não registrava quem confirmou: continua contando. */
const INICIO_SEGUNDA_ASSINATURA = '2026-07-01';
function _inicioSegundaAssinatura() {
  const c = typeof config !== 'undefined' && config && config.conciliacaoDesde;
  return /^\d{4}-\d{2}-\d{2}/.test(String(c || '')) ? String(c).slice(0, 10) : INICIO_SEGUNDA_ASSINATURA;
}
function _casoValeReuniao(k) {
  if (_indeterminado(k)) return false;
  const s = normalizarTexto(k.StatusInvestigacao);
  if (s !== 'confirmado' && s !== 'digitado' && s) return false;
  /* Digitado no Tasy conta sempre, mesmo sem a segunda assinatura registrada no app (decisão de
     08/12/2026: 45 casos de jul–nov marcados "Já digitei" ou conciliados pelo 1186 ficavam fora). */
  if (s === 'digitado') return true;
  if (String(k.ConfirmadoPor || '').trim()) return true;
  return !!s && String(k.DataInfeccao || '').slice(0, 10) < _inicioSegundaAssinatura();
}
/* Casos que contam nos relatórios: _casoValeReuniao (todo digitado conta, decisão de 08/12/2026)
   menos a REPETIÇÃO: a mesma infecção registrada duas vezes no Tasy (ou no Tasy e no app) conta
   uma vez. "Mesma infecção" = mesmo paciente, mesmo grupo de topografia e datas encadeadas até
   IRAS_JANELA_DUPLICATA_DIAS (agruparCasosIrasDuplicados). No grupo fica o digitado mais antigo;
   sem digitado, o confirmado mais antigo. */
function casosQueValem(casos) {
  const validos = (casos || []).filter(_casoValeReuniao);
  if (typeof agruparCasosIrasDuplicados !== 'function') return validos;
  const fora = new Set();
  for (const grupo of agruparCasosIrasDuplicados(validos)) {
    const dig = k => normalizarTexto(k.StatusInvestigacao) === 'digitado';
    const fica = grupo.find(dig) || grupo[0];
    grupo.forEach(k => { if (k !== fica) fora.add(k); });
  }
  return fora.size ? validos.filter(k => !fora.has(k)) : validos;
}
/* ISC de uma cirurgia que conta: a cirurgia marcada com ISC E ligada a um caso de IRAS que
   vale (ID_IRAS na cirurgia ou ID_CirurgiaAssociada no caso). Cirurgia antes do início da dupla
   assinatura: vale a marca (base histórica). */
function _indiceIscConfirmada(casos) {
  /* todos os que valem, inclusive a ficha repetida: a ISC conta por cirurgia, e o vínculo com a
     cirurgia pode estar só na repetida */
  const validos = (casos || []).filter(_casoValeReuniao);
  const idsCasos = new Set(validos.map(k => String(k.ID_IRAS || '')).filter(Boolean));
  const idsCirurgias = new Set(validos.map(k => String(k.ID_CirurgiaAssociada || '')).filter(Boolean));
  const inicio = _inicioSegundaAssinatura();
  return c => c.ISC === 'S' && (String(c.DataCirurgia || '').slice(0, 10) < inicio
    || idsCasos.has(String(c.ID_IRAS || '')) || idsCirurgias.has(String(c.ID_Cirurgia || '')));
}
const _ehCasoIsc = k => (typeof grupoTopografia === 'function' ? grupoTopografia(k.Topografia) : '') === 'isc';

/* Rótulo curto do sítio, para o gráfico de barras da reunião (agrupa pelos mesmos grupos da
   desduplicação: ISC, respiratória, IPCS, ITU...). */
const _ROTULO_SITIO = { isc: 'Sítio cirúrgico', respiratoria: 'Respiratória (PAV/PNM/TQB)', ipcs: 'Corrente sanguínea (IPCS)',
  bacteremiasecundaria: 'Bacteremia secundária', itu: 'Trato urinário', conjuntivite: 'Conjuntivite', pele: 'Pele e partes moles' };
function _sitioDaIRAS(k) {
  const g = typeof grupoTopografia === 'function' ? grupoTopografia(k.Topografia) : normalizarTexto(k.Topografia);
  if (!g) return '(sem topografia)';
  if (_ROTULO_SITIO[g]) return _ROTULO_SITIO[g];
  const t = String(k.Topografia || '').trim();
  return t.length > 32 ? t.slice(0, 30) + '…' : t;
}

/* Utilização de dispositivos (dias de dispositivo ÷ pacientes-dia do censo NISS) e densidade
   de IRAS por 1.000 dias de dispositivo, no período e nos setores pedidos. Devolve null sem
   censo NISS. linhas: { dispositivo, dias, pacientesDia, utilizacao (0–1), iras, densidade }. */
function utilizacaoDispositivos(bancos, casos, inicio, fim, setoresEscopo) {
  const linhasNISS = ((bancos.denominadores || {}).dispositivos_dia || []);
  let pacientesDiaNISS = 0;
  const diasComCenso = new Set();
  for (const l of linhasNISS) {
    const data = String(l.Data || '').slice(0, 10);
    if (!/^\d{4}-/.test(data) || data < inicio || data > fim || !relEscopo(l.Setor, setoresEscopo)) continue;
    if (!/pacientes.?dia/i.test(String(l.Dispositivo || ''))) continue;
    const n = Number(String(l.Contagem == null ? '' : l.Contagem).replace(',', '.'));
    if (isFinite(n) && n > 0) { pacientesDiaNISS += n; diasComCenso.add(data); }
  }
  const denominador = diasDeDispositivo(bancos, inicio, fim, setoresEscopo);
  if (!denominador) return null;
  /* Censo NISS que não cobre o período inteiro (18/11/2026: outubro da CTI tinha só 6 de 31 dias):
     a densidade ficaria errada — IRAS do mês inteiro sobre dispositivo-dia de poucos dias. O núcleo
     só sinaliza (incompleto, diasComCenso, diasPeriodo); quem mostra decide (o slide da reunião
     esconde a densidade e avisa). */
  const diasPeriodo = Math.round((Date.parse(fim + 'T00:00:00Z') - Date.parse(inicio + 'T00:00:00Z')) / 86400000) + 1;
  const incompleto = diasComCenso.size < diasPeriodo;
  const linhas = [];
  for (const [grupo, dias] of [...denominador.porGrupo.entries()].sort()) {
    const iras = casos.filter(k => grupoDispositivoDaIRAS(k) === grupo).length;
    linhas.push({ dispositivo: grupo, dias: Math.round(dias), pacientesDia: Math.round(pacientesDiaNISS),
      utilizacao: pacientesDiaNISS ? +(dias / pacientesDiaNISS).toFixed(2) : null,
      iras, densidade: dias ? +(iras / dias * 1000).toFixed(2) : null });
  }
  return { linhas, pacientesDia: Math.round(pacientesDiaNISS), diasContados: denominador.diasContados,
    diasComCenso: diasComCenso.size, diasPeriodo, incompleto };
}

/* Setor de UTI adulto para a reunião: o CTI (não neonatal nem pediátrico) — decisão de 21/10/2026. */
function _setorUTIAdulto(setor) { const s = String(setor || ''); return /\bcti\b/i.test(s) && !/neonat|pedi/i.test(s); }

/* Apanhado das avaliações de antibiótico feitas na visita da UTI adulto (miniapp): pacientes
   avaliados, antibióticos avaliados/modificados/suspensos e retiradas de SVD e CVC
   recomendadas. Substitui o relatório de avaliações do Tasy enquanto ele não funciona. */
function avaliacoesUTIReuniao(bancos, inicio, fim) {
  const aval = (((bancos.uti || {}).avaliacoes_atb) || []).filter(a => relPeriodo(a.Data || a.CriadoEm, inicio, fim) && _setorUTIAdulto(a.Setor));
  const visitas = (((bancos.uti || {}).visitas) || []).filter(v => relPeriodo(v.Data || v.CriadoEm, inicio, fim) && _setorUTIAdulto(v.Setor));
  const rec = a => normalizarTexto(a.Recomendacao);
  const pacientes = new Set(aval.map(a => normalizarProntuario(a.Prontuario)).filter(Boolean));
  visitas.forEach(v => { const p = normalizarProntuario(v.Prontuario); if (p) pacientes.add(p); });
  return {
    pacientesAvaliados: pacientes.size, visitas: visitas.length, antibioticosAvaliados: aval.length,
    modificados: aval.filter(a => rec(a) === 'modificar' || rec(a) === 'ajustardose').length,
    suspensos: aval.filter(a => rec(a) === 'suspender').length,
    incorretos: aval.filter(a => /incorreto/.test(normalizarTexto(a.Avaliacao))).length,
    retirarSVD: visitas.filter(v => String(v.SVD_Retirar || '').trim().toUpperCase() === 'S').length,
    retirarCVC: visitas.filter(v => String(v.CVC_Retirar || '').trim().toUpperCase() === 'S').length,
    retirarVM: visitas.filter(v => String(v.VM_Retirar || '').trim().toUpperCase() === 'S').length
  };
}

function indicadoresReuniao(bancos, hoje) {
  const meses = _mesesFechados(hoje, 12);
  const mesRef = meses[meses.length - 1];
  /* Cirúrgicas um mês antes (decisão de 18/11/2026): a ISC tem a data da cirurgia e só se
     conhece depois do contato pós-alta de 30 dias — em novembro, as demais IRAS são de outubro
     e as ISC de setembro. */
  const mesIsc = meses[meses.length - 2];
  const casosIras = casosQueValem((bancos.iras || {}).casos);
  const internacoes = ((bancos.pacientes || {}).internacoes || []);

  /* Série mensal: IRAS, internações, IRAS/100, densidade/1.000 pacientes-dia, óbitos e
     permanência média (pelo mês da ALTA). No mês de referência a ISC ainda está em vigilância
     (iscPendente): o mês conta só as demais IRAS e a ISC entra no mês seguinte da reunião. */
  const serie = meses.map((m, i) => {
    const doMes = casosIras.filter(k => relPeriodo(k.DataInfeccao, m.inicio, m.fim));
    const iscPendente = i === meses.length - 1;
    const irasSemIsc = doMes.filter(k => !_ehCasoIsc(k)).length;
    const iscMes = iscPendente ? null : doMes.filter(_ehCasoIsc).length;
    const iras = irasSemIsc + (iscMes || 0);
    const iniciadas = internacoes.filter(i => relPeriodo(i.DataInternacao, m.inicio, m.fim)).length;
    const pd = pacientesDiaHospital(bancos, m.inicio, m.fim).dias;
    const altas = internacoes.filter(i => relPeriodo(i.DataAlta, m.inicio, m.fim));
    const obitos = altas.filter(i => i.Obito === 'S' || /obito/.test(normalizarTexto(i.Desfecho))).length;
    const dias = altas.map(i => relDiasEntre(i.DataInternacao, i.DataAlta)).filter(d => d !== null && d >= 0);
    const permanencia = dias.length ? dias.reduce((a, b) => a + b, 0) / dias.length : null;
    return { mes: m.mes, iras, irasSemIsc, isc: iscMes, iscPendente, internacoes: iniciadas,
      por100: iniciadas ? +(iras / iniciadas * 100).toFixed(2) : null,
      pacientesDia: Math.round(pd), densidade: pd ? +(iras / pd * 1000).toFixed(2) : null,
      altas: altas.length, obitos,
      letalidade: altas.length ? +(obitos / altas.length * 100).toFixed(1) : null,
      permanencia: permanencia === null ? null : +permanencia.toFixed(1) };
  });

  /* Sítios para o gráfico de barras: IRAS (exceto ISC) do mês de referência + ISC das
     cirurgias do mês anterior a ele. */
  const casosMes = casosIras.filter(k => relPeriodo(k.DataInfeccao, mesRef.inicio, mesRef.fim) && !_ehCasoIsc(k));
  const iscDoMesIsc = casosIras.filter(k => relPeriodo(k.DataInfeccao, mesIsc.inicio, mesIsc.fim) && _ehCasoIsc(k));
  const rotuloMesIsc = mesIsc.mes.slice(5) + '/' + mesIsc.mes.slice(2, 4);
  const sitios = relContar(casosMes, _sitioDaIRAS)
    .concat(iscDoMesIsc.length ? [[`Sítio cirúrgico (cirurgias de ${rotuloMesIsc})`, iscDoMesIsc.length]] : [])
    .sort((a, b) => b[1] - a[1]);

  /* Dispositivos (setores com censo NISS, hoje o CTI): utilização e densidade no mês de
     referência, lado a lado com os 6 meses anteriores (pedido de 21/10/2026). A tabela de
     taxas do trimestre continua saindo (`taxas`) para quem a usava. */
  const tri = meses.slice(-3);
  const seis = meses.slice(-7, -1);
  /* Só a UTI adulto (CTI): o 3066 às vezes é importado para outros setores (AVC, Acolhimento),
     que misturavam o denominador e escondiam o NISS incompleto da CTI (18/11/2026). */
  const todosNISS = [...new Set(((bancos.denominadores || {}).dispositivos_dia || []).map(l => l.Setor))].filter(Boolean);
  const setoresNISS = todosNISS.filter(_setorUTIAdulto).length ? todosNISS.filter(_setorUTIAdulto) : todosNISS;
  const casosNISS = (de, ate) => casosIras.filter(k => relPeriodo(k.DataInfeccao, de, ate)
    && relEscopo(k.Setor, setoresNISS.length ? setoresNISS : null));
  const dispositivos = setoresNISS.length
    ? { setores: setoresNISS, periodo: tri[0].mes + ' a ' + mesRef.mes,
        taxas: taxasPorDispositivo(bancos, casosNISS(tri[0].inicio, mesRef.fim), tri[0].inicio, mesRef.fim, setoresNISS),
        mes: utilizacaoDispositivos(bancos, casosNISS(mesRef.inicio, mesRef.fim), mesRef.inicio, mesRef.fim, setoresNISS),
        seisMeses: { periodo: seis[0].mes + ' a ' + seis[seis.length - 1].mes,
          ...(utilizacaoDispositivos(bancos, casosNISS(seis[0].inicio, seis[seis.length - 1].fim), seis[0].inicio, seis[seis.length - 1].fim, setoresNISS) || { linhas: [] }) } }
    : null;

  /* MDR no trimestre: culturas de IRAS com mecanismo, germe × setor (como a seção 5 do perfil).
     Só cultura ligada a caso que vale (segunda assinatura) — antes do início da dupla
     assinatura, vale a classificação da cultura (base histórica). */
  const sensPorCultura = indiceSensibilidade(bancos);
  const mdrMapa = new Map();
  /* culturas: vale o vínculo com QUALQUER caso que vale, inclusive a ficha repetida no Tasy (a
     repetição é do caso, não da cultura) */
  const idsCasosValidos = new Set(((bancos.iras || {}).casos || []).filter(_casoValeReuniao).map(k => String(k.ID_IRAS || '')).filter(Boolean));
  const inicioAss = _inicioSegundaAssinatura();
  for (const c of ((bancos.culturas || {}).culturas || [])) {
    if (!String(c.AvaliacaoCCIH || '').startsWith('IRAS')) continue;
    if (String(c.DataColeta || '').slice(0, 10) >= inicioAss && !idsCasosValidos.has(String(c.ID_IRAS || ''))) continue;
    if (!relPeriodo(c.DataColeta, tri[0].inicio, mesRef.fim)) continue;
    const mecanismo = mecanismoDaCultura(c, sensPorCultura);
    if (!mecanismo) continue;
    const g = String(c.Microrganismo || '').trim().split(/\s+/)[0] || '?';
    const germe = g.charAt(0).toUpperCase() + g.slice(1).toLowerCase();
    const setor = String(c.Setor || '').trim() || '(não informado)';
    const chave = germe + '|' + mecanismo + '|' + setor;
    const acc = mdrMapa.get(chave) || { germe, mecanismo, setor, n: 0 };
    acc.n++;
    mdrMapa.set(chave, acc);
  }
  const mdr = [...mdrMapa.values()].sort((a, b) => b.n - a.n).slice(0, 8);

  /* Antibióticos, higiene e pós-alta: cherry-pick dos relatórios já testados. Higiene no
     trimestre (momentos e setores); pós-alta no mês ANTERIOR ao de referência, porque o
     contato leva 30 dias (pedido de 21/10/2026). */
  const rAtb = relatorioAntibioticos(bancos, null, mesRef.inicio, mesRef.fim);
  const rHig = relatorioHigiene(bancos, null, tri[0].inicio, mesRef.fim);
  const mesPos = meses[meses.length - 2];
  const rPos = relatorioPosAlta(bancos, null, mesPos.inicio, mesPos.fim, { soConfirmadas: true });
  const doResumo = (rel2, rotulo) => { const p = (rel2.resumo || []).find(x => x[0] === rotulo); return p ? p[1] : null; };
  const panAtb = (rAtb.secoes.find(s => s.titulo === 'Panorama') || { itens: [] }).itens
    .concat((rAtb.secoes.find(s => s.titulo === 'Análises de antibiótico (Tasy)') || { itens: [] }).itens);
  const doPanorama = rotulo => { const p = panAtb.find(x => String(x[0]).includes(rotulo)); return p ? p[1] : null; };
  const secaoHig = titulo => ((rHig.secoes || []).find(s => s.titulo === titulo) || { linhas: [] }).linhas;

  /* Isolamentos ativos hoje. */
  const precaucoes = ((bancos.isolamentos || {}).precaucoes || []);
  const ativos = precaucoes.filter(p => !String(p.DataFim || '').trim());
  const porTipo = relContar(ativos, p => p.TipoPrecaucao);

  /* Consumo de antibióticos em 12 meses (DOT e DDD por 1.000 pacientes-dia, UTI e hospital). */
  const tabelaDDD = (bancos.dddAntibioticos && bancos.dddAntibioticos.length) ? bancos.dddAntibioticos
    : (typeof config !== 'undefined' && config.dddAntibioticos && config.dddAntibioticos.length) ? config.dddAntibioticos : TABELA_DDD_PADRAO;
  const consumoAtb = consumoAntibioticosMensal(bancos, meses, { tabela: tabelaDDD, hojeISO: hoje });

  return {
    mesReferencia: mesRef.mes, mesIsc: mesIsc.mes, iscDoMesIsc: iscDoMesIsc.length, trimestre: tri[0].mes + ' a ' + mesRef.mes, serie, consumoAtb,
    sitios, dispositivos, mdr,
    atb: { dot: doResumo(rAtb, 'DOT'), dotMil: doResumo(rAtb, 'DOT/1.000 pac-dia'),
      analisadas: doPanorama('analisadas no período'),
      avaliacoes: doPanorama('Avaliações de stewardship'),
      cursosAvaliados: doPanorama('avaliação casada') },
    avaliacoesUTI: { periodo: mesRef.mes, ...avaliacoesUTIReuniao(bancos, mesRef.inicio, mesRef.fim) },
    higiene: { periodo: tri[0].mes + ' a ' + mesRef.mes, resumo: rHig.resumo || [],
      porMomento: secaoHig('Pelos 5 momentos da OMS'), porSetor: secaoHig('Por setor') },
    posAlta: { mes: mesPos.mes, resumo: rPos.resumo || [], ...(rPos.indicadores || {}) },
    isolamentos: { ativos: ativos.length, porTipo }
  };
}

/* ---- Consumo de antibióticos: DOT e DDD por 1.000 pacientes-dia (pedido de 21/10/2026) ----
   DOT = dias de terapia (não depende da dose). DDD = dose diária definida da OMS (ATC/DDD
   2024): a dose prescrita por dia dividida pela DDD; precisa da dose, que só entra no banco
   pelo relatório de prescrições (desde ago/2026). Doses em frasco/ampola/bolsa/comprimido são
   convertidas pela apresentação da farmácia (confirmada pela CCIH em 21/10/2026: meropenem 1 g,
   vancomicina 500 mg, metronidazol comprimido 400 mg, sulfa comprimido 800/160). Valores a
   CONFERIR pela CCIH; a tabela gravada em config.xlsx (aba ddd_antibioticos) vence esta. */
const TABELA_DDD_PADRAO = [
  { Antibiotico: 'Ceftriaxona', DDD_mg: 2000, MgPorUnidade: 1000 },
  { Antibiotico: 'Vancomicina', DDD_mg: 2000, MgPorUnidade: 500 },
  { Antibiotico: 'Meropenem', DDD_mg: 3000, MgPorUnidade: 1000 },
  { Antibiotico: 'Metronidazol', DDD_mg: 1500, DDD_VO_mg: 2000, MgPorUnidade: 500, MgPorComprimido: 400 },
  { Antibiotico: 'Clindamicina', DDD_mg: 1800, DDD_VO_mg: 1200, MgPorUnidade: 600, MgPorComprimido: 300 },
  { Antibiotico: 'Piperacilina tazobactam', DDD_mg: 14000, MgPorUnidade: 4500 },
  { Antibiotico: 'Cefepima', DDD_mg: 4000, MgPorUnidade: 1000 },
  { Antibiotico: 'Azitromicina', DDD_mg: 500, DDD_VO_mg: 300, MgPorUnidade: 500, MgPorComprimido: 500 },
  { Antibiotico: 'Cefazolina', DDD_mg: 3000, MgPorUnidade: 1000 },
  { Antibiotico: 'Cefuroxima', DDD_mg: 3000, DDD_VO_mg: 500, MgPorUnidade: 750, MgPorComprimido: 500 },
  { Antibiotico: 'Ceftazidima', DDD_mg: 4000, MgPorUnidade: 1000 },
  { Antibiotico: 'Oxacilina', DDD_mg: 2000, MgPorUnidade: 500 },
  { Antibiotico: 'Fluconazol', DDD_mg: 200, MgPorUnidade: 200, MgPorComprimido: 150 },
  { Antibiotico: 'Ampicilina + Sulbactam', DDD_mg: 6000, MgPorUnidade: 3000 },
  { Antibiotico: 'Penicilina', DDD_mg: 3600, UI_DDD: 6000000, UI_PorUnidade: 5000000 },
  { Antibiotico: 'Gentamicina', DDD_mg: 240, MgPorUnidade: 80 },
  { Antibiotico: 'Polimixina B', DDD_mg: 150, UI_DDD: 1500000, UI_PorUnidade: 500000 },
  { Antibiotico: 'Linezolida', DDD_mg: 1200, MgPorComprimido: 600 },
  { Antibiotico: 'Sulfametoxazol-Trimetoprima', DDD_mg: 1920, MgPorUnidade: 480, MgPorComprimido: 960 },
  { Antibiotico: 'Levofloxacino', DDD_mg: 500, MgPorUnidade: 500, MgPorComprimido: 500 },
  { Antibiotico: 'Ciprofloxacino', DDD_mg: 800, DDD_VO_mg: 1000, MgPorUnidade: 400, MgPorComprimido: 500 },
  { Antibiotico: 'Ampicilina', DDD_mg: 6000, DDD_VO_mg: 2000, MgPorUnidade: 1000 },
  { Antibiotico: 'Amicacina', DDD_mg: 1000, MgPorUnidade: 500 },
  { Antibiotico: 'Aciclovir', DDD_mg: 4000, MgPorUnidade: 250, MgPorComprimido: 400 },
  { Antibiotico: 'Cefoxitina', DDD_mg: 6000, MgPorUnidade: 1000 },
  { Antibiotico: 'Tigeciclina', DDD_mg: 100, MgPorUnidade: 50 },
  { Antibiotico: 'Oxitetraciclina', DDD_mg: 1000, MgPorComprimido: 500 },
  { Antibiotico: 'Amoxicilina-clavulanato', DDD_mg: 3000, DDD_VO_mg: 1500, MgPorComprimido: 1000 },
  { Antibiotico: 'Imipenem', DDD_mg: 2000, MgPorUnidade: 500 },
  { Antibiotico: 'Doxiciclina', DDD_mg: 100, MgPorComprimido: 100 },
  { Antibiotico: 'Micafungina', DDD_mg: 100, MgPorUnidade: 100 },
  { Antibiotico: 'Amoxicilina', DDD_mg: 1500, MgPorComprimido: 500 },
  { Antibiotico: 'Anfotericina B', DDD_mg: 35, MgPorUnidade: 50 },
  { Antibiotico: 'Rifampicina', DDD_mg: 600, MgPorComprimido: 300 },
  { Antibiotico: 'Nitrofurantoina', DDD_mg: 200, MgPorComprimido: 100 },
  { Antibiotico: 'Tetraciclina', DDD_mg: 1000, MgPorComprimido: 500 },
  { Antibiotico: 'Cefalexina', DDD_mg: 2000, MgPorComprimido: 500 },
  { Antibiotico: 'Ertapenem', DDD_mg: 1000, MgPorUnidade: 1000 },
  { Antibiotico: 'Daptomicina', DDD_mg: 280, MgPorUnidade: 500 },
  { Antibiotico: 'Teicoplanina', DDD_mg: 400, MgPorUnidade: 400 }
].map(l => ({ Fonte: 'OMS ATC/DDD 2024 (semente, a conferir)', ...l }));

const _VIA_ORAL = /^(vo|sne|gt|sog|sne\/vo)$/i;
const DDD_COBERTURA_MINIMA = 0.5;
/* DDDs por dia de UMA prescrição, pela dose escrita ("2 fa 8/8h IV", "500 mg 6/6h VO",
   "4000000 ui 4/4h", "1 com 1x ao dia"). Devolve { ddd, motivo } — ddd null quando não dá
   para converter (sem dose, antibiótico fora da tabela, unidade sem apresentação, "ml"). */
function dddDiarioDaPrescricao(prescricao, tabela) {
  const nome = normalizarTexto(prescricao.Antibiotico);
  const linha = (tabela || TABELA_DDD_PADRAO).find(l => normalizarTexto(l.Antibiotico) === nome)
    || (tabela || TABELA_DDD_PADRAO).find(l => nome && (nome.includes(normalizarTexto(l.Antibiotico)) || normalizarTexto(l.Antibiotico).includes(nome)));
  const bruto = String(prescricao.Dose || '').trim();
  if (!bruto) return { ddd: null, motivo: 'sem dose' };
  if (!linha) return { ddd: null, motivo: 'antibiótico fora da tabela de DDD' };
  const m = /^([\d.,]+)\s*(mg|g|mcg|ui|fa|amp|com|cp|cap|caps|bols|bolsa|ml|gts)\b/i.exec(bruto);
  if (!m) return { ddd: null, motivo: 'dose ilegível' };
  const quantidade = Number(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  const unidade = m[2].toLowerCase();
  const intervalo = /(\d{1,2})\s*\/\s*\d{1,2}\s*h/i.exec(bruto);
  const aoDia = /(\d)\s*x\s*(ao dia|dia|\/dia)/i.exec(bruto);
  const vezesDia = intervalo ? Math.round(24 / Number(intervalo[1])) : aoDia ? Number(aoDia[1]) : /\d{1,2}h\s+\d{1,2}h/.test(bruto) ? (bruto.match(/\d{1,2}h/g) || []).length : 1;
  const via = (/\b(iv|ev|vo|im|sne|sc|gt|sog)\b/i.exec(bruto) || [])[1] || '';
  const oral = _VIA_ORAL.test(via);
  const dddMg = oral && Number(linha.DDD_VO_mg) ? Number(linha.DDD_VO_mg) : Number(linha.DDD_mg);
  let mgDia = null;
  if (unidade === 'mg') mgDia = quantidade * vezesDia;
  else if (unidade === 'g') mgDia = quantidade * 1000 * vezesDia;
  else if (unidade === 'mcg') mgDia = quantidade / 1000 * vezesDia;
  else if (unidade === 'ui') {
    if (!Number(linha.UI_DDD)) return { ddd: null, motivo: 'dose em UI sem DDD em UI na tabela' };
    return { ddd: quantidade * vezesDia / Number(linha.UI_DDD), motivo: '' };
  } else if (/^(fa|amp|bols|bolsa)$/.test(unidade)) {
    if (Number(linha.UI_PorUnidade) && Number(linha.UI_DDD)) return { ddd: quantidade * Number(linha.UI_PorUnidade) * vezesDia / Number(linha.UI_DDD), motivo: '' };
    if (!Number(linha.MgPorUnidade)) return { ddd: null, motivo: 'frasco/ampola sem apresentação na tabela' };
    mgDia = quantidade * Number(linha.MgPorUnidade) * vezesDia;
  } else if (/^(com|cp|cap|caps)$/.test(unidade)) {
    if (!Number(linha.MgPorComprimido)) return { ddd: null, motivo: 'comprimido/cápsula sem apresentação na tabela' };
    mgDia = quantidade * Number(linha.MgPorComprimido) * vezesDia;
  } else return { ddd: null, motivo: 'dose em ' + unidade + ' (sem concentração)' };
  if (!dddMg || !isFinite(mgDia)) return { ddd: null, motivo: 'DDD não definida na tabela' };
  return { ddd: mgDia / dddMg, motivo: '' };
}

/* Série mensal de consumo: DOT e DDD por 1.000 pacientes-dia, para o hospital inteiro e para
   a UTI adulto. Dia a dia: cada dia de cada prescrição conta 1 DOT (mesmo paciente + mesmo
   antibiótico no mesmo dia conta uma vez) e os DDDs do dia (a maior dose entre renovações
   sobrepostas); o setor do dia vem da passagem por setores do atendimento (fallback: o setor
   escrito na prescrição). Pacientes-dia: hospital pelo censo individual; UTI pelo censo NISS
   (linha "Pacientes-dia") e, sem ele, pelas passagens. opcoes: { tabela, setorUTI (regex ou
   função), hojeISO }. */
function consumoAntibioticosMensal(bancos, meses, opcoes) {
  const op = opcoes || {};
  const tabela = op.tabela || TABELA_DDD_PADRAO;
  const ehUTI = typeof op.setorUTI === 'function' ? op.setorUTI
    : (s => (op.setorUTI instanceof RegExp ? op.setorUTI : /\bcti\b/i).test(String(s || '')) && !/neonat|pedi/i.test(String(s || '')));
  const prescricoes = typeof prescricoesComFimEfetivo === 'function'
    ? prescricoesComFimEfetivo((bancos.antibioticos || {}).prescricoes || [])
    : ((bancos.antibioticos || {}).prescricoes || []);
  const passagens = ((bancos.denominadores || {}).passagem_setor || []);
  const internacoes = ((bancos.pacientes || {}).internacoes || []);
  const hoje = String(op.hojeISO || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const porAtd = new Map();
  for (const p of passagens) {
    const a = normalizarProntuario(p.Atendimento);
    if (!a || !/^\d{4}-/.test(String(p.EntradaSetor || ''))) continue;
    if (!porAtd.has(a)) porAtd.set(a, []);
    porAtd.get(a).push({ setor: String(p.Setor || '').trim(), de: String(p.EntradaSetor).slice(0, 10), ate: /^\d{4}-/.test(String(p.SaidaSetor || '')) ? String(p.SaidaSetor).slice(0, 10) : '9999-12-31' });
  }
  const setorNoDia = (p, dia) => {
    const lista = porAtd.get(normalizarProntuario(p.Atendimento));
    if (lista) { const x = lista.find(q => q.de <= dia && dia <= q.ate); if (x) return x.setor; }
    return String(p.Setor || '').trim();
  };
  const addDias = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  /* acumuladores por mês */
  const acc = new Map(meses.map(m => [m.mes, { dot: new Set(), dotUti: new Set(), ddd: new Map(), dddUti: new Map(), comDose: 0, semDose: 0, naoConvertida: new Map() }]));
  const inicioSerie = meses[0].inicio, fimSerie = meses[meses.length - 1].fim;
  for (const p of prescricoes) {
    const ini = String(p.DataInicio || '').slice(0, 10);
    if (!/^\d{4}-/.test(ini) || !String(p.Antibiotico || '').trim()) continue;
    let fim = String(p.DataSuspensao || p.DataFim || p.DataInicio).slice(0, 10);
    if (!/^\d{4}-/.test(fim) || fim < ini) fim = ini;
    if (fim > hoje) fim = hoje;
    if (fim < inicioSerie || ini > fimSerie) continue;
    const quem = normalizarProntuario(p.Prontuario) || ('atd:' + normalizarProntuario(p.Atendimento));
    const chaveAtb = quem + '|' + normalizarTexto(p.Antibiotico);
    const { ddd, motivo } = dddDiarioDaPrescricao(p, tabela);
    const mesIni = ini.slice(0, 7);
    const a0 = acc.get(mesIni);
    if (a0) { if (String(p.Dose || '').trim()) a0.comDose++; else a0.semDose++; if (ddd === null && String(p.Dose || '').trim()) a0.naoConvertida.set(motivo, (a0.naoConvertida.get(motivo) || 0) + 1); }
    const vigiarObs = { vigiarObservacao: typeof vigiarObservacaoConfigurado === 'function' && vigiarObservacaoConfigurado() };
    for (let dia = ini < inicioSerie ? inicioSerie : ini; dia <= fim && dia <= fimSerie; dia = addDias(dia, 1)) {
      const a = acc.get(dia.slice(0, 7));
      if (!a) continue;
      /* dia de terapia fora de setor de internação (observação da emergência, outro hospital) não
         conta — mesma população dos pacientes-dia (07/12/2026) */
      if (typeof contaComoInternacao === 'function' && !contaComoInternacao(setorNoDia(p, dia), vigiarObs)) continue;
      const k = chaveAtb + '|' + dia;
      a.dot.add(k);
      if (ddd !== null) a.ddd.set(k, Math.max(a.ddd.get(k) || 0, ddd));
      if (ehUTI(setorNoDia(p, dia))) { a.dotUti.add(k); if (ddd !== null) a.dddUti.set(k, Math.max(a.dddUti.get(k) || 0, ddd)); }
    }
  }
  /* DDD por DISPENSAÇÃO da farmácia (antibioticos.consumo_farmacia, Tasy 2381/2380; 06/12/2026):
     unidades dispensadas × concentração por unidade ÷ DDD. Não depende da dose prescrita nem do
     fim do curso — por isso é o DDD oficial quando existe; o das prescrições fica como comparação. */
  const canonDDD = n => { const t = normalizarTexto(typeof drogaCanonicaATB === 'function' ? (drogaCanonicaATB(n) || n) : n); return t; };
  const linhaDDDDe = nome => { const n = canonDDD(nome); return tabela.find(l => canonDDD(l.Antibiotico) === n) || tabela.find(l => n && (n.includes(canonDDD(l.Antibiotico)) || canonDDD(l.Antibiotico).includes(n))) || null; };
  const farm = new Map();
  for (const c of ((bancos.antibioticos || {}).consumo_farmacia || [])) {
    const mes = String(c.Competencia || '').slice(0, 7);
    if (!acc.has(mes)) continue;
    if (!farm.has(mes)) farm.set(mes, { ddd: 0, dddUti: 0, linhas: 0, foraDaTabela: new Set() });
    const f = farm.get(mes); f.linhas++;
    const linha = linhaDDDDe(c.Antibiotico);
    if (!linha) { f.foraDaTabela.add(String(c.Antibiotico || '').trim()); continue; }
    const qtd = Number(String(c.Quantidade).replace(',', '.')) || 0, conc = Number(String(c.ConcentracaoPorUnidade).replace(',', '.')) || 0;
    const unid = normalizarTexto(c.UnidadeConcentracao);
    let ddd = null;
    if (unid === 'ui') { if (Number(linha.UI_DDD)) ddd = qtd * conc / Number(linha.UI_DDD); }
    else if (Number(linha.DDD_mg) && conc) ddd = qtd * conc * (unid === 'g' ? 1000 : unid === 'mcg' ? 0.001 : 1) / Number(linha.DDD_mg);
    if (ddd === null) { f.foraDaTabela.add(String(c.Antibiotico || '').trim() + ' (sem concentração/DDD)'); continue; }
    f.ddd += ddd; if (ehUTI(c.Setor)) f.dddUti += ddd;
  }
  /* pacientes-dia da UTI: NISS (linhas "Pacientes-dia" dos setores de UTI) por competência */
  const niss = ((bancos.denominadores || {}).dispositivos_dia || []).filter(l => /pacientes.?dia/i.test(String(l.Dispositivo || '')) && ehUTI(l.Setor));
  const setoresUTI = [...new Set(((bancos.denominadores || {}).passagem_setor || []).map(p => String(p.Setor || '').trim()).filter(ehUTI))];
  return meses.map(m => {
    const a = acc.get(m.mes);
    const soma = mapa => [...mapa.values()].reduce((s, v) => s + v, 0);
    /* mês em curso: internação aberta conta só até hoje, não até o fim do mês */
    const fimPd = m.fim > hoje ? hoje : m.fim;
    const pdHosp = fimPd >= m.inicio ? pacientesDiaHospital(bancos, m.inicio, fimPd).dias : 0;
    const nissMes = niss.filter(l => String(l.Competencia || '').slice(0, 7) === m.mes);
    let pdUti = nissMes.reduce((s, l) => s + (Number(String(l.Contagem).replace(',', '.')) || 0), 0);
    let fonteUti = pdUti ? 'NISS' : '';
    /* NISS que não cobre o mês (até hoje, no mês em curso) não serve de denominador: outubro/2026
       tinha só 6 dias da CTI e o DOT/1.000 saía 6.894. Cai nas passagens da UTI, com aviso. */
    const diasEsperados = Math.round((Date.parse(fimPd + 'T00:00:00Z') - Date.parse(m.inicio + 'T00:00:00Z')) / 86400000) + 1;
    /* linha sem data = total do mês (censo agregado): cobre o mês inteiro */
    const totalMensal = nissMes.some(l => !/^\d{4}-\d{2}-\d{2}/.test(String(l.Data || '')));
    const diasNiss = totalMensal ? diasEsperados : new Set(nissMes.map(l => String(l.Data || '').slice(0, 10))).size;
    const nissIncompleto = pdUti && diasNiss < diasEsperados;
    if ((!pdUti || nissIncompleto) && setoresUTI.length) {
      const r = pacientesDiaDasPassagens(bancos, m.inicio, fimPd, setoresUTI);
      if (r && r.dias) { pdUti = r.dias; fonteUti = nissIncompleto ? `passagens (NISS incompleto: ${diasNiss} de ${diasEsperados} dias)` : 'passagens'; }
      else if (nissIncompleto) { pdUti = 0; fonteUti = `NISS incompleto (${diasNiss} de ${diasEsperados} dias)`; }
    } else if (nissIncompleto) { pdUti = 0; fonteUti = `NISS incompleto (${diasNiss} de ${diasEsperados} dias)`; }
    const dot = a.dot.size, dotUti = a.dotUti.size, ddd = soma(a.ddd), dddUti = soma(a.dddUti);
    const f = farm.get(m.mes) || null;
    /* cobertura = fração dos dias de terapia que tinham dose convertível; abaixo de
       DDD_COBERTURA_MINIMA o DDD do mês sai nulo (subestimaria), mas a cobertura é mostrada */
    const cobertura = dot ? a.ddd.size / dot : 0;
    const temDose = cobertura >= DDD_COBERTURA_MINIMA;
    const mil = (n, pd) => pd ? Math.round(n / pd * 1000 * 10) / 10 : null;
    return { mes: m.mes, dot, dotUti, ddd: temDose ? Math.round(ddd * 10) / 10 : null, dddUti: temDose ? Math.round(dddUti * 10) / 10 : null,
      pdHosp: Math.round(pdHosp), pdUti: Math.round(pdUti), fonteUti, coberturaDose: Math.round(cobertura * 100),
      dotMil: mil(dot, pdHosp), dotMilUti: mil(dotUti, pdUti), dddMil: temDose ? mil(ddd, pdHosp) : null, dddMilUti: temDose ? mil(dddUti, pdUti) : null,
      comDose: a.comDose, semDose: a.semDose, naoConvertida: [...a.naoConvertida.entries()].sort((x, y) => y[1] - x[1]),
      /* por dispensação da farmácia (null quando o mês não tem consumo importado) */
      dddFarm: f ? Math.round(f.ddd * 10) / 10 : null, dddFarmUti: f ? Math.round(f.dddUti * 10) / 10 : null,
      dddFarmMil: f ? mil(f.ddd, pdHosp) : null, dddFarmMilUti: f ? mil(f.dddUti, pdUti) : null, farmForaDaTabela: f ? [...f.foraDaTabela] : [] };
  });
}

/* Intervalo do mês anterior fechado — o período padrão dos relatórios. */
function mesAnteriorIntervalo(hoje) {
  const [ano, mes] = String(hoje).slice(0, 7).split('-').map(Number);
  const a = mes === 1 ? ano - 1 : ano, m = mes === 1 ? 12 : mes - 1;
  const ultimoDia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return [`${a}-${mm}-01`, `${a}-${mm}-${String(ultimoDia).padStart(2, '0')}`];
}

/* ---- Doenças de notificação compulsória (pedido de 04/12/2026) ----
   Fonte: notificações do SINAN importadas (sinan.notificacoes, pelo NINDINET) + as suspeitas do
   app (sinan.casos). Epidemiologia básica do que a CCIH/NHE notificou no período: por agravo, por
   mês, por prazo, por unidade notificadora, classificação e evolução quando o SINAN traz, sexo
   pelo cadastro, tempo sintomas → notificação. Só prontuário/agravo/datas — nunca nome. */
function relatorioNotificaveis(bancos, setoresEscopo, inicio, fim) {
  const notifs = (((bancos.sinan || {}).notificacoes) || []).filter(n => relPeriodo(n.DataNotificacao, inicio, fim));
  const casos = (((bancos.sinan || {}).casos) || []);
  const sexoPorPront = new Map((((bancos.pacientes || {}).pacientes) || []).map(p => [normalizarProntuario(p.Prontuario), String(p.Sexo || '').trim().toUpperCase().slice(0, 1)]));
  const prazo = n => /imediat/i.test(String(n.Prazo || '')) ? 'imediata' : 'semanal';
  const imediatas = notifs.filter(n => prazo(n) === 'imediata').length;
  const identificadas = notifs.filter(n => String(n.Prontuario || '').trim()).length;
  const pacientes = new Set(notifs.map(n => normalizarProntuario(n.Prontuario)).filter(Boolean)).size;
  const agravos = relContar(notifs, n => n.Agravo || '(agravo não mapeado)');
  const porAgravo = agravos.map(([a, n]) => {
    const lista = notifs.filter(x => (x.Agravo || '(agravo não mapeado)') === a);
    const pacs = new Set(lista.map(x => normalizarProntuario(x.Prontuario)).filter(Boolean)).size;
    return [a, prazo(lista[0]), n, `${Math.round(100 * n / Math.max(1, notifs.length))}%`, pacs || '—'];
  });
  /* por mês × agravo (até 6 agravos mais frequentes; os demais em "outros") */
  const meses = [...new Set(notifs.map(n => String(n.DataNotificacao).slice(0, 7)))].sort();
  const top = agravos.slice(0, 6).map(([a]) => a);
  const porMes = meses.map(m => { const doMes = notifs.filter(n => String(n.DataNotificacao).slice(0, 7) === m);
    return [m.split('-').reverse().join('/'), doMes.length].concat(top.map(a => doMes.filter(n => (n.Agravo || '(agravo não mapeado)') === a).length)).concat(top.length < agravos.length ? [doMes.filter(n => !top.includes(n.Agravo || '(agravo não mapeado)')).length] : []); });
  const tempos = notifs.map(n => relDiasEntre(n.DataSintomas, n.DataNotificacao)).filter(d => d !== null && d >= 0 && d <= 365);
  const medianaTempo = relMediana(tempos);
  const sexo = relContar(notifs.filter(n => String(n.Prontuario || '').trim()), n => ({ F: 'Feminino', M: 'Masculino' })[sexoPorPront.get(normalizarProntuario(n.Prontuario)) || ''] || 'não informado');
  const comClass = notifs.filter(n => String(n.Classificacao || '').trim());
  const comEvol = notifs.filter(n => String(n.Evolucao || '').trim());
  /* suspeitas do app no período (pela data do sinal): o que o radar achou e o que a CCIH decidiu */
  const suspeitas = casos.filter(c => relPeriodo(c.DataSinal || c.CriadoEm, inicio, fim));
  const st = c => String(c.Status || 'suspeita');
  const secoes = [
    { titulo: 'Panorama', tipo: 'numeros', itens: [
      ['Notificações ao SINAN no período', notifs.length],
      ['Agravos (doenças) diferentes', agravos.length],
      ['Pacientes identificados no cadastro', `${pacientes} (${identificadas} de ${notifs.length} notificações ligadas)`],
      ['Notificação imediata (24 h)', `${imediatas} (${Math.round(100 * imediatas / Math.max(1, notifs.length))}%)`],
      ['Tempo sintomas → notificação (mediana)', medianaTempo === null ? '—' : `${medianaTempo} dia(s), em ${tempos.length} notificação(ões) com data de sintomas`]
    ] },
    { titulo: 'Por agravo', tipo: 'tabela', colunas: ['Agravo', 'Prazo', 'Notificações', '% do total', 'Pacientes'], linhas: porAgravo },
    { titulo: 'Por mês', tipo: 'tabela', colunas: ['Mês', 'Total'].concat(top).concat(top.length < agravos.length ? ['outros'] : []), linhas: porMes },
    { titulo: 'Por unidade notificadora', tipo: 'tabela', colunas: ['Unidade', 'Notificações'], linhas: relContar(notifs, n => n.Unidade || '(não informada)').slice(0, 10) },
    { titulo: 'Sexo (pacientes identificados)', tipo: 'tabela', colunas: ['Sexo', 'Notificações'], linhas: sexo },
    { titulo: 'Classificação final (quando o SINAN traz)', tipo: 'tabela', colunas: ['Classificação', 'Notificações'], linhas: comClass.length ? relContar(comClass, n => n.Classificacao) : [['— sem classificação registrada', notifs.length]] },
    { titulo: 'Evolução (quando o SINAN traz)', tipo: 'tabela', colunas: ['Evolução', 'Notificações'], linhas: comEvol.length ? relContar(comEvol, n => n.Evolucao) : [['— sem evolução registrada', notifs.length]] },
    { titulo: 'Radar do aplicativo (suspeitas por cultura/evolução no período)', tipo: 'numeros', itens: [
      ['Suspeitas detectadas', suspeitas.length],
      ['Encaminhadas para digitação', suspeitas.filter(c => ['a_digitar', 'digitado'].includes(st(c))).length],
      ['Conciliadas com o SINAN (digitadas)', suspeitas.filter(c => st(c) === 'digitado').length],
      ['Descartadas pela CCIH', suspeitas.filter(c => st(c) === 'descartado').length],
      ['Aguardando digitação', suspeitas.filter(c => st(c) === 'a_digitar').length]
    ] }
  ];
  return { titulo: 'Doenças de notificação compulsória', secoes,
    resumo: [['Notificações', notifs.length], ['Agravos', agravos.length], ['Imediatas', imediatas], ['Aguardando digitação', suspeitas.filter(c => st(c) === 'a_digitar').length]] };
}

/* Resumo para o slide da Reunião: últimos 12 meses até o mês de referência. */
function resumoNotificacoesReuniao(bancos, mesReferencia) {
  const [a, m] = String(mesReferencia).split('-').map(Number);
  const meses = [];
  for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(a, m - 1 - i, 1)); const aa = d.getUTCFullYear(), mm = String(d.getUTCMonth() + 1).padStart(2, '0'); meses.push({ mes: `${aa}-${mm}`, inicio: `${aa}-${mm}-01`, fim: `${aa}-${mm}-${new Date(Date.UTC(aa, d.getUTCMonth() + 1, 0)).getUTCDate()}` }); }
  const todas = (((bancos.sinan || {}).notificacoes) || []);
  const serie = meses.map(x => ({ mes: x.mes, notificacoes: todas.filter(n => relPeriodo(n.DataNotificacao, x.inicio, x.fim)).length }));
  const doAno = todas.filter(n => relPeriodo(n.DataNotificacao, meses[0].inicio, meses[11].fim));
  const doMes = todas.filter(n => relPeriodo(n.DataNotificacao, meses[11].inicio, meses[11].fim));
  const porAgravo = relContar(doAno, n => n.Agravo || '(agravo não mapeado)').slice(0, 10);
  const imediatas = doMes.filter(n => /imediat/i.test(String(n.Prazo || ''))).length;
  const aDigitar = (((bancos.sinan || {}).casos) || []).filter(c => String(c.Status || '') === 'a_digitar').length;
  return { serie, porAgravo, mes: doMes.length, imediatasMes: imediatas, ano: doAno.length, agravosAno: new Set(doAno.map(n => n.Agravo)).size, aDigitar, temDados: todas.length > 0 };
}

/* Catálogo que a UI apresenta. As chaves são estáveis (entram em links e testes). */
const RELATORIOS_PADRAO = [
  ['iras', 'IRAS do período', relatorioIRAS],
  ['micro', 'Perfil microbiológico e resistência', relatorioMicrobiologico],
  ['higiene', 'Higiene das mãos', relatorioHigiene],
  ['antibioticos', 'Antibióticos (stewardship)', relatorioAntibioticos],
  ['isolamentos', 'Isolamentos e precauções', relatorioIsolamentos],
  ['sepse', 'Protocolo de sepse', relatorioSepse],
  ['pos_alta', 'ISC e vigilância pós-alta', relatorioPosAlta],
  ['isc_anvisa', 'ISC — procedimentos de notificação à Anvisa', relatorioISCAnvisa],
  ['anvisa', 'Relatório ANVISA (notificação mensal)', relatorioAnvisa],
  ['notificaveis', 'Doenças de notificação compulsória (SINAN)', relatorioNotificaveis],
  ['executivo', 'Resumo executivo', relatorioResumoExecutivo]
];

/* ---- Benchmarks externos (pedido de 23/10/2026) ----
   Referências publicadas, com percentis entre hospitais quando a fonte os dá. Anvisa = UTI
   adulto do Brasil (Boletim nº 32, dados de 2024; as tabelas de percentis estão reproduzidas
   no boletim de Porto Alegre 2024, que cita o nº 32 como fonte). NHSN = UTI médico-cirúrgica
   de hospital-escola nos EUA (último sumário com pooled means publicado, 2012). INICC = 630
   UTIs de 45 países de renda média/baixa (2015–2020). A posição do hospital é dada pelos
   percentis da Anvisa: abaixo do P50 é melhor que metade das UTIs brasileiras. Números
   transcritos das fontes — conferir pela CCIH antes de apresentar. */
const BENCHMARKS_EXTERNOS = {
  fontes: {
    anvisa2024: { sigla: 'Anvisa 2024', titulo: 'Anvisa. Boletim Segurança do Paciente e Qualidade em Serviços de Saúde nº 32 — Avaliação Nacional dos indicadores de IRAS e RM, Brasil, 2012 a 2024 (painel Power BI). Tabelas de percentis nacionais reproduzidas em: SMS Porto Alegre. Boletim de Monitoramento das IRAS no Município de Porto Alegre — 2024, nº 1, mar/2026.',
      url: 'https://www.gov.br/anvisa/pt-br/centraisdeconteudo/publicacoes/servicosdesaude/boletins-e-relatorios-das-notificacoes-de-iras-e-outros-eventos-adversos-1/boletins-e-relatorios-das-notificacoes-de-iras-e-outros-eventos-adversos',
      url2: 'https://prefeitura.poa.br/sites/default/files/usu_doc/hotsites/sms/vigilancia-em-saude/Monitora%20Iras2024.pdf' },
    nhsn2012: { sigla: 'NHSN 2012', titulo: 'Dudeck MA, Weiner LM, Allen-Bridson K, et al. National Healthcare Safety Network (NHSN) report, data summary for 2012, Device-associated module. Am J Infect Control 2013;41:1148-66 — UTI médico-cirúrgica de hospital-escola (major teaching), EUA.',
      url: 'https://www.cdc.gov/nhsn/pdfs/datastat/2012-data-summary-nhsn.pdf' },
    inicc2020: { sigla: 'INICC 2015–20', titulo: 'Rosenthal VD, et al. International Nosocomial Infection Control Consortium (INICC) report, data summary of 45 countries for 2015 to 2020, adult and pediatric units, device-associated module. Am J Infect Control 2024 — 630 UTIs, 221 hospitais.',
      url: 'https://www.sciencedirect.com/science/article/abs/pii/S0196655323008799' },
    omsHigiene: { sigla: 'OMS / literatura', titulo: 'OMS não fixa meta numérica de adesão; 70% é o patamar usual de referência — no inquérito global do WHO Hand Hygiene Self-Assessment Framework (de Kraker MEA, et al. Lancet Infect Dis 2022) a adesão raramente ultrapassa 70% mesmo em países de alta renda.',
      url: 'https://www.thelancet.com/journals/laninf/article/PIIS1473-3099(21)00618-6/fulltext' },
    ddSP: { sigla: 'SP 2008–2017', titulo: 'Programa estadual de vigilância do uso de antimicrobianos de São Paulo (10 anos): consumo total em UTI subiu de 588 para 943 DDD por 1.000 pacientes-dia (Antimicrob Steward Healthc Epidemiol, Cambridge). Referência descritiva, não meta.',
      url: 'https://www.cambridge.org/core/journals/antimicrobial-stewardship-and-healthcare-epidemiology/article/antibiotic-use-in-different-hospital-administrative-categories-an-overview-of-10-years-of-a-statewide-surveillance-program-in-brazil/C63233A69F026C720687B9438A0B6DC9' }
  },
  /* tipo 'dispositivo': densidade por 1.000 dias de dispositivo na UTI adulto; 'isc': por 100
     cirurgias da categoria NHSN; 'percentual'; 'consumo'. */
  indicadores: [
    { id: 'ipcs', tipo: 'dispositivo', dispositivo: 'Cateter central', rotulo: 'IPCS (corrente sanguínea) por 1.000 CVC-dia — UTI adulto',
      nota: 'Anvisa conta só a IPCS laboratorial; aqui entram IPCS laboratorial e clínica associadas a cateter central.',
      referencias: [
        { fonte: 'anvisa2024', media: 3.5, p10: 0, p25: 0.8, p50: 2.7, p75: 5.2, p90: 8.9, utilizacao: 0.559, n: 2026 },
        { fonte: 'nhsn2012', media: 1.2, p10: 0, p25: 0, p50: 1.0, p75: 1.8, p90: 3.0, utilizacao: 0.55, n: 328 },
        { fonte: 'inicc2020', media: 4.55 }] },
    { id: 'pav', tipo: 'dispositivo', dispositivo: 'Ventilação mecânica', rotulo: 'PAV por 1.000 VM-dia — UTI adulto',
      referencias: [
        { fonte: 'anvisa2024', media: 9.4, p10: 0, p25: 2.5, p50: 6.6, p75: 13.5, p90: 21.7, utilizacao: 0.327, n: 2015 },
        { fonte: 'nhsn2012', media: 1.6, p10: 0, p25: 0, p50: 0.9, p75: 2.2, p90: 3.9, utilizacao: 0.38, n: 152 },
        { fonte: 'inicc2020', media: 11.96 }] },
    { id: 'itu', tipo: 'dispositivo', dispositivo: 'Sonda vesical', rotulo: 'ITU associada a cateter vesical por 1.000 SVD-dia — UTI adulto',
      referencias: [
        { fonte: 'anvisa2024', media: 2.1, p10: 0, p25: 0.2, p50: 1.2, p75: 3.2, p90: 6.6, utilizacao: 0.515, n: 2023 },
        { fonte: 'nhsn2012', media: 2.4, p10: 0, p25: 0.9, p50: 2.0, p75: 3.5, p90: 5.2, utilizacao: 0.68, n: 328 },
        { fonte: 'inicc2020', media: 2.91 }] },
    { id: 'isc_csec', tipo: 'isc', categorias: ['Cesariana'], rotulo: 'ISC — parto cesáreo (por 100 cirurgias)',
      referencias: [{ fonte: 'anvisa2024', media: 1.5, p10: 0, p25: 0, p50: 0.6, p75: 1.7, p90: 3.8, n: 2278 }] },
    { id: 'isc_hpro', tipo: 'isc', categorias: ['Artroplastia de quadril'], rotulo: 'ISC — artroplastia primária de quadril (por 100)',
      referencias: [{ fonte: 'anvisa2024', media: 2.6, p10: 0, p25: 0, p50: 0, p75: 3.9, p90: 8.7, n: 1817 }] },
    { id: 'isc_kpro', tipo: 'isc', categorias: ['Artroplastia de joelho'], rotulo: 'ISC — artroplastia primária de joelho (por 100)',
      referencias: [{ fonte: 'anvisa2024', media: 1.9, p10: 0, p25: 0, p50: 0, p75: 2.5, p90: 5.8, n: 1772 }] },
    { id: 'isc_brst', tipo: 'isc', categorias: ['Prótese de mama'], rotulo: 'ISC — implante de prótese mamária (por 100)',
      referencias: [{ fonte: 'anvisa2024', media: 1.3, p10: 0, p25: 0, p50: 0, p75: 1.4, p90: 5.4, n: 1783 }] },
    { id: 'isc_card', tipo: 'isc', categorias: ['Cirurgia cardíaca', 'Revascularização do miocárdio'], rotulo: 'ISC — cirurgia cardíaca (por 100)',
      referencias: [{ fonte: 'anvisa2024', media: 6.2, p10: 0, p25: 0, p50: 3.4, p75: 8.7, p90: 14.6, n: 1333 }] },
    { id: 'isc_neuro', tipo: 'isc', categorias: ['Craniotomia', 'Derivação ventricular interna', 'Derivação ventricular externa', 'Neurocirurgia (outras)'], rotulo: 'ISC — cirurgia neurológica (por 100)',
      referencias: [{ fonte: 'anvisa2024', media: 2.8, p10: 0, p25: 0, p50: 0, p75: 5.2, p90: 12.5, n: 1493 }] },
    { id: 'higiene', tipo: 'percentual', rotulo: 'Adesão à higiene das mãos (%)', maiorMelhor: true,
      referencias: [{ fonte: 'omsHigiene', alvo: 70 }] },
    { id: 'ddd_uti', tipo: 'consumo', rotulo: 'DDD por 1.000 pacientes-dia — UTI adulto',
      referencias: [{ fonte: 'ddSP', media: 943 }] }
  ]
};

/* Faixa do valor entre os percentis de uma referência: 0 = até P25 … 4 = acima do P90. */
function posicaoNoBenchmark(valor, ref) {
  if (valor === null || valor === undefined || !ref || ref.p50 === undefined) return null;
  const faixas = [['até o P25', ref.p25], ['P25–P50', ref.p50], ['P50–P75', ref.p75], ['P75–P90', ref.p90]];
  for (let i = 0; i < faixas.length; i++) if (valor <= faixas[i][1]) return { nivel: i, rotulo: faixas[i][0] };
  return { nivel: 4, rotulo: 'acima do P90' };
}

/* Indicadores do hospital no trimestre fechado × benchmarks externos. */
function compararComBenchmarks(bancos, hoje) {
  const meses = _mesesFechados(hoje, 3);
  const inicio = meses[0].inicio, fim = meses[meses.length - 1].fim;
  const casos = casosQueValem((bancos.iras || {}).casos).filter(k => relPeriodo(k.DataInfeccao, inicio, fim));
  const setoresUTI = [...new Set(((bancos.denominadores || {}).dispositivos_dia || []).map(l => String(l.Setor || '').trim()))].filter(s => s && _setorUTIAdulto(s));
  const util = setoresUTI.length
    ? utilizacaoDispositivos(bancos, casos.filter(k => relEscopo(k.Setor, setoresUTI)), inicio, fim, setoresUTI) : null;
  /* ISC: trimestre das CIRURGIAS um mês antes (o desfecho só se conhece após 30 dias) e só
     ISC com segunda assinatura (18/11/2026). */
  const mesesIsc = _mesesFechados(meses[meses.length - 1].inicio, 3);
  const inicioIsc = mesesIsc[0].inicio, fimIsc = mesesIsc[mesesIsc.length - 1].fim;
  const temIsc = _indiceIscConfirmada((bancos.iras || {}).casos || []);
  const cirurgias = ((bancos.cirurgias || {}).cirurgias || []).filter(c => relPeriodo(c.DataCirurgia, inicioIsc, fimIsc)
    && (typeof categoriaDeVigilancia !== 'function' || categoriaDeVigilancia(c) !== 'nao_cirurgico'));
  const obsHig = ((bancos.higiene_maos || {}).observacoes || []).filter(o => relPeriodo(o.Data, inicio, fim)
    && (o.Acao === 'Higienizou' || o.Acao === 'Não higienizou'));
  const consumo = consumoAntibioticosMensal(bancos, meses, { hojeISO: hoje });
  const linhas = [];
  for (const ind of BENCHMARKS_EXTERNOS.indicadores) {
    const linha = { id: ind.id, tipo: ind.tipo, rotulo: ind.rotulo, nota: ind.nota || '', maiorMelhor: !!ind.maiorMelhor,
      valor: null, numerador: null, denominador: null, utilizacao: null, referencias: ind.referencias, posicao: null };
    if (ind.tipo === 'dispositivo') {
      const l = util && util.linhas.find(x => x.dispositivo === ind.dispositivo);
      if (l && util.incompleto) {
        /* NISS que não cobre o trimestre: a densidade sairia inflada (18/11/2026). */
        linha.numerador = l.iras; linha.denominador = l.dias;
        linha.nota = [linha.nota, `censo NISS incompleto no trimestre (${util.diasComCenso} de ${util.diasPeriodo} dias) — importe o 3066 completo`].filter(Boolean).join(' · ');
      } else if (l) { linha.valor = l.densidade; linha.numerador = l.iras; linha.denominador = l.dias; linha.utilizacao = l.utilizacao; }
    } else if (ind.tipo === 'isc') {
      const doGrupo = cirurgias.filter(c => ind.categorias.includes(String(c.ProcedimentoNHSN || '').trim()));
      if (doGrupo.length) {
        linha.denominador = doGrupo.length; linha.numerador = doGrupo.filter(temIsc).length;
        linha.nota = [linha.nota, `cirurgias de ${mesesIsc[0].mes.slice(5)}/${mesesIsc[0].mes.slice(2, 4)} a ${mesesIsc[2].mes.slice(5)}/${mesesIsc[2].mes.slice(2, 4)}`].filter(Boolean).join(' · ');
        linha.valor = +(linha.numerador / linha.denominador * 100).toFixed(2);
      }
    } else if (ind.tipo === 'percentual') {
      if (obsHig.length) { linha.denominador = obsHig.length; linha.numerador = obsHig.filter(o => o.Acao === 'Higienizou').length; linha.valor = Math.round(linha.numerador / linha.denominador * 100); }
    } else if (ind.tipo === 'consumo') {
      const comDDD = consumo.filter(m => m.dddUti !== null && m.pdUti);
      if (comDDD.length) {
        linha.numerador = +comDDD.reduce((s, m) => s + m.dddUti, 0).toFixed(1); linha.denominador = comDDD.reduce((s, m) => s + m.pdUti, 0);
        linha.valor = Math.round(linha.numerador / linha.denominador * 1000 * 10) / 10;
        linha.nota = (linha.nota ? linha.nota + ' ' : '') + `${comDDD.length} de ${meses.length} meses com dose convertível.`;
      }
    }
    const refPercentis = ind.referencias.find(r => r.p50 !== undefined);
    linha.posicao = posicaoNoBenchmark(linha.valor, refPercentis);
    if (ind.tipo === 'percentual' && linha.valor !== null) {
      const alvo = ind.referencias[0].alvo;
      linha.posicao = { nivel: linha.valor >= alvo ? 0 : linha.valor >= alvo - 10 ? 2 : 4, rotulo: linha.valor >= alvo ? `≥ ${alvo}%` : `abaixo de ${alvo}%` };
    }
    linhas.push(linha);
  }
  return { periodo: meses[0].mes + ' a ' + meses[meses.length - 1].mes, meses: meses.map(m => m.mes), setoresUTI,
    pacientesDiaUTI: util ? util.pacientesDia : 0, linhas, fontes: BENCHMARKS_EXTERNOS.fontes };
}

/* Bancos que os relatórios leem — a UI carrega todos de uma vez. */
const BANCOS_RELATORIOS = ['iras', 'culturas', 'higiene_maos', 'antibioticos', 'isolamentos', 'denominadores',
  'sepse', 'cirurgias', 'pacientes', 'uti', 'sinan'];

/* Onde os relatórios padrão de fato filtram por setor. O seletor de escopo tira as opções
   DAQUI (setores em uso nos dados), não do vocabulário acumulado — que junta setor
   administrativo e lixo de importação ("Impresso em:", "Setor", números) e não reflete os
   setores reais. NÃO inclui internacoes.SetorAtual de propósito: lá o setor é o de ENTRADA
   (62% caem em "Emergência"), não onde o paciente esteve. */
const CAMPOS_SETOR_RELATORIOS = [
  ['iras', 'casos', 'Setor'],
  ['culturas', 'culturas', 'Setor'],
  ['higiene_maos', 'observacoes', 'Setor'],
  ['antibioticos', 'prescricoes', 'Setor'],
  ['isolamentos', 'precaucoes', 'Setor'],
  ['sepse', 'casos', 'Setor'],
  ['denominadores', 'passagem_setor', 'Setor'],
  ['denominadores', 'censo_setor', 'Setor']
];

/* Setores distintos que aparecem nos dados dos relatórios, ordenados. */
function setoresEmUso(bancos) {
  const s = new Set();
  for (const [b, aba, campo] of CAMPOS_SETOR_RELATORIOS) {
    const linhas = (bancos && bancos[b] && bancos[b][aba]) || [];
    for (const l of linhas) { const v = String(l[campo] == null ? '' : l[campo]).trim(); if (v) s.add(v); }
  }
  return [...s].sort((a, b) => a.localeCompare(b, 'pt'));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { relatorioNotificaveis, resumoNotificacoesReuniao, relatorioIRAS, casosParaRelatorio, pacientesDiaDoCenso, pacientesDiaDasPassagens, relatorioMicrobiologico, relatorioHigiene,
    pacientesDiaHospital, relatorioAntibioticos, relatorioIsolamentos, relatorioSepse, relatorioPosAlta, relatorioISCAnvisa, relatorioAnvisa,
    relatorioResumoExecutivo, RELATORIOS_PADRAO, BANCOS_RELATORIOS, setoresEmUso, pacientesDia, pacientesDiaDoCenso,
    relMediana, relDiasEntre, mesAnteriorIntervalo,
    diasDeDispositivo, taxasPorDispositivo, grupoDoDispositivo, grupoDispositivoDaIRAS, indicadoresReuniao, utilizacaoDispositivos, avaliacoesUTIReuniao, compararComBenchmarks, posicaoNoBenchmark, BENCHMARKS_EXTERNOS,
    TABELA_DDD_PADRAO, dddDiarioDaPrescricao, consumoAntibioticosMensal, DDD_COBERTURA_MINIMA,
    perfilMicrobiologico, cruzarIRAScomCulturas, culturasDaIRAS, melhorCulturaDaIRAS, indiceCulturasPorProntuario,
    sitioDaIRAS, materialCasaSitio, colunasDoPerfil, classificarGram, especieEnterobacteria,
    especieNaoFermentador, especieStaphAureus, especieEnterococo, GRUPOS_ANTIBIOGRAMA, tabelaResistencia,
    tabelaResistenciaEnterobacterias, corDeResistencia, indiceSensibilidade, mecanismoDaCultura, JANELA_IRAS_CULTURA,
    periodoDoAntibiograma, primeiroIsoladoPorPaciente, ANTIBIOGRAMA_DESDE, ANTIBIOGRAMA_MINIMO, casosQueValem };
}
