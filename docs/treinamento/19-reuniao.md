# Aba Reunião CCIH — os indicadores do mês em forma de apresentação

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Reunião CCIH**.
Leia antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Todo mês a Comissão de Controle de Infecção se reúne para olhar os números: quantas
infecções houve, onde, por quais germes, quanto antibiótico se usou, como está a higiene das
mãos, se os pacientes operados voltaram com infecção. É nessa reunião que se decide o que
mudar: reforçar um bundle numa UTI, rever um protocolo, chamar um setor para conversar.

A aba Reunião CCIH monta essa apresentação **sozinha**, do mesmo banco que a equipe revisou,
**na ordem decidida pela CCIH** e sempre com as **mesmas regras**. Assim a reunião discute o
que fazer, e não de onde veio o número. A equipe só precisa fechar as filas do mês antes.

## Parte 2 — As regras que valem para todos os slides

- **Mês de referência** é o **último mês fechado**. Em dezembro, a reunião mostra novembro.
- **Só contam IRAS confirmadas com a segunda assinatura registrada no aplicativo.**
  Suspeitas, descartadas, casos indeterminados e casos que vieram **só do Tasy**, sem passar
  pela confirmação no aplicativo, ficam fora. A base histórica (antes de 07/2026) foi validada
  no sistema anterior e continua contando.
- **A infecção de sítio cirúrgico (ISC) entra com um mês de atraso.** A vigilância pós-alta
  telefona ao paciente 30 dias depois da cirurgia; por isso, na reunião de dezembro (dados de
  novembro), as ISC mostradas são das **cirurgias de outubro**.
- **Pacientes-dia do hospital** vêm das **passagens por setor** (relatório 2536 do Tasy). Os da
  UTI vêm do censo diário de invasividade (o **NISS**, relatório 3066). Se o NISS do mês
  estiver incompleto, o consumo de antibióticos da UTI usa as passagens da UTI (com aviso) e a
  densidade de dispositivos não é calculada.

## Parte 3 — Como a tela é organizada

Um slide por vez, com os botões **‹ Anterior** e **Próximo ›** (as setas do teclado também
funcionam) e o contador de slides. O botão **⬇ Exportar PDF (todos os slides)** abre a
impressão com um slide por página A4 deitada; escolha "Salvar como PDF".

A ordem dos slides:

| # | Slide | O que mostra |
|---|---|---|
| 1 | **IRAS do mês** | taxa por 1.000 pacientes-dia (exceto ISC), número de IRAS confirmadas, ISC das cirurgias do mês anterior e barras por sítio |
| 2 | **IRAS por mês — últimos 12 meses** | colunas, uma por mês; no mês de referência a ISC ainda não está somada |
| 3 | **Dispositivos** (CTI) | densidade de IRAS por 1.000 dias de dispositivo, o mês ao lado dos 6 meses anteriores |
| 3b | **Comparação com benchmarks externos** | o trimestre fechado do hospital ao lado das referências nacionais e internacionais |
| 4 | **Multirresistentes em IRAS** | germe, resistência, setor e número de isolados no trimestre |
| 5 | **Consumo de antibióticos** | DOT e DDD por 1.000 pacientes-dia, desde janeiro |
| 6 | **Avaliações de antibióticos na UTI adulto** | o que a visita registrou no miniapp |
| 7 | **Higiene de mãos** | adesão do trimestre pelos 5 momentos e por setor |
| 8 | **Vigilância pós-alta** | cirurgias do mês anterior: sob vigilância, contatos, respostas e ISC |
| — | **Isolamentos ativos hoje** | pacientes em precaução, por tipo |
| — | **Óbitos e permanência** | letalidade hospitalar e permanência média, 12 meses |
| — | **Doenças de notificação compulsória** | notificações do SINAN no mês e em 12 meses |

O slide de sepse foi retirado da reunião por decisão da CCIH; os indicadores do protocolo
ficam na aba Sepse.

### Slide 3 — dispositivos

A **densidade** é o número de infecções ligadas a um dispositivo dividido pelos dias de uso
dele, vezes 1.000 (PAV e ventilação mecânica, IPCS e cateter central, ITU e sonda vesical).
Com o NISS incompleto, a densidade **não aparece** e um aviso pede a importação completa. A
**taxa de utilização** saiu do slide até a CCIH conferir a importação do NISS.

### Slide 3b — benchmarks

