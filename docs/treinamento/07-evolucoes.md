# Aba Evoluções — o que o aplicativo lê no texto do prontuário

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre as **evoluções** do Tasy.
Leia antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

A **evolução** é o texto que médicos, enfermeiros e fisioterapeutas escrevem no prontuário
todos os dias: como o paciente passou a noite, se teve febre, como está a ferida, o que mudou
no tratamento. É ali que a infecção aparece **primeiro**, muitas vezes antes de qualquer
cultura ficar pronta — "pico febril de 38,6 °C", "secreção traqueal purulenta", "iniciado
meropenem".

Uma parte das IRAS nunca tem cultura positiva: a pneumonia tratada sem coleta, a ferida que
drena e é tratada no próprio leito. Se a CCIH só olhasse o laboratório, essas infecções
passariam despercebidas. Ler à mão a evolução de 250 internados por dia é impossível. Por
isso o aplicativo **lê o texto por você** e aponta onde vale a pena olhar.

O ponto principal: o aplicativo **não diagnostica**. Ele procura palavras. Quem decide se é
infecção é sempre a equipe, com a dupla assinatura da aba Infecções.

## Parte 2 — Onde fica a "aba" Evoluções

No menu existe o item **Evoluções**, mas ele aparece **apagado**, com a dica "Disponível nas
próximas fases". Ainda não há uma tela própria só de evoluções. Isso não quer dizer que elas
não sejam usadas — ao contrário: o texto das evoluções já alimenta **várias outras abas**. Este
documento explica de onde ele vem e onde você o encontra hoje.

| Onde aparece | O que mostra |
|---|---|
| **Infecções › Evoluções com sinais** | o "radar": pacientes cuja evolução sugere infecção e que ainda não têm suspeita aberta |
| **UTI › Leito a leito** | a última evolução médica de cada leito e os sinais vitais alterados nas últimas 48 h |
| **Culturas** | um aviso na linha da cultura quando a evolução do paciente fala em infecção |
| **Antibióticos** e **Pendências** | a última evolução médica, num bloco que abre com um clique |
| **Isolamentos** | a última evolução médica no detalhe de cada precaução |
| **Notificáveis** | doença de notificação compulsória nomeada no texto ("tuberculose", "meningite") |
| **Ficha do paciente** | os avisos de sinais de infecção na linha do tempo |

## Parte 3 — De onde vêm as evoluções

As evoluções chegam pelo relatório **2394 do Tasy**, importado **todos os dias** na aba
Importar (passo 5 da rotina diária, depois do censo, da movimentação, da foto dos internados e
das culturas). Cuidado com a confusão mais comum: o relatório **2362 é a análise de
antibióticos, não as evoluções**. O 2394 é o único que traz o texto da evolução.

O Tasy só exporta um **recorte do dia**. Por isso o aplicativo guarda as evoluções de dois
jeitos:

1. **A foto do dia** (a que as telas usam): para cada atendimento, a última evolução e a
   última evolução médica. Para quem está em **UTI, CTI ou Sala Vermelha**, ficam **todas** as
   evoluções das últimas 48 horas. A evolução fica guardada enquanto o paciente tem alguma
   pendência (cultura, antibiótico, IRAS em investigação, isolamento), se o texto sugere
   infecção ou se ele está numa dessas unidades críticas. Quem teve alta e ainda tem pendência
   continua com a evolução guardada até a pendência fechar.
2. **O histórico acumulado**: todas as evoluções de cada dia, sem o nome do autor, guardadas
   enquanto o paciente está internado ou por 28 dias. É esse histórico que monta o dossiê de
   internação usado na análise por inteligência artificial. Ele começou em 17/10/2026.

A consequência prática é simples: **um dia sem importar o 2394 é um dia que some** do
histórico. O Tasy não deixa voltar atrás para buscar o recorte perdido.

## Parte 4 — Como o aplicativo procura sinais de infecção

A busca é **determinística**: o aplicativo procura uma lista fixa de termos, sempre do mesmo
jeito, sem "adivinhar". Os termos são agrupados por síndrome:

