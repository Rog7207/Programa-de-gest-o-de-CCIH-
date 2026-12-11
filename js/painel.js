/* Painel — núcleo puro (09/12/2026), testável em Node.

   O Painel é o panorama de quem já sabe o trabalho: QUATRO CARTÕES com o que pede atenção,
   cada um com o seu prazo (decisão do usuário em 08/12/2026), e o MAPA DO HOSPITAL por zonas.
   - Surto: abrir a investigação no mesmo dia.
   - Cultura com multirresistente: decidir o isolamento em 48 h (desde que a cultura entrou).
   - Alerta de antibiótico: ver em 48 h (desde que o alerta surgiu).
   - Doença de notificação imediata: notificar em 24 h (desde o sinal).
   Cada item vira { inicio, setor, internado } e o cartão conta vencidos, que vencem em breve
   e no prazo. O mapa agrupa os setores em zonas e mostra internados, isolados, multirresistente
   e IRAS confirmadas (30 dias) e suspeitas, com o setor marcado quando há item de cartão. */

const PAINEL_PRAZOS = {
  surto: { horas: 0, rotulo: 'investigar no mesmo dia' },
  mdr: { horas: 48, rotulo: 'decidir em 48 h' },
  atb: { horas: 48, rotulo: 'ver em 48 h' },
  notificacao: { horas: 24, rotulo: 'notificar em 24 h' }
};
const PAINEL_AVISO_HORAS = 12;
/* janela única dos indicadores do mapa (multirresistente, IRAS, controles do apoio) — 09/12/2026 */
const PAINEL_JANELA_DIAS = 30;   /* "vence em breve": faltam 12 h ou menos */

/* Momento (ms) de um carimbo: 'AAAA-MM-DD' = meia-noite local; 'AAAA-MM-DD HH:MM' = UTC
   (agoraCurto grava em UTC). */
function _momento(v) {
  const s = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T00:00:00').getTime();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s)) return Date.parse(s.slice(0, 16).replace(' ', 'T') + ':00Z');
  return NaN;
}

/* Situação de um item no prazo. Surto (horas 0) vence no fim do dia em que o sinal apareceu. */
function situacaoNoPrazo(inicio, prazoHoras, agoraMs) {
  const t = _momento(inicio);
  if (!isFinite(t)) return { estado: 'vencido', horas: null };
  const horas = Math.max(0, (agoraMs - t) / 36e5);
  let limite = prazoHoras;
  if (!prazoHoras) { const fimDoDia = new Date(t); fimDoDia.setHours(24, 0, 0, 0); limite = (fimDoDia.getTime() - t) / 36e5; }
  const restam = limite - horas;
  return { estado: restam < 0 ? 'vencido' : restam <= PAINEL_AVISO_HORAS ? 'vence' : 'ok', horas: Math.round(horas) };
}

/* Resumo de um cartão. itens: [{ inicio, setor, internado, rotulo }] */
function resumoCartao(itens, prazoHoras, agoraMs) {
  const r = { total: 0, vencidos: 0, vencem: 0, noPrazo: 0, maisAntigoHoras: 0, internados: 0, setores: new Set(), itens: [] };
  for (const it of itens || []) {
    const s = situacaoNoPrazo(it.inicio, prazoHoras, agoraMs);
    r.total++;
    if (s.estado === 'vencido') r.vencidos++; else if (s.estado === 'vence') r.vencem++; else r.noPrazo++;
    if (s.horas !== null && s.horas > r.maisAntigoHoras) r.maisAntigoHoras = s.horas;
    if (it.internado) r.internados++;
    if (it.setor) r.setores.add(String(it.setor).trim());
    r.itens.push({ ...it, estado: s.estado, horas: s.horas });
  }
  r.estado = r.vencidos ? 'vencido' : r.vencem ? 'vence' : 'ok';
  return r;
}

/* Quando um alerta de antibiótico SURGIU: resistência = data da cultura; curso prolongado =
   início + 10 dias; dose = início do curso. */
function inicioDoAlertaATB(alerta, diasProlongado) {
  const c = alerta.curso || {};
  if (alerta.tipo === 'resistencia') { const m = /de (\d{4}-\d{2}-\d{2})\)/.exec(alerta.detalhe || ''); return m ? m[1] : c.inicio; }
  if (alerta.tipo === 'duracao') {
    const d = new Date(String(c.inicio) + 'T12:00:00'); d.setDate(d.getDate() + (diasProlongado || 10));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return c.inicio;
}
/* Alerta já VISTO: há avaliação do mesmo paciente e antibiótico feita depois que ele surgiu. */
/* Visto = há avaliação do mesmo paciente e antibiótico feita depois que o alerta surgiu. Se a
   avaliação mais recente marcou "avisar de novo em" (curso prolongado, 11/12/2026), o alerta volta
   nessa data. */
