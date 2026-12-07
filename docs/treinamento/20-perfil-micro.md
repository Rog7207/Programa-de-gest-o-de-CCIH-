# Aba Perfil micro — quais germes causam nossas infecções e a que eles resistem

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Perfil micro**.
Leia antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Quando um paciente começa a ter febre no hospital, o médico quase nunca sabe, naquele
momento, qual bactéria está causando a infecção. A cultura leva dois a cinco dias. Até lá,
ele escolhe o antibiótico "no escuro" — o chamado tratamento **empírico**. Essa escolha só é
boa se o hospital souber **quais germes costumam causar as suas infecções** e **a quais
antibióticos eles estão resistindo**.

Essa informação tem nome: **perfil microbiológico**. Ele serve para:

- revisar os **protocolos de antibiótico** (se a *Klebsiella* das nossas UTIs passou a
  resistir ao meropenem, o protocolo precisa saber);
- decidir **isolamentos** e onde reforçar a prevenção;
- perceber, de um semestre para outro, que uma bactéria multirresistente está **crescendo**
  num setor;
- prestar contas à comissão e à direção, com um documento anual ou semestral.

A aba **Perfil micro** monta esse documento sozinha, a partir do que a equipe já revisou e
classificou nas outras abas. Ninguém precisa contar nada à mão.

## Parte 2 — De onde vêm os dados

O perfil não inventa nada: ele junta quatro coisas que já estão no banco.

1. **Culturas e antibiogramas** — vêm do laboratório pela aba Importar. Cada linha do
   antibiograma diz se o germe foi **S** (sensível), **I** (intermediário) ou **R**
   (resistente) a um antibiótico.
2. **A classificação da CCIH** — na aba Culturas (ou Pendências), a equipe marca cada cultura
   positiva: IRAS, presente na admissão, colonização, contaminação… E na aba Infecções, ao
   confirmar uma infecção, escolhe-se a cultura que é o **agente**. É isso que diz ao perfil
   "este germe causou uma IRAS".
3. **Os casos de IRAS** — com setor, topografia (o sítio da infecção) e data.
4. **As internações** — para calcular "IRAS por 100 internações".

O perfil lê também o **arquivo morto** (os anos antigos guardados à parte), então dá para
comparar com anos passados.

Uma consequência importante: **o perfil só é tão bom quanto a revisão**. Cultura que ninguém
classificou não entra nas tabelas de IRAS. O consolidado lê os casos do banco como eles
estão — por isso, antes de gerar o documento de um período, a fila daquele período (culturas a
revisar e suspeitas a confirmar) deve estar resolvida.

## Parte 3 — Como a tela é organizada

A aba abre com o título **"Perfil microbiológico das IRAS"** e um cartão, **"Gerar o
consolidado"**, com:

| Campo | Para que serve |
|---|---|
| **de** / **até** | o primeiro e o último ano do período (só aparecem anos que têm cultura no banco) |
| **colunas por semestre** / **colunas por ano** | a "fatia" de cada coluna das tabelas. Por semestre, no máximo 4 anos (8 colunas) |
| **Gerar** | monta o documento na tela |
| **🖨 Imprimir** | abre a impressão (dá para salvar em PDF) |
| **Conclusões da CCIH** | uma caixa de texto livre; o que você escrever entra no fim da impressão |

O texto das conclusões fica guardado **no navegador daquele computador**, separado por
período. Se você abrir o mesmo período em outro computador, a caixa vem vazia.

## Parte 4 — O que o documento traz

Depois de **Gerar**, aparecem as seções, na ordem em que vão para o papel:

1. **Escopo e fontes** — o período e de onde saíram os números.
2. **Panorama das IRAS por setor** — quantas IRAS cada setor teve em cada coluna, mais as
   internações iniciadas e a linha **"IRAS por 100 internações"**. Logo abaixo, a
   **positividade microbiológica**: quantas IRAS tiveram germe identificado.
3. **Agentes isolados nas IRAS** — os germes mais frequentes (os 20 primeiros; o resto vira
   "Outros") e a divisão em Gram-negativos, Gram-positivos e fungos.
4. **Agentes por sítio** — para cada topografia, quantos casos e os três germes principais.
   Em seguida vem a **cobertura microbiológica**: quantas IRAS de cada sítio têm cultura
   ligada. O aplicativo liga a infecção às culturas do mesmo paciente com germe, até **3 dias**
   antes ou depois da data da infecção, cujo material combina com o sítio (a hemocultura vale
   para qualquer sítio). Corrente sanguínea e pneumonia são colhidas no hospital, então a
   **falta** de cultura ali é falha a investigar; em sítio cirúrgico e urinária a cultura
   costuma ser feita fora, e a falta é esperada.
   Quando há algo a conferir, aparecem listas extras: caso cujo agente **diverge** da cultura
   ligada, IPCS/pneumonia **sem cultura**, e casos cujo agente foi **corrigido** pela cultura.
