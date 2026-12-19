/* Motor de alertas: suspeitas de surto e multirresistentes (declarados ou inferidos do antibiograma).
   Funções puras — usáveis no navegador e nos testes em Node. */

const SURTO_JANELA_DIAS = 14;
const SURTO_MINIMO_PACIENTES = 3;
/* Comparação de antibiogramas na detecção de surto: mínimo de antibióticos testados em
   comum para a comparação valer e concordância exigida entre os resultados. Só S e R
   contam — intermediário não separa clones. */
const SURTO_MIN_ATB_COMUNS = 3;
const SURTO_CONCORDANCIA_MINIMA = 0.8;
/* Eixo "mesmo procedimento": cultura colhida até 90 dias depois da cirurgia (janela
   máxima de vigilância de ISC do NHSN) conta para o grupo daquele procedimento. */
const SURTO_CIRURGIA_DIAS = 90;
const MDR_JANELA_DIAS = 30;
/* O painel mostra uma janela mais curta: ali interessa o que ainda está acontecendo e
   pede conduta hoje. A janela de 30 dias continua valendo para as pendências de
   isolamento, onde a pergunta é outra — se o paciente segue internado sem precaução. */
const MDR_JANELA_PAINEL_DIAS = 10;

const GENEROS_GRAM_NEGATIVOS = ['klebsiella', 'escherichia', 'enterobacter', 'serratia', 'proteus',
  'morganella', 'citrobacter', 'providencia', 'salmonella', 'pseudomonas', 'acinetobacter', 'stenotrophomonas', 'burkholderia'];

function diasEntre(dataA, dataB) {
  return Math.abs(new Date(dataB) - new Date(dataA)) / 86400000;
}

/* Infere mecanismo de resistência pelo antibiograma; devolve rótulo ou ''. */
function inferirMecanismo(microrganismo, itensSensibilidade) {
  const micro = normalizarTexto(microrganismo);
  const resistentes = new Set(itensSensibilidade.filter(s => s.Resultado === 'R').map(s => normalizarTexto(s.Antibiotico)));
  if (micro.includes('aureus') && resistentes.has('oxacilina')) return 'MRSA';
  if (micro.includes('enterococcus') && (resistentes.has('vancomicina') || resistentes.has('teicoplanina'))) return 'VRE';
  if (GENEROS_GRAM_NEGATIVOS.some(g => micro.includes(g))
    && ['meropenem', 'imipenem', 'ertapenem'].some(a => resistentes.has(a))) return 'Resistente a carbapenêmicos';
  return '';
}

/* ESBL/AmpC inferido do antibiograma (decisão da CCIH, 19/12/2026): enterobactéria resistente a
   cefalosporina de 3ª ou 4ª geração e SEM resistência a carbapenêmico. O laudo deixou de escrever
   "ESBL/AmpC" em meados de 2025; sem a inferência, Klebsiella e Enterobacter ESBL ficavam misturadas
   com as sensíveis. Vale só para o agrupamento de SURTOS — alertas de multirresistente, isolamento,
   colonização e relatórios continuam usando inferirMecanismo, sem ESBL. */
const GENEROS_ENTEROBACTERIAS = ['klebsiella', 'escherichia', 'enterobacter', 'serratia', 'proteus',
  'morganella', 'citrobacter', 'providencia', 'salmonella'];
function inferirESBL(microrganismo, itensSensibilidade) {
  const micro = normalizarTexto(microrganismo);
  if (!GENEROS_ENTEROBACTERIAS.some(g => micro.includes(g))) return '';
  const resistentes = new Set((itensSensibilidade || []).filter(s => s.Resultado === 'R').map(s => normalizarTexto(s.Antibiotico)));
  if (['meropenem', 'imipenem', 'ertapenem'].some(a => resistentes.has(a))) return '';
  return ['ceftriaxona', 'cefotaxima', 'ceftazidima', 'cefepima', 'cefepime'].some(a => resistentes.has(a)) ? 'ESBL/AmpC' : '';
}
/* Marcador de resistência da cultura para a detecção de surto: laudo, senão o inferido. */
function mecanismoParaSurto(c, itensSensibilidade) {
  return fenotipoResistencia(String(c.MecanismoResistencia || '').trim()
    || inferirMecanismo(c.Microrganismo, itensSensibilidade || []) || inferirESBL(c.Microrganismo, itensSensibilidade || []));
}

/* Multirresistentes na janela recente: mecanismo declarado no laudo ou inferido do antibiograma. */
function detectarMultirresistentes(culturas, sensibilidade, hoje, janelaDias, mecanismosMonitorados) {
  janelaDias = janelaDias || MDR_JANELA_DIAS;
  /* Rotina da instituição: lista vazia/ausente = monitora tudo. A comparação é por
     inclusão nos dois sentidos ("ERC" casa com "Enterobactéria resistente a carbapenêmicos"
     não — mas "Resistente a carbapenêmicos" casa com "carbapenemicos" da lista). */
  const monitorados = (mecanismosMonitorados || []).map(normalizarTexto).filter(Boolean);
  const monitorado = mecanismo => {
    if (!monitorados.length) return true;
    const n = normalizarTexto(mecanismo);
    return monitorados.some(m => n.includes(m) || m.includes(n));
  };
  const porCultura = {};
  for (const s of sensibilidade || []) {
    (porCultura[s.ID_Cultura] = porCultura[s.ID_Cultura] || []).push(s);
  }
  const alertas = [];
  for (const c of culturas) {
    if (!c.Microrganismo || !c.DataColeta || c.StatusRevisao === 'descartada') continue;
    /* Água e leite não são pacientes: uma pseudomonas na osmose não pede isolamento.
       Colonização FICA — portador de ERC em swab precisa de precaução de contato. */
    if (c.AvaliacaoCCIH === 'Água' || c.AvaliacaoCCIH === 'Leite' || c.AvaliacaoCCIH === 'Controle ambiental/alimentar') continue;
    if (hoje && diasEntre(c.DataColeta, hoje) > janelaDias) continue;
    const declarado = String(c.MecanismoResistencia || '').trim();
    const inferido = inferirMecanismo(c.Microrganismo, porCultura[c.ID_Cultura] || []);
    const mecanismo = declarado || inferido;
    if (!mecanismo || !monitorado(mecanismo)) continue;
    alertas.push({
      ID_Cultura: c.ID_Cultura, Prontuario: c.Prontuario, Atendimento: c.Atendimento || '', Setor: c.Setor,
      DataColeta: c.DataColeta, Microrganismo: c.Microrganismo,
      Mecanismo: mecanismo, Origem: declarado ? 'laudo' : 'antibiograma'
    });
  }
  return alertas.sort((a, b) => b.DataColeta.localeCompare(a.DataColeta));
}

/* ---- Limite epidêmico por setor × gênero × perfil (CCIH, 19/12/2026) ----
   A regra de "3 pacientes em 14 dias" não serve igual para tudo: germe endêmico no setor pede um
   limite próprio, e germe RESISTENTE que quase nunca aparece ali já preocupa com 2. Regras:
   - caso novo = primeiro isolado clínico do paciente no grupo (repetição em até 90 dias não conta;
     swab e identificação sem gênero ficam fora; a classificação da cultura não importa);
   - o germe é agrupado pelo GÊNERO (S. aureus à parte do coagulase-negativo), em todo perfil;
   - base = até 24 meses fechados antes da janela, só desde que o setor tem culturas no banco (e, no
     ESBL, só desde jun/2026 — antes o marcador some do laudo e não havia antibiograma);
   - base com menos de 12 meses → regra geral (3);
   - mediana mensal 0 → esporádico: 2 casos se o perfil é resistente, 3 se não tem marcador;
   - mediana ≥ 1 → endêmico: menor nº de casos com probabilidade < 5% pelo acaso (Poisson com o
     esperado da janela), nunca abaixo de 3. */
/* A CCIH passa a acompanhar surtos de forma sistemática em jan/2027 (decisão de 19/12/2026): as telas
   só mostram suspeita com caso a partir desta data. O que veio antes continua servindo de BASE para os
   limites, e o surto que atravessa a virada aparece com os casos desde o início. */
const SURTO_VIGILANCIA_DESDE = '2027-01-01';
function surtosDesdeConfigurado() {
  return (typeof config !== 'undefined' && config && config.surtosDesde) || SURTO_VIGILANCIA_DESDE;
}
const LIMITE_BASE_MESES = 24;
const LIMITE_BASE_MIN_MESES = 12;
const LIMITE_REPETICAO_DIAS = 90;
const LIMITE_ALFA = 0.05;
const LIMITE_ESBL_DESDE = '2026-06';
const GERME_SEM_GENERO = /^(bacilo|enterobacteria|coco|bgn|levedura|ausencia|negativo|positivo|coliformes|flora)/;
/* Chave do gênero ('' quando o laudo não traz gênero: "Enterobactéria (não identificada)", "BGN-NF"…). */
function generoDoGerme(microrganismo) {
  const n = normalizarTexto(microrganismo);
  if (!n || GERME_SEM_GENERO.test(n)) return '';
  const primeira = normalizarTexto(String(microrganismo).trim().split(/\s+/)[0]);
  if (primeira === 'staphylococcus') return /aureus/.test(n) ? 'staphylococcusaureus' : 'staphylococcuscoagulasenegativo';
  return primeira;
}
function rotuloDoGenero(microrganismo) {
  const g = generoDoGerme(microrganismo);
  if (!g) return String(microrganismo || '').trim();
  if (g === 'staphylococcusaureus') return 'Staphylococcus aureus';
  if (g === 'staphylococcuscoagulasenegativo') return 'Staphylococcus coagulase-negativo';
  const p = String(microrganismo).trim().split(/\s+/)[0];
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
}
/* Mesmo germe para ligar suspeita, investigação e curva: nome igual (sem spp) ou, na suspeita
   agrupada por gênero (porGenero), mesmo gênero. */
function mesmoGerme(a, b, porGenero) {
  const semSpp = m => normalizarTexto(m).replace(/spp?$/, '');
  if (semSpp(a) === semSpp(b)) return true;
  const ga = generoDoGerme(a);
  return !!porGenero && !!ga && ga === generoDoGerme(b);
}
/* Menor k com P(X ≥ k) < alfa, X ~ Poisson(media). */
function limitePoisson(media, alfa) {
  const a = alfa || LIMITE_ALFA;
  let k = 0, termo = Math.exp(-media), acumulada = termo;
  while (1 - acumulada >= a && k < 1000) { k++; termo = termo * media / k; acumulada += termo; }
  return k + 1;
}
/* Dos itens { data, identidade } em ordem de data, as datas dos CASOS NOVOS (repetição do mesmo
   paciente em até 90 dias da cultura anterior não conta). */
function casosNovos(itens) {
  const ultima = {}, datas = [];
  for (const it of itens) {
    const d = String(it.data).slice(0, 10), u = ultima[it.identidade];
    ultima[it.identidade] = d;
    if (u && diasEntre(u, d) <= LIMITE_REPETICAO_DIAS) continue;
    datas.push(d);
  }
  return datas;
}
/* Limite da janela para um grupo. datasNovos: datas ISO dos casos novos; opcoes: { dataRef (início da
   janela), mesInicioBase ('AAAA-MM' — antes disso não há dado do setor/perfil), resistente,
   janelaDias, mesesFora (lista de 'AAAA-MM' que não contam na base) }. Devolve { limite, limiteMes, classe, meses, media, mediana, total }. */
function limiteEpidemico(datasNovos, opcoes) {
  const op = opcoes || {};
  const janelaDias = op.janelaDias || SURTO_JANELA_DIAS;
  const ref = String(op.dataRef || '').slice(0, 7);
  const meses = [];
  let ano = Number(ref.slice(0, 4)), mes = Number(ref.slice(5, 7));
  for (let i = 0; i < LIMITE_BASE_MESES && ano; i++) {
    mes--; if (mes < 1) { mes = 12; ano--; }
    const k = ano + '-' + String(mes).padStart(2, '0');
    if (op.mesInicioBase && k < op.mesInicioBase) break;
    /* meses do próprio surto em curso não entram na base (senão o surto eleva a própria régua) */
    if (op.mesesFora && op.mesesFora.includes(k)) continue;
    meses.push(k);
  }
  const porMes = {};
  for (const d of datasNovos || []) { const k = String(d).slice(0, 7); porMes[k] = (porMes[k] || 0) + 1; }
  const serie = meses.map(k => porMes[k] || 0);
  const total = serie.reduce((a, b) => a + b, 0);
  const base = { meses: meses.length, total, media: meses.length ? total / meses.length : 0, mediana: 0, limiteMes: null };
  if (meses.length < LIMITE_BASE_MIN_MESES) return { ...base, limite: SURTO_MINIMO_PACIENTES, classe: 'regra geral (base curta)' };
  const ord = serie.slice().sort((a, b) => a - b), n = ord.length;
  base.mediana = n % 2 ? ord[(n - 1) / 2] : (ord[n / 2 - 1] + ord[n / 2]) / 2;
  if (base.mediana === 0) return { ...base, limite: op.resistente ? 2 : SURTO_MINIMO_PACIENTES, classe: 'esporádico' };
  return { ...base, classe: 'endêmico',
    limite: Math.max(SURTO_MINIMO_PACIENTES, limitePoisson(base.media * janelaDias / 30.4)),
    limiteMes: Math.max(SURTO_MINIMO_PACIENTES, limitePoisson(base.media)) };
}