function alertaATBVisto(alerta, avaliacoes, inicio, hoje) {
  const c = alerta.curso || {};
  const depois = (avaliacoes || []).filter(v => normalizarProntuario(v.Prontuario) === normalizarProntuario(c.Prontuario)
    && normalizarTexto(v.Antibiotico) === normalizarTexto(c.Antibiotico)
    && String(v.DataDados || v.CriadoEm || '').slice(0, 10) >= String(inicio).slice(0, 10))
    .sort((a, b) => String(a.DataDados || a.CriadoEm || '').localeCompare(String(b.DataDados || b.CriadoEm || '')));
  if (!depois.length) return false;
  const volta = String(depois[depois.length - 1].AvisarDeNovoEm || '').slice(0, 10);
  const dia = String(hoje || (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })()).slice(0, 10);
  return !(/^\d{4}-\d{2}-\d{2}$/.test(volta) && dia >= volta);
}

/* ---- O que pinta o setor de VERMELHO (decisão do usuário em 09/12/2026) ----
   Só problema de verdade, senão banaliza: (1) suspeita de surto sem investigação; (2) paciente
   internado com bactéria SEM antibiótico ou com antibiótico que NÃO COBRE (com vários
   antibióticos, basta um que cubra); (3) paciente internado com multirresistente SEM isolamento.
   Notificação compulsória só depois da análise da IA (muitos falsos positivos: "vacinado para
   sarampo", "nunca teve tuberculose"). Isolar não é problema: o setor de isolamento é cheio
   de isolados e fica sem cor. */
const PAINEL_MATERIAL_ESTERIL = /hemocultura|liquor|liquido|puncao|fragmento|tecido|biopsia|ossea|osso/;
const _CLASSE_INFECCAO = /^iras|^bacteremia|presentenaadmissao/;

/* Cultura recente (dias) com germe e antibiograma, de paciente internado agora, contra os
   antibióticos em uso HOJE. Devolve [{ prontuario, setor, leito, cultura, motivo, emUso }].
   - "sem antibiótico": nenhum antibiótico em uso. Só para material estéril ou cultura que a
     CCIH classificou como infecção (urocultura pendente pode ser bacteriúria assintomática).
   - "sem cobertura": TODOS os antibióticos em uso foram testados no antibiograma e todos são R.
     Se algum não foi testado (polimixina quase nunca entra no antibiograma de rotina), a cobertura
     não é verificável e o setor não fica vermelho — na simulação de 09/12/2026, meropenem R +
     polimixina não testada virava falso "sem cobertura". */
function bacteriaSemCobertura(args) {
  const { culturas, sensPorCultura, cursosAtivos, internadoDe, hoje } = args;
  const dias = args.dias || 7;
  const corte = (() => { const d = new Date(String(hoje) + 'T12:00:00'); d.setDate(d.getDate() - dias); return d.toISOString().slice(0, 10); })();
  const cursosPorPront = new Map();
  for (const c of cursosAtivos || []) {
    const k = normalizarProntuario(c.Prontuario);
    if (!cursosPorPront.has(k)) cursosPorPront.set(k, []);
    cursosPorPront.get(k).push(c);
  }
  const saida = [], vistos = new Set();
  const recentes = (culturas || []).filter(c => String(c.DataColeta || '').slice(0, 10) >= corte && (typeof culturaNoPerfil === 'function' ? culturaNoPerfil(c) : true))
    .sort((a, b) => String(b.DataColeta).localeCompare(String(a.DataColeta)));
  for (const c of recentes) {
    const sens = (sensPorCultura.get(c.ID_Cultura) || []).filter(x => ['S', 'I', 'R'].includes(x.Resultado));
    if (!sens.length) continue;
    const ag = internadoDe(c.Prontuario, c.Atendimento);
    if (!ag) continue;
    const pr = normalizarProntuario(c.Prontuario);
    const chave = pr + '|' + normalizarTexto(c.Microrganismo);
    if (vistos.has(chave)) continue;   /* a cultura mais recente do germe decide */
    vistos.add(chave);
    const emUso = cursosPorPront.get(pr) || [];
    const resultadoDe = atb => sens.find(x => normalizarTexto(x.Antibiotico) === normalizarTexto(atb));
    let motivo = '';
    if (!emUso.length) {
      if (PAINEL_MATERIAL_ESTERIL.test(normalizarTexto(c.Material)) || _CLASSE_INFECCAO.test(normalizarTexto(c.AvaliacaoCCIH))) motivo = 'sem antibiótico';
    } else {
      const resultados = emUso.map(u => resultadoDe(u.Antibiotico));
      if (resultados.every(x => x && x.Resultado === 'R')) motivo = 'sem cobertura';
    }
    if (motivo) saida.push({ prontuario: pr, setor: ag.setor, leito: ag.leito, cultura: c, motivo, emUso: emUso.map(u => u.Antibiotico) });
  }
  return saida;
}

