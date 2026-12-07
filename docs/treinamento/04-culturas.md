# Aba Culturas — da cultura positiva à classificação

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Culturas**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

A cultura é o exame que diz **qual germe** cresceu num material do paciente (sangue, urina,
secreção traqueal, ferida…) e, pelo **antibiograma**, a quais antibióticos ele é sensível (S),
intermediário (I) ou resistente (R). Para a CCIH, a cultura positiva é a principal pista de
uma infecção hospitalar — mas só uma pista.

Uma cultura positiva pode ser muita coisa: uma infecção que o paciente trouxe de casa, uma
infecção que começou no hospital, uma bactéria que só mora ali sem causar doença
(**colonização**), uma bactéria da pele que entrou no frasco na hora da coleta
(**contaminação**) ou a segunda amostra da mesma infecção. **Classificar** cada cultura é o
trabalho que alimenta tudo o resto: a taxa de IRAS, o perfil de resistência do hospital, os
alertas de surto e de isolamento.

O hospital gera milhares de culturas por mês. Se cada uma precisasse de um olhar humano, a
fila nunca andaria. Por isso o aplicativo faz uma **triagem automática** do que não exige
julgamento clínico, e deixa para a equipe só o que pode ser infecção.

## Parte 2 — A triagem automática

Quando o laudo do laboratório é importado, o aplicativo já classifica sozinho:

- **Sem crescimento** → **Negativa**.
- **Swab de vigilância** (retal, nasal, orofaringe) e pesquisa de estreptococo do grupo B →
  **Colonização** (esses são acompanhados na aba Colonização).
- **Água, leite e controles ambientais** → classificações próprias; não são do paciente.
- **Regra D1–D3 (presente na admissão)**: cultura positiva colhida **até o 3º dia de
  internação** (o D1 é o dia da chegada) entra como **Presente na admissão**, com o motivo
  anotado ("regra D1–D3: coleta em D2"). A razão é prática: a cultura pedida na emergência
  muitas vezes só é colhida ou chega no 2º–3º dia. **Exceções**, que continuam na fila com o
  motivo em destaque: **readmissão** (alta há 30 dias ou menos) e **cirurgia nos 90 dias
  anteriores** à coleta.

Essas culturas ficam com a situação **"triagem"** e saem da fila. Todas são **reversíveis**:
se você discordar, abra e classifique de novo. As da regra D1–D3 continuam contando no perfil
microbiológico (são infecções do paciente), e uma bactéria multirresistente classificada assim
**continua aparecendo na tela de isolamentos**.

## Parte 3 — Como a aba é organizada

**No topo**, um quadro dos **últimos 90 dias**: culturas no período, avaliadas pela CCIH,
presentes na admissão, IRAS, contaminação, colonização e pendentes. É o pulso da revisão.

**Os filtros**:

| Filtro | Para que serve |
|---|---|
| **Status** | **pendente** (a fila — é o padrão), **avaliada**, **triagem** (classificadas pelo aplicativo), **descartada** ou **todas** |
| **Setor** | só um setor |
| **Coleta de / até** | período da coleta |
| **Buscar** | prontuário, nome ou germe |

**A tabela** mostra coleta, prontuário, paciente, setor, material, microrganismo, mecanismo de
resistência (KPC, ESBL, MRSA…) e classificação. Culturas ligadas a um protocolo de sepse levam
o selo **🩸**: elas nunca somem dos relatórios, mesmo negativas, porque a ausência de germe
também é resultado do protocolo.

**Amostras repetidas viram uma linha só.** O mesmo paciente, com o mesmo germe, no mesmo
material, em até 14 dias, aparece como "Hemocultura (2 amostras)". É a mesma infecção, então
**uma classificação vale para todas**. Se as amostras já tinham classificações diferentes, a
linha avisa **"⚠ divergente"** para você escolher uma.

## Parte 4 — Revisar uma cultura

Clique na linha. O detalhe abre logo abaixo dela, com:

1. **O contexto da coleta**: em que dia da internação a cultura foi colhida ("Coleta no 6º dia
   de internação…"); se for nas primeiras 48 horas, o aviso "provável comunitária"; se não
   havia internação na data, "provável ambulatorial/comunitária".
2. **A última evolução médica** (recolhida) e, quando o texto fala em febre, secreção
   purulenta, pneumonia e semelhantes, o aviso **"⚠ A evolução sugere infecção"**. Negações
   como "afebril" são descontadas.
3. **O antibiograma**, com os resultados R em vermelho.
4. O botão **Ver ficha do paciente**, para ver a história inteira.
5. A **🤖 Sugestão da análise noturna**, quando houver (Parte 5).
6. O **formulário de classificação** e o botão **Salvar avaliação**.

As classificações possíveis:

| Classificação | Quando usar |
|---|---|
| **Presente na admissão** | a infecção já existia quando o paciente chegou |
| **IRAS** | pode ser infecção relacionada à assistência — pede **topografia** (o sítio) e **dispositivo** (CVC, VM, SVD ou nenhum) |
| **Bacteremia secundária** | germe no sangue que veio de outra infecção já conhecida |
| **Colonização** | o germe está lá, mas sem doença |
| **Contaminação** | o germe entrou na amostra na coleta (por exemplo, estafilococo coagulase-negativo em uma hemocultura só) |
| **Repetição** | nova amostra de algo já classificado |
| **Não é cultura (descartar)** | o registro não é uma cultura do paciente |

**Ao escolher IRAS**, três coisas acontecem:

- O campo de observação vira **"observação para quem vai confirmar a IRAS"**. Escreva o que você
  viu (febre desde quando, que dispositivo, com quem conversou). O recado fica gravado,
  assinado e datado, e é o que a colega lê na aba Infecções.
- Se a topografia for **sítio cirúrgico (ISC)**, aparece a lista das **cirurgias do paciente**
  até 180 dias antes da coleta, com as da janela de vigilância primeiro. A cirurgia escolhida
  fica ligada ao caso, e a data da infecção passa a ser a da cirurgia (padrão da CCIH).
- Ao salvar, o aplicativo **abre uma suspeita de IRAS** na aba Infecções, com esta cultura já
  como agente. Se o mesmo episódio já tinha suspeita aberta por outro caminho (outra cultura,
  visita da UTI, pós-alta), ele **completa** o caso existente em vez de criar outro.

Lembre: classificar como IRAS é a **primeira assinatura**. A infecção só vira oficial quando
outra pessoa confirmar na aba Infecções.

## Parte 5 — A sugestão da análise noturna (IA)

Quando a CCIH liga a **análise noturna** (em Configurações), o aplicativo envia, ao fim do
dia, as **culturas positivas pendentes dos últimos 20 dias** para um computador com
inteligência artificial (IA) que roda fora do hospital. O envio vai **sem identificação** — sem
nome, prontuário ou datas reais — e **cifrado** (embaralhado com uma chave que só a CCIH tem).

Lá, cada cultura passa pelo **fluxograma da Anvisa** do material correspondente: sangue →
corrente sanguínea; urina → infecção urinária; material respiratório → pneumonia; ferida →
sítio cirúrgico. De manhã, o aplicativo busca as respostas sozinho e mostra, no detalhe da
cultura, o bloco **"🤖 Sugestão da análise noturna"**, com:

- a conclusão: **Sugere CONFIRMAR**, **Sugere DESCARTAR** ou **INCERTO — a equipe decide**;
- a tabela das perguntas do fluxograma, quem respondeu (o banco ou o modelo lendo o texto), a
  resposta e o trecho da evolução que sustenta;
- às vezes, a **classificação sugerida** da cultura.

**É uma sugestão, não uma classificação.** O aplicativo nunca classifica sozinho a partir
dela. Use-a como uma segunda leitura: se a IA aponta um trecho que você não tinha visto, leia;
se discorda dela, vale a sua decisão.

## Parte 6 — Exemplos

**Exemplo inventado.** Urocultura com *Escherichia coli* > 100.000 UFC/mL, Unidade 4, coleta
no 8º dia de internação. A evolução fala em "SVD desde a admissão, febre 38,6 °C, dor
suprapúbica". A sugestão da análise noturna diz "Sugere CONFIRMAR". Você classifica como
**IRAS**, topografia "ITU associada a cateter vesical", dispositivo **SVD**, e escreve na
observação "febre em D7, SVD desde D1". Salva. A suspeita aparece na aba Infecções.

**Outro exemplo inventado.** Hemocultura com estafilococo coagulase-negativo em uma única
amostra, colhida no 5º dia, sem febre registrada e sem cateter central. A IA diz "INCERTO". Você
classifica como **Contaminação** — é o caso típico de germe da pele entrando no frasco.

## Parte 7 — Erros comuns e como evitar

- **Classificar pela cultura, sem ler o contexto.** Cultura positiva não é infecção. Leia o
  dia da internação, a evolução e o dispositivo antes.
- **Classificar cada amostra repetida separadamente.** Use a linha agrupada: uma
  classificação para o episódio inteiro.
- **Deixar a observação em branco ao abrir IRAS.** Quem confirma vai precisar refazer o seu
  raciocínio. Duas linhas economizam meia hora.
- **Esquecer a cirurgia na ISC.** Sem a cirurgia ligada, a infecção não entra certo nos
  relatórios de sítio cirúrgico.
- **Seguir a IA sem conferir.** Ela erra, principalmente quando a evolução é curta ou
  ambígua. A decisão é sempre da equipe.
- **Achar que a cultura "sumiu".** Ela pode ter ido para "triagem". Mude o filtro Status para
  "triagem" ou "todas".

## Parte 8 — Em uma frase

*O aplicativo tira da fila o que não exige julgamento; a equipe classifica o resto lendo o
contexto, com a sugestão da IA como segunda leitura — e cada cultura classificada como IRAS
abre uma suspeita que outra pessoa confirma.*