/* Identidade estável de uma suspeita. A detecção roda de novo a cada abertura e a janela
   escorrega alguns dias quando chegam culturas novas, então setor + germe + período próximo
   é o que reconhece "é o mesmo surto que eu já estava investigando". */
function mesmaSuspeita(surto, investigacao, toleranciaDias) {
  if (normalizarTexto(surto.Setor) !== normalizarTexto(investigacao.Setor)) return false;
  /* Mesmo strip de spp/sp da detecção: a investigação de "Acinetobacter" precisa casar
     com a suspeita do grupo "Acinetobacter spp" — é o mesmo sinal. */
  if (!mesmoGerme(surto.Microrganismo, investigacao.Microrganismo, surto.PorGenero)) return false;
  /* Suspeita do clone RESISTENTE e do sensível são sinais diferentes; investigação antiga
     sem a coluna (ou vazia) casa com qualquer um dos dois. */
  if (String(investigacao.Mecanismo || '').trim()
    && fenotipoResistencia(investigacao.Mecanismo) !== fenotipoResistencia(surto.Mecanismo || '')) return false;
  const tolerancia = toleranciaDias === undefined ? 30 : toleranciaDias;
  const inicioA = Date.parse(String(surto.Inicio) + 'T00:00:00Z');
  const fimA = Date.parse(String(surto.Fim) + 'T00:00:00Z');
  const inicioB = Date.parse(String(investigacao.DataInicio) + 'T00:00:00Z');
  const fimB = Date.parse(String(investigacao.DataFim) + 'T00:00:00Z');
  /* Investigação com datas ilegíveis (campo é texto livre): enquanto aberta, vale como
     "é a mesma"; encerrada, não pode engolir para sempre toda suspeita futura do mesmo
     setor+germe — antes deste ajuste, uma investigação sem data silenciava anos de alertas. */
  if (![inicioA, fimA].every(isFinite)) return true;
  if (![inicioB, fimB].every(isFinite)) return !String(investigacao.DataEncerramento || '').trim();
  /* Investigação DESCARTADA só cala o que aconteceu até o descarte: cultura nova depois
     do encerramento reacende a suspeita. Sem isto, o Acinetobacter do CTI descartado em
     12/06/2026 silenciou a continuação de julho (visto no banco real em 16/09/2026). */
  if (normalizarTexto(investigacao.Situacao) === 'descartado') {
    const encerramento = Date.parse(String(investigacao.DataEncerramento || investigacao.DataFim) + 'T00:00:00Z');
    /* Suspeita que junta vários disparos (regra de 19/12/2026): vale o início do ÚLTIMO — se a
       bactéria voltou a disparar depois do descarte, o surto volta à tela inteiro, desde o começo. */
    const ultimo = surto.Disparos && surto.Disparos.length ? Date.parse(String(surto.Disparos[surto.Disparos.length - 1].Inicio) + 'T00:00:00Z') : inicioA;
    if (isFinite(encerramento) && isFinite(ultimo) && ultimo > encerramento) return false;
  }
  const folga = tolerancia * 86400000;
  return inicioA <= fimB + folga && inicioB <= fimA + folga;
}

/* Cruza o que o banco já sabe sobre os pacientes de uma suspeita, procurando o que eles têm
   em comum. Não conclui nada — levanta as coincidências que merecem investigação.
   Com opcoes {inicio, fim, culturasDoSurto, hoje} (10/12/2026) o cruzamento fica no PERÍODO do surto:
   internação que cobre [início − 30 d, fim], cirurgia até 90 d antes, dispositivo em uso, e mecanismo/
   material só das culturas DO surto. Antes lia a vida toda do paciente: internação antiga sem alta
   virava "juntos por 26.702 dias" e o "resistente a carbapenêmicos" de outra bactéria aparecia num
   surto de Candida. */
function correlacionarSurto(prontuarios, bancos, opcoes) {
  const op = opcoes || {};
  const alvo = new Set(prontuarios.map(normalizarProntuario));
  const dia = iso => Date.parse(String(iso || '').slice(0, 10) + 'T00:00:00Z');
  const hojeMs = dia(op.hoje || new Date().toISOString().slice(0, 10));
  const janIni = op.inicio ? dia(op.inicio) - 30 * 86400000 : NaN, janFim = op.fim ? dia(op.fim) : NaN;
  const comJanela = isFinite(janIni) && isFinite(janFim);
  const naJanela = (ini, fim, antesDias) => {
    if (!comJanela) return true;
    const a = dia(ini), b = String(fim || '').trim() ? dia(fim) : (isFinite(a) ? Math.max(a, hojeMs) : NaN);
    if (!isFinite(a)) return false;
    return a <= janFim && (isFinite(b) ? b : a) >= janIni - (antesDias || 0) * 86400000;
  };
  const doSurto = lista => (lista || []).filter(l => alvo.has(normalizarProntuario(l.Prontuario)));
  /* Só interessa o que é COMPARTILHADO: valor presente em mais de um paciente. */
  const contarPor = (lista, campo) => {
    const contagem = new Map();
    for (const item of lista) {
      const valor = String(item[campo] || '').trim();
      if (!valor) continue;
      if (!contagem.has(valor)) contagem.set(valor, new Set());
      contagem.get(valor).add(normalizarProntuario(item.Prontuario));
    }
    return [...contagem.entries()]
      .map(([valor, pacientes]) => ({ valor, pacientes: pacientes.size }))
      .filter(x => x.pacientes > 1)
      .sort((a, b) => b.pacientes - a.pacientes);
  };

  /* Internação sem alta seguida de outra do mesmo paciente terminou, no máximo, quando a seguinte
     começou — registro antigo que ficou aberto no banco não "dura até hoje". */
  const todasInt = doSurto(bancos.internacoes).map(i => ({ ...i })).sort((a, b) => String(a.DataInternacao).localeCompare(String(b.DataInternacao)));
  for (let k = 0; k < todasInt.length; k++) {
    if (String(todasInt[k].DataAlta || '').trim()) continue;
    const prox = todasInt.slice(k + 1).find(x => normalizarProntuario(x.Prontuario) === normalizarProntuario(todasInt[k].Prontuario));
    if (prox && String(prox.DataInternacao || '').trim()) todasInt[k].DataAlta = String(prox.DataInternacao).slice(0, 10);
  }
  const internacoes = todasInt.filter(i => naJanela(i.DataInternacao, i.DataAlta));
  const cirurgias = doSurto(bancos.cirurgias).filter(c => naJanela(c.DataCirurgia, c.DataCirurgia, 60));
  const dispositivos = doSurto(bancos.dispositivos).filter(d => naJanela(d.DataInstalacao, d.DataRetirada));
  const idsDoSurto = new Set((op.culturasDoSurto || []).map(c => String(c.ID_Cultura || c)));
  const culturas = idsDoSurto.size ? doSurto(bancos.culturas).filter(c => idsDoSurto.has(String(c.ID_Cultura))) : doSurto(bancos.culturas);

  /* Internações que se sobrepõem no tempo: sem coincidir no tempo não há transmissão cruzada. */
  const sobreposicoes = [];
  for (let i = 0; i < internacoes.length; i++) {
    for (let j = i + 1; j < internacoes.length; j++) {
      const a = internacoes[i], b = internacoes[j];
      if (normalizarProntuario(a.Prontuario) === normalizarProntuario(b.Prontuario)) continue;
      const inicioA = Date.parse(String(a.DataInternacao) + 'T00:00:00Z');
      /* sem alta: está internado até hoje (antes era 2099 — dava dezenas de milhares de dias) */
      const fimA = String(a.DataAlta || '').trim() ? Date.parse(String(a.DataAlta).slice(0, 10) + 'T00:00:00Z') : hojeMs;
      const inicioB = Date.parse(String(b.DataInternacao).slice(0, 10) + 'T00:00:00Z');
      const fimB = String(b.DataAlta || '').trim() ? Date.parse(String(b.DataAlta).slice(0, 10) + 'T00:00:00Z') : hojeMs;
      if (![inicioA, fimA, inicioB, fimB].every(isFinite)) continue;
      if (inicioA <= fimB && inicioB <= fimA) {
        sobreposicoes.push({
          a: normalizarProntuario(a.Prontuario), b: normalizarProntuario(b.Prontuario),
          setorA: a.SetorAtual || '', setorB: b.SetorAtual || '',
          dias: Math.round((Math.min(fimA, fimB) - Math.max(inicioA, inicioB)) / 86400000) + 1,
          mesmoSetor: normalizarTexto(a.SetorAtual) === normalizarTexto(b.SetorAtual)
        });
      }
    }
  }

  return {
    pacientes: [...alvo],
    leitos: contarPor(internacoes.filter(i => i.Leito), 'Leito'),
    setores: contarPor(internacoes, 'SetorAtual'),
    sobreposicoes: sobreposicoes.sort((x, y) => y.dias - x.dias).slice(0, 20),
    procedimentos: contarPor(cirurgias, 'ProcedimentoNHSN'),
    cirurgioes: contarPor(cirurgias, 'Cirurgiao'),
    dispositivos: contarPor(dispositivos, 'Categoria'),
    mecanismos: contarPor(culturas.filter(c => c.MecanismoResistencia), 'MecanismoResistencia'),
    materiais: contarPor(culturas, 'Material'),
    totais: {
      internacoes: internacoes.length, cirurgias: cirurgias.length,
      dispositivos: dispositivos.length, culturas: culturas.length
    }
  };
}

/* Portas de entrada (pronto atendimento, pronto-socorro, emergência, ambulatórios): flora da
   comunidade e giro enorme de pacientes — 3 com o mesmo germe em 14 dias ali é rotina, não
   transmissão cruzada. As UNIDADES DE ESPERA ficam DE FORA desta exclusão: conferido no banco
   real (21/09/2026), a Sala Vermelha e a Espera de Leitos-Emergência são >90% pacientes já
   internados (têm internação cobrindo a coleta), então excluí-las descartaria surto de
   verdade. Só o setor de entrada em si (sem "espera" no nome) é porta de entrada. */
function ehSetorPortaDeEntrada(setor) {
  const s = normalizarTexto(setor);
  if (s.includes('espera')) return false;
  return /prontoatendimento|prontosocorro|emergenc|ambulat/.test(s);
}

/* Perfil S/R de uma cultura a partir do antibiograma. 'I' fica de fora: intermediário
   não ajuda a separar clones. Devolve Map antibiótico→resultado, ou null sem itens. */
function perfilAntibiograma(itensSensibilidade) {
  const perfil = new Map();
  for (const s of itensSensibilidade || []) {
    const atb = normalizarTexto(s.Antibiotico);
    if (!atb || (s.Resultado !== 'S' && s.Resultado !== 'R')) continue;
    perfil.set(atb, s.Resultado);
  }
  return perfil.size ? perfil : null;
}

/* Dois antibiogramas são "semelhantes" quando testaram antibióticos suficientes em comum
   e quase não discordam. É triagem fenotípica, não tipagem molecular: serve para separar
   3 E. coli da comunidade de 3 isolados provavelmente clonais. */
function antibiogramasSemelhantes(a, b) {
  if (!a || !b) return false;
  let comuns = 0, concordantes = 0;
  for (const [atb, resultado] of a) {
    const outro = b.get(atb);
    if (!outro) continue;
    comuns++;
    if (outro === resultado) concordantes++;
  }
  return comuns >= SURTO_MIN_ATB_COMUNS && concordantes / comuns >= SURTO_CONCORDANCIA_MINIMA;
}

/* Maior subgrupo da janela cujos antibiogramas casam com o de alguma cultura-semente.
   Janela sem nenhum antibiograma comparável (fungos, germes sem painel, painéis muito
   curtos) mantém o comportamento antigo — a exigência só vale quando há o que comparar. */