/* Paciente internado agora com multirresistente (janela do painel) e SEM precaução ativa. */
function multirresistenteSemIsolamento(mdr, internadoDe, precaucoesAtivas) {
  const saida = [], vistos = new Set();
  for (const m of mdr || []) {
    const pr = normalizarProntuario(m.Prontuario);
    if (vistos.has(pr) || (precaucoesAtivas && precaucoesAtivas.has(pr))) continue;
    const ag = internadoDe(m.Prontuario, m.Atendimento);
    if (!ag) continue;
    vistos.add(pr);
    saida.push({ prontuario: pr, setor: ag.setor, leito: ag.leito, microrganismo: m.Microrganismo, mecanismo: m.Mecanismo, data: m.DataColeta });
  }
  return saida;
}

/* ---- Mapa do hospital ---- */
const PAINEL_ZONAS = [
  { id: 'criticos', rotulo: 'Cuidados críticos' },
  { id: 'materno', rotulo: 'Materno-infantil' },
  { id: 'cirurgico', rotulo: 'Cirúrgico' },
  { id: 'enfermarias', rotulo: 'Enfermarias de adultos' },
  { id: 'portas', rotulo: 'Portas de entrada' },
  { id: 'apoio', rotulo: 'Áreas de apoio' }
];

function zonaDoSetor(setor) {
  const n = normalizarTexto(setor);
  if (!n) return null;
  const cat = typeof categoriaDoSetor === 'function' ? categoriaDoSetor(setor) : 'internacao';
  if (cat === 'outro-estabelecimento') return null;
  if (cat === 'uti' || cat === 'emergencia-critica') return 'criticos';
  /* esperas do bloco cirúrgico às vezes não têm categoria própria ("Unidade de Espera Cirúrgica") */
  if (cat === 'cirurgico' || /centrocirurgic|esperacirurgic|saladepreparo|posoperatori|recuperacaoanest/.test(n)) return 'cirurgico';
  if (cat === 'obstetrico' || cat === 'bercario' || /pediatr|alojamento|obstetric|bercario|neonat/.test(n)) return 'materno';
  if (cat === 'cirurgico') return 'cirurgico';
  if (cat === 'emergencia') return 'portas';
  if (cat === 'apoio') return 'apoio';
  return 'enfermarias';
}

/* Bloco do mapa a que o setor pertence: o centro cirúrgico com as esperas, o centro obstétrico
   com a espera dele, a emergência com as esperas de leito viram UM bloco cada. */
function blocoDoSetor(setor) {
  const nome = String(setor || '').trim();
  const n = normalizarTexto(nome);
  const zona = zonaDoSetor(nome);
  if (!zona) return null;
  if (zona === 'cirurgico') return { chave: 'centro-cirurgico', zona, nome: 'Centro cirúrgico', sub: 'espera, preparo e pós' };
  if (zona === 'materno' && /obstetric/.test(n) && !/alojamento/.test(n)) return { chave: 'centro-obstetrico', zona, nome: 'Centro obstétrico', sub: 'com a espera' };
  if (zona === 'portas') return { chave: 'emergencia', zona, nome: 'Emergência', sub: 'com as esperas de leito' };
  if (/^CTI\b/i.test(nome)) return { chave: nome, zona, nome: 'UTI adulto', sub: 'CTI' };
  if (/salavermelha/.test(n)) return { chave: nome, zona, nome: 'Sala Vermelha', sub: '' };
  const partes = nome.split(/\s+-\s+/);
  return { chave: nome, zona, nome: partes[0], sub: partes.slice(1).join(' - ') };
}

