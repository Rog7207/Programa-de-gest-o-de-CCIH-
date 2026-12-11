/* Página do setor (10/12/2026, protótipo no ramo de teste). Tudo o que a visita da CCIH a UM setor
   precisa: o "agora" (vem do mapa do Painel — blocoDoSetor/mapaDoHospital, painel.js) e o PERÍODO
   selecionável para discutir com a equipe (IRAS confirmadas/digitadas, agentes, multirresistentes,
   comparação com o período anterior). O setor é o BLOCO do mapa (decisão de 10/12/2026: por setor,
   não por zona) — assim "Unidade 07 - Coração de Jesus" e suas grafias viram um só. Sem taxa: não
   há denominador confiável por setor (ver denominadores); só números absolutos. Puro. */

const SETOR_PERIODO_PADRAO_DIAS = 30;

function _somaDiasSetor(iso, n) {
  const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* Período anterior de mesmo tamanho, imediatamente antes de [inicio, fim]. */
function periodoAnteriorSetor(inicio, fim) {
  const dias = Math.round((Date.parse(fim + 'T12:00:00Z') - Date.parse(inicio + 'T12:00:00Z')) / 864e5) + 1;
  return { inicio: _somaDiasSetor(inicio, -dias), fim: _somaDiasSetor(inicio, -1) };
}

const _chaveBloco = setor => { const b = typeof blocoDoSetor === 'function' ? blocoDoSetor(setor) : null; return b ? b.chave : ''; };

/* IRAS do bloco no período: casos JÁ filtrados pelo que vale (casosQueValem). Agente pela cultura
   vinculada quando o caso não traz. */
function irasDoSetorNoPeriodo(casos, chave, inicio, fim, culturaPorId) {
  const lista = (casos || []).filter(k => {
    const d = String(k.DataInfeccao || '').slice(0, 10);
    return d >= inicio && d <= fim && _chaveBloco(k.Setor) === chave;
  });
  const agenteDe = k => String(k.Microrganismo || '').trim()
    || String(((culturaPorId && culturaPorId.get(k.ID_CulturaAgente)) || {}).Microrganismo || '').trim();
  const conta = (f) => {
    const m = new Map();
    for (const k of lista) { const v = f(k); if (!v) continue; m.set(v, (m.get(v) || 0) + 1); }
    return [...m.entries()].map(([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n || a.valor.localeCompare(b.valor));
  };
  return {
    total: lista.length,
    casos: lista.map(k => ({ ...k, _agente: agenteDe(k) })).sort((a, b) => String(b.DataInfeccao).localeCompare(String(a.DataInfeccao))),
    porTopografia: conta(k => String(k.Topografia || '').trim() || '(sem topografia)'),
    porAgente: conta(agenteDe),
    comDispositivo: lista.filter(k => String(k.DispositivoAssociado || '').trim() && !/^nenhum/i.test(String(k.DispositivoAssociado).trim())).length
  };
}

/* Multirresistentes colhidos no bloco no período (um por paciente + germe: o mais recente). */
function multirresistentesDoSetor(mdr, chave, inicio, fim) {
  const vistos = new Set(), saida = [];
  for (const m of (mdr || []).slice().sort((a, b) => String(b.DataColeta).localeCompare(String(a.DataColeta)))) {
    const d = String(m.DataColeta || '').slice(0, 10);
    if (d < inicio || d > fim || _chaveBloco(m.Setor) !== chave) continue;
    const k = normalizarProntuario(m.Prontuario) + '|' + normalizarTexto(m.Microrganismo);
    if (vistos.has(k)) continue;
    vistos.add(k);
    saida.push(m);
  }
  return saida;   /* o mais recente de cada paciente + germe, do mais novo ao mais antigo */
}

/* Frases para a conversa com a equipe — só o que os números sustentam. */
function pontosParaConversar(d) {
  const p = [];
  const plural = (n, s, pl) => `${n} ${n === 1 ? s : (pl || s + 's')}`;
  const { periodo, anterior, agora, mdrPeriodo } = d;
  if (periodo && periodo.total) {
    const top = periodo.porTopografia[0];
    p.push(`${plural(periodo.total, 'IRAS confirmada')} no período` + (anterior ? ` (${anterior.total} no período anterior${periodo.total > anterior.total ? ' — aumento' : periodo.total < anterior.total ? ' — queda' : ''})` : '')
      + (top && top.n > 1 ? `; a mais frequente foi ${top.valor.toLowerCase()} (${top.n})` : '') + '.');
    if (periodo.comDispositivo) p.push(`${plural(periodo.comDispositivo, 'IRAS associada', 'IRAS associadas')} a dispositivo — revisar indicação diária e manutenção (bundles).`);
    const agRep = periodo.porAgente.filter(a => a.n > 1);
    if (agRep.length) p.push(`Agente repetido: ${agRep.map(a => `${a.valor} (${a.n})`).join(', ')} — vale olhar transmissão cruzada.`);
  } else if (anterior && anterior.total) {
    p.push(`Nenhuma IRAS confirmada no período (eram ${anterior.total} no período anterior).`);
  }
  if (mdrPeriodo && mdrPeriodo.length) p.push(`${plural(mdrPeriodo.length, 'paciente', 'pacientes')} com multirresistente colhido no setor no período — reforçar precaução de contato e higiene das mãos.`);
  if (agora) {
    if (agora.semIsolamento) p.push(`${plural(agora.semIsolamento, 'multirresistente internado', 'multirresistentes internados')} SEM isolamento agora.`);
    if (agora.semCobertura) p.push(`${plural(agora.semCobertura, 'paciente', 'pacientes')} com bactéria sem antibiótico ou sem cobertura.`);
    if (agora.alertasVencidos) p.push(`${plural(agora.alertasVencidos, 'alerta', 'alertas')} de antibiótico sem avaliação há mais de 48 h.`);
    if (agora.surtos) p.push(`${plural(agora.surtos, 'suspeita', 'suspeitas')} de surto sem investigação aberta.`);
    if (agora.semSwab) p.push(`${plural(agora.semSwab, 'paciente', 'pacientes')} na UTI há mais de 9 dias sem swab de vigilância.`);
  }
  return p;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SETOR_PERIODO_PADRAO_DIAS, periodoAnteriorSetor, irasDoSetorNoPeriodo, multirresistentesDoSetor, pontosParaConversar };
}