function maiorGrupoSemelhante(itens, exigirPerfil) {
  const sementes = itens.filter(it => it.perfil && it.perfil.size >= SURTO_MIN_ATB_COMUNS);
  /* Sem semente comparável: mantém o agrupamento por espécie só quando NÃO há antibiograma
     nenhum (fungo, painel ausente, dados antigos). Havendo antibiograma que não confirma o
     mesmo perfil, não agrega — a regra pede o mesmo perfil de resistência (germe sensível). */
  if (!sementes.length) return (exigirPerfil && itens.some(it => it.perfil)) ? [] : itens;
  let melhor = [];
  let melhorPacientes = 0;
  for (const semente of sementes) {
    /* Grupo de fenótipo resistente (exigirPerfil falso): cultura SEM antibiograma fica no grupo —
       o marcador de resistência já a pôs ali. Sem isso, o surto que atravessa a chegada do painel
       S/I/R (jun/2026) perdia todos os casos anteriores: no CTI, abr–mai/2026 sumiam da suspeita
       de Acinetobacter resistente a carbapenêmicos assim que ela se estendia até junho. */
    const grupo = itens.filter(it => antibiogramasSemelhantes(semente.perfil, it.perfil) || (!exigirPerfil && !it.perfil));
    /* Conta paciente REAL (identidade), não prontuário — o mesmo paciente com dois números
       de prontuário/atendimento não pode virar dois "pacientes". */
    const pacientes = new Set(grupo.map(g => g.identidade)).size;
    if (pacientes > melhorPacientes) { melhor = grupo; melhorPacientes = pacientes; }
  }
  return melhor;
}

function setorFormaSurto(setor) {
  /* Centro Cirúrgico é só o LOCAL DA COLETA (decisão de 19/12/2026): o paciente passa por ali, não
     convive ali — não forma surto pelo eixo setor. Essas culturas continuam valendo pelo eixo
     procedimento (cirurgia até 90 dias antes). */
  if (/centrocirurgico|blococirurgico/.test(normalizarTexto(setor))) return false;
  if (typeof contaComoInternacao !== 'function') return true;
  return contaComoInternacao(setor, { vigiarObservacao: typeof vigiarObservacaoConfigurado === 'function' && vigiarObservacaoConfigurado() });
}

/* Suspeita de surto: pacientes distintos com o mesmo microrganismo E antibiograma
   semelhante, no mesmo setor OU depois do mesmo procedimento cirúrgico, dentro da janela.
   opcoes: { janelaDias, minimoPacientes, sensibilidade, cirurgias, identidadeDe } — sem
   sensibilidade a comparação de antibiogramas não roda; sem cirurgias o eixo procedimento
   não roda; identidadeDe(prontuarioNormalizado) devolve a IDENTIDADE do paciente (nome),
   para o mesmo paciente com vários prontuários/atendimentos não contar como vários — sem
   ela, cai no próprio prontuário (comportamento antigo). */
/* ---- Regras da CCIH do HNSC para hospital grande (22/09/2026) ----
   (1) germe ENDÊMICO no setor só alerta acima da própria linha de base: o limiar da janela é
       o percentil 90 do nº de pacientes das janelas de 14 dias dos 24 meses anteriores (+1),
       nunca abaixo do mínimo; sem história suficiente vale o mínimo (germe esporádico = 3);
   (2) fenótipo multirresistente (MRSA, VRE, carbapenem-R) é grupo à parte e NUNCA usa a linha
       de base — 3 pacientes bastam ("Klebsiella sensível é tolerada, resistente não");
   (3) CoNS e identificações preliminares só entram depois que a CCIH classificou a cultura
       como infecção (são contaminante/colonizante na maioria das vezes);
   (4) ocorrência contínua (caso novo em até 14 dias do anterior) é UM surto que se estende,
       não vários; um descarte da CCIH corta a cadeia — o que vem depois é suspeita nova. */
const SURTO_HISTORICO_DIAS = 730;
const SURTO_BASE_PERCENTIL = 0.9;
const SURTO_BASE_MIN_JANELAS = 10;
const SURTO_ANTIGO_DIAS = 180;
const GERME_ESPERA_CLASSIFICACAO = /coagulase|^staphylococcus(spp?)?$|^cocogrampositivo|^bacilogramnegativo|naoidentificad|^levedura/;

/* Germes MUITO FREQUENTES (ex.: E. coli): só suspeitam de surto quando há MARCADOR DE
   RESISTÊNCIA (mecanismo declarado no laudo ou inferido do antibiograma). Sensíveis, são
   flora comum e agregá-los por espécie seria ruído. Lista extensível e sobrescrevível por
   opcoes.germesSoComResistencia (para virar configuração da CCIH depois). */
const GERMES_SO_COM_RESISTENCIA_PADRAO = ['Escherichia coli'];

/* Fenótipo de resistência normalizado: o laudo diz "KPC", "NDM", "ERC"; o antibiograma
   infere "Resistente a carbapenêmicos" — para o surto é o MESMO sinal (senão o clone se
   dividia em grupos por grafia do mecanismo). */
function fenotipoResistencia(mecanismo) {
  /* normalizarTexto tira espaços e acentos: "SCN OXA R" vira "scnoxar", "CRAb" vira "crab". */
  const m = normalizarTexto(mecanismo);
  if (!m) return '';
  if (/kpc|ndm|oxa48|oxa\d|carbapen|^erc$|crab|crpa|crkp|^cre$|mbl|vim|^imp$/.test(m)) return 'Resistente a carbapenêmicos';
  if (/mrsa/.test(m)) return 'MRSA';
  /* CoNS oxacilina-R (laudo "SCN OXA R"), MRSE: resistente à oxacilina, mas não é MRSA. */
  if (/oxar$|mrse|meticilin|oxacilin/.test(m)) return 'Resistente à oxacilina';
  if (/vre|vancomicin/.test(m)) return 'VRE';
  if (/esbl|blee|ampc/.test(m)) return 'ESBL';
  return String(mecanismo).trim();
}

function percentil(valores, p) {
  if (!valores.length) return 0;
  const v = valores.slice().sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(v.length * p))];
}

/* Classificação da cultura já é infecção? (para os germes que esperam a CCIH) */
function classificadaComoInfeccao(c) {
  const a = normalizarTexto(c.AvaliacaoCCIH);
  return c.StatusRevisao === 'avaliada' && (a.startsWith('iras') || a.startsWith('bacteremia'));
}

/* Suspeita "antiga não avaliada": terminou há mais de SURTO_ANTIGO_DIAS e ninguém registrou
   investigação. Sai do painel e ganha situação própria na aba Surtos (descarte em lote). */
/* Curva semanal do germe do surto no setor (11/12/2026): pacientes distintos por semana (segunda a
   domingo) nas últimas N semanas até hoje, com as mesmas exclusões da detecção (descartada, swab,
   controles de água/leite/ambiente). n = mesmo germe E mesmo marcador de resistência do surto;
   nGerme = o germe com qualquer perfil (contexto). Linha de base = média e média + 2 DP das semanas
   ANTERIORES ao início do surto — deixa visível se o período do surto foge do habitual do setor.
   Só para suspeita pelo eixo setor (a do procedimento espalha-se por vários setores). */
function curvaSemanalDoSurto(culturas, surto, opcoes) {
  const op = opcoes || {};
  const semanas = op.semanas || 30;
  const idDe = op.identidadeDe || (p => p);
  const setor = normalizarTexto(surto.Setor), micro = normalizarTexto(surto.Microrganismo);
  const mecSurto = normalizarTexto(surto.Mecanismo || '');
  if (!setor || !micro || /^procedimento/.test(setor)) return null;
  const sens = {};
  for (const x of op.sensibilidade || []) (sens[x.ID_Cultura] = sens[x.ID_Cultura] || []).push(x);
  const dia = iso => new Date(String(iso).slice(0, 10) + 'T12:00:00Z');
  const segunda = d => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x; };
  const ultima = segunda(dia(op.hoje || new Date().toISOString().slice(0, 10)));
  const primeira = new Date(ultima); primeira.setUTCDate(primeira.getUTCDate() - 7 * (semanas - 1));
  const lista = [];
  for (let k = 0; k < semanas; k++) { const d = new Date(primeira); d.setUTCDate(d.getUTCDate() + 7 * k); lista.push({ inicio: d.toISOString().slice(0, 10), mesmo: new Set(), germe: new Set() }); }
  const iniSurto = String(surto.Inicio || '').slice(0, 10), fimSurto = String(surto.Fim || '').slice(0, 10);
  for (const c of culturas || []) {
    if (!c.Microrganismo || !c.DataColeta || c.StatusRevisao === 'descartada') continue;
    if (['Água', 'Leite', 'Controle ambiental/alimentar'].includes(c.AvaliacaoCCIH)) continue;
    if (normalizarTexto(c.Material).includes('swab')) continue;
    if (normalizarTexto(c.Setor) !== setor || !mesmoGerme(c.Microrganismo, surto.Microrganismo, surto.PorGenero)) continue;
    const k = Math.floor((segunda(dia(c.DataColeta)) - primeira) / (7 * 864e5));
    if (k < 0 || k >= semanas) continue;
    const quem = idDe(normalizarProntuario(c.Prontuario));
    lista[k].germe.add(quem);
    const mec = normalizarTexto(mecanismoParaSurto(c, sens[c.ID_Cultura]) || '');
    if (!mecSurto || mec === mecSurto) lista[k].mesmo.add(quem);
  }
  const saida = lista.map(w => {
    const fimSemana = new Date(dia(w.inicio)); fimSemana.setUTCDate(fimSemana.getUTCDate() + 6);
    const fs = fimSemana.toISOString().slice(0, 10);
    return { inicio: w.inicio, fim: fs, n: w.mesmo.size, nGerme: w.germe.size, noSurto: !!(iniSurto && w.inicio <= fimSurto && fs >= iniSurto) };
  });
  const antes = saida.filter(w => iniSurto && w.fim < iniSurto).map(w => w.n);
  const media = antes.length ? antes.reduce((a, b) => a + b, 0) / antes.length : null;
  const dp = antes.length > 1 ? Math.sqrt(antes.reduce((a, b) => a + (b - media) ** 2, 0) / (antes.length - 1)) : null;
  return { semanas: saida, media, limiar: media === null ? null : media + 2 * (dp || 0), semanasBase: antes.length, comMecanismo: !!mecSurto };
}

/* Texto curto do limite que disparou a suspeita e dos disparos que ela junta (telas e impressão). */
function notaDoLimite(surto) {
  if (!surto) return '';
  const partes = [];
  if (surto.Classe) partes.push(`limite do setor: ${surto.Limiar} (${surto.Classe})`);
  else if (surto.Limiar > SURTO_MINIMO_PACIENTES) partes.push(`limiar do setor: ${surto.Limiar}`);
  const d = surto.Disparos || [];
  if (d.length > 1) {
    const br = iso => String(iso).slice(8, 10) + '/' + String(iso).slice(5, 7);
    partes.push(`${d.length} disparos — voltou a disparar em ${br(d[d.length - 1].Inicio)}`);
  }
  return partes.join(' · ');
}

function ehSurtoAntigo(surto, hoje, dias) {
  const limite = dias === undefined ? SURTO_ANTIGO_DIAS : dias;
  const d = diasEntre(surto.Fim, hoje);
  return d !== null && d > limite;
}
function situacaoDaSuspeita(surto, investigacao, hoje) {
  if (investigacao) return investigacao.Situacao || 'em investigação';
  return ehSurtoAntigo(surto, hoje) ? 'antigo não avaliado' : 'sem registro';
}

/* Suspeita de surto: pacientes distintos com o mesmo microrganismo E antibiograma
   semelhante, no mesmo setor OU depois do mesmo procedimento cirúrgico, dentro da janela.
   opcoes: { janelaDias, minimoPacientes, sensibilidade, cirurgias, identidadeDe,
   investigacoes, historicoDias (0 = sem linha de base), esperarClassificacao, encadear } —
   sem sensibilidade a comparação de antibiogramas (e o fenótipo MDR) não roda; sem cirurgias
   o eixo procedimento não roda; identidadeDe(prontuarioNormalizado) devolve a IDENTIDADE do
   paciente (nome); investigacoes descartadas cortam a cadeia de continuidade. */