/* dados: { internados: [{Prontuario, Atendimento, SetorAtual, Leito}], isoladosPorPront: Map(pront→tipo),
            mdrProntuarios: Set, irasRecentes: [caso], suspeitas: [caso],
            motivos: [{ setor, nivel: 'vermelho'|'ambar', texto }] } */
function mapaDoHospital(dados) {
  const blocos = new Map();
  const bloco = setor => {
    const b = blocoDoSetor(setor);
    if (!b) return null;
    if (!blocos.has(b.chave)) blocos.set(b.chave, { ...b, setores: new Set(), internados: 0, isolados: 0, mdr: 0, iras: 0, suspeitas: 0, nivel: '', motivos: [], pacientes: [] });
    const x = blocos.get(b.chave);
    x.setores.add(String(setor).trim());
    return x;
  };
  for (const i of dados.internados || []) {
    const x = bloco(i.SetorAtual);
    if (!x) continue;
    const pr = normalizarProntuario(i.Prontuario);
    const isolado = !!(dados.isoladosPorPront && dados.isoladosPorPront.get(pr));
    const mdr = !!(dados.mdrProntuarios && dados.mdrProntuarios.has(pr));
    x.internados++; if (isolado) x.isolados++; if (mdr) x.mdr++;
    x.pacientes.push({ prontuario: pr, atendimento: normalizarProntuario(i.Atendimento), leito: String(i.Leito || '').trim(), setor: String(i.SetorAtual || '').trim(),
      isolamento: isolado ? dados.isoladosPorPront.get(pr) : '', mdr });
  }
  for (const k of dados.irasRecentes || []) { const x = bloco(k.Setor); if (x) x.iras++; }
  for (const k of dados.suspeitas || []) { const x = bloco(k.Setor); if (x) x.suspeitas++; }
  for (const m of dados.motivos || []) {
    const x = bloco(m.setor);
    if (!x) continue;
    const igual = x.motivos.find(o => o.texto === m.texto && o.nivel === m.nivel);
    if (igual) igual.n = (igual.n || 1) + 1; else x.motivos.push({ ...m, n: 1 });
    if (m.nivel === 'vermelho' || !x.nivel) x.nivel = m.nivel;
  }
  return PAINEL_ZONAS.filter(z => z.id !== 'apoio').map(z => {
    const lista = [...blocos.values()].filter(b => b.zona === z.id)
      .sort((a, b) => (_pesoNivel(b.nivel) - _pesoNivel(a.nivel)) || b.internados - a.internados || a.nome.localeCompare(b.nome));
    lista.forEach(b => b.pacientes.sort((p, q) => (q.mdr - p.mdr) || (!!q.isolamento - !!p.isolamento) || p.leito.localeCompare(q.leito)));
    return { ...z, blocos: lista, internados: lista.reduce((s, b) => s + b.internados, 0) };
  }).filter(z => z.blocos.length);
}

const _pesoNivel = n => (n === 'vermelho' ? 2 : n === 'ambar' ? 1 : 0);

/* Áreas de apoio: controles microbiológicos (leite, água, ambientais) dos últimos N dias. */
function controlesDeApoio(culturas, hoje, dias) {
  const corte = (() => { const d = new Date(String(hoje) + 'T12:00:00'); d.setDate(d.getDate() - (dias || 30)); return d.toISOString().slice(0, 10); })();
  const grupos = { 'Leite': 'Banco de leite', 'Água': 'Água', 'Controle ambiental/alimentar': 'Ambiente e alimentos' };
  const saida = Object.values(grupos).map(rotulo => ({ rotulo, total: 0, positivos: [] }));
  for (const c of culturas || []) {
    const classe = String(c.AvaliacaoCCIH || '').trim();
    if (!grupos[classe] || String(c.DataColeta || '').slice(0, 10) < corte) continue;
    const g = saida.find(x => x.rotulo === grupos[classe]);
    g.total++;
    const micro = String(c.Microrganismo || '').trim();
    if (micro && !/ausencia|negativ|semcrescimento/.test(normalizarTexto(micro))) g.positivos.push({ micro, data: String(c.DataColeta).slice(0, 10), setor: c.Setor || '' });
  }
  return saida;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PAINEL_JANELA_DIAS, PAINEL_PRAZOS, situacaoNoPrazo, resumoCartao, inicioDoAlertaATB, alertaATBVisto,
    PAINEL_ZONAS, zonaDoSetor, blocoDoSetor, mapaDoHospital, controlesDeApoio, bacteriaSemCobertura, multirresistenteSemIsolamento };
}
