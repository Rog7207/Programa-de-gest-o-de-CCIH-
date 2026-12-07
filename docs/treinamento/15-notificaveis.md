# Aba Notificáveis — doenças de notificação compulsória e o SINAN

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Notificáveis**.
Leia antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Algumas doenças, quando aparecem num paciente, precisam ser **comunicadas por lei** à
vigilância epidemiológica do município, do estado e do Ministério da Saúde. São as doenças de
**notificação compulsória**: meningite, tuberculose, dengue, sarampo, coqueluche, hepatites,
sífilis, leptospirose, acidente com material biológico e dezenas de outras. A lista oficial
é a **Lista Nacional de Notificação Compulsória**, definida por portaria do Ministério da
Saúde.

A notificação não serve para o hospital: serve para a **comunidade**. Um caso de meningite
meningocócica dispara a busca dos contatos do paciente para dar remédio preventivo. Um caso
de sarampo pode significar uma cadeia de transmissão na cidade. Se o hospital não notifica,
a vigilância não fica sabendo e não age a tempo. Algumas doenças são de **notificação
imediata**, em até 24 horas; as demais podem ser semanais.

A notificação é digitada no **SINAN** (Sistema de Informação de Agravos de Notificação). Não
confunda com a notificação de IRAS, que vai para a Anvisa: são sistemas, listas e prazos
diferentes. O problema prático é o mesmo das IRAS: num hospital grande, um caso escapa
facilmente. A aba Notificáveis existe para **reduzir o que escapa**.

## Parte 2 — O que o aplicativo faz e o que ele não faz

O aplicativo **aponta** internados que parecem ter uma doença notificável e **cruza** com o que
já foi notificado. Ele **não é diagnóstico** e **nunca notifica o SINAN sozinho**. Quem decide e
notifica é a CCIH; o aplicativo guarda o registro do que foi feito.

Ele procura de dois jeitos, sempre por regra fixa, sem "adivinhar":

1. **Pela cultura** — quando o laboratório identifica um germe notificável (tuberculose,
   meningococo, *Haemophilus influenzae* invasivo) e quando cresce **qualquer germe no
   líquor**, o que sugere meningite.
2. **Pela evolução** — quando o médico ou a enfermagem **escreve o nome da doença** no texto
   ("tuberculose", "meningite", "COVID/SRAG"). As **negações são tratadas**: "tuberculose
   descartada" ou "sem sinais de meningite" não contam. Menções a **vacina** ("vacina contra
   febre amarela") também não contam.

Só entram pacientes **internados** (com internação ainda sem alta).

### O SINAN entra no aplicativo

Para saber o que **já foi notificado**, o aplicativo precisa ler o próprio SINAN. Uma vez por
mês, na rotina da aba Importar, a CCIH importa o export **NINDINET** (um arquivo .dbf) do
SINAN. O aplicativo liga cada notificação ao paciente pela identidade (nome e data de
nascimento) e guarda **só o prontuário, a doença e as datas**. Nome, filiação, endereço e
cartão do SUS **não** são gravados. É a regra de proteção de dados do aplicativo.

Sem esse arquivo importado, o aplicativo não sabe o que já foi notificado e mostra tudo como
"a avaliar". A tela avisa isso no alto.

## Parte 3 — Como a tela é organizada

No topo, quatro números: **A avaliar**, **Para digitação**, **Isolamento indicado** e **Já
notificados ✓**. Depois vêm as seções:

| Seção | O que mostra | O que você faz |
|---|---|---|
| **A avaliar** | cada suspeita: doença, paciente, de onde veio o sinal | decide entre Notificar, Incluir observação ou Não é de notificação |
| **Para digitação no SINAN** | o que a CCIH decidiu notificar e ainda não aparece no SINAN | digita no SINAN; pode imprimir a lista |
| **Isolamento indicado** | doença transmissível sem precaução ativa | leva à aba Isolamentos |
| **Descartados / excluídos** | recolhida no fim da tela | pode reabrir |

Cada cartão de suspeita mostra a doença, o selo **"notificação imediata"** quando for o caso, o
código CID, o paciente, a origem do sinal (cultura ou evolução, com a data) e, quando veio de
evolução, o botão **"Ver evolução completa"**. Se a doença pede precaução (aerossóis,
gotículas ou contato), isso aparece também.