function detectarSurtos(culturas, opcoes) {
  opcoes = opcoes || {};
  const janelaDias = opcoes.janelaDias || SURTO_JANELA_DIAS;
  const minimoPacientes = opcoes.minimoPacientes || SURTO_MINIMO_PACIENTES;
  const historicoDias = opcoes.historicoDias === undefined ? SURTO_HISTORICO_DIAS : opcoes.historicoDias;
  const esperar = opcoes.esperarClassificacao !== false;
  const encadear = opcoes.encadear !== false;
  const idDe = opcoes.identidadeDe || (p => p);
  const sensibilidadePorCultura = {};
  for (const s of opcoes.sensibilidade || []) {
    (sensibilidadePorCultura[s.ID_Cultura] = sensibilidadePorCultura[s.ID_Cultura] || []).push(s);
  }
  const cirurgiasPorPaciente = {};
  for (const cir of opcoes.cirurgias || []) {
    if (!cir.DataCirurgia || !String(cir.ProcedimentoNHSN || cir.Procedimento || '').trim()) continue;
    const pront = normalizarProntuario(cir.Prontuario);
    (cirurgiasPorPaciente[pront] = cirurgiasPorPaciente[pront] || []).push(cir);
  }
  /* opcoes.limitesEpidemicos (19/12/2026): agrupa pelo GÊNERO e usa o limite epidêmico do setor
     (limiteEpidemico) no lugar do "3 para todos" / linha de base por percentil. Vale para o eixo
     setor; o eixo procedimento segue na regra anterior até a leva das cirurgias. */
  const porLimites = opcoes.limitesEpidemicos !== false;
  const chaveMicro = porLimites ? generoDoGerme : (m => normalizarTexto(m).replace(/spp?$/, ''));
  const primeiroMesDoSetor = {};
  if (porLimites) for (const c of culturas) {
    if (!c.Setor || !c.DataColeta) continue;
    const k = normalizarTexto(c.Setor), m = String(c.DataColeta).slice(0, 7);
    if (!primeiroMesDoSetor[k] || m < primeiroMesDoSetor[k]) primeiroMesDoSetor[k] = m;
  }
  /* Germes muito frequentes (E. coli…) só suspeitam com marcador de resistência. */
  /* Lista VAZIA = padrão (convenção das listas de rotina): cai no GERMES_SO_COM_RESISTENCIA_PADRAO. */
  const soComResistencia = (opcoes.germesSoComResistencia && opcoes.germesSoComResistencia.length
    ? opcoes.germesSoComResistencia : GERMES_SO_COM_RESISTENCIA_PADRAO).map(chaveMicro);
  /* Descartes da CCIH: [setor normalizado|germe] → datas de corte. */
  const cortes = {};
  for (const inv of opcoes.investigacoes || []) {
    if (normalizarTexto(inv.Situacao) !== 'descartado') continue;
    const d = String(inv.DataEncerramento || inv.DataFim || '').slice(0, 10);
    if (!/^\d{4}-/.test(d)) continue;
    const k = normalizarTexto(inv.Setor) + '|' + chaveMicro(inv.Microrganismo);
    (cortes[k] = cortes[k] || []).push(d);
  }

  const grupos = {};
  const juntar = (chave, rotulo, criterio, c, mecanismo) => {
    const pront = normalizarProntuario(c.Prontuario);
    const g = (grupos[chave] = grupos[chave] || { rotulo, criterio, micro: porLimites ? rotuloDoGenero(c.Microrganismo) : c.Microrganismo, mecanismo, mdr: !!mecanismo, itens: [] });
    g.itens.push({
      data: c.DataColeta, prontuario: pront, identidade: idDe(pront), cultura: c.ID_Cultura,
      perfil: perfilAntibiograma(sensibilidadePorCultura[c.ID_Cultura])
    });
  };
  for (const c of culturas) {
    if (!c.Microrganismo || !c.DataColeta || c.StatusRevisao === 'descartada') continue;
    if (c.AvaliacaoCCIH === 'Água' || c.AvaliacaoCCIH === 'Leite' || c.AvaliacaoCCIH === 'Controle ambiental/alimentar') continue;
    if (normalizarTexto(c.Material).includes('swab')) continue;
    /* "Acinetobacter" e "Acinetobacter spp" são o MESMO sinal: o sufixo spp/sp sai da
       chave — no banco real as duas grafias dividiram o surto do CTI em grupos menores. */
    const micro = chaveMicro(c.Microrganismo);
    if (porLimites) {
      /* laudo sem gênero ("Enterobactéria resistente a carbapenêmico", "BGN-NF"…) não conta */
      if (!micro) continue;
      /* coagulase-negativo fora por enquanto (19/12/2026); opcoes.incluirCoagulaseNegativo religa,
         só para culturas já classificadas como infecção */
      if (micro === 'staphylococcuscoagulasenegativo' && (!opcoes.incluirCoagulaseNegativo || (esperar && !classificadaComoInfeccao(c)))) continue;
    } else if (esperar && GERME_ESPERA_CLASSIFICACAO.test(micro) && !classificadaComoInfeccao(c)) continue;
    /* Fenótipo resistente forma grupo próprio (e nunca usa linha de base). */
    const mecanismo = mecanismoParaSurto(c, sensibilidadePorCultura[c.ID_Cultura]);
    /* E. coli e outros comuns SEM marcador de resistência não formam suspeita (ruído). */
    if (!mecanismo && soComResistencia.includes(micro)) continue;
    const sufixo = mecanismo ? '|mdr:' + normalizarTexto(mecanismo) : '';
    /* Só setor de INTERNAÇÃO forma surto pelo eixo setor (decisão de 07/12/2026): laboratório,
       ambulatório, exames, emergência comum, berçário e outro estabelecimento não — a auditoria
       achou "surto" no "Laboratório". A observação da emergência entra só com o interruptor
       "Vigiar a observação" (contaComoInternacao). */
    if (c.Setor && !ehSetorPortaDeEntrada(c.Setor) && setorFormaSurto(c.Setor)) {
      juntar('setor|' + normalizarTexto(c.Setor) + '|' + micro + sufixo, c.Setor, 'setor', c, mecanismo);
    }
    /* Eixo procedimento: a ISC de um mesmo time cirúrgico aparece espalhada pelos setores
       (e volta pela emergência) — o que liga os pacientes é a cirurgia, não o leito. */
    const coleta = Date.parse(String(c.DataColeta).slice(0, 10) + 'T00:00:00Z');
    const vistos = new Set();
    for (const cir of cirurgiasPorPaciente[normalizarProntuario(c.Prontuario)] || []) {
      const dia = Date.parse(String(cir.DataCirurgia).slice(0, 10) + 'T00:00:00Z');
      if (!isFinite(dia) || !isFinite(coleta)) continue;
      const dias = (coleta - dia) / 86400000;
      if (dias < 0 || dias > SURTO_CIRURGIA_DIAS) continue;
      const procedimento = String(cir.ProcedimentoNHSN || cir.Procedimento).trim();
      const chave = 'proc|' + normalizarTexto(procedimento) + '|' + micro + sufixo;
      if (vistos.has(chave)) continue;   /* paciente reoperado não duplica a cultura no grupo */
      vistos.add(chave);
      juntar(chave, 'Procedimento: ' + procedimento, 'procedimento', c, mecanismo);
    }
  }

  const pacientesDe = (lista, exigirPerfil) => new Set(maiorGrupoSemelhante(lista, exigirPerfil).map(s => s.identidade)).size;
  const alertas = [];
  for (const grupo of Object.values(grupos)) {
    const todos = grupo.itens.sort((a, b) => a.data.localeCompare(b.data));
    /* Linha de base do grupo: nº de pacientes (antibiograma semelhante) de cada janela de
       14 dias iniciada em cada cultura da história. Calculada uma vez por grupo. */
    let base = [];
    const pelaTabela = porLimites && grupo.criterio === 'setor';
    const novosDoGrupo = pelaTabela ? casosNovos(todos) : null;
    const mesInicio = pelaTabela ? [primeiroMesDoSetor[normalizarTexto(grupo.rotulo)] || '', grupo.mecanismo === 'ESBL' ? LIMITE_ESBL_DESDE : ''].sort().pop() : '';
    const limitesPorMes = {};
    const doGrupo = [];   /* disparos deste grupo, em ordem de data */
    const itensDe = new Map();
    let classeDaJanela = '';
    if (!pelaTabela && historicoDias > 0 && !grupo.mdr) {
      for (let i = 0; i < todos.length; i++) {
        const janela = [];
        for (let j = i; j < todos.length && diasEntre(todos[i].data, todos[j].data) <= janelaDias; j++) janela.push(todos[j]);
        base.push({ data: todos[i].data, pacientes: pacientesDe(janela, true) });
      }
    }
    const limiarEm = data => {
      if (pelaTabela) {
        const k = String(data).slice(0, 7);
        /* Disparo anterior do mesmo grupo a até 2 períodos: é o mesmo surto continuando — os meses
           dele saem da base desta janela. */
        const anterior = doGrupo.length ? doGrupo[doGrupo.length - 1] : null;
        let l;
        if (anterior && anterior.Fim <= data && diasEntre(anterior.Fim, data) <= 2 * janelaDias) {
          const fora = [];
          let ini = anterior.Inicio;
          for (let q = doGrupo.length - 1; q > 0 && diasEntre(doGrupo[q - 1].Fim, doGrupo[q].Inicio) <= 2 * janelaDias; q--) ini = doGrupo[q - 1].Inicio;
          let [a, m] = String(ini).slice(0, 7).split('-').map(Number);
          for (let x = a + '-' + String(m).padStart(2, '0'); x <= k; x = a + '-' + String(m).padStart(2, '0')) { fora.push(x); m++; if (m > 12) { m = 1; a++; } }
          l = limiteEpidemico(novosDoGrupo, { dataRef: data, mesInicioBase: mesInicio, resistente: grupo.mdr, janelaDias, mesesFora: fora });
        } else l = limitesPorMes[k] || (limitesPorMes[k] = limiteEpidemico(novosDoGrupo, { dataRef: data, mesInicioBase: mesInicio, resistente: grupo.mdr, janelaDias }));
        classeDaJanela = l.classe;
        return l.limite;
      }
      if (!base.length) return minimoPacientes;
      const historia = base.filter(b => {
        const d = diasEntre(b.data, data);
        return d !== null && d > janelaDias && d <= historicoDias;
      }).map(b => b.pacientes);
      if (historia.length < SURTO_BASE_MIN_JANELAS) return minimoPacientes;
      return Math.max(minimoPacientes, percentil(historia, SURTO_BASE_PERCENTIL) + 1);
    };
    /* Descarte da CCIH corta a sequência: o que vem depois do encerramento é sinal novo. */
    const datasCorte = (cortes[normalizarTexto(grupo.rotulo) + '|' + chaveMicro(grupo.micro)] || []).sort();
    const segmentos = [];
    let atual = [];
    let corteIdx = 0;
    for (const it of todos) {
      while (corteIdx < datasCorte.length && it.data > datasCorte[corteIdx]) {
        if (atual.length) segmentos.push(atual);
        atual = []; corteIdx++;
      }
      atual.push(it);
    }
    if (atual.length) segmentos.push(atual);

    for (const itens of segmentos) {
      let i = 0;
      while (i < itens.length) {
        const janela = [];
        let j = i;
        for (; j < itens.length && diasEntre(itens[i].data, itens[j].data) <= janelaDias; j++) janela.push(itens[j]);
        /* Dentro da janela só conta o subgrupo de antibiograma semelhante: 3 pacientes com
           perfis discordantes são flora de hospital grande, não suspeita de clone. */
        let semelhantes = maiorGrupoSemelhante(janela, !grupo.mdr);
        const limiar = limiarEm(itens[i].data);
        if (new Set(semelhantes.map(s => s.identidade)).size >= limiar) {
          /* Continuidade: enquanto o caso seguinte chega em até janelaDias do anterior, é o
             MESMO surto — a suspeita se estende em vez de virar outra. */
          let fim = j;
          if (encadear) {
            while (fim < itens.length && diasEntre(itens[fim - 1].data, itens[fim].data) <= janelaDias) fim++;
            if (fim > j) semelhantes = maiorGrupoSemelhante(itens.slice(i, fim), !grupo.mdr);
          }
          const pacientes = new Set(semelhantes.map(s => s.identidade));
          const alerta = {
            Setor: grupo.rotulo, Criterio: grupo.criterio, Microrganismo: grupo.micro, Mecanismo: grupo.mecanismo || '',
            Pacientes: pacientes.size, Limiar: limiar, ...(pelaTabela ? { Classe: classeDaJanela } : {}), ...(porLimites ? { PorGenero: true } : {}), Prontuarios: [...new Set(semelhantes.map(s => s.prontuario))],
            Culturas: semelhantes.map(s => ({ ID_Cultura: s.cultura, Prontuario: s.prontuario, DataColeta: s.data })),
            Inicio: semelhantes[0].data, Fim: semelhantes[semelhantes.length - 1].data
          };
          itensDe.set(alerta, semelhantes);
          doGrupo.push(alerta);
          i = fim;   /* surto emitido: a próxima janela começa depois dele */
        } else {
          i++;
        }
      }
    }
    /* Disparos próximos são UM surto (CCIH, 19/12/2026): se a mesma bactéria já disparou no período
       anterior ou dois antes (até 2 × janela entre o fim de um e o início do outro), a suspeita é
       uma só, com os casos desde o início — mesmo que a primeira parte tenha sido descartada. A
       maior parte dos surtos que importam dura mais de um mês. Só na detecção por limites. */
    if (porLimites) {
      const juntos = [];
      for (const a of doGrupo) {
        const u = juntos[juntos.length - 1];
        if (u && diasEntre(u.Fim, a.Inicio) <= 2 * janelaDias) {
          const vistos = new Set(itensDe.get(u).map(x => x.cultura));
          let itens = itensDe.get(u).concat(itensDe.get(a).filter(x => !vistos.has(x.cultura)));
          /* em grupo resistente, os casos soltos entre os dois disparos também são do surto */
          if (grupo.mdr) {
            const tem = new Set(itens.map(x => x.cultura));
            itens = itens.concat(todos.filter(x => x.data > u.Fim && x.data < a.Inicio && !tem.has(x.cultura)));
          }
          itens.sort((x, y) => x.data.localeCompare(y.data));
          itensDe.set(u, itens);
          u.Disparos.push({ Inicio: a.Inicio, Fim: a.Fim, Pacientes: a.Pacientes });
          u.Pacientes = new Set(itens.map(x => x.identidade)).size;
          u.Prontuarios = [...new Set(itens.map(x => x.prontuario))];
          u.Culturas = itens.map(x => ({ ID_Cultura: x.cultura, Prontuario: x.prontuario, DataColeta: x.data }));
          u.Fim = itens[itens.length - 1].data;
        } else {
          a.Disparos = [{ Inicio: a.Inicio, Fim: a.Fim, Pacientes: a.Pacientes }];
          juntos.push(a);
        }
      }
      alertas.push(...juntos);
    } else alertas.push(...doGrupo);
  }
  /* O mesmo grupo de pacientes alertando pelo setor E pelo procedimento é UM sinal: fica
     o alerta do setor — o cruzamento da investigação mostra o procedimento em comum. */
  const porSetor = alertas.filter(a => a.Criterio === 'setor');
  return alertas
    .filter(a => !opcoes.desde || String(a.Fim).slice(0, 10) >= opcoes.desde)
    .filter(a => a.Criterio !== 'procedimento'
      || !porSetor.some(s => chaveMicro(s.Microrganismo) === chaveMicro(a.Microrganismo) && s.Mecanismo === a.Mecanismo
        && a.Prontuarios.every(p => s.Prontuarios.includes(p))))
    .sort((a, b) => b.Pacientes - a.Pacientes);
}

