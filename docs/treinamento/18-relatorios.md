# Aba Relatórios — os números da CCIH prontos para ler, imprimir e exportar

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Relatórios**. Leia
antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Tudo o que a equipe faz nas outras abas (revisar culturas, confirmar infecções, avaliar
antibióticos, acompanhar cirurgias) vira **número**. E a CCIH precisa desses números o tempo
todo: para a notificação mensal à Anvisa, para responder à direção, para mostrar a um setor
como ele está, para o relatório anual.

Antes, isso era feito à mão, em planilhas, contando linha por linha. Além de lento, cada
pessoa contava de um jeito, e o número de um mês não batia com o do outro. A aba Relatórios
resolve as duas coisas: os relatórios saem **prontos**, calculados do **mesmo banco** que a
equipe revisou, sempre pela **mesma regra**. Se o número parece estranho, o problema está no
dado (uma cultura não revisada, uma infecção não digitada), e não na conta.

## Parte 2 — De onde vêm os dados

A aba não tem dado próprio. Ela lê o que já está no banco: culturas e antibiogramas,
infecções confirmadas, internações e passagens por setor, antibióticos, isolamentos,
cirurgias e vigilância pós-alta, higiene das mãos, protocolo de sepse, notificações do SINAN.
Se a importação do dia ou da semana atrasou, o relatório sai incompleto. Por isso, antes de
gerar um relatório oficial, confira a **Conferência das cargas** na aba Importar.

Dois cuidados que valem para as infecções:

- Casos **indeterminados** (do sistema antigo, nunca verificados) ficam fora de toda conta.
- A partir de **01/07/2026**, para os indicadores, só conta a infecção **digitada no Tasy**;
  antes dessa data, valem as confirmadas. O relatório mostra essa separação numa linha
  própria ("Válidas para os indicadores").

## Parte 3 — Como a tela é organizada

A aba tem duas partes, uma embaixo da outra.

### 1. Relatórios padrão

Uma linha de escolhas e dois botões:

- **o relatório** (lista abaixo);
- **o escopo**: o **hospital inteiro**, um **grupo de setores** (os grupos são cadastrados em
  Configurações, por exemplo "UTIs" ou "Clínicas cirúrgicas") ou **um setor**. Só aparecem
  setores que têm dados em uso;
- **o período**, de e até. Já vem preenchido com o **mês anterior fechado**;
- **Gerar** mostra o relatório na tela;
- **🖨 Imprimir** abre a versão para impressão, com o título, o escopo, o período, a data e
  quem gerou. Para guardar em PDF, escolha "Salvar como PDF" na janela de impressão.

| Relatório | O que traz |
|---|---|
| **IRAS do período** | panorama (confirmadas, digitadas, válidas, em investigação, associadas a dispositivo, densidade por 1.000 pacientes-dia), por topografia, por setor, germes mais frequentes, taxas por 1.000 dias de dispositivo e inconsistências a corrigir |
| **Perfil microbiológico e resistência** | germes mais frequentes, por material, multirresistentes por mecanismo e por mês |
| **Higiene das mãos** | adesão por setor, por categoria profissional e pelos 5 momentos da OMS |
| **Antibióticos (stewardship)** | uso medido em DOT, resultado das avaliações da CCIH e recomendações |
| **Isolamentos e precauções** | por tipo de precaução e por motivo |
| **Protocolo de sepse** | panorama, por setor, por foco e desfecho |
| **ISC e vigilância pós-alta** | desempenho da vigilância, por tipo de cirurgia, situação e tipo de ISC |
| **ISC — procedimentos de notificação à Anvisa** | os seis procedimentos acompanhados pela Anvisa, com a lista de problemas a resolver antes de notificar |
| **Relatório ANVISA (notificação mensal)** | só os números que vão para os formulários da Anvisa: ISC de 30 e de 90 dias, UTI adulto e neonatal |
| **Doenças de notificação compulsória (SINAN)** | as notificações importadas do SINAN no período |
| **Resumo executivo** | os principais números dos outros relatórios reunidos num só |

O **pacientes-dia** (soma dos dias que todos passaram internados) do hospital vem das
**passagens por setor**. Quando o escopo é um setor e não há censo por setor, o relatório
avisa que não dá para calcular a taxa daquele setor: mostra a contagem, não a densidade.