- **respiratória**: PAV, pneumonia, traqueobronquite, secreção traqueal purulenta, infiltrado;
- **urinária**: ITU, pielonefrite, urina turva, nitrito positivo;
- **corrente sanguínea**: bacteremia, IPCS, sepse, choque séptico, hemocultura positiva;
- **ferida operatória**: ISC, ferida infectada, deiscência (abertura dos pontos), secreção na
  ferida;
- **pele e partes moles** e **abdominal**: celulite, abscesso, peritonite, coleção;
- **geral**: febre, leucocitose, PCR elevada, secreção purulenta, "antibiótico iniciado",
  "infecção hospitalar".

Antes de procurar, ele **tira as negações**: "afebril", "sem febre", "nega secreção", "sem
sinais flogísticos" não contam. Isso é importante porque "afebril" aparece quase tanto quanto
"febre" nas evoluções. Quando o próprio médico **nomeia a infecção** (PAV, pneumonia, sepse,
ITU), o termo é considerado **forte** e aparece com um **"!"** ao lado.

## Parte 5 — Passo a passo: o radar na aba Infecções

1. Importe o 2394 do dia (aba Importar).
2. Vá em **Infecções › Evoluções com sinais**. O cartão se chama **"Evoluções que sugerem
   infecção"** e lista os pacientes **sem suspeita aberta**, com a data da evolução, o setor,
   o **dia de internação** e os sinais achados.
3. Clique no nome para abrir a ficha e ler a evolução inteira, as culturas e os antibióticos.
4. Decida:
   - **Abrir suspeita** — cria um caso "em investigação" com uma topografia sugerida pelos
     sinais (que você ajusta depois) e com os trechos da evolução no diário do caso. Ele vai
     para a fila **A confirmar**, como qualquer outra suspeita.
   - **Não é infecção** — tira a evolução da lista e registra que aqueles termos **não** eram
     infecção.
5. Paciente que já tem caso aberto nos últimos 7 dias não aparece no radar; passado esse
   prazo, se o sinal continuar, ele volta (pode ser um foco novo).

Toda decisão sobre um sinal — abrir suspeita ou "não é infecção" — fica guardada junto com o
texto da evolução, dentro da pasta de dados. É a base para, no futuro, ensinar o aplicativo a
selecionar melhor as suspeitas. Por isso o "Não é infecção" vale tanto quanto o "Abrir
suspeita": ele não é só para limpar a lista.

## Parte 6 — Exemplos

**Exemplo inventado.** Paciente de 54 anos, enfermaria clínica, 6º dia de internação. A
evolução médica diz: "Pico febril 38,4 °C à noite. Sonda vesical desde D2. Urina turva.
Solicito urocultura e inicio ceftriaxona." O radar mostra "febre; piúria/urina turva;
antibiótico iniciado". Não há suspeita aberta, o paciente tem sonda e o quadro começou depois
do 3º dia. Clique **Abrir suspeita**: o caso entra como ITU em investigação e quem confirmar
vai olhar a urocultura quando sair.

**Outro exemplo inventado.** Paciente de 30 anos internado ontem pela emergência, 2º dia de
internação. A evolução diz "pneumonia comunitária, em tratamento com amoxicilina-clavulanato".
O radar mostra "pneumonia!". Mas a infecção chegou com o paciente — é comunitária, presente na
admissão. Clique **Não é infecção** (relacionada à assistência).

## Parte 7 — Erros comuns e como evitar

- **Pular a importação do 2394.** O histórico tem buraco para sempre, e a UTI fica sem a
  última evolução na visita. Importe todo dia útil.
- **Importar o 2362 achando que é evolução.** Nenhuma evolução entra. Confira o número.
- **Tratar o radar como diagnóstico.** Muita coisa ali é infecção comunitária. Abra a
  suspeita só quando o quadro começou no hospital e faz sentido.
- **Ignorar a lista em vez de responder.** Sem "Não é infecção", a evolução continua ali e o
  aprendizado se perde.
- **Esquecer que o sinal vem do texto.** Se a equipe não escreveu, o aplicativo não vê. Um
  paciente sem sinal no radar não é um paciente sem infecção.

## Parte 8 — Em uma frase

*O aplicativo lê todos os dias o texto das evoluções do Tasy, desconta as negações e aponta
quem parece ter infecção sem suspeita aberta; a equipe abre a suspeita ou responde "não é
infecção" — e, para isso funcionar, as evoluções precisam ser importadas todos os dias.*