**Benchmark** é uma referência externa para comparar. O slide põe o trimestre do hospital ao
lado de três fontes: a **Anvisa 2024** (média e percentis das UTIs adulto do Brasil), o **NHSN
2012** (UTIs de hospitais-escola dos Estados Unidos) e o **INICC 2015–20** (UTIs de 45 países).
**Percentil** é a posição numa fila: abaixo do P50 quer dizer melhor que metade das UTIs do
país. A cor mostra a posição: **verde** até o P50, **amarelo** entre P50 e P75, **laranja**
entre P75 e P90, **vermelho** acima do P90. Entram IPCS, PAV e ITU na UTI adulto, ISC
por 100 cirurgias de cada categoria, higiene das mãos (70% como patamar usual) e o DDD da UTI.
As referências ficam no rodapé; os números foram transcritos pela CCIH e devem ser conferidos.

### Slide 5 — consumo de antibióticos: DOT e DDD

São duas formas de medir quanto antibiótico se usa, sempre **por 1.000 pacientes-dia**, para
a UTI adulto (CTI) e para o hospital inteiro, mês a mês:

- **DOT (dias de terapia)**: cada dia em que um paciente recebeu um antibiótico conta 1. Dois
  antibióticos no mesmo dia contam 2. Sai sempre, das prescrições.
- **DDD (dose diária definida)**: a dose padrão de um adulto por dia, definida pela
  Organização Mundial da Saúde para cada antibiótico. Somam-se os gramas usados e divide-se pela
  DDD. Permite comparar com outros hospitais.

O DDD aparece de **dois jeitos**:

1. **Pela dose prescrita** — depende da dose, que só vem do relatório diário de prescrições do
   Tasy. O mês só mostra DDD quando **ao menos metade** dos dias de terapia tem dose que dá para
   converter; a coluna **"Dias com dose"** diz essa cobertura.
2. **Pela dispensação da farmácia** — a quantidade que a farmácia **entregou** (frascos,
   ampolas, comprimidos, bolsas) no mês, pelo relatório **2381** do Tasy, vezes a concentração
   de cada unidade, dividida pela DDD. Não depende da dose prescrita nem de saber quando o
   tratamento terminou. Por isso, **quando o mês tem o 2381 importado, é o consumo oficial**; o
   DDD das prescrições fica como comparação. O 2381 entra na rotina **mensal** da aba Importar.

A tabela de DDD e das apresentações da farmácia fica no `config.xlsx`, aba `ddd_antibioticos`.
Antimicrobianos dispensados que não estão nessa tabela **não contam** e são listados no
rodapé do slide, para a CCIH completar a tabela.

## Parte 4 — Passo a passo para preparar a reunião

1. Na primeira semana do mês, confirme na aba Importar que as cargas do mês fechado estão
   completas, inclusive as mensais: **NISS (3066)**, **dispensação da farmácia (2381)** e
   **NINDINET** do SINAN.
2. Feche a fila **A confirmar** da aba Infecções: suspeita sem segunda assinatura não entra.
3. Abra a aba Reunião CCIH e passe todos os slides. Leia os avisos em vermelho (NISS
   incompleto, meses sem dose).
4. No slide de benchmarks, confira os números das referências.
5. Clique **⬇ Exportar PDF (todos os slides)** e salve o arquivo para a reunião.

## Parte 5 — Exemplo

**Exemplo inventado.** Na reunião de março (dados de fevereiro), o slide 1 mostra 3,1 IRAS por
1.000 pacientes-dia e 4 ISC das cirurgias de janeiro. No slide 3, a densidade de PAV do mês
está bem acima da média dos 6 meses anteriores. No slide 3b, a PAV do trimestre aparece em
laranja (entre P75 e P90 da Anvisa). No slide 5, o DDD por dispensação da UTI subiu em
fevereiro e o rodapé lista um antimicrobiano fora da tabela de DDD. A comissão discute a PAV
com a equipe da UTI e pede a inclusão do medicamento na tabela.

## Parte 6 — Erros comuns e como evitar

- **Montar a reunião com a fila de confirmação aberta.** As IRAS sem segunda assinatura não
  aparecem, e o mês parece melhor do que foi.
- **Estranhar que a ISC "sumiu" do mês de referência.** Ela entra no mês seguinte, pela regra
  dos 30 dias.
- **Esquecer o NISS ou o 2381.** Sem o NISS completo, não há densidade; sem o 2381, não há
  DDD por dispensação.
- **Comparar DOT com DDD.** Medem coisas diferentes; compare cada um com ele mesmo ao longo dos
  meses.
- **Apresentar benchmark sem conferir.** As referências foram transcritas à mão.

## Parte 7 — Em uma frase

*A aba Reunião CCIH monta sozinha, na ordem decidida pela comissão, os slides do último mês
fechado, contando só infecções com segunda assinatura, a ISC com um mês de atraso, o consumo
de antibióticos em DOT e DDD (pela prescrição e pela dispensação da farmácia) e a comparação
com referências externas, pronta para exportar em PDF.*
