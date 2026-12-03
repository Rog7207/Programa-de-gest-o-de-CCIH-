/* Validação da IA LOCAL contra as suspeitas de IRAS já decididas pela CCIH (01/12/2026).

   Para cada suspeita aberta durante a internação (revisão de culturas, visita da UTI, ficha) e
   já decidida (confirmado/digitado × descartado), monta o dossiê da internação como estava
   poucos dias depois da suspeita, CEGO (sem a decisão da CCIH, sem as notas da CCIH, sem a
   classificação das culturas), põe na frente o bloco "Suspeita em avaliação" e pede ao modelo
   (Ollama em 127.0.0.1 — nada sai da máquina) DESCARTAR / CONFIRMAR / INCERTO pelos critérios
   da ANVISA (PROMPT_DECISAO_SUSPEITA em js/dossie.js). No fim, a tabela que importa:
   quantas IRAS confirmadas a IA mandaria descartar (tem de ser ~0) e quantos descartes ela
   acerta (o trabalho poupado).

   Os arquivos ficam DENTRO da pasta de dados (dossies/validacao-<carimbo>/): pseudonimizados,
   mas texto clínico — só para uso local.

   Uso:
     PASTA_CCIH="/caminho/Dados CCIH" node scripts/validar-ia-suspeitas.js [opções]
       --modelo=qwen3.5:9b     modelo do Ollama (padrão qwen3.5:9b)
       --n=40                  máximo de casos (metade confirmados, metade descartados, se houver)
       --desde=2026-10-05      suspeitas a partir desta data (o histórico de evoluções começa em out/2026)
       --dias-depois=4         o dossiê vai até N dias depois da suspeita
       --so-gerar              só monta os dossiês, não chama o modelo
       --pasta-saida=/x        reaproveita uma pasta já gerada (retoma de onde parou) */

const fs = require('fs');
const path = require('path');
const os = require('os');
const raiz = path.join(__dirname, '..');
global.XLSX = require(path.join(raiz, 'lib', 'xlsx.full.min.js'));
const esquemas = require(path.join(raiz, 'js', 'esquemas.js'));
Object.assign(global, { TIPOS_RELATORIO: esquemas.TIPOS_RELATORIO, CLASSES_TRIAGEM: esquemas.CLASSES_TRIAGEM,
  CLASSIFICACOES_CULTURA: esquemas.CLASSIFICACOES_CULTURA, SINONIMOS_CLASSIFICACAO: esquemas.SINONIMOS_CLASSIFICACAO });
const leitura = require(path.join(raiz, 'js', 'leitura.js'));
global.normalizarTexto = leitura.normalizarTexto;
global.linhaDeItens = leitura.linhaDeItens;
const imp = require(path.join(raiz, 'js', 'importacao.js'));
for (const k of ['normalizarProntuario', 'germeDaCultura', 'culturaDoPainel', 'cursosDeAntibiotico', 'sinaisDeInfeccaoNaEvolucao',
  'sinaisVitaisNaEvolucao', 'extrairTemplateEvolucao', 'alteracoesDaMedida', 'temperaturaCritica', 'internadosAgora', 'textoEvolucaoNormalizado', 'prescricaoAtiva', 'gravidadeTopografia', 'grupoTopografia']) global[k] = imp[k];
const dossie = require(path.join(raiz, 'js', 'dossie.js'));
const criterios = require(path.join(raiz, 'js', 'criterios-anvisa.js'));