/* Quem está internado AGORA (internadosAgora: passagem aberta da foto/2536; sem foto, internação
   sem alta), indexado por prontuário, atendimento e — se vier identidadeDe — pela identidade da
   pessoa. Auditoria de 07/12/2026: os alertas não diziam se o paciente ainda estava no hospital
   (4 de 4 pendências de isolamento eram de quem já tinha saído). Decisão do usuário: o alerta de
   multirresistente NÃO some para quem saiu (a internação não é 100% certa) — ganha o selo e quem
   está internado vem primeiro. */
function mapaInternadosAgora(bancos, identidadeDe) {
  const mapa = new Map();
  const lista = typeof internadosAgora === 'function' ? internadosAgora(bancos) : [];
  for (const i of lista) {
    const info = { setor: String(i.SetorAtual || '').trim(), leito: String(i.Leito || '').trim(),
      atendimento: normalizarProntuario(i.Atendimento), desde: String(i.DataInternacao || '').slice(0, 10) };
    const pr = normalizarProntuario(i.Prontuario);
    for (const k of [pr, info.atendimento, pr && identidadeDe ? 'id:' + identidadeDe(pr) : '']) if (k && !mapa.has(k)) mapa.set(k, info);
  }
  return mapa;
}
function internadoAgoraDe(mapa, prontuario, atendimento, identidadeDe) {
  if (!mapa) return null;
  const pr = normalizarProntuario(prontuario);
  return mapa.get(pr) || mapa.get(normalizarProntuario(atendimento))
    || (pr && identidadeDe ? mapa.get('id:' + identidadeDe(pr)) : null) || null;
}
/* Marca cada item (Internado, SetorAgora, LeitoAgora) e põe os internados primeiro, mantendo a
   ordem original dentro de cada grupo. Nada é filtrado. */
function marcarInternados(itens, mapa, identidadeDe) {
  const marcados = (itens || []).map((m, i) => {
    const info = internadoAgoraDe(mapa, m.Prontuario, m.Atendimento, identidadeDe);
    return { ...m, Internado: !!info, SetorAgora: info ? info.setor : '', LeitoAgora: info ? info.leito : '', _ordem: i };
  });
  marcados.sort((a, b) => (b.Internado - a.Internado) || a._ordem - b._ordem);
  return marcados.map(({ _ordem, ...m }) => m);
}
function seloInternado(m) {
  if (!m || m.Internado === undefined) return '';
  return m.Internado ? `🛏 internado — ${m.SetorAgora || 'setor ?'}${m.LeitoAgora ? ', leito ' + m.LeitoAgora : ''}` : 'saiu';
}

/* Laudo preliminar ("BGN não identificado", "Bacilo Gram negativo"…) que já tem o germe FINAL do
   mesmo paciente e da mesma coleta na lista é o mesmo achado contado duas vezes (auditoria de
   07/12/2026): a preliminar sai. Preliminar sem final continua (o resultado ainda não saiu). */
const MDR_PRELIMINAR = /^bgn|bacilogram|gramnegativ|naoidentificad|emidentificacao/;
function juntarPreliminaresMDR(mdr) {
  const lista = mdr || [];
  const ehPreliminar = m => MDR_PRELIMINAR.test(normalizarTexto(m.Microrganismo));
  const finais = new Set(lista.filter(m => !ehPreliminar(m))
    .map(m => normalizarProntuario(m.Prontuario) + '|' + String(m.DataColeta || '').slice(0, 10)));
  const semPreliminar = lista.filter(m => !ehPreliminar(m) || !finais.has(normalizarProntuario(m.Prontuario) + '|' + String(m.DataColeta || '').slice(0, 10)));
  /* Duas amostras do mesmo germe, mesmo paciente e mesma coleta (duas hemoculturas) = uma linha,
     com Quantidade. */
  const vistos = new Map();
  const saida = [];
  for (const m of semPreliminar) {
    const k = [normalizarProntuario(m.Prontuario), String(m.DataColeta || '').slice(0, 10), normalizarTexto(m.Microrganismo), normalizarTexto(m.Mecanismo)].join('|');
    if (vistos.has(k)) { vistos.get(k).Quantidade++; continue; }
    const linha = { ...m, Quantidade: 1 };
    vistos.set(k, linha);
    saida.push(linha);
  }
  return saida;
}

/* Pendências de isolamento: multirresistente recente sem precaução ativa e sem decisão registrada. */
function pendenciasIsolamento(culturas, sensibilidade, precaucoes, decisoes, hoje, janelaDias, mecanismosMonitorados) {
  const mdr = detectarMultirresistentes(culturas, sensibilidade, hoje, janelaDias || 30, mecanismosMonitorados);
  const isolados = new Set((precaucoes || [])
    .filter(p => !String(p.DataFim || '').trim())
    .map(p => normalizarProntuario(p.Prontuario)));
  const decididas = new Set((decisoes || []).map(d => d.ID_Cultura));
  return mdr
    .filter(m => !isolados.has(normalizarProntuario(m.Prontuario)) && !decididas.has(m.ID_Cultura))
    .map(m => ({
      ...m,
      Sugestao: normalizarTexto(m.Microrganismo).includes('tubercul') ? 'Aerossol' : 'Contato'
    }));
}

/* Pendências do MESMO paciente (por identidade — o mesmo doente chega com prontuário e
   número de atendimento) com o MESMO germe viram uma só: várias amostras repetidas não são
   vários isolamentos a decidir. A linha resultante é a cultura mais recente, com IDs de
   todas (a decisão registrada vale para o grupo) e Quantidade. Sem identidadeDe, cai no
   prontuário. */
function agruparPendenciasIsolamento(pendencias, identidadeDe) {
  const idDe = identidadeDe || (p => p);
  const grupos = new Map();
  for (const m of (pendencias || [])) {
    const chave = idDe(normalizarProntuario(m.Prontuario)) + '|' + normalizarTexto(m.Microrganismo);
    if (!grupos.has(chave)) grupos.set(chave, { ...m, IDs: [], Quantidade: 0 });
    const g = grupos.get(chave);
    g.IDs.push(m.ID_Cultura);
    g.Quantidade++;
    /* pendenciasIsolamento já vem ordenada da mais recente para a mais antiga. */
  }
  return [...grupos.values()];
}

/* Isolamentos de um dia que precisam ser digitados no sistema do hospital. Só os
   registrados NO APP (ID PRC-, nascidos na revisão de culturas): os importados da lista
   do hospital (PRE-) vieram DE lá — já estão notificados por definição. */
function isolamentosParaNotificar(precaucoes, dia) {
  return (precaucoes || []).filter(p => String(p.ID_Precaucao || '').startsWith('PRC-')
    && String(p.DataInicio).slice(0, 10) === dia);
}

/* ---- Rotina da equipe ----
   Consome o cadastro de Equipe e funções (Configurações): cada função da CCIH tem uma
   FILA que se enche sozinha (culturas a revisar, suspeitas a validar, cirurgias a contatar…)
   e uma PERIODICIDADE — o "a cada N dias" com que quem a exerce deve zerá-la. Aqui a
   periodicidade vira o prazo: a fila está "atrasada" quando o item mais antigo já passou dele.

   Duas escolhas da CCIH do HNSC moldam a conta (decididas em 21/09/2026):
   - o relógio é a DATA DA ÚLTIMA CARGA, não o calendário: as filas envelhecem até o dia dos
     dados mais recentes; entre cargas o painel "congela" nesse dia. (Era carga semanal em
     21/09/2026; desde 10/11/2026 a carga é diária, dias úteis — ver CATALOGO_CARGAS.)
   - conta-se em DIAS ÚTEIS: fim de semana é sobreaviso, não envelhece fila.

   Duas naturezas de medidor:
   - fila: backlog de itens pendentes; o atraso é a idade (em dias úteis) do mais antigo;
   - cadência: atividade que se repete (visita, auditoria, avaliação semanal de ATB); o
     atraso é o tempo (em dias úteis) desde a última, até a data de referência. */

