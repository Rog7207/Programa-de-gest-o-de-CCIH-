/**
 * CCIH — Caixa de correio da ANÁLISE NOTURNA por IA (03/12/2026).
 *
 * O aplicativo do hospital manda, por POST, um pacote CIFRADO (AES-256-GCM, chave que só o
 * hospital e o consultório têm) com as pendências do dia; o consultório baixa de madrugada,
 * analisa e devolve as respostas cifradas pelo mesmo caminho; de manhã o aplicativo busca.
 * Este script só guarda e entrega arquivos cifrados numa pasta do Drive — nunca vê texto em
 * claro e não tem a chave. Arquivos lidos são apagados por quem os consumiu.
 *
 * COMO IMPLANTAR (uma vez), logado na conta Google da CCIH:
 * 1. https://script.google.com → Novo projeto → cole este arquivo.
 * 2. ⚙ Configurações do projeto → Propriedades do script:
 *      SEGREDO   = <frase longa; a mesma vai em Configurações do aplicativo e no consultório>
 *      PASTA_ID  = <id de uma pasta do Drive só para isto (trecho da URL depois de /folders/)>
 *      EMAIL_AVISO = <opcional: e-mail que recebe "N pendências recebidas" / "N respostas prontas">
 * 3. Implantar → Nova implantação → App da Web: Executar como Eu · Quem pode acessar: Qualquer pessoa.
 * 4. Copie a URL (…/exec) para Configurações → "🤖 Análise noturna" do aplicativo e para o
 *    servidor do consultório (servidor/ia-lote.js).
 *
 * API (sempre com segredo):
 *   POST {segredo, acao:'enviar', tipo:'pendentes'|'respostas'|'banco', nome, conteudo}  → grava arquivo (banco = Excel cifrado em pedaços)
 *   GET  ?segredo=&acao=listar&tipo=pendentes|respostas                          → [{id, nome, em}]
 *   GET  ?segredo=&acao=baixar&id=                                               → conteúdo
 *   POST {segredo, acao:'apagar', id}                                            → apaga
 *   GET  ?segredo=&acao=ping                                                     → {ok, pasta, pendentes, respostas}
 */

function _prop(nome) { return PropertiesService.getScriptProperties().getProperty(nome) || ''; }
function _pasta() {
  var id = _prop('PASTA_ID');
  if (!id) throw new Error('PASTA_ID não configurada nas propriedades do script');
  return DriveApp.getFolderById(id);
}
function _json(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function _erro(msg) { return _json({ ok: false, erro: String(msg) }); }
function _autorizado(segredo) { var s = _prop('SEGREDO'); return s && segredo === s; }
function _prefixo(tipo) { return tipo === 'respostas' ? 'ia-respostas-' : tipo === 'banco' ? 'ia-banco-' : 'ia-pendentes-'; }
function _tipo(t) { return t === 'respostas' || t === 'banco' ? t : 'pendentes'; }

function _listar(tipo) {
  var saida = [], it = _pasta().getFiles(), pref = _prefixo(tipo);
  while (it.hasNext()) {
    var f = it.next();
    if (f.getName().indexOf(pref) === 0) saida.push({ id: f.getId(), nome: f.getName(), em: f.getDateCreated().toISOString() });
  }
  saida.sort(function (a, b) { return a.nome < b.nome ? -1 : 1; });
  return saida;
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    if (!_autorizado(p.segredo)) return _erro('segredo inválido');
    if (p.acao === 'ping') return _json({ ok: true, pasta: _pasta().getName(), pendentes: _listar('pendentes').length, respostas: _listar('respostas').length });
    if (p.acao === 'listar') return _json({ ok: true, arquivos: _listar(_tipo(p.tipo)) });
    if (p.acao === 'baixar') {
      var f = DriveApp.getFileById(String(p.id));
      if (f.getParents().next().getId() !== _pasta().getId()) return _erro('arquivo fora da pasta');
      return ContentService.createTextOutput(f.getBlob().getDataAsString()).setMimeType(ContentService.MimeType.TEXT);
    }
    return _erro('ação desconhecida');
  } catch (err) { return _erro(err.message); }
}

function doPost(e) {
  try {
    var corpo = {};
    try { corpo = JSON.parse(e.postData.contents); } catch (x) { return _erro('corpo não é JSON'); }
    if (!_autorizado(corpo.segredo)) return _erro('segredo inválido');
    if (corpo.acao === 'enviar') {
      var tipo = _tipo(corpo.tipo);
      var nome = _prefixo(tipo) + String(corpo.nome || Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd-HHmm')).replace(/[^0-9A-Za-z._-]/g, '') + '.json';
      /* o conteúdo é o envelope cifrado {v, iv, dados}: o script não sabe abrir e não tenta */
      var conteudo = String(corpo.conteudo || '');
      if (conteudo.indexOf('"dados"') < 0 || conteudo.indexOf('"iv"') < 0) return _erro('conteúdo não é um envelope cifrado');
      var f = _pasta().createFile(nome, conteudo, 'application/json');
      var email = _prop('EMAIL_AVISO');
      if (email && tipo !== 'banco') MailApp.sendEmail(email, 'CCIH · ' + (tipo === 'respostas' ? 'respostas da IA prontas' : 'pendências enviadas para análise'), nome + ' (' + Math.round(conteudo.length / 1024) + ' KB)');
      return _json({ ok: true, id: f.getId(), nome: nome });
    }
    if (corpo.acao === 'apagar') {
      var g = DriveApp.getFileById(String(corpo.id));
      if (g.getParents().next().getId() !== _pasta().getId()) return _erro('arquivo fora da pasta');
      g.setTrashed(true);
      return _json({ ok: true });
    }
    return _erro('ação desconhecida');
  } catch (err) { return _erro(err.message); }
}