const arg = nome => { const a = process.argv.find(x => x.startsWith('--' + nome + '=')); return a ? a.slice(nome.length + 3) : ''; };
const flag = nome => process.argv.includes('--' + nome);
const PASTA = process.env.PASTA_CCIH || path.join(os.homedir(), 'Documentos', 'Dados CCIH HNSC');
const MODELO = arg('modelo') || 'qwen3.5:9b';
const N = Number(arg('n')) || 40;
const DESDE = arg('desde') || '2026-10-05';
const DIAS_DEPOIS = Number(arg('dias-depois') || 4);
const REPETICOES = Number(arg('repeticoes') || 3);
const TEMPERATURA = Number(arg('temperatura') || 0.2);
/* --modo=ficha (01/12/2026): o modelo só preenche a ficha de critérios (JSON) e a árvore de
   criterios-anvisa.js decide; padrão: o modelo decide (PROMPT_DECISAO_SUSPEITA) */
const MODO = arg('modo') || 'decisao';
const LIMITE_NAO_MEDICA = 700;
const ORIGENS = /revis[aã]o de culturas|visita t[eé]cnica|ficha do paciente|notifica[cç][aã]o manual/i;

function lerBancoArquivo(nome) {
  const esq = esquemas.ESQUEMAS[nome];
  const saida = {};
  for (const aba of Object.keys(esq.abas)) saida[aba] = [];
  const arq = path.join(PASTA, esq.arquivo);
  if (!fs.existsSync(arq)) return saida;
  const wb = XLSX.read(fs.readFileSync(arq), { type: 'buffer' });
  for (const aba of Object.keys(esq.abas)) if (wb.Sheets[aba]) saida[aba] = XLSX.utils.sheet_to_json(wb.Sheets[aba], { defval: '', raw: false });
  return saida;
}
const somaDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/* Sem o "pensamento" livre: o qwen3.5 raciocinava 35 mil caracteres sem concluir (01/12/2026).
   A ANÁLISE curta pedida no formato faz o papel do raciocínio. Resposta em fluxo: com
   stream:false o fetch do Node desiste aos 5 minutos sem cabeçalho ("fetch failed"). */
async function chamarModelo(prompt, dossieTexto, semente, formato) {
  const corpo = { model: MODELO, stream: true, think: false, ...(formato ? { format: formato } : {}),
    messages: [{ role: 'system', content: prompt }, { role: 'user', content: dossieTexto }],
    /* amostragem recomendada para os Qwen com raciocínio (perto de 0 entram em laço — 16/10/2026) */
    options: { num_ctx: Math.min(65536, Math.max(8192, Math.ceil((prompt.length + dossieTexto.length) / 2.8 / 4096 + 2) * 4096)),
      temperature: TEMPERATURA, top_p: 0.8, top_k: 20, num_predict: 2500, seed: semente } };
  const t0 = Date.now();
  const r = await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!r.ok) throw new Error('Ollama ' + r.status + ': ' + (await r.text()).slice(0, 300));
  let texto = '', pensamento = '', resto = '';
  const dec = new TextDecoder();
  for await (const pedaco of r.body) {
    resto += dec.decode(pedaco, { stream: true });
    const linhas = resto.split('\n');
    resto = linhas.pop();
    for (const l of linhas) {
      if (!l.trim()) continue;
      const j = JSON.parse(l);
      if (j.message) { texto += j.message.content || ''; pensamento += j.message.thinking || ''; }
    }
  }
  return { texto, pensamento, segundos: Math.round((Date.now() - t0) / 1000) };
}

