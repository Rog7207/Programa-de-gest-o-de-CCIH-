# Aba Sepse — os indicadores do protocolo de sepse

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Sepse**. Leia antes
o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

**Sepse** é a resposta desregulada do corpo a uma infecção: a infecção, que começou num pulmão,
numa urina ou numa ferida, passa a comprometer a pressão, os rins, a respiração, a
consciência. É uma das principais causas de morte em hospital, e o que mais pesa no desfecho é
o **tempo**. Cada hora de atraso no antibiótico aumenta a chance de óbito.

Por isso o hospital tem um **protocolo de sepse**: quando a enfermagem percebe sinais de
alerta, usando o **NEWS** (um escore de alerta precoce que soma pontos de pressão,
frequência cardíaca, respiração, temperatura, oxigenação e consciência), abre o protocolo,
chama o médico e corre contra o relógio. O conjunto de medidas da primeira hora se chama
**bundle**: colher hemoculturas **antes** do antibiótico, dar o antibiótico em até 1 hora,
dosar o lactato, fazer a expansão com soro, medir a urina, ajustar o oxigênio e reavaliar o
paciente na 1ª e na 3ª hora.

Quem conduz o protocolo e preenche a ficha são os **enfermeiros**. A CCIH não abre o protocolo
nem decide a conduta à beira do leito: ela **acompanha os indicadores** para mostrar onde o
processo trava (o antibiótico atrasa? o lactato não é colhido? um setor vai pior que os
outros?) e cruza os casos com as culturas para saber quais germes causam sepse no hospital.

## Parte 2 — De onde vêm os dados

Os enfermeiros registram cada protocolo numa **planilha própria**, a "Ficha de investigação —
Sepse". Periodicamente, a CCIH importa essa planilha na aba **Importar**, escolhendo o tipo
**"Protocolo de sepse"**. Enquanto nada for importado, a aba Sepse mostra só um aviso
explicando isso.

Duas coisas importantes sobre essa planilha:

1. **O aplicativo recalcula os tempos.** Na planilha original, algumas colunas de tempo foram
   digitadas à mão e outras são fórmulas, nem sempre certas. O aplicativo ignora essas colunas
   e calcula tudo de novo a partir dos **horários registrados** (hora do NEWS, da reavaliação
   do enfermeiro, da prescrição, da chegada do médico, do antibiótico). Por isso os números
   podem diferir da planilha: é correção, não erro.
2. **Respostas em branco não entram na conta.** Se o campo "lactato na 1ª hora" ficou vazio, o
   caso não conta nem como acerto nem como falha naquela etapa: fica fora do denominador, e a
   tela mostra quantos ficaram "sem registro". Contar o vazio como falha puniria o setor por
   falha de anotação; contar como acerto esconderia o problema.

Casos marcados na planilha com uma **nota de exclusão dos indicadores** saem dos números.

## Parte 3 — Como a tela é organizada

No alto fica a barra de filtros:

| Filtro | O que faz |
|---|---|
| **De / Até** | período pela data do protocolo (vem preenchido com o primeiro e o último caso) |
| **Setor** | um setor ou todos |
| **População** | todos os protocolos abertos, só sepse confirmada ou só sepse descartada |
| **Série** | os gráficos agrupados por mês, semestre ou ano |
| **Culturas em** | janela, em dias antes e depois da abertura do protocolo, para ligar as culturas do paciente (± 2, 3, 7 ou 14 dias) |

O botão **Exportar indicadores (Excel)** gera a planilha com os números do filtro.

Abaixo, a tela mostra, em ordem:

1. **Seis números**: protocolos abertos, sepse confirmada (com o percentual), bundle completo,
   antibiótico em até 1 hora, letalidade entre os confirmados e óbitos no período.
2. **Indicadores de processo — bundle da 1ª hora**: uma barra por etapa (SBAR, hemoculturas
   antes do antibiótico, antibiótico em até 1 hora, lactato, expansão volêmica, débito
   urinário, oxigênio, reavaliação na 1ª e na 3ª hora, bundle completo). Cores: **verde** a
   partir de 80%, **amarelo** de 60% a 79%, **vermelho** abaixo de 60%. Ao lado, quantos
   "sim" sobre quantos respondidos e quantos sem registro.
3. **Antibiótico: o que foi registrado**: o campo do horário do antibiótico muitas vezes
   recebe um texto ("manteve", "não foi administrado") em vez da hora. Esta tabela mostra
   quantos casos têm horário de verdade, porque só neles dá para medir o tempo.
