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
function alertaATBVisto(alerta, avaliacoes, inicio) {
  const c = alerta.curso || {};
  return (avaliacoes || []).some(v => normalizarProntuario(v.Prontuario) === normalizarProntuario(c.Prontuario)
    && normalizarTexto(v.Antibiotico) === normalizarTexto(c.Antibiotico)
    && String(v.DataDados || v.CriadoEm || '').slice(0, 10) >= String(inicio).slice(0, 10));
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
            mdrProntuarios: Set, irasRecentes: [caso], suspeitas: [caso], setoresMarcados: Set(setor) } */
function mapaDoHospital(dados) {
  const blocos = new Map();
  const bloco = setor => {
    const b = blocoDoSetor(setor);
    if (!b) return null;
    if (!blocos.has(b.chave)) blocos.set(b.chave, { ...b, setores: new Set(), internados: 0, isolados: 0, mdr: 0, iras: 0, suspeitas: 0, marcado: false, pacientes: [] });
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
  for (const s of dados.setoresMarcados || []) { const b = blocoDoSetor(s); if (b && blocos.has(b.chave)) blocos.get(b.chave).marcado = true; }
  return PAINEL_ZONAS.filter(z => z.id !== 'apoio').map(z => {
    const lista = [...blocos.values()].filter(b => b.zona === z.id)
      .sort((a, b) => (b.marcado - a.marcado) || b.internados - a.internados || a.nome.localeCompare(b.nome));
    lista.forEach(b => b.pacientes.sort((p, q) => (q.mdr - p.mdr) || (!!q.isolamento - !!p.isolamento) || p.leito.localeCompare(q.leito)));
    return { ...z, blocos: lista, internados: lista.reduce((s, b) => s + b.internados, 0) };
  }).filter(z => z.blocos.length);
}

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
    PAINEL_ZONAS, zonaDoSetor, blocoDoSetor, mapaDoHospital, controlesDeApoio };
}