(async () => {
  const carimbo = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const saida = arg('pasta-saida') || path.join(PASTA, 'dossies', 'validacao-' + carimbo);
  fs.mkdirSync(saida, { recursive: true });
  let casos;
  const arqGabarito = path.join(saida, '_gabarito.json');
  if (fs.existsSync(arqGabarito)) {
    casos = JSON.parse(fs.readFileSync(arqGabarito, 'utf-8'));
    console.log(`Retomando ${saida}: ${casos.length} casos.`);
  } else {
    const t0 = Date.now();
    const bancos = {};
    for (const n of ['pacientes', 'culturas', 'antibioticos', 'cirurgias', 'dispositivos', 'uti', 'iras', 'isolamentos', 'sepse', 'evolucoes', 'evolucoes_historico', 'denominadores']) bancos[n] = lerBancoArquivo(n);
    console.log(`Banco lido em ${Math.round((Date.now() - t0) / 1000)} s; histórico com ${bancos.evolucoes_historico.evolucoes.length} evoluções.`);
    const rotulo = c => ['confirmado', 'digitado'].includes(String(c.StatusInvestigacao)) ? 'IRAS' : String(c.StatusInvestigacao) === 'descartado' ? 'descartada' : '';
    const elegiveis = [];
    for (const c of bancos.iras.casos) {
      if (!rotulo(c) || String(c.DataInfeccao).slice(0, 10) < DESDE || !ORIGENS.test(String(c.CriterioDiagnostico))) continue;
      const achada = imp.internacaoNaColeta(c.Prontuario, c.DataInfeccao, bancos.pacientes.internacoes);
      if (!achada || achada.situacao !== 'internado') continue;
      const intern = achada.internacao;
      const hoje = somaDias(String(c.DataInfeccao).slice(0, 10), DIAS_DEPOIS);
      /* evoluções só na janela da ANVISA (7 dias antes da suspeita até DIAS_DEPOIS depois) — D1–D2
         entram sempre (montarDossieInternacao); o dossiê inteiro de um paciente de CTI passava de
         300 mil caracteres, além do que o modelo local lê bem */
      const d = dossie.montarDossieInternacao(bancos, intern.Atendimento, { hoje, janelaEvolucoesDias: 7 + DIAS_DEPOIS });
      if (!d || !(d.evolucoes || []).length) continue;
      elegiveis.push({ caso: c, rotulo: rotulo(c), atendimento: String(intern.Atendimento), d });
    }
    const irasVerdadeiras = elegiveis.filter(e => e.rotulo === 'IRAS');
    const descartadas = elegiveis.filter(e => e.rotulo === 'descartada');
    console.log(`Elegíveis (com evolução): ${irasVerdadeiras.length} IRAS confirmadas, ${descartadas.length} descartadas.`);
    const metade = Math.floor(N / 2);
    const escolha = irasVerdadeiras.slice(0, Math.max(metade, N - descartadas.length)).concat(descartadas.slice(0, Math.max(metade, N - irasVerdadeiras.length))).slice(0, N);
    fs.writeFileSync(path.join(saida, 'PROMPT-decisao.md'), dossie.PROMPT_DECISAO_SUSPEITA);
    casos = [];
    for (const e of escolha) {
      /* cego: sem casos de IRAS, sem notas da CCIH, e sem NENHUMA classificação de cultura além
         de "Negativa" (colonização/contaminação marcadas pela equipe entregariam a resposta) */
      const cego = dossie.cegarDossie(e.d);
      cego.culturas = (cego.culturas || []).map(x => ({ ...x, classificacao: x.classificacao === 'Negativa' ? x.classificacao : '', status: '',
        mesmaInfeccaoDaAdmissao: false }));
      /* sem os PALPITES da triagem automática ("provável mesma infecção da admissão", escore):
         na 1ª tentativa (01/12/2026) o modelo descartou uma IRAS confirmada só repetindo essa
         frase. Aqui ele recebe os fatos e decide pelo critério. */
      cego.sinais = [];
      /* Cabe no que o modelo local lê bem (~70 mil caracteres): evolução MÉDICA inteira; das
         outras (enfermagem, fisioterapia…), só as que trazem sinal de infecção, aparadas — num
         paciente de CTI são ~15 por dia, a maioria rotina de cuidado. */
      cego.evolucoes = (cego.evolucoes || [])
        .filter(x => x.grupoCategoria === 'medica' || x.admissao || (x.sinaisLista || []).length || (x.vitaisAlterados || []).length)
        .map(x => x.grupoCategoria === 'medica' || x.texto.length <= LIMITE_NAO_MEDICA ? x : { ...x, texto: x.texto.slice(0, LIMITE_NAO_MEDICA) + ' […]' });
      const texto = dossie.blocoDaSuspeita(e.caso, cego, bancos.culturas.culturas) + '\n' + dossie.renderizarDossie(cego, { cego: true, semPalpites: true });
      const id = e.caso.ID_IRAS;
      fs.writeFileSync(path.join(saida, id + '.md'), texto);
      casos.push({ id, atendimento: e.atendimento, rotulo: e.rotulo, topografia: e.caso.Topografia, data: String(e.caso.DataInfeccao).slice(0, 10),
        origem: e.caso.CriterioDiagnostico, observacaoCCIH: String(e.caso.Observacoes || '').slice(0, 300), caracteres: texto.length,
        cirurgias: (cego.cirurgias || []).map(x => ({ data: x.data, procedimento: x.procedimento, procedimentoOriginal: x.procedimentoOriginal })),
        agente: (() => { const a = bancos.culturas.culturas.find(x => String(x.ID_Cultura) === String(e.caso.ID_CulturaAgente || '')); return a ? { Material: a.Material, Microrganismo: a.Microrganismo, DataColeta: String(a.DataColeta).slice(0, 10) } : null; })(),
        admissao: cego.admissao || '',
        ...(() => { const fx = criterios.faixaEtaria((e.d.evolucoes || []).map(x => x.texto), [(e.d.setores || []).map(x => x.setor).join(' | '), e.d.setorAtual].filter(Boolean)); return { faixa: fx.faixa, faixaFonte: [fx.idade, fx.fonte].filter(Boolean).join(' · ') }; })() });
    }
    fs.writeFileSync(arqGabarito, JSON.stringify(casos, null, 1));
    console.log(`${casos.length} dossiês em ${saida}`);
  }
  if (flag('so-gerar')) return;

  const prompt = fs.readFileSync(path.join(saida, 'PROMPT-decisao.md'), 'utf-8');
  const diaDe = (data, adm) => (data && adm) ? Math.round((Date.parse(data) - Date.parse(adm)) / 864e5) + 1 : null;
  const resultados = [];
  for (const c of casos) {
    /* REPETICOES rodadas (sementes diferentes) → travas em cada uma → consenso: descarte só
       por unanimidade (consensoDasRodadas) */
    const rodadas = [];
    let segundos = 0, falhou = false;
    if (MODO === 'ficha') {
      const ficha = criterios.fichaDaTopografia(c.topografia);
      const fichas = [];
      for (let k = 1; k <= REPETICOES; k++) {
        const arq = path.join(saida, `${c.id}.ficha.${k}.json`);
        let resp;
        if (fs.existsSync(arq)) resp = { texto: fs.readFileSync(arq, 'utf-8'), segundos: 0 };
        for (let t = 1; t <= 4 && !resp; t++) {
          try { resp = await chamarModelo(criterios.promptDaFicha(ficha, c.faixa || 'adulto'), fs.readFileSync(path.join(saida, c.id + '.md'), 'utf-8'), 2000 + k, criterios.esquemaJsonDaFicha(ficha)); fs.writeFileSync(arq, resp.texto); }
          catch (e) { console.log(c.id, `tentativa ${t}:`, e.message); await new Promise(r => setTimeout(r, 15000 * t)); }
        }
        if (!resp) { falhou = true; break; }
        segundos += resp.segundos;
        fichas.push(criterios.lerFicha(resp.texto, ficha));
      }
      if (falhou) { console.log(c.id, 'ERRO: o Ollama não respondeu'); continue; }
      const votada = criterios.votarFichas(fichas, ficha);
      const ag = c.agente || {};
      /* cirurgia no prazo (ISC): pelo cadastro — 30 dias, 90 com implante */
      const implante = x => /implant|protese|prótese|artrodese|artroplast|osteossint|placa|parafus|marcapasso|valv|derivac/i.test((x.procedimento || '') + ' ' + (x.procedimentoOriginal || ''));
      const noPrazo = (c.cirurgias || []).find(x => { const d = (Date.parse(c.data) - Date.parse(x.data)) / 864e5; return d >= 0 && d <= (implante(x) ? 90 : 30); });
      const fatos = { faixa: c.faixa || 'adulto', faixaFonte: c.faixaFonte || '', cirurgiaNoPrazo: !!noPrazo, cirurgiaDescricao: noPrazo ? `${noPrazo.procedimento} em ${noPrazo.data}` : '',
        diaCultura: diaDe(ag.DataColeta || c.data, c.admissao), agenteNaHemocultura: dossie.ehHemocultura(ag.Material),
        agenteContaminante: dossie.ehHemocultura(ag.Material) && dossie.ehContaminanteComum(ag.Microrganismo) };
      const dec = criterios.decidirPelaFicha(ficha, votada, fatos);
      fs.writeFileSync(path.join(saida, `${c.id}.ficha-votada.json`), JSON.stringify({ ficha, fatos, votada, decisao: dec }, null, 1));
      resultados.push({ ...c, ia: { decisao: dec.decisao, motivo: dec.motivo, motivoTexto: dec.passos.join(' → '), confianca: '', rodadas: [ficha], bruta: '', trava: '' }, segundos });
      console.log(`${c.id} [${c.rotulo}] → ${dec.decisao} (${dec.motivo}) · ${dec.passos.join(' → ')} · ${segundos}s`);
      fs.writeFileSync(path.join(saida, '_resultados.json'), JSON.stringify(resultados, null, 1));
      continue;
    }
    for (let k = 1; k <= REPETICOES; k++) {
      const arqResp = path.join(saida, `${c.id}.ia${REPETICOES > 1 ? '.' + k : ''}.md`);
      let resp;
      if (fs.existsSync(arqResp)) resp = { texto: fs.readFileSync(arqResp, 'utf-8'), segundos: 0 };
      else {
        /* o Ollama às vezes cai no meio ("terminated") e volta sozinho: até 4 tentativas com espera */
        for (let t = 1; t <= 4 && !resp; t++) {
          try { resp = await chamarModelo(prompt, fs.readFileSync(path.join(saida, c.id + '.md'), 'utf-8'), 1000 + k); }
          catch (e) { console.log(c.id, `tentativa ${t}:`, e.message); await new Promise(r => setTimeout(r, 15000 * t)); }
        }
        if (!resp) { console.log(c.id, 'ERRO: o Ollama não respondeu'); falhou = true; break; }
        fs.writeFileSync(arqResp, resp.texto);
      }
      segundos += resp.segundos;
      rodadas.push(dossie.aplicarTravasDaDecisao(dossie.lerDecisaoSuspeita(resp.texto),
        { Topografia: c.topografia, DataInfeccao: c.data, agente: c.agente }, { cirurgias: c.cirurgias || [] }));
    }
    if (falhou) continue;
    const cons = dossie.consensoDasRodadas(rodadas);
    const primeira = rodadas[0];
    resultados.push({ ...c, ia: { ...primeira, decisao: cons.final, motivo: cons.motivo || primeira.motivo, confianca: cons.confianca || primeira.confianca,
      rodadas: cons.rodadas, bruta: rodadas.map(r => r.decisao).join('/'), trava: rodadas.map(r => r.trava).filter(Boolean)[0] || '' }, segundos });
    console.log(`${c.id} [${c.rotulo}] → ${cons.final} (rodadas: ${cons.rodadas.join('/')})${cons.motivo ? ' (' + cons.motivo + ')' : ''} · ${segundos}s`);
    fs.writeFileSync(path.join(saida, '_resultados.json'), JSON.stringify(resultados, null, 1));
  }

  /* Tabela de concordância */
  const conta = (rot, dec) => resultados.filter(r => r.rotulo === rot && r.ia.decisao === dec).length;
  const linhas = ['# Validação da IA local nas suspeitas de IRAS', '', `Modelo: ${MODELO} · ${resultados.length} casos · dossiê até ${DIAS_DEPOIS} dias depois da suspeita, cego · ${REPETICOES} rodada(s) por caso, temperatura ${TEMPERATURA}, descarte só por unanimidade.`, '',
    '| Decisão da CCIH | IA: descartar | IA: confirmar | IA: incerto | sem resposta |', '|---|---|---|---|---|'];
  for (const rot of ['IRAS', 'descartada']) {
    linhas.push(`| ${rot === 'IRAS' ? 'IRAS confirmada' : 'Descartada'} | ${conta(rot, 'descartar')} | ${conta(rot, 'confirmar')} | ${conta(rot, 'incerto')} | ${conta(rot, '?')} |`);
  }
  const irasDescartadas = resultados.filter(r => r.rotulo === 'IRAS' && r.ia.decisao === 'descartar');
  const totIras = resultados.filter(r => r.rotulo === 'IRAS').length, totDesc = resultados.filter(r => r.rotulo === 'descartada').length;
  /* Metas da CCIH (01/12/2026): sensibilidade ≥ 95% (IRAS que NÃO vai para "descartar" —
     incerto volta para a equipe, conta como seguro) e descartar a maior parte dos negativos
     (meta inicial ≥ 50%). Intervalo de Wilson 95% para mostrar o quanto a amostra pequena pesa. */
  const wilson = (k, n) => { if (!n) return [0, 0]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - m) / d, (c + m) / d]; };
  const pct = x => Math.round(x * 100) + '%';
  const sens = totIras - irasDescartadas.length, poup = conta('descartada', 'descartar');
  const [sI, sS] = wilson(sens, totIras), [pI, pS] = wilson(poup, totDesc);
  linhas.push('', `- **Sensibilidade (IRAS que não iriam para descarte): ${sens} de ${totIras} = ${pct(sens / Math.max(1, totIras))}** (IC95% ${pct(sI)}–${pct(sS)}; meta ≥ 95%).`,
    `- **Descartes poupados: ${poup} de ${totDesc} = ${pct(poup / Math.max(1, totDesc))}** (IC95% ${pct(pI)}–${pct(pS)}; meta inicial ≥ 50%).`);
  linhas.push('', `- **IRAS verdadeiras que a IA mandaria descartar: ${irasDescartadas.length} de ${totIras}** (o erro grave).`,
    `- Descartes que a IA acertou (trabalho poupado): ${conta('descartada', 'descartar')} de ${totDesc}.`,
    `- Tempo médio por caso: ${Math.round(resultados.reduce((s, r) => s + (r.segundos || 0), 0) / Math.max(1, resultados.filter(r => r.segundos).length))} s.`, '',
    '## Caso a caso', '', '| Suspeita | Topografia | CCIH | IA | Motivo / confiança |', '|---|---|---|---|---|',
    ...resultados.map(r => `| ${r.id} (atd ${r.atendimento}, ${r.data}) | ${r.topografia} | ${r.rotulo} | ${r.ia.decisao}${r.rotulo === 'IRAS' && r.ia.decisao === 'descartar' ? ' ⚠' : ''} (rodadas: ${(r.ia.rodadas || []).join('/')}${r.ia.trava ? '; trava: ' + r.ia.trava : ''}) | ${r.ia.motivo || String(r.ia.motivoTexto || '').slice(0, 80)} · ${r.ia.confianca} |`));
  fs.writeFileSync(path.join(saida, '_relatorio.md'), linhas.join('\n') + '\n');
  console.log('\n' + linhas.slice(0, 13).join('\n'));
  console.log('\nRelatório: ' + path.join(saida, '_relatorio.md'));
})().catch(e => { console.error(e); process.exit(1); });