5. **Cepas multirresistentes nas IRAS** — agrupadas por germe, resistência e setor
   ("*Acinetobacter* resistente a carbapenêmicos, CTI, 4 amostras").
6. **Antibiograma cumulativo das IRAS** — uma tabela por grupo de germes.
7. **Resistência de todos os isolados** — as mesmas tabelas, agora com todas as culturas
   positivas do período (fora água, leite e o que não é cultura), não só as de IRAS.
8. **Considerações e limitações.**

### Como ler as tabelas de resistência

São quatro grupos, cada um com seu painel de antibióticos: **enterobactérias** (*E. coli*,
*Klebsiella*…), **não fermentadores** (*Pseudomonas*, *Acinetobacter*…), ***Staphylococcus
aureus*** e **enterococos**. Cada linha é uma espécie; cada coluna, um antibiótico.

A célula diz **a porcentagem de isolados resistentes** e, entre parênteses, quantos foram
testados: "38% (n=16)". As cores ajudam: **verde** abaixo de 20% de resistência, **laranja**
de 20% a 49%, **vermelho** 50% ou mais. Um traço (—) quer dizer que nenhum isolado daquela
espécie teve aquele antibiótico testado.

Atenção a duas coisas que o próprio documento avisa: linha com **n menor que 10** é só
exploratória (amostra pequena); e a conta é **por isolado, não por paciente** — o mesmo
paciente com várias culturas pode pesar demais numa espécie rara.

### E o "Relatório microbiológico"?

Na aba **Relatórios** existe outra ferramenta, o **Relatório microbiológico**: uma lista de
culturas com filtros (período, setor, material, germe, resistência, classificação) e um
**antibiograma acumulado do filtro**, que mostra a porcentagem de **sensíveis** (%S), não de
resistentes. Ele serve para perguntas rápidas ("como está a *Pseudomonas* do CTI este ano?") e
exporta para Excel. O Perfil micro é o documento formal, com períodos lado a lado.

## Parte 5 — Passo a passo

1. Confirme com a equipe que as culturas e as suspeitas do período foram revisadas.
2. Abra a aba **Perfil micro**.
3. Escolha **de** e **até** e a granularidade. Para o relatório anual, um ano só com
   "colunas por semestre"; para comparar anos, vários anos com "colunas por ano".
4. Clique **Gerar** e leia o documento de cima para baixo.
5. Olhe as listas de conferência (divergências, IPCS/pneumonia sem cultura). Se houver erro,
   corrija na ficha do paciente ou na aba Infecções e gere de novo.
6. Discuta os números com a equipe e escreva as **Conclusões da CCIH**.
7. **🖨 Imprimir** e salve em PDF.

## Parte 6 — Exemplos inventados

**Exemplo 1.** No relatório de um ano qualquer, por semestre, a linha *Klebsiella pneumoniae*
na coluna Meropenem mostra "12% (n=25)" no 1º semestre (verde) e "35% (n=20)" no 2º
(laranja). Na seção de multirresistentes aparece "*Klebsiella*, resistente a carbapenêmicos,
UTI adulto, 6 amostras". A conclusão escrita: *"Aumento de Klebsiella resistente a
carbapenêmicos na UTI adulto no 2º semestre; reforçar precaução de contato e revisar o
protocolo empírico de sepse hospitalar."*

**Exemplo 2.** A lista "IPCS/pneumonia sem cultura vinculada" traz uma IPCS de um paciente
inventado. Ao abrir a ficha, a equipe vê que a hemocultura foi colhida 5 dias antes da data
registrada da infecção — fora da janela de 3 dias. A data da infecção estava errada; corrigida
na ficha, o caso deixa a lista na próxima geração.

## Parte 7 — Erros comuns e como evitar

- **Gerar antes de fechar a fila.** Culturas sem classificação e suspeitas abertas deixam o
  perfil incompleto ou impreciso. Feche o período primeiro.
- **Tirar conclusão de n pequeno.** "100% (n=2)" não é tendência. Respeite o aviso de n<10.
- **Confundir %R com %S.** O Perfil micro mostra **resistência**; o Relatório microbiológico
  mostra **sensibilidade**. 30% de resistência é 70% de sensibilidade.
- **Achar que célula vazia é sensível.** Vazio é "não testado" ou "sem antibiograma
  vinculado" — o documento informa a cobertura.
- **Perder as conclusões.** Elas ficam no navegador de um computador só. Imprima em PDF assim
  que terminar.
- **Espalhar o impresso.** As tabelas de conferência trazem prontuário. É documento interno
  da CCIH.

## Parte 8 — Em uma frase

*O Perfil micro transforma as culturas que a equipe classificou num documento que diz quais
germes causam as nossas IRAS e a que antibióticos eles resistem — e ele é tão confiável
quanto a revisão feita antes.*
