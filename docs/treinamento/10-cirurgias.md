# Aba Cirurgias — o cadastro das cirurgias e a ISC

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Cirurgias**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

A **infecção de sítio cirúrgico (ISC)** é a infecção do corte da cirurgia ou dos órgãos
mexidos nela. Ela pode ser **superficial** (pele e tecido logo abaixo), **profunda** (músculo e
fáscia) ou de **órgão/espaço** (por exemplo, um abscesso dentro do abdome). É uma das quatro
grandes IRAS e tem uma particularidade: **a maior parte aparece depois da alta**, quando o
paciente já está em casa. Quem opera hoje e vai embora em dois dias só vai mostrar a ferida
infectada na segunda semana.

Por isso a vigilância de ISC começa com uma lista completa e confiável de **quem operou, o
quê, quando e com que telefone**. Sem essa lista, não há como ligar para o paciente depois,
nem calcular a taxa de ISC por tipo de cirurgia, nem notificar à Anvisa. A aba Cirurgias é esse
cadastro: o ponto de partida da vigilância pós-alta (que tem a sua própria aba e o seu próprio
documento) e o lugar para olhar a profilaxia antibiótica.

## Parte 2 — De onde vêm os dados

- **Cirurgias + telefones (Tasy 2550)** — importado **toda semana**, na rotina da aba
  Importar. Traz paciente, data, procedimento, cirurgião, caráter (eletiva/urgência) e
  **telefone**. Reimportar o mesmo período não duplica; só completa o que estava vazio, como o
  telefone.
- **Profilaxia cirúrgica (Tasy 1714)** — também semanal. Traz os antibióticos dados ao
  paciente em torno da cirurgia.

Ao importar, o aplicativo **classifica sozinho** cada procedimento pelo nome que veio do Tasy:

- na **categoria NHSN** — a lista de categorias de cirurgia usada internacionalmente e pela
  Anvisa (colecistectomia, artroplastia de quadril, cesariana, revascularização do miocárdio…);
- numa **categoria própria** para procedimentos frequentes que não estão no NHSN
  (desbridamento, cateter duplo J…);
- ou na especialidade, como "(outras)".

Bloqueio anestésico, biópsia, drenagem e cateteres **não são cirurgia** e não entram. Só o que
o aplicativo não reconhece aparece na importação para alguém decidir.

## Parte 3 — Como a tela é organizada

O título é **"Cirurgias — vigilância pós-alta"**. De cima para baixo:

| Parte da tela | O que mostra |
|---|---|
| **De / Até** | o período das cirurgias (padrão: últimos 90 dias) que rege os cartões e o quadro de profilaxia |
| **Cartões** | cirurgias no período, com ISC, com profilaxia registrada (e o %), profilaxia além de D+1, e em vigilância hoje |
| **Profilaxia antibiótica no período** | os antibióticos mais usados na profilaxia e em quantas cirurgias |
| **Buscar paciente** | procura em **todas** as cirurgias, de qualquer situação, por nome ou prontuário (mínimo 3 letras; mostra até 50) — o clique abre a ficha |
| **Pendentes de contato** | cirurgias ainda na situação "pendente", da mais recente para a mais antiga, com telefone e dias de pós-operatório |

Sobre a profilaxia: o aplicativo considera as baixas do centro cirúrgico na janela de **D−1 a
D+1** da cirurgia (o dia anterior, o dia e o seguinte). "**Além de D+1**" são baixas da mesma
internação até D+7 — **candidatas** a profilaxia prolongada, que valem uma conversa com a
equipe cirúrgica. Candidata não é erro confirmado: olhe o caso.

Clicando numa linha de **Pendentes de contato**, abre um cartão com o telefone, a data e os
botões **Registrar contato**, **Registrar e encerrar vigilância** e **Não é cirurgia
(descartar)** — este último tira da vigilância um registro que entrou por engano (anota quem
descartou e quando).