function diasCorridos(dataISO, hoje) {
  const a = Date.parse(String(dataISO).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(hoje).slice(0, 10) + 'T00:00:00Z');
  if (!isFinite(a) || !isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

/* Dias ÚTEIS (seg–sex) de `inicio` (exclusive) até `fim` (inclusive). Fim de semana é
   sobreaviso: não conta. Cálculo O(1) — não varre datas antigas item a item. */
function diasUteis(inicioISO, fimISO) {
  const a = Date.parse(String(inicioISO).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(fimISO).slice(0, 10) + 'T00:00:00Z');
  if (!isFinite(a) || !isFinite(b) || b <= a) return 0;
  const totalDias = Math.round((b - a) / 86400000);
  const semanas = Math.floor(totalDias / 7);
  let count = semanas * 5;
  const resto = totalDias - semanas * 7;
  const dowInicio = new Date(a).getUTCDay();   /* 0=dom … 6=sáb */
  for (let i = 1; i <= resto; i++) {
    const d = (dowInicio + i) % 7;
    if (d !== 0 && d !== 6) count++;
  }
  return count;
}

/* Data da última carga semanal: o carimbo de importação (CriadoEm) mais recente dos dados.
   É o relógio dos indicadores de processo — o painel congela nela entre cargas. */
function dataDaUltimaCarga(carimbos) {
  let max = '';
  for (const c of carimbos || []) {
    const d = String(c || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > max) max = d;
  }
  return max || null;
}

function rotinaDaEquipe(profissionais, bancos, referencia, opcoes) {
  opcoes = opcoes || {};
  bancos = bancos || {};

  /* Idade da fila: quantos itens pendentes e há quantos dias úteis está o mais antigo. */
  const idadeDaFila = (itens, dataDe, naveg) => {
    let atraso = 0;
    for (const it of itens) {
      const d = diasUteis(dataDe(it), referencia);
      if (d > atraso) atraso = d;
    }
    return { tipo: 'fila', pendentes: itens.length, atrasoDias: atraso, naveg };
  };
  /* Cadência: há quantos dias úteis foi a última vez. Sem nenhum registro = sem dados. */
  const cadencia = (itens, dataDe, naveg) => {
    let ultima = '';
    for (const it of itens) {
      const dt = String(dataDe(it) || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dt) && dt > ultima) ultima = dt;
    }
    if (!ultima) return { tipo: 'cadencia', semDados: true, naveg };
    return { tipo: 'cadencia', ultima, atrasoDias: diasUteis(ultima, referencia), naveg };
  };

  const medidores = {
    gestor: () => ({ tipo: 'informativo', naveg: null }),
    /* Entrada dos relatórios do Tasy: é a própria carga semanal. Exceção ao relógio
       congelado — mede em dias úteis da última carga até HOJE (opcoes.hoje), porque a
       pergunta é "está na hora de alimentar de novo?". */
    importacao_tasy: () => {
      const ultima = /^\d{4}-\d{2}-\d{2}$/.test(String(referencia)) ? String(referencia).slice(0, 10) : '';
      if (!ultima) return { tipo: 'cadencia', semDados: true, naveg: 'importar' };
      return { tipo: 'cadencia', ultima, atrasoDias: diasUteis(ultima, opcoes.hoje || ultima), naveg: 'importar' };
    },
    deteccao_iras: () => idadeDaFila(
      (bancos.culturas || []).filter(c => normalizarTexto(c.StatusRevisao) === 'pendente' && c.Microrganismo),
      c => c.DataColeta, 'culturas'),
    validacao_iras: () => idadeDaFila(
      (bancos.casosIras || []).filter(k => normalizarTexto(k.StatusInvestigacao) === 'eminvestigacao'),
      k => k.DataInfeccao || k.CriadoEm, 'iras'),
    isolamentos: () => idadeDaFila(
      pendenciasIsolamento(bancos.culturas || [], bancos.sensibilidade || [], bancos.precaucoes || [],
        bancos.decisoes || [], referencia, null, opcoes.mdrMonitorados),
      m => m.DataColeta, 'isolamentos'),
    investigacao_surtos: () => {
      const suspeitas = detectarSurtos(bancos.culturas || [],
        { sensibilidade: bancos.sensibilidade, cirurgias: bancos.cirurgias, germesSoComResistencia: opcoes.germesSoComResistencia, desde: surtosDesdeConfigurado() });
      const ativas = suspeitas.filter(s => {
        const inv = (bancos.investigacoesSurto || []).find(i => mesmaSuspeita(s, i));
        return !inv || normalizarTexto(inv.Situacao) !== 'descartado';
      });
      return idadeDaFila(ativas, s => s.Fim, 'surtos');
    },
    /* Pós-alta: a fila é a cirurgia dentro da janela de contato (JANELA_VIGILANCIA, 30–150
       dias corridos) ainda pendente; o atraso conta em dias úteis a partir da ABERTURA
       da janela (data da cirurgia + 30 dias), não da cirurgia. */
    vigilancia_pos_alta: () => {
      const janela = typeof JANELA_VIGILANCIA !== 'undefined' ? JANELA_VIGILANCIA : { inicioDias: 30, fimDias: 150 };
      const naJanela = (bancos.cirurgias || []).filter(c => {
        if (normalizarTexto(c.StatusVigilancia) !== 'pendente') return false;
        const d = diasCorridos(c.DataCirurgia, referencia);
        return d !== null && d >= janela.inicioDias && d <= janela.fimDias;
      });
      let atraso = 0;
      for (const c of naJanela) {
        const inicio = Date.parse(String(c.DataCirurgia).slice(0, 10) + 'T00:00:00Z');
        const abertura = new Date(inicio + 30 * 86400000).toISOString().slice(0, 10);
        const d = diasUteis(abertura, referencia);
        if (d > atraso) atraso = d;
      }
      return { tipo: 'fila', pendentes: naJanela.length, atrasoDias: atraso, naveg: 'vigilancia' };
    },
    visita_uti: () => cadencia(bancos.visitasUti || [], v => v.Data, 'uti'),
    higiene_maos: () => cadencia(bancos.observacoesHigiene || [], o => o.Data, 'higiene'),
    /* Perfis de cadastro sem medidor automático ainda — a fila entra ao chegarmos na tela:
       validação de isolamentos = só os casos DUVIDOSOS encaminhados ao infectologista;
       procedimentos invasivos = dispositivos a revisar (infectologista + enfermeiro). */
    isolamento_validacao: () => ({ tipo: 'sem_medidor', naveg: 'isolamentos' }),
    controle_procedimentos_invasivos: () => ({ tipo: 'sem_medidor', naveg: 'uti' }),
    /* Controle de antibióticos: a lista sobe uma vez por semana e é avaliada na carga.
       O medidor é a cadência da última avaliação registrada — em dia enquanto a avaliação
       acompanha a carga semanal. */
    controle_antibioticos: () => cadencia(bancos.avaliacoesAtb || [], a => a.DataDados || a.CriadoEm, 'antibioticos')
  };

  const porFuncao = new Map();
  for (const p of profissionais || []) {
    const funcao = String(p.Funcao || '').trim();
    if (!funcao) continue;
    if (!porFuncao.has(funcao)) porFuncao.set(funcao, { responsaveis: new Set(), dias: [] });
    const g = porFuncao.get(funcao);
    const nome = String(p.Nome || '').trim();
    if (nome) g.responsaveis.add(nome);
    const n = parseInt(p.CadaDias, 10);
    if (Number.isFinite(n) && n > 0) g.dias.push(n);
  }

  const linhas = [];
  for (const [funcao, g] of porFuncao) {
    /* Duas pessoas na mesma função podem ter prazos diferentes; vale o mais curto — é o
       prazo em que a fila DEVE estar zerada para todo mundo estar em dia. */
    const cadaDias = g.dias.length ? Math.min(...g.dias) : null;
    const medida = medidores[funcao] ? medidores[funcao]() : { tipo: 'sem_medidor', naveg: null };
    let status;
    if (medida.tipo === 'informativo') status = 'informativo';
    else if (medida.tipo === 'sem_medidor') status = 'sem medidor';
    else if (cadaDias == null) status = 'sem periodicidade';
    else if (medida.semDados) status = 'sem dados';
    else if (medida.tipo === 'fila') status = (medida.pendentes > 0 && medida.atrasoDias > cadaDias) ? 'atrasado' : 'em dia';
    else status = medida.atrasoDias > cadaDias ? 'atrasado' : 'em dia';
    linhas.push({ funcao, responsaveis: [...g.responsaveis], cadaDias, status, ...medida });
  }

  /* Atrasado primeiro: o painel é para agir. */
  const ordem = { atrasado: 0, 'sem dados': 1, 'em dia': 2, 'sem periodicidade': 3, 'sem medidor': 4, informativo: 5 };
  return linhas.sort((a, b) => (ordem[a.status] - ordem[b.status]) || a.funcao.localeCompare(b.funcao));
}

/* ---- Catálogo das cargas de relatório (POP de carregamento, 10/11/2026) ----
   A ordem é a do procedimento: o censo (50023) cria a identidade atendimento ↔ prontuário e
   tudo que vem por atendimento depende dele. `tipos` = tipos de importação que alimentam o
   item; `campo` desempata tipos compartilhados (2550 × 1714 são ambos "cirurgias"). */
const CATALOGO_CARGAS = [
  /* 16/12/2026: o censo passou a ser o 2655 (o 50023 com código da pessoa, atendimento e prontuário);
     o id fica, para o histórico de cargas não se perder. */
  { id: 'censo_50023', ordem: 1, frequencia: 'diaria', tasy: '2655', rotulo: 'Internações — censo', tipos: ['internacoes'] },
  { id: 'movimentacao_2536', ordem: 2, frequencia: 'diaria', tasy: '2536', rotulo: 'Movimentação de pacientes (passagens)', tipos: ['passagem_setor'] },
  { id: 'internados_2396', ordem: 3, frequencia: 'diaria', tasy: '2396', rotulo: 'Internados hoje, com leito (foto)', tipos: [] },
  { id: 'culturas_lab', ordem: 4, frequencia: 'diaria', tasy: '', rotulo: 'Culturas do laboratório', tipos: ['culturas'] },
  { id: 'evolucoes_2394', ordem: 5, frequencia: 'diaria', tasy: '2394', rotulo: 'Evoluções', tipos: [] },
  { id: 'vitais_2411', ordem: 6, frequencia: 'diaria', tasy: '2411', rotulo: 'Sinais vitais', tipos: [] },
  { id: 'isolamentos_1042', ordem: 7, frequencia: 'diaria', tasy: '1042', rotulo: 'Pacientes em isolamento', tipos: ['isolamentos'] },
  { id: 'bundles_1116_2166', ordem: 8, frequencia: 'diaria', tasy: '1116 / 2166', rotulo: 'Bundles CVC/SVD e PAV (dispositivos)', tipos: ['dispositivos'] },
  { id: 'analise_atb_2362', ordem: 9, frequencia: 'diaria', tasy: '2362', rotulo: 'Análise de antibióticos', tipos: ['analise_atb'] },
  { id: 'prescricoes_2365', ordem: 10, frequencia: 'diaria', tasy: '2365', rotulo: 'Prescrições diárias de antimicrobianos', tipos: ['antibioticos'] },
  { id: 'cirurgias_2550', ordem: 1, frequencia: 'semanal', tasy: '2550', rotulo: 'Cirurgias realizadas + telefones', tipos: ['cirurgias'] },
  { id: 'profilaxia_1714', ordem: 2, frequencia: 'semanal', tasy: '1714', rotulo: 'Profilaxia cirúrgica', tipos: ['cirurgias'], campo: 'ProfilaxiaAntibiotico' },
  { id: 'obitos_836', ordem: 3, frequencia: 'semanal', tasy: '836', rotulo: 'Óbitos', tipos: ['obitos'] },
  { id: 'registro_ih_1186', ordem: 4, frequencia: 'semanal', tasy: '1186', rotulo: 'IRAS registradas no Tasy pela CCIH (conciliação)', tipos: [] },
  /* 391 (IMAS, pacientes de alta, por período): a ALTA real e a data de nascimento. Importado como
     "Internações (censo)" — é a coluna de nascimento mapeada que o separa do 50023 (07/12/2026). */
  { id: 'altas_391', ordem: 5, frequencia: 'semanal', tasy: '391', rotulo: 'Pacientes de alta (IMAS) — altas e nascimento', tipos: ['internacoes', 'altas'], campo: 'DataNascimento' },
  { id: 'niss_3066', ordem: 1, frequencia: 'mensal', tasy: '3066', rotulo: 'Invasividade NISS (CTI e UTI neonatal)', tipos: ['censo_setor'] },
  { id: 'consumo_2381', ordem: 2, frequencia: 'mensal', tasy: '2381', rotulo: 'Consumo de antimicrobianos da farmácia (DDD)', tipos: [] },
  { id: 'sinan_nindinet', ordem: 3, frequencia: 'mensal', tasy: '', rotulo: 'SINAN — export NINDINET (notificações)', tipos: [] },
  /* Sem cadência fixa — registrados para o histórico, fora da lista de conferência. */
  { id: 'iras_2485', frequencia: null, tasy: '2485', rotulo: 'IRAS do IMAS (2485 — traz a topografia; completa as suspeitas do 1186)', tipos: ['iras_tasy'] },
  { id: 'higiene_maos', frequencia: null, rotulo: 'Higiene das mãos', tipos: ['higiene_maos'] },
  { id: 'antimicrobianos', frequencia: null, rotulo: 'Catálogo da farmácia', tipos: ['antimicrobianos'] },
  { id: 'sepse', frequencia: null, rotulo: 'Protocolo de sepse', tipos: ['sepse'] },
  { id: 'iras_outro', frequencia: null, rotulo: 'IRAS de outro sistema', tipos: ['iras'] },
  { id: 'prancheta_dispositivos', frequencia: null, rotulo: 'Prancheta de dispositivos (UTI)', tipos: [] },
  { id: 'miniapp', frequencia: null, rotulo: 'Arquivo de miniapp', tipos: [] }
];

/* Id do catálogo para uma importação pelo tipo e pelos campos mapeados (2550 × 1714). */
function relatorioDaCarga(tipo, camposMapeados) {
  const campos = new Set((camposMapeados || []).filter(Boolean));
  const candidatos = CATALOGO_CARGAS.filter(c => c.tipos.includes(tipo));
  if (!candidatos.length) return null;
  const comCampo = candidatos.find(c => c.campo && campos.has(c.campo));
  if (comCampo) return comCampo.id;
  return (candidatos.find(c => !c.campo) || candidatos[0]).id;
}

/* Situação de cada item do catálogo com cadência, dada a lista de cargas registradas:
   diária → feita (há carga no último dia útil até hoje), falta (a do dia ainda não entrou),
   atrasada (2+ dias úteis sem carga) ou nunca; semanal → feita até 7 dias corridos;
   mensal → feita quando há carga no mês de hoje. */
function situacaoDasCargas(cargas, hoje) {
  const ultimaPor = new Map();
  for (const c of cargas || []) {
    const d = String(c.Data || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    if (!ultimaPor.has(c.Relatorio) || d > ultimaPor.get(c.Relatorio)) ultimaPor.set(c.Relatorio, d);
  }
  const ref = String(hoje).slice(0, 10);
  return CATALOGO_CARGAS.filter(c => c.frequencia).map(c => {
    const ultima = ultimaPor.get(c.id) || null;
    let status = 'nunca', atrasoDias = null;
    if (ultima) {
      if (c.frequencia === 'diaria') {
        atrasoDias = diasUteis(ultima, ref);
        status = atrasoDias === 0 ? 'feita' : atrasoDias === 1 ? 'falta' : 'atrasada';
      } else if (c.frequencia === 'semanal') {
        atrasoDias = diasCorridos(ultima, ref);
        status = atrasoDias <= 7 ? 'feita' : 'atrasada';
      } else {
        atrasoDias = diasCorridos(ultima, ref);
        status = ultima.slice(0, 7) === ref.slice(0, 7) ? 'feita' : 'falta';
      }
    }
    return { id: c.id, ordem: c.ordem, frequencia: c.frequencia, tasy: c.tasy, rotulo: c.rotulo, ultima, status, atrasoDias };
  }).sort((a, b) => a.frequencia.localeCompare(b.frequencia) || a.ordem - b.ordem);
}

/* Ordem em que os relatórios de uma pasta devem entrar (18/12/2026): a do procedimento. O censo
   (2655) primeiro, porque cria a identidade atendimento ↔ paciente; as diárias na ordem do
   catálogo; as semanais depois; tipo fora do catálogo (altas, IRAS do Tasy…) em seguida; o que
   não tem tipo (pacote de miniapp, arquivo sem perfil) por último. Empate: nome do arquivo —
   os nomes costumam trazer a data, então o mais antigo entra antes. */
function ordemDaCarga(tipo) {
  if (!tipo) return 900;
  const c = CATALOGO_CARGAS.filter(x => x.tipos.includes(tipo)).sort((a, b) => (a.frequencia === 'diaria' ? 0 : 100) + a.ordem - ((b.frequencia === 'diaria' ? 0 : 100) + b.ordem))[0];
  if (!c) return 500;
  return (c.frequencia === 'diaria' ? 0 : 100) + c.ordem;
}
function ordenarParaImportar(itens) {
  return itens.map((x, i) => ({ x, i })).sort((a, b) =>
    (ordemDaCarga(a.x.tipo) - ordemDaCarga(b.x.tipo)) || String(a.x.nome || '').localeCompare(String(b.x.nome || ''), 'pt-BR', { numeric: true }) || a.i - b.i).map(o => o.x);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ordemDaCarga, ordenarParaImportar, juntarPreliminaresMDR, mapaInternadosAgora, internadoAgoraDe, marcarInternados, seloInternado, detectarSurtos, inferirESBL, mecanismoParaSurto, generoDoGerme, rotuloDoGenero, mesmoGerme, limitePoisson, casosNovos, limiteEpidemico, notaDoLimite, ehSurtoAntigo, CATALOGO_CARGAS, relatorioDaCarga, situacaoDasCargas, situacaoDaSuspeita, fenotipoResistencia, GERMES_SO_COM_RESISTENCIA_PADRAO, SURTO_ANTIGO_DIAS, SURTO_HISTORICO_DIAS, SURTO_VIGILANCIA_DESDE, surtosDesdeConfigurado, detectarMultirresistentes, inferirMecanismo, pendenciasIsolamento, agruparPendenciasIsolamento,
    mesmaSuspeita, correlacionarSurto, curvaSemanalDoSurto, resumoParaVisitaUTI, prepararVisitaUTI, leitoDaUTI, ehSetorDeUTI, iniciaisDe, isolamentosParaNotificar,
    ehSetorPortaDeEntrada, perfilAntibiograma, antibiogramasSemelhantes,
    rotinaDaEquipe, diasCorridos, diasUteis, dataDaUltimaCarga,
    GENEROS_GRAM_NEGATIVOS };
}

/* ---- Resumo para a visita técnica da UTI ----
   Texto curto que vai pelo WhatsApp para o celular de quem fará a visita: o que aconteceu
   no setor no último mês e o que está ativo agora, para a conversa com a equipe da UTI já
   chegar com os pontos críticos na mão. Pacientes aparecem como iniciais + leito — o texto
   viaja num aplicativo de mensagens, não carrega nome inteiro nem prontuário. */

/* UTI/CTI e, desde 07/12/2026, a Sala Vermelha da Emergência (paciente crítico esperando CTI, com
   tubo e cateter): entra na visita leito a leito, no checklist de dispositivos, na prioridade das
   pendências e na retenção longa de evoluções. Os indicadores "UTI adulto (CTI)" da Reunião e dos
   benchmarks têm regra própria (relatorios.js) e NÃO a incluem. */
function ehSetorDeUTI(setor) {
  const s = String(setor || '');
  /* a "UTI" do outro estabelecimento do mesmo Tasy não é nossa (07/12/2026) */
  if (typeof categoriaDoSetor === 'function' && categoriaDoSetor(s) === 'outro-estabelecimento') return false;
  return /\b(uti|cti)\b/i.test(s) || /sala vermelha/i.test(s);
}

function iniciaisDe(nome) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '';
  return partes.map(p => p[0].toUpperCase() + '.').join('');
}