## Parte 4 — Passo a passo

1. Comece pelos cartões com selo **notificação imediata**: o prazo é de 24 horas.
2. Leia o sinal. Se veio da evolução, abra **"Ver evolução completa"**: o trecho pode ser uma
   hipótese ainda em investigação. Se precisar, use **Abrir ficha** para ver culturas e exames.
3. Escolha uma das três ações:
   - **Notificar** — você notifica no SINAN e marca aqui. O caso vai para a lista **Para
     digitação no SINAN**, separada das IRAS.
   - **Incluir observação** — escreva no campo o que foi feito ("colhido exame, aguarda
     resultado") e clique o botão. O texto fica com sua assinatura e a data, visível para o
     próximo colega e na ficha do paciente. A suspeita **continua** na fila.
   - **Não é de notificação** — descarta. Sai da fila, mas não se apaga.
4. Na lista **Para digitação no SINAN**, o botão **Imprimir lista para o SINAN** gera uma folha
   com os casos (prontuário, doença, prazo, data, setor, decisão e observações), com espaço
   para quem digitou assinar. A folha fica guardada na pasta `fichas/`.
5. Depois de digitar no SINAN, não é preciso marcar nada aqui: quando o NINDINET do mês for
   importado, os casos já notificados **saem da lista sozinhos**.
6. Se um caso entrou na lista por engano, use **Excluir manualmente**. Tudo é reversível: na
   seção recolhida **Descartados / excluídos**, o botão **Reabrir** traz de volta.
7. Na seção **Isolamento indicado**, use **Abrir Isolamentos** para acionar a precaução.

### Como o aplicativo sabe que "já foi notificado"

Ele compara por **episódio**: a mesma doença no mesmo paciente durante a **mesma internação**,
ou, fora da internação, num intervalo de 30 dias antes ou depois. Assim, se o paciente volta
meses depois com um episódio novo da mesma doença, a suspeita aparece de novo, como deve ser.

## Parte 5 — Exemplos

**Exemplo inventado.** Um homem de 35 anos internado na clínica médica tem, na evolução de
ontem, a frase "hipótese de tuberculose pulmonar, solicitado BAAR". O cartão aparece em A
avaliar com "Sinal: evolução" e a indicação de precaução para aerossóis. A técnica da CCIH
registra a observação "aguarda BAAR, paciente em quarto privativo" e deixa o caso na fila. Dois
dias depois o exame vem positivo; a enfermeira notifica no SINAN e clica **Notificar**. No mês
seguinte, ao importar o NINDINET, o caso sai da lista de digitação.

**Outro exemplo inventado.** A evolução diz "meningite descartada após punção". O aplicativo
reconhece a negação e **não** abre suspeita. Se uma frase mais ambígua escapar e virar
suspeita, a CCIH clica **Não é de notificação**; a decisão fica registrada.

## Parte 6 — Erros comuns e como evitar

- **Achar que o aplicativo já notificou.** Ele nunca notifica. Clicar "Notificar" é registrar
  que **você** notificou ou vai notificar no SINAN.
- **Deixar de importar o NINDINET.** Sem ele, a lista de digitação nunca esvazia e os casos já
  notificados continuam "a avaliar".
- **Descartar sem ler a evolução inteira.** O trecho pode estar fora de contexto. Abra a
  evolução completa.
- **Usar a aba como lista oficial.** A lista de doenças do aplicativo segue a portaria
  nacional, mas é uma base que a CCIH ainda confere contra a portaria vigente e a lista
  estadual e municipal. Na dúvida, vale a portaria.
- **Esquecer a precaução.** Doença transmissível sem isolamento ativo aparece em "Isolamento
  indicado". Resolva pela aba Isolamentos.

## Parte 7 — Em uma frase

*O aplicativo procura nas culturas e nas evoluções sinais de doença de notificação
compulsória, a CCIH decide e notifica no SINAN, e a importação mensal do SINAN tira da lista o
que já foi notificado; nada é diagnóstico e nada é notificado sozinho.*