**Importante:** a rotina de contato com o paciente se faz na **aba Pós-alta**, que tem a
triagem, a mensagem de WhatsApp, a validação por segundo profissional e o contato de 90 dias.
É ela que aplica a regra da CCIH de que a data da ISC é a data da cirurgia. Use a aba Cirurgias
para consultar, buscar, ver a profilaxia e descartar o que não é cirurgia.

## Parte 4 — As cirurgias de notificação à Anvisa

Seis procedimentos têm a ISC notificada à Anvisa todo mês, e por isso pedem atenção redobrada:

1. **cesariana**;
2. **artroplastia primária de quadril**;
3. **artroplastia primária de joelho**;
4. **implante de prótese mamária**;
5. **derivação ventricular interna** (a válvula que drena líquor do cérebro para dentro do
   corpo);
6. **revascularização do miocárdio** (a "ponte de safena").

O aplicativo os reconhece pelo nome cru do procedimento, com um nome único para cada um.
Revisões de artroplastia, derivação **externa**, ponte em artéria da perna e cirurgia de mama
sem prótese **ficam de fora**.

O **prazo de vigilância**, pela regra da Anvisa adotada pela CCIH em 03/12/2026: na
**cesariana**, 30 dias; nos procedimentos **com implante** (quadril, joelho, mama, derivação
interna, revascularização), os **três tipos de ISC — inclusive a superficial — contam até 90
dias**. Uma nova cirurgia no mesmo local reinicia o período. O prazo é contado pela **data da
infecção**, nunca pela data do telefonema.

Duas regras da CCIH para esses seis: **nunca dispensar na triagem** da pós-alta, e fazer o
**contato de 90 dias** nos que têm prótese. Os números saem na aba **Relatórios**:

- **"ISC — procedimentos de notificação à Anvisa"**: para cada procedimento, quantas cirurgias,
  quantas entraram na vigilância, pendentes, dispensadas, janela vencida, a **efetividade**
  (quantas tiveram desfecho conhecido) e a taxa de ISC — com a lista de **problemas a resolver
  antes de notificar**;
- **"Relatório ANVISA (notificação mensal)"**: só números, no formato dos formulários, para o
  envio até o dia 15.

## Parte 5 — Exemplos

**Exemplo inventado.** Na importação da semana entra "ARTROPLASTIA TOTAL PRIMARIA DE QUADRIL
DIREITO", de uma paciente de 68 anos. O aplicativo classifica como **Artroplastia de quadril**,
procedimento de notificação à Anvisa, com implante: vigilância de 90 dias. Na aba Cirurgias, o
cartão "Em vigilância (hoje)" ganha uma unidade depois da triagem; a profilaxia mostra
cefazolina no dia da cirurgia, dentro da janela D−1 a D+1.

**Outro exemplo inventado.** O quadro de profilaxia mostra 14 cirurgias com "profilaxia além
de D+1" no trimestre, 9 delas da mesma especialidade. A CCIH abre a ficha de alguns casos: em
parte deles o antibiótico seguiu porque havia infecção tratada (não é profilaxia); nos demais,
foi mantido "por segurança" por cinco dias. É esse segundo grupo que vira conversa com a equipe.

## Parte 6 — Erros comuns e como evitar

- **Atrasar a importação do 2550.** Cirurgia que não entra não é vigiada, e a janela de 30 dias
  passa sem contato.
- **Cirurgia sem telefone.** Confira o número logo que a cirurgia entra; sem ele, a pós-alta
  não acontece.
- **Registrar o contato pela aba Cirurgias em vez da Pós-alta.** O fluxo completo (validação,
  contato de 90 dias, data da cirurgia como data da infecção) está na Pós-alta.
- **Dispensar uma cirurgia de notificação à Anvisa.** A notificação perde o caso.
- **Achar que "profilaxia além de D+1" já é erro.** É um sinal para olhar o caso.

## Parte 7 — Em uma frase

*A aba Cirurgias é o cadastro de quem operou, classificado sozinho pela categoria NHSN, com a
profilaxia e as seis cirurgias de notificação à Anvisa em destaque — a base sem a qual a
vigilância pós-alta de ISC não acontece.*