function resumoParaVisitaUTI(bancos, setor, hoje, mecanismosMonitorados) {
  const corte = new Date(Date.parse(hoje + 'T00:00:00Z') - 30 * 86400000).toISOString().slice(0, 10);
  const doSetor = s => setor ? String(s || '').trim() === setor : ehSetorDeUTI(s);
  /* O miniapp de higiene usa rótulos próprios de setor ("Uti") que não batem com os nomes
     vindos do laboratório; além da igualdade exata, casa pela família — ambos UTI/CTI e
     mesma clientela (adulto × neonatal/pediátrica). */
  const ehNeoPed = s => /neonat|pedi[aá]tr|\bneo\b/i.test(String(s || ''));
  const doSetorFamilia = s => doSetor(s)
    || (Boolean(setor) && ehSetorDeUTI(s) && ehSetorDeUTI(setor) && ehNeoPed(s) === ehNeoPed(setor));
  const nomes = new Map(((bancos.pacientes || {}).pacientes || [])
    .map(p => [normalizarProntuario(p.Prontuario), p.Nome]));
  const rotuloPaciente = (prontuario, leito) => {
    const iniciais = iniciaisDe(nomes.get(normalizarProntuario(prontuario)));
    const posicao = leito ? `leito ${leito}` : '';
    return [iniciais, posicao].filter(Boolean).join(' ') || `reg. ${prontuario}`;
  };

  const blocos = [];

  /* MDR do mês: mecanismo declarado ou inferido do antibiograma. A lista de "MDR
     monitorados" da config vale para os ALERTAS de precaução do painel; no resumo da
     visita entram TODOS os mecanismos — um MRSA fora da lista sumia daqui (visto no
     banco real em 16/09/2026). */
  const culturas = ((bancos.culturas || {}).culturas || []).filter(c => doSetor(c.Setor));
  const mdr = detectarMultirresistentes(
    culturas.filter(c => String(c.DataColeta) >= corte),
    (bancos.culturas || {}).sensibilidade || [], hoje, 30, null);
  if (mdr.length) {
    blocos.push({ titulo: `🦠 Multirresistentes (${mdr.length} no mês)`, linhas: mdr.slice(0, 8).map(a =>
      `${a.Microrganismo} (${a.Mecanismo}) — ${rotuloPaciente(a.Prontuario)} — coleta ${String(a.DataColeta).slice(0, 10)}`) });
  }

  /* Isolamentos valendo agora: ativo = SEM data de fim (e não marcado encerrado). O
     Status vem vazio em metade das precauções importadas — exigir Status === 'ativo'
     escondia 32 de 38 ativas no banco real (visto em 16/09/2026). */
  const isolados = ((bancos.isolamentos || {}).precaucoes || [])
    .filter(p => doSetor(p.Setor) && !String(p.DataFim || '').trim()
      && normalizarTexto(p.Status) !== 'encerrado');
  if (isolados.length) {
    blocos.push({ titulo: `🚧 Em isolamento agora (${isolados.length})`, linhas: isolados.map(p =>
      `${p.TipoPrecaucao} — ${String(p.Motivo || '').slice(0, 48)} — ${rotuloPaciente(p.Prontuario, p.Leito)}`) });
  }

  /* IRAS do mês: só confirmadas/digitadas contam (auditoria de 07/12/2026 — o CTI mostrava 19
     "IRAS no mês" quando eram 4, somando suspeitas e descartadas). Suspeitas em linha à parte;
     descartadas e indeterminadas fora. */
  const doMes = ((bancos.iras || {}).casos || [])
    .filter(k => doSetor(k.Setor) && String(k.DataInfeccao) >= corte);
  const stIras = k => normalizarTexto(k.StatusInvestigacao);
  const iras = doMes.filter(k => stIras(k) === 'confirmado' || stIras(k) === 'digitado');
  const suspeitasMes = doMes.filter(k => stIras(k) === 'eminvestigacao');
  if (iras.length || suspeitasMes.length) {
    const porTopografia = {};
    iras.forEach(k => { const t = k.Topografia || '(sem topografia)'; porTopografia[t] = (porTopografia[t] || 0) + 1; });
    blocos.push({ titulo: `🩺 IRAS no mês (${iras.length})`, linhas: Object.entries(porTopografia)
      .sort((a, b) => b[1] - a[1]).map(([t, qtd]) => `${qtd}× ${t}`)
      .concat(suspeitasMes.length ? [`+ ${suspeitasMes.length} suspeita(s) aguardando confirmação`] : []) });
  }

  /* Sepse do mês: volume e o indicador que a equipe consegue mudar na hora. */
  const sepse = ((bancos.sepse || {}).casos || [])
    .filter(s => doSetor(s.Setor) && String(s.DataProtocolo) >= corte);
  if (sepse.length) {
    const atb1h = sepse.filter(s => s.AntibioticoAte1h === 'S').length;
    blocos.push({ titulo: `🩸 Protocolos de sepse no mês (${sepse.length})`,
      linhas: [`antibiótico em até 1h: ${atb1h} de ${sepse.length}`] });
  }

  /* Higiene das mãos do mês: adesão e o momento mais fraco. */
  const higiene = ((bancos.higiene_maos || {}).observacoes || [])
    .filter(o => doSetorFamilia(o.Setor) && String(o.Data) >= corte);
  if (higiene.length) {
    const sim = higiene.filter(o => o.Acao === 'Higienizou').length;
    const porMomento = new Map();
    higiene.forEach(o => {
      const m = o.Momento || '(sem momento)';
      if (!porMomento.has(m)) porMomento.set(m, { sim: 0, total: 0 });
      porMomento.get(m).total++;
      if (o.Acao === 'Higienizou') porMomento.get(m).sim++;
    });
    const pior = [...porMomento.entries()].filter(([, g]) => g.total >= 5)
      .sort((a, b) => (a[1].sim / a[1].total) - (b[1].sim / b[1].total))[0];
    const linhas = [`adesão: ${Math.round(sim / higiene.length * 100)}% (${higiene.length} oportunidades)`];
    if (pior) linhas.push(`momento mais fraco: ${pior[0]} (${Math.round(pior[1].sim / pior[1].total * 100)}%)`);
    blocos.push({ titulo: '🧤 Higiene das mãos no mês', linhas });
  }

  /* Utilização de dispositivos invasivos: fotografia das avaliações leito a leito das
     visitas do mês. O censo não dá paciente-dia por setor (o setor registrado é o de
     entrada), então a taxa honesta é a prevalência pontual nos dias de visita. Visita sem
     setor gravado conta — o miniapp é da UTI por natureza. */
  const avaliacoes = ((bancos.uti || {}).visitas || [])
    .filter(v => String(v.Data) >= corte && (!String(v.Setor || '').trim() || doSetorFamilia(v.Setor)));
  if (avaliacoes.length) {
    const uso = [['CVC', 'CVC'], ['VM', 'ventilação mecânica'], ['SVD', 'sonda vesical']]
      .map(([campo, rotulo]) => {
        const n = avaliacoes.filter(v => v[campo] === 'S').length;
        return `${rotulo}: ${n}/${avaliacoes.length} (${Math.round(n / avaliacoes.length * 100)}%)`;
      });
    const diasDeVisita = new Set(avaliacoes.map(v => String(v.Data).slice(0, 10))).size;
    blocos.push({ titulo: '🧰 Uso de dispositivos invasivos',
      linhas: [uso.join(' · '),
        `fotografia de ${avaliacoes.length} avaliações em ${diasDeVisita} dia(s) de visita`] });
  }

  /* Pendências da última visita: retirada sugerida e o dispositivo segue em uso. */
  const visitas = ((bancos.uti || {}).visitas || []).slice()
    .sort((a, b) => String(b.Data).localeCompare(String(a.Data)));
  const dispositivos = ((bancos.dispositivos || {}).dispositivos || []);
  if (visitas.length) {
    const ultimaData = visitas[0].Data;
    const marcas = [['CVC_Retirar', 'CVC'], ['VM_Retirar', 'VM'], ['SVD_Retirar', 'SVD']];
    const pendentes = [];
    for (const v of visitas.filter(x => x.Data === ultimaData)) {
      for (const [campo, categoria] of marcas) {
        if (v[campo] !== 'S') continue;
        const aberto = dispositivos.some(d =>
          normalizarProntuario(d.Prontuario) === normalizarProntuario(v.Prontuario)
          && d.Categoria === categoria && !String(d.DataRetirada || '').trim());
        if (aberto) pendentes.push(`${categoria} — retirada sugerida em ${String(v.Data).slice(0, 10)}, segue em uso — ${rotuloPaciente(v.Prontuario, v.Leito)}`);
      }
    }
    if (pendentes.length) {
      blocos.push({ titulo: `⚠ Pendências da visita de ${String(ultimaData).slice(0, 10)}`, linhas: pendentes });
    }
  }

  /* Surto em investigação envolvendo o setor. */
  const surtos = ((bancos.surtos || {}).investigacoes || [])
    .filter(s => doSetor(s.Setor) && s.Situacao && s.Situacao !== 'descartado' && !String(s.DataEncerramento || '').trim());
  if (surtos.length) {
    blocos.push({ titulo: `🔬 Surto em investigação (${surtos.length})`, linhas: surtos.map(s =>
      `${s.Microrganismo} — desde ${String(s.DataInicio).slice(0, 10)} — situação: ${s.Situacao}`) });
  }

  const cabecalho = `*Resumo CCIH — ${setor || 'UTI/CTI'} — ${String(hoje).slice(0, 10).split('-').reverse().join('/')}*`
    + '\n_Último mês e situação atual, para a visita técnica._';
  const corpo = blocos.length
    ? blocos.map(b => `\n\n*${b.titulo}*\n` + b.linhas.map(l => '• ' + l).join('\n')).join('')
    : '\n\nSem ocorrências registradas no período. 🎉';
  return { blocos, texto: cabecalho + corpo };
}