### 2. Relatório microbiológico

É o relatório "de pesquisa", com muitos filtros: **De / Até**, **Setor**, **Material**,
**Sítio**, **Microrganismo**, **Resistência** (qualquer, só multirresistentes, ou um mecanismo
específico), **Classificação** da CCIH (inclusive "pendentes de revisão"), **Resultado** (só o
que pode ser infecção, ou incluir negativas, colonização e controles), a caixa **🩸 sepse
confirmada** e um campo **Buscar**.

Ele mostra números de resumo, o **Antibiograma acumulado do filtro** (para cada antibiótico,
quantos testados, quantos S, I e R, e o **%S**, percentual de sensível) e a lista dos
**Isolados**. O %S é calculado só sobre culturas com o painel completo de sensibilidade; os
laudos que trazem apenas a lista dos antibióticos resistentes aparecem numa tabela à parte.
O botão **Exportar resultado (Excel)** leva tudo para uma planilha.

> O consolidado anual ou semestral das IRAS, no formato entregue à direção, fica numa aba
> separada, **Perfil micro**, com uma caixa para as conclusões da CCIH que entram na
> impressão.

## Parte 4 — Passo a passo

**Um relatório padrão:**

1. Escolha o relatório.
2. Escolha o escopo. Para a notificação à Anvisa, use o hospital inteiro.
3. Confira o período (o padrão é o mês anterior).
4. Clique **Gerar** e leia na tela. Procure a seção **Inconsistências a corrigir**, quando
   houver.
5. Corrija o que for preciso nas abas de origem (Infecções, Culturas) e gere de novo.
6. Clique **🖨 Imprimir** e salve como PDF ou imprima.

**Um perfil de resistência de um setor:**

1. No relatório microbiológico, ponha o período (por exemplo, os últimos 12 meses).
2. Escolha o setor e deixe **Resultado** em "só o que pode ser infecção".
3. Se quiser só um germe, escolha-o em **Microrganismo**.
4. Leia o antibiograma acumulado e, se precisar, **Exportar resultado (Excel)**.

## Parte 5 — Exemplos

**Exemplo inventado.** A coordenadora da UTI pede "como foram as infecções do CTI no
trimestre". A técnica escolhe **IRAS do período**, o setor CTI e as datas do trimestre, clica
Gerar e vê: 9 IRAS, 7 associadas a dispositivo, taxas por 1.000 dias de ventilação, cateter e
sonda. Há uma linha em **Inconsistências a corrigir**: um caso com topografia "pneumonia não
associada à VM" mas com ventilação anotada. Ela corrige o caso na aba Infecções, gera de novo e
imprime.

**Outro exemplo inventado.** A CCIH quer saber se vale usar um antibiótico como empírico para
infecção urinária na clínica médica. No relatório microbiológico: últimos 12 meses, setor
clínica médica, material urina, só o que pode ser infecção. O antibiograma acumulado mostra
%S de cada antibiótico para os germes do filtro. A decisão de conduta continua sendo da CCIH,
pelos protocolos validados.

## Parte 6 — Erros comuns e como evitar

- **Gerar o relatório do mês antes de fechar as filas.** Culturas sem revisão e infecções não
  digitadas ficam fora ou mal classificadas. Feche as filas primeiro.
- **Esquecer que só a infecção digitada conta.** Desde 01/07/2026, confirmada e não digitada
  não entra nos indicadores.
- **Comparar setor com hospital sem denominador.** Sem pacientes-dia do setor, o número do
  setor é contagem, não taxa.
- **Ler o %S de poucos isolados.** Com três ou quatro culturas, o percentual muda muito com um
  caso a mais. Olhe a coluna "Testados".
- **Imprimir com pop-up bloqueado.** Se nada abrir, libere as janelas para o aplicativo no
  navegador.

## Parte 7 — Em uma frase

*A aba Relatórios calcula, do mesmo banco que a equipe revisou e sempre pela mesma regra, os
relatórios padrão por setor, grupo ou hospital no período escolhido, e o relatório
microbiológico com filtros e antibiograma acumulado; tudo vai para a tela, a impressão ou o
Excel.*