4. **Tempos do protocolo**: mediana, média e máximo, em minutos, de NEWS até a reavaliação
   do enfermeiro, da reavaliação até a prescrição, do NEWS até a chegada do médico e do NEWS
   até o antibiótico. A **mediana** é o valor do meio: metade dos casos foi mais rápida,
   metade mais lenta. Ela é melhor que a média porque um caso extremo não a distorce.
5. **Gráficos** ao longo do tempo: protocolos abertos, bundle completo, etapas, tempos
   medianos, letalidade, e as barras de **foco infeccioso** (pulmão, urina, abdome…).
6. **Perfil microbiológico por sítio — IRAS × presente na admissão**: as culturas do mesmo
   paciente colhidas na janela escolhida, separadas pela classificação que a CCIH deu a cada
   uma. O que foi classificado como IRAS tem flora hospitalar; o que estava presente na
   admissão tem flora da comunidade. Essa separação ajuda a escolher o antibiótico empírico
   de cada foco. No fim, os mecanismos de resistência encontrados.
7. **Comparação entre setores**: protocolos, bundle completo, antibiótico em até 1 hora,
   mediana do NEWS ao antibiótico e letalidade. Percentuais abaixo de 60% ficam em vermelho.
8. **Casos**: a lista dos protocolos (até 200 na tela), com data, setor, NEWS, foco, sepse
   confirmada ou descartada, bundle, antibiótico em 1 hora, tempo até o antibiótico, desfecho
   e o motivo de não conformidade anotado pelo enfermeiro.

## Parte 4 — Passo a passo

1. Confirme na aba Importar que a planilha mais recente dos enfermeiros foi importada.
2. Na aba Sepse, ajuste o período (por exemplo, o trimestre) e deixe **População** em "todos
   os protocolos abertos" para os indicadores de processo.
3. Leia os números do topo e as barras do bundle. Anote as etapas em amarelo ou vermelho.
4. Na tabela de **Antibiótico: o que foi registrado**, veja quantos casos têm horário: se forem
   poucos, o tempo até o antibiótico representa só uma parte dos protocolos.
5. Na **Comparação entre setores**, procure o setor que destoa.
6. Para letalidade, troque a População para "apenas sepse confirmada".
7. Se for apresentar, use **Exportar indicadores (Excel)** ou o relatório padrão **Protocolo de
   sepse** da aba Relatórios, que imprime.

As culturas colhidas em torno de um protocolo levam o selo **🩸 sepse** nas outras telas e nunca
somem do relatório microbiológico, mesmo negativas: a ausência de germe também é resultado.

## Parte 5 — Exemplo

**Exemplo inventado.** No trimestre, a aba mostra 40 protocolos abertos, bundle completo em
52% e antibiótico em até 1 hora em 70%. A barra de **reavaliação na 3ª hora** está vermelha
(45%), com 6 casos sem registro. Na comparação entre setores, uma unidade de internação tem
mediana de 150 minutos do NEWS ao antibiótico, contra cerca de 50 nas demais. A lista de casos
dessa unidade mostra, no motivo de não conformidade, "atraso na farmácia" repetido. A CCIH
leva os números à coordenação de enfermagem e à farmácia; a conduta de melhoria é decidida
por elas.

## Parte 6 — Erros comuns e como evitar

- **Comparar com o número da planilha dos enfermeiros e achar que o aplicativo errou.** Ele
  recalcula dos horários; a diferença costuma ser correção de fórmula ou de digitação.
- **Ler o tempo até o antibiótico sem olhar o denominador.** Ele vale só para os casos com
  horário registrado.
- **Calcular letalidade com todos os protocolos.** A letalidade da tela é entre os casos de
  sepse **confirmada**.
- **Usar a aba como fila de trabalho.** Ela é de indicadores. Não há nada a confirmar aqui: a
  infecção do paciente segue o caminho normal pelas abas Culturas e Infecções.
- **Esperar o slide de sepse na Reunião.** Por decisão da CCIH, ele saiu da apresentação; os
  números ficam nesta aba e no relatório padrão.

## Parte 7 — Em uma frase

*A aba Sepse lê a ficha dos enfermeiros, recalcula os tempos a partir dos horários, mede cada
etapa do bundle da primeira hora sem contar o vazio como acerto nem como erro, compara os
setores e mostra quais germes causam sepse, separando a infecção hospitalar da que veio de
fora.*