/* ---- Preparação da visita à UTI (pedido de 02/10/2026) ----
   Um bloco por LEITO ocupado agora no setor: quem é (nome, prontuário, atendimento), há
   quantos dias está internado, o que carrega (dispositivos abertos, antibióticos em curso,
   cultura pendente, isolamento, IRAS em investigação), a última evolução médica da foto do
   Tasy e os sinais vitais ALTERADOS mencionados nas evoluções das últimas 48 h. "Internado
   agora" = internação sem alta cujo SetorAtual é UTI/CTI (vem da foto 2396). A lista é a
   base da visita na tela e, depois, da página cifrada que vai para o miniapp — por isso é
   função pura e devolve dados, não HTML. */
const VISITA_UTI_VITAIS_HORAS = 48;
/* Leitos reais da UTI (pedido de 06/10/2026): 1 a 30. O censo às vezes coloca no CTI
   pacientes que estão fisicamente em outro leito (319-1, 408-5, 294-B…); a visita mostra
   só os leitos da própria unidade. */
const VISITA_UTI_LEITO_MIN = 1;
const VISITA_UTI_LEITO_MAX = 30;
function leitoDaUTI(leito) {
  const m = /(\d+)/.exec(String(leito == null ? '' : leito));
  if (!m) return false;
  const n = Number(m[1]);
  return n >= VISITA_UTI_LEITO_MIN && n <= VISITA_UTI_LEITO_MAX;
}
function prepararVisitaUTI(bancos, setor, hoje) {
  const dia = String(hoje || '').slice(0, 10);
  const corteVitais = new Date(Date.parse(dia + 'T00:00:00Z') - (VISITA_UTI_VITAIS_HORAS / 24) * 864e5).toISOString().slice(0, 10);
  const doSetor = s => setor ? String(s || '').trim() === setor : ehSetorDeUTI(s);
  const np = normalizarProntuario;
  /* "Internado agora" = presente na última foto dos internados (passagem aberta); sem
     foto, internações sem alta (internadosAgora, importacao.js). */
  const agora = typeof internadosAgora === 'function' ? internadosAgora(bancos)
    : ((bancos.pacientes || {}).internacoes || []).filter(i => !String(i.DataAlta || '').trim());
  const abertas = agora.filter(i => doSetor(i.SetorAtual) && leitoDaUTI(i.Leito));
  const setores = [...new Set(agora.filter(i => ehSetorDeUTI(i.SetorAtual)).map(i => String(i.SetorAtual).trim()))].sort();
  const nomes = new Map(((bancos.pacientes || {}).pacientes || []).map(p => [np(p.Prontuario), p.Nome]));

  /* Índices por prontuário/atendimento, uma passada por banco. */
  const porChave = (lista, campo) => {
    const m = new Map();
    for (const x of lista || []) { const k = np(x[campo]); if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    return m;
  };
  const evoPorAtd = porChave((bancos.evolucoes || {}).evolucoes, 'Atendimento');
  const evoPorPron = porChave((bancos.evolucoes || {}).evolucoes, 'Prontuario');
  /* Medidas estruturadas (relatório 2411): quando existem na janela, mandam; o texto da
     evolução só entra onde não há medida. */
  const svPorAtd = porChave((bancos.evolucoes || {}).sinais_vitais, 'Atendimento');
  const svPorPron = porChave((bancos.evolucoes || {}).sinais_vitais, 'Prontuario');
  const prescPorAtd = porChave((bancos.antibioticos || {}).prescricoes, 'Atendimento');
  const prescPorPron = porChave((bancos.antibioticos || {}).prescricoes, 'Prontuario');
  const dispPorPron = porChave((bancos.dispositivos || {}).dispositivos, 'Prontuario');
  const cultPorPron = porChave((bancos.culturas || {}).culturas, 'Prontuario');
  const isoPorPron = porChave((bancos.isolamentos || {}).precaucoes, 'Prontuario');
  const irasPorPron = porChave((bancos.iras || {}).casos, 'Prontuario');
  const juntar = (...listas) => { const s = new Set(); listas.forEach(l => (l || []).forEach(x => s.add(x))); return [...s]; };
  const diasDesde = d => { const t = Date.parse(String(d || '').slice(0, 10) + 'T00:00:00Z'); return isFinite(t) ? Math.max(0, Math.round((Date.parse(dia + 'T00:00:00Z') - t) / 864e5)) : null; };
  const ordemLeito = l => { const m = /(\d+)/.exec(String(l || '')); return m ? Number(m[1]) : 9999; };

  const ehNeoPed = s => /neonat|pedi[aá]tr|\bneo\b|\brn\b/i.test(String(s || ''));
  const pacientes = abertas.map(i => {
    const pron = np(i.Prontuario), atd = np(i.Atendimento);
    const evolucoes = juntar(evoPorAtd.get(atd), evoPorPron.get(pron))
      .sort((a, b) => String(b.DataEvolucao).localeCompare(String(a.DataEvolucao)));
    const medicas = evolucoes.filter(e => e.Categoria === 'E');
    const vitais = [];
    /* Limites de adulto não valem na UTI Neonatal/Pediátrica (FC 150 é normal num RN). */
    const opcoesVitais = { neoPed: ehNeoPed(i.SetorAtual) };
    const todasMedidas = juntar(svPorAtd.get(atd), svPorPron.get(pron)).sort((a, b) => String(b.DataMedida).localeCompare(String(a.DataMedida)));
    const medidas = todasMedidas.filter(m => String(m.DataMedida).slice(0, 10) >= corteVitais);
    /* Medida existe, mas é mais velha que a janela (relatório não importado hoje): a tela
       diz a data da última, em vez de parecer que não há dado. */
    const ultimaMedidaEm = todasMedidas.length ? String(todasMedidas[0].DataMedida).slice(0, 10) : '';
    let vitaisFonte = 'nenhuma';
    if (medidas.length && typeof alteracoesDaMedida === 'function') {
      vitaisFonte = 'medidas';
      for (const m of medidas) for (const a of alteracoesDaMedida(m, opcoesVitais)) vitais.push({ data: String(m.DataMedida).slice(0, 10), sinal: a, autor: 'medido' });
    } else {
      for (const e of evolucoes) {
        if (String(e.DataEvolucao).slice(0, 10) < corteVitais) continue;
        const r = (typeof sinaisVitaisNaEvolucao === 'function') ? sinaisVitaisNaEvolucao(e.Texto, opcoesVitais) : { alterados: [], medidas: [] };
        if (r.medidas.length || r.alterados.length) vitaisFonte = 'texto';
        for (const a of r.alterados) vitais.push({ data: String(e.DataEvolucao).slice(0, 10), sinal: a, autor: e.Autor || '' });
      }
    }
    const vitaisUnicos = [...new Map(vitais.map(v => [v.sinal + '|' + v.data, v])).values()];
    /* Antibióticos EM USO no dia: pelos cursos (fim efetivo = suspensão ou corte pelo relatório
       diário de prescrições), não pelo fim PREVISTO do 2362 — senão um esquema suspenso há dias
       continuava na lista da visita (achado da CCIH na UTI, 04/12/2026). */
    const cursosHoje = (typeof cursosDeAntibiotico === 'function' ? cursosDeAntibiotico(juntar(prescPorAtd.get(atd), prescPorPron.get(pron)), dia) : [])
      .filter(c => String(c.inicio) <= dia && String(c.fim) >= dia);
    const antibioticos = [...new Map(cursosHoje.map(c => [normalizarTexto(c.Antibiotico), c])).values()]
      .map(c => { const d = diasDesde(c.inicio, dia); return c.Antibiotico + (d === null ? '' : ` D${d + 1}`); });
    const dispositivos = (dispPorPron.get(pron) || [])
      .filter(d => !String(d.DataRetirada || '').trim() && String(d.DataInstalacao || '').slice(0, 10) <= dia)
      .map(d => { const n = diasDesde(d.DataInstalacao); return (d.Categoria || d.Dispositivo || 'dispositivo') + (n === null ? '' : ` ${n} d`); });
    const culturasPendentes = (cultPorPron.get(pron) || []).filter(c => c.StatusRevisao === 'pendente' && c.Microrganismo).length;
    const isolamento = (isoPorPron.get(pron) || []).find(p => !String(p.DataFim || '').trim() && normalizarTexto(p.Status) !== 'encerrado');
    const irasAberta = (irasPorPron.get(pron) || []).find(k => normalizarTexto(k.StatusInvestigacao) === normalizarTexto('em investigação'));
    const sinaisInfeccao = [...new Set(evolucoes.slice(0, 3).map(e => e.SinaisInfeccao).filter(Boolean))].join('; ');
    const nome = nomes.get(pron) || '';
    return {
      prontuario: pron, atendimento: atd, nome, iniciais: iniciaisDe(nome), semInternacao: !!i._semInternacao,
      leito: String(i.Leito || '').trim(), setor: String(i.SetorAtual || '').trim(),
      dataInternacao: String(i.DataInternacao || '').slice(0, 10), dias: diasDesde(i.DataInternacao),
      dispositivos, antibioticos, culturasPendentes,
      isolamento: isolamento ? [isolamento.TipoPrecaucao, isolamento.Motivo].filter(Boolean).join(' — ') : '',
      irasAberta: irasAberta ? (irasAberta.Topografia || 'suspeita de IRAS') : '',
      sinaisInfeccao,
      ultimaEvolucaoMedica: medicas[0] ? { data: String(medicas[0].DataEvolucao).slice(0, 10), autor: medicas[0].Autor || '', texto: medicas[0].Texto || '' } : null,
      ultimaEvolucao: evolucoes[0] ? { data: String(evolucoes[0].DataEvolucao).slice(0, 10), autor: evolucoes[0].Autor || '', categoria: evolucoes[0].Categoria || '', texto: evolucoes[0].Texto || '' } : null,
      vitais: vitaisUnicos, vitaisFonte, medidas48h: medidas.length, ultimaMedidaEm
    };
  }).sort((a, b) => a.setor.localeCompare(b.setor) || ordemLeito(a.leito) - ordemLeito(b.leito) || a.leito.localeCompare(b.leito));
  return { setores, pacientes, semEvolucao: pacientes.filter(p => !p.ultimaEvolucao).length, comVitaisAlterados: pacientes.filter(p => p.vitais.length).length,
    comMedidas: pacientes.filter(p => p.vitaisFonte === 'medidas').length };
}
