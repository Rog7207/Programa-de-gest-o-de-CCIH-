# Aplicativo CCIH — Manual do usuário

*Versão de setembro/2026. Este manual acompanha o aplicativo e cresce com ele.*

---

## 1. Começando

1. Abra o **`index.html`** no Google Chrome ou Microsoft Edge (outros navegadores não têm
   acesso a pastas). Não há instalação.
2. **Identifique-se pelo nome** — ele assina tudo que você importar ou alterar na sessão.
3. **Aponte a pasta de dados** da CCIH (na rede do hospital). O app lembra as últimas
   pastas usadas. Na primeira vez numa pasta vazia, ele pergunta antes de criar o banco —
   se você esperava dados e a pasta veio vazia, escolheu a pasta errada: cancele.

Os dados são planilhas Excel dentro dessa pasta — dá para abrir qualquer uma no Excel para
conferir (só não edite com o app aberto ao mesmo tempo). O aplicativo em si não guarda
nada: atualizar o app **nunca toca nos dados**.

### Como atualizar o aplicativo

O app é composto por **4 itens**: `index.html` + as pastas `js/`, `css/` e `lib/`.
Para atualizar:

1. Baixe a versão atual em <https://github.com/Rog7207/Programa-de-gest-o-de-CCIH->
   (botão **Code → Download ZIP**) — o ZIP traz exatamente esses itens, na versão publicada.
2. Na pasta do aplicativo, **apague as pastas `js/` e `css/` antigas** e cole as novas por
   cima, junto com o `index.html` e a `lib/` (apagar antes garante espelho exato; copiar
   por cima poderia deixar arquivo velho órfão).
3. Abra o app e tecle **Ctrl+Shift+R** na primeira vez (limpa o cache do navegador).

Na primeira conexão, a versão nova **atualiza a estrutura do banco sozinha** — acrescenta
colunas e abas que ainda não existiam, preservando todos os dados.

**Regra de ouro: só para frente.** Nunca use uma versão antiga do app numa pasta de dados
que já foi aberta por versão mais nova — a antiga não conhece as colunas novas.

---

## 2. Cadastros e configurações

Tudo isto fica na aba **Configurações** — é o que você define uma vez (ou revisa de tempos
em tempos) e o resto do app passa a respeitar.

### Usuário

Seu nome **assina** tudo que você importa ou altera. Salve-o uma vez; fica guardado no
navegador daquele computador.

### Equipe e funções

Cadastre cada profissional da CCIH e marque **quais funções** ele exerce. Cada função pode
receber um **"a cada N dias"** — a periodicidade com que a fila daquela função deve ser
zerada.

- **Para que servem os nomes:** viram os **botões da tela de entrada**, padronizando a
  assinatura (acaba o "Rogerio" × "Rogério" contando como duas pessoas).
- **Para que servem os dias:** definem o **prazo de cada fila**. O prazo é *por função*, então
  a mesma pessoa pode ter "Detecção de IRAS a cada 1 dia" e "Visita à UTI a cada 2 dias".
  Deixe em branco quando a função não tem periodicidade fixa.

As funções são: Gestor, Entrada dos relatórios do Tasy, Detecção de IRAS (revisão de
culturas), Validação de IRAS (segunda assinatura), Vigilância pós-alta, Controle de
antibióticos, Visita à UTI, Controle de procedimentos invasivos, Investigação de surtos,
Identificação de isolamentos, Validação de isolamentos (infectologista, casos duvidosos) e
Auditoria de higiene das mãos.

Alguns perfis já entram no cartão com medidor automático; outros (validação de isolamentos —
que o infectologista faz **só nos casos duvidosos** — e controle de procedimentos invasivos)
por ora são **só cadastro** e ganham o medidor quando chegarmos à tela correspondente.

### Arquivo morto (anos antigos)

Para o banco do dia a dia não pesar, culturas, internações e cadastros de **antes do ano
passado** vão para a pasta `arquivo/` da pasta de dados (em 2026: tudo antes de 2025). Eles
continuam aparecendo na **ficha do paciente**, no **perfil** e no **relatório microbiológico** e
na **busca de pacientes**, mas não podem mais ser editados. Nunca vão para o arquivo: cultura
pendente ou ligada a IRAS, surto ou isolamento; internação sem alta; cadastro de quem aparece
em qualquer outra tabela.

**Quando:** uma vez por ano, em **março**, depois de fechado o relatório anual. **Como:**
Configurações → *Arquivo morto* → **Simular** (mostra quanto sai) → **Arquivar agora**. Peça a
todos que fechem o aplicativo antes. Há backup automático em `backups/arquivo-morto/`.

### Rotina da equipe (no Painel)

Esse cadastro alimenta o cartão **Rotina da equipe**, no Painel. Para cada função ele mostra
a fila, quem responde por ela e se está **em dia** ou **atrasada** para o prazo:

- **fila** (culturas a revisar, suspeitas a validar, isolamentos pendentes, cirurgias a
  contatar, surtos a investigar): atrasada quando o **item mais antigo** já passou do prazo;
- **cadência** (visita à UTI, auditoria de higiene, avaliação semanal de antibióticos):
  atrasada quando faz **mais tempo que o prazo desde a última vez**.

Duas regras importantes, decididas para a rotina do HNSC:

- **O relógio é a última carga, não o calendário.** As filas envelhecem até o dia dos dados
  mais recentes; entre uma carga e a próxima o painel **congela** nesse dia. A carga é
  **diária** (POP-01 do manual de procedimentos; era semanal até 10/11/2026) e a aba Importar
  mostra a **conferência das cargas** — o que já entrou hoje, nesta semana e neste mês. A
  data de referência ("Dados de: DD/MM") aparece no topo do cartão e é detectada sozinha,
  pela última importação.
- **Conta-se em dias úteis.** Sábado e domingo são sobreaviso e **não envelhecem** a fila:
  uma pendência de sexta para segunda conta como ~1 dia útil, não 3.

Se ninguém estiver cadastrado com função, o cartão não aparece. O **Gestor** entra só como
informativo — não é uma tarefa com fila.

### Grupos de setores

Junte setores em grupos ("UTIs", "Clínicas cirúrgicas") para os relatórios saírem por grupo,
além de por setor individual ou hospital inteiro.

### Rotina da instituição

Quatro listas que ligam/desligam o que é da sua CCIH (desligado = comportamento completo, de
fábrica):

- **Antibióticos avaliados** rotineiramente — quais entram na fila de avaliação e na página
  remota dos médicos;
- **Multirresistentes isolados** rotineiramente — quais mecanismos geram alerta de MDR no
  painel e pendência de isolamento;
- **Cirurgias com vigilância pós-alta** — quais categorias entram pré-marcadas na triagem da
  aba Pós-alta;
- **Germes que só viram surto com resistência** — bactérias muito frequentes (ex.: E. coli)
  só geram suspeita de surto quando há marcador de resistência; vazio = padrão (E. coli).

Ainda aqui ficam os **perfis de importação** (memorizam o layout de cada relatório, para não
remapear a cada vez) e a **auditoria de vocabulário** (junta termos quase iguais, como
"E. coli" e "Escherichia coli").

---

## 3. Importando dados

### O que pode ser importado (aba Importar)

| Tipo | O que traz | De onde vem |
|---|---|---|
| Culturas (laboratório) | exames, germes, antibiograma | planilha/PDF do laboratório |
| Internações (censo) | entradas, altas, setores, nomes, telefones | Tasy |
| Movimentação de pacientes (Tasy 2536) | identidade: completa nomes por prontuário (atendimento↔prontuário↔nome) | Tasy |
| Altas | fecha internações abertas | Tasy |
| Cirurgias realizadas | procedimentos, profilaxia | relatório do centro cirúrgico |
| Internados hoje (Tasy 2396) | setor e leito **atuais** de cada internação; passagem por setores | foto diária do Tasy — importada todo dia vira pacientes-dia por setor |
| Dispositivos invasivos | CVC/VM/SVD, instalação e retirada | Tasy |
| Pacientes em isolamento | foto de quem está isolado agora | Tasy |
| Óbitos | desfecho das internações | Tasy |
| Antibióticos prescritos (Tasy 2365) | prescrições **do dia** (validade 24 h), com dose e "Nr dia util" — é o que diz o que realmente correu e separa esquema antigo de novo | Tasy — **diário**, como o 2362 |
| Evoluções clínicas (Tasy) | foto do dia (ficha, UTI, sinais de infecção) **e** histórico acumulado para o dossiê de IA | recorte diário do Tasy |
| Sinais vitais (Tasy 2411) | medidas por atendimento (para a visita à UTI) | Tasy |
| IRAS do IMAS (Tasy 2485) | lista oficial de IRAS por classificação | Tasy |
| Invasividade — NISS (Tasy 3066) | pacientes-dia e dispositivos-dia por setor | Tasy (um por setor) |
| Notificações do SINAN (NINDINET) | agravo + datas, ligadas ao paciente (sem nome/CNS) | export .dbf do SINAN (CCIH/NHE) |
| Higiene das mãos | observações dos 5 momentos | miniapp |
| Protocolo de sepse | ficha dos enfermeiros | planilha própria |
| Casos de IRAS | migração de outro sistema | eventual |
| Catálogo de antimicrobianos | padronização da farmácia | farmácia |

### Como importar

**Arraste o arquivo** (ou clique para escolher) na aba Importar. O assistente tem 5 passos:
arquivo → tipo e cabeçalho → mapeamento de colunas → prévia e validação → gravação.

- **O app memoriza o layout**: na segunda vez que o mesmo relatório chegar, ele reconhece
  pelas colunas e sugere tudo sozinho. Mudou o layout no hospital? Ele pede o mapeamento
  uma vez e memoriza de novo.
- **Termos novos** (setor, germe, material que o app não conhece) aparecem para você
  decidir: termo novo, sinônimo de um existente, ou descarte. A decisão fica memorizada.
- **Importar pasta**: o botão "Importar pasta" varre uma pasta inteira e importa tudo que
  já tem layout memorizado — ideal para o lote diário de anexos.
- **Arquivos de miniapp entram sozinhos**, sem assistente (o cabeçalho já diz o que são).

### Ordem de importação (para o mínimo de erros e o máximo de dados)

**Regra de ouro:** vários relatórios descobrem o paciente **cruzando o número do
atendimento com o censo de internações**. Se o censo não foi importado antes, o
prontuário fica em branco e o registro aparece **sem paciente** (é o que acontece com a
*análise de antibióticos*, que vem por atendimento). Por isso: **o censo de internações
(2655, que substituiu o 50023 em 16/12/2026) entra sempre primeiro**, e a análise de antibióticos **depois** dele.

A aba Importar abre com a **Conferência das cargas**: cada relatório da rotina, na ordem
abaixo, com a data da última carga e a situação (✓ feita · ○ falta hoje · ⚠ atrasada). Toda
importação fica registrada em `cargas.xlsx` (data, hora, relatório, arquivo, linhas, quem). O
passo a passo de quem carrega está no **Manual de procedimentos** (POP-01 diário e POP-02
semanal).

**Todo dia, nesta ordem:**

1. **Internações — censo (Tasy 2655, antigo 50023)** — cria a identidade atendimento ↔ código da pessoa ↔ prontuário ↔ nome ↔ setor.
2. **Movimentação de pacientes / passagens entre setores (Tasy 2536)** — cada passagem por unidade com entrada e saída; completa a identidade (atendimento ↔ prontuário ↔ nome), inclusive de quem só passou pelo ambulatório. **De segunda a sexta**; na segunda, o período de sábado a segunda. É mais preciso que a foto (entrada e saída com hora): no período que ele cobre, as passagens da foto saem; a passagem que estava aberta no relatório anterior recebe a saída; passagens abertas esquecidas são fechadas.
3. **Internados hoje, com leito (Tasy 2396)** — atualiza setor/leito atuais e registra a passagem por setores dia a dia. *Reimporte antes de cada visita ao setor, não só uma vez ao dia.*
4. **Culturas** — do laboratório (ou do Tasy, se tiver prontuário).
5. **Evoluções (Tasy 2394)** — colunas "Ie evolucao clinica", "Dt evolucao", "Ds evolucao". *Atenção: o 2362 é a análise de antibióticos, não as evoluções.*
6. **Sinais vitais (Tasy 2411)** — uma linha por aferição (PA, FC, FR, temperatura, SatO2); alimenta a visita à UTI e os "vitais alterados" do dossiê.
7. **Isolamentos (Tasy 1042)**.
8. **Checklists de bundle — CVC/SVD (1116) e PAV (2166)** — reconhecidos sozinhos: uma linha
   por avaliação de checklist feita à beira do leito (atendimento, data/hora, avaliador,
   leito, setor). Entram em `dispositivos.xlsx`, aba `checklists`, sem duplicar; o prontuário
   vem do censo pelo atendimento. Aparecem na ficha do paciente e no cartão "Checklists de
   bundle" da aba UTI. Se o relatório vier só com o quadro "Taxa de conformidade" e nenhuma
   avaliação, o app avisa que veio vazio — confira período e filtro de setor no Tasy.
9. **Análise de antibióticos (Tasy 2362)** — vem por atendimento, por isso **depois** do censo. Traz só as prescrições iniciadas nos últimos 2 dias, com o fim **previsto**.
10. **Prescrições diárias de antimicrobianos (Tasy 2365)** — tipo "Antibióticos prescritos" (perfil "Antibióticos (1)"), mapeando também "Nr dia util" → "Dia de terapia (Tasy)". Uma linha por prescrição do dia, com dose: é o que diz quando um esquema **parou** e corta o fim previsto do 2362. Sem ele, um antibiótico suspenso e reiniciado dias depois aparece como um curso só, e a aba Antibióticos avisa que o diário está parado.

**Uma vez por semana, acrescente:**

- **Pacientes de alta — IMAS (391)**, últimos 30 dias — traz a **alta real** e a **data de
  nascimento**. Importe como tipo **"Internações (censo)"**; no mapeamento, "Unidade" → *Leito*.
- **Registro de Infecção Hospitalar (Tasy 1186)** — concilia o que a CCIH digitou no Tasy: marca
  os casos como digitados e traz como suspeita o que foi digitado lá sem passar pelo app.
  (O 2485 saiu da rotina, mas é ele que traz a topografia: importe-o quando o 1186 deixar
  suspeitas "Registrado no Tasy … topografia a preencher" — ele completa o sítio nelas, sem
  criar outro caso; a confirmação continua sendo sua.)
- **Cirurgias + telefones (Tasy 2550)**, **Profilaxia cirúrgica (Tasy 1714)** e **Óbitos (Tasy 836)**.

**Uma vez por mês, acrescente:**

- **Invasividade — NISS (Tasy 3066)** — **um relatório para o CTI e outro para a UTI neonatal**;
  independente, pode entrar a qualquer hora.
- **Consumo de antimicrobianos da farmácia (Tasy 2381)** — base do DDD por dispensação.
- **SINAN — export NINDINET** (.dbf).

> Resumindo a dependência: **2655 → 2536 → 2396 → (tudo que se liga ao paciente)**. O 3066 e
> o 2381 não dependem de ninguém. Internação só nasce do censo (2655/391): a foto e o 2536 não
> criam internação; setores de outro estabelecimento do mesmo Tasy são ignorados na entrada.

### Atualizações e reimportação — pode repetir sem medo

A regra geral do app é: **reimportar não duplica**. Cada tipo tem sua identidade
(nº do exame do laboratório, atendimento+data, etc.) e o que já existe é ignorado ou
atualizado. Na prática:

- **Períodos sobrepostos são bem-vindos** — exporte sempre "últimos 30 dias".
- **Internações**: reimportar atualiza alta, desfecho e setor das que mudaram.
- **Isolamentos**: cada lista importada é uma *foto de agora* — quem estava na foto
  anterior e sumiu tem a precaução encerrada automaticamente na data da foto.
- **Miniapp da UTI**: reexportar o mesmo dia substitui a visita (correções valem).
- O relatório original é sempre **arquivado** em `importados/AAAA-MM/` dentro da pasta de
  dados — nada se perde.

---

## 4. Culturas — triagem e revisão

Ao importar, o app **pré-classifica sozinho** o que não pede julgamento clínico:
cultura sem crescimento → **Negativa**; swab de vigilância e pesquisa de SGB →
**Colonização**; leite e água → controles. Essas ficam com status `triagem` e **fora do
painel** (há um seletor no relatório para vê-las quando quiser).

**Regra D1–D3 (presente na admissão):** cultura positiva colhida **até o 3º dia** da
internação entra automaticamente como **Presente na admissão** (status `triagem`, com o
motivo "regra D1–D3: coleta em D2"), porque a cultura pedida na emergência costuma ser
colhida ou chegar ao internista só no 2º–3º dia. **Exceções**, que continuam pendentes com o
motivo em destaque: **readmissão** (alta há 30 dias ou menos) e **cirurgia** nos 90 dias
anteriores à coleta. No histórico, a regra concordou com a CCIH em 93% das culturas de
D1–D3 e, com as exceções, deixaria passar 3,6% das IRAS. Ela continua no painel e no perfil
microbiológico (é infecção do paciente) e é reversível na revisão. **Multirresistentes
classificados pela regra continuam na tela de isolamentos.** Para aplicar às culturas já
pendentes: `node scripts/aplicar-regra-admissao.js` (simula; `--aplicar` grava com backup).

O que sobra na **fila de revisão** (aba Culturas) é o que pode ser infecção. Clique na
linha: o detalhe abre embaixo dela, com antibiograma e o botão "Ver ficha do paciente".
Classifique: Presente na admissão / IRAS (pede topografia e dispositivo) / Colonização /
Contaminação / Repetição / Não é cultura.

- **Amostras repetidas viram uma linha só**: o mesmo paciente com o mesmo germe no mesmo
  material em até 14 dias aparece como "Hemocultura (2 amostras)". O detalhe lista todas
  as amostras e **uma classificação vale para todas** — é a mesma infecção, não duas.
  Se as amostras já tinham classificações diferentes, a linha avisa "⚠ divergente" para
  a CCIH escolher uma. O mesmo agrupamento vale para as pendências de isolamento.

- Classificar como **IRAS abre uma suspeita de notificação** — que só vira notificação
  oficial depois que *outro profissional* confirmar (ver seção 7). Abaixo da classificação
  há um campo **"observação para quem vai validar"**: escreva ali o que viu (febre desde
  quando, dispositivo, conversa com a equipe). O recado fica gravado na cultura, datado e
  assinado, e entra no diário do caso de IRAS — é o que quem confirma lê na aba Infecções.
  Quando a topografia é **ISC**, aparece também a lista das **cirurgias do paciente** até 180
  dias antes da coleta (as da janela de 30/90 dias primeiro, pré-selecionada quando é uma só):
  a escolhida fica ligada ao caso e marcada como ISC, e a data da infecção passa a ser a da
  cirurgia — o mesmo que a aba Infecções faz.
- **A evolução do Tasy é lida**: termos que sugerem infecção (febre, secreção purulenta,
  PAV, ITU, sepse, ferida infectada…; "afebril" e outras negações são descontadas) viram
  um aviso na linha da cultura, na ficha do paciente e no cartão **"Evoluções que sugerem
  infecção"** da aba Infecções — de onde se abre a suspeita com um clique. Não é
  diagnóstico: a suspeita passa pela confirmação como qualquer outra.
- Culturas colhidas em torno de um protocolo de sepse levam o selo **🩸 sepse** e nunca
  somem do relatório, mesmo negativas — a ausência de germe é o resultado do protocolo.

O **Relatório microbiológico** (aba Relatórios) filtra por período, setor, material,
germe, resistência e classificação, mostra o antibiograma acumulado (%S só de painéis
completos) e exporta para Excel.

---


### Resultado do LACEN

Quando a cultura enviada ao LACEN volta, abra-a na aba **Culturas** e clique em **Registrar resultado
do LACEN**. Preencha o que o laudo trouxer: data do laudo, microrganismo, resistência confirmada,
mecanismo fenotípico, mecanismo genotípico (gene) e observação. O resultado aparece no cartão da
cultura e na ficha do paciente, e fica no histórico quem registrou. O laudo do hospital não é
alterado: os alertas continuam usando o microrganismo e o mecanismo do laudo original.

## 5. Antibióticos

O extrato do hospital traz *janelas de prescrição* renovadas a cada 1–3 dias. O app funde
as janelas contíguas do mesmo paciente + droga num **curso de tratamento** — é o curso que
aparece na ficha do paciente, na fila e nos indicadores.

**Fim previsto × uso real.** O relatório 2362 (análise de antibióticos) traz o *fim previsto*
da prescrição (5–14 dias) e só registra suspensão quando alguém suspende de fato; um esquema
que simplesmente deixou de ser prescrito seguiria "correndo" até o previsto e emendaria com o
esquema novo iniciado dias depois. Por isso o app usa o **relatório diário de prescrições**
como verdade: o previsto termina na véspera do primeiro dia em que o paciente aparece no
diário **sem** aquele antibiótico. Ao importar o relatório diário, mapeie também a coluna
**"Nr dia util" → "Dia de terapia (Tasy)"**: dia 1 abre curso novo mesmo que um previsto
antigo ainda esteja aberto. Dia sem importação do diário (fim de semana) não quebra curso.

A aba Antibióticos traz:

- **Alertas**: 🦠 germe do paciente resistente ao antibiótico em uso (culturas de até 30
  dias) · 💊 dose diária acima do teto usual de adulto (setores pediátricos ficam fora) ·
  ⏱ curso com 10+ dias sem interrupção. Os alertas também aparecem no painel inicial.
  **Clicar num alerta abre a avaliação daquele curso na fila** (não a ficha do paciente);
  se o curso não estiver na fila, ele é posto no topo dela.
- **Fila de avaliação**: do curso **mais recente para o mais antigo**. Como a de culturas —
  clique no curso, o cartão mostra as culturas
  recentes com o resultado daquele antibiótico, e você registra Avaliação + Recomendação
  (Manter / Ajustar dose / Descalonar / Modificar / Suspender) com parecer. A avaliação
  vale pelo curso; se ele continuar correndo, volta à fila em 7 dias.
  **Sem sair da ficha**: clique numa cultura para abrir o **antibiograma completo** (todos
  os S/I/R, R em destaque) e consulte a **última evolução médica** no bloco recolhível.
  Se precisar abrir a **ficha do paciente** no meio da avaliação, o botão "voltar" (do app ou
  do navegador) traz a fila de volta **com o mesmo curso aberto**.
  *Antibióticos que vieram por atendimento sem casar com o censo (sem prontuário) não
  aparecem na fila — o cartão avisa quantos ficaram de fora; importe o censo/foto para
  vinculá-los ao paciente (ver "Ordem de importação", seção 3).*
- **Indicadores**: DOT (dias de terapia) por semana, por setor, por droga e por classe
  (quando o catálogo da farmácia estiver importado), duração média dos cursos.
- **Página remota dos médicos**: gera um HTML cifrado com os pacientes pendentes para os
  prescritores avaliarem de fora; o retorno entra pela aba Importar.

---

## 6. Miniapps (celular)

Os miniaplicativos rodam **offline no celular**, distribuídos por **QR code**. Cada um fica
**na sua própria aba** (o QR da higiene na aba Higiene, o da avaliação de antimicrobianos na
aba Antibióticos, o da decisão de ATB na aba Decisão ATB, e a visita à UTI na aba UTI). Em
**Configurações** ficam só as *configurações* deles (planilha do Google, pasta espelhada,
publicação na web).

- **Visita à UTI**: dispositivos por paciente (com indicação e "sugerir retirada"),
  avaliação de antibióticos à beira do leito e **suspeita de IRAS** com foco.
- **Higiene das mãos**: observação dos 5 momentos com cronômetro de fricção.
- **Decisão de ATB empírica** (para o médico da emergência): o protocolo institucional
  responde o esquema e os exames a coletar. Cada decisão fica registrada no aparelho e é
  enviada à CCIH quando houver rede (só prontuário, nunca nome) — é assim que o uso do
  protocolo começa a gerar dados. Versão inicial é **protocolo puro** (consenso). Quando o
  banco tiver painel S/I/R suficiente, o **antibiograma consolidado do hospital** pode ser
  embutido (`node scripts/consolidar-antibiograma.js --de … --ate …` e montar com
  `--com-antibiograma`): aí a droga sugerida com resistência local alta (≥30%, n ≥ 20)
  ganha aviso. O histórico individual do paciente só existe na aba Decisão ATB do computador.

Ao final, o miniapp **exporta um arquivo** (compartilhe pelo próprio celular — e-mail ou
WhatsApp para você mesmo). No computador, arraste esse arquivo na aba Importar: entra
sozinho. O que acontece na importação:

- visitas viram os indicadores da aba UTI (dispositivo-dia, retiradas sugeridas — e o app
  confere depois se **foram retiradas de fato**);
- suspeitas de IRAS viram casos aguardando confirmação;
- os pacientes são identificados pelo número anotado (prontuário *ou* atendimento).

A aba UTI também gera o **📋 resumo para levar à visita** (último mês do setor: MDR,
isolamentos, adesão à higiene, pendências) — enviado por WhatsApp para o celular de quem
vai fazer a visita, com pacientes em iniciais.

E o cartão **🛏 Leito a leito — preparação da visita**: todos os pacientes internados agora
no setor (pela foto dos internados, relatório 2396), com nome, leito, prontuário e
atendimento, dias de internação, o que carregam (dispositivos abertos, antibióticos em curso
com o dia, cultura pendente, isolamento, IRAS em investigação), a **última evolução médica**
da foto do Tasy e os **sinais vitais alterados nas últimas 48 h** lidos do texto das
evoluções (PA, FC, FR, Tax, SatO2, PAM, droga vasoativa, febre, hipotensão…; "sem DVA" e
"afebril" são descontados; na UTI Neonatal/Pediátrica só temperatura e saturação são
julgadas, porque os limites de adulto não valem). Para isso, a importação das evoluções
guarda, para quem está em UTI/CTI, **todas** as evoluções das últimas 48 h — não só a
última. Os sinais vêm do que a equipe escreveu, não do monitor: são lembrete para a
conversa à beira do leito, não substituem a checagem.

**Relatório de sinais vitais do Tasy (2411)** (04/10/2026): importado na aba Importar como
qualquer outro, traz **uma linha por medida** (PA, PAM, FC, FR, temperatura, SatO2, peso)
por atendimento e dia — sem hora. O banco guarda a foto dos **últimos 7 dias** (a mesma
medida reimportada não duplica; o que passou cai). Onde há medida na janela de 48 h, o
"leito a leito" e o miniapp mostram **📈 o dado medido** (ou "normais"); onde não há, caem
no **✎ texto** das evoluções. Na UTI Neo/Ped só temperatura e saturação são julgadas.

O cartão mostra **apenas os leitos 1 a 30** da UTI — o censo às vezes coloca no CTI
pacientes que estão fisicamente em outro leito (319-1, 408-5…), que ficam de fora.

No mesmo cartão, **📱 Miniapp da visita de hoje**: com uma senha (e, opcional, o WhatsApp
do médico), o aplicativo gera o miniapp de visita à UTI **com essa lista dentro, cifrada** (AES-GCM, como a página de
avaliação de antimicrobianos) — "Gerar e publicar" **envia o arquivo para a web**
(repositório do GitHub com Pages, configurado em Configurações → 🌐 Publicação na web),
num endereço fixo como `https://dono.github.io/ccih-miniapps/visita-uti-cifrada.html`:
é o único jeito de abrir no **iPhone**, onde arquivo HTML baixado não roda. Sem essa
configuração, grava na pasta de publicação local (Drive); "Baixar arquivo" salva para
enviar ao celular Android. No telefone, a senha abre a lista dos leitos; **"Avaliar este paciente"**
preenche leito e prontuário (e marca CVC/VM/SVD que o aplicativo já conhece) — acaba o
número digitado errado que impedia o paciente de casar na importação. A lista vale 7 dias e,
decifrada, fica só na memória da página; a planilha exportada continua levando só o
prontuário. Sem senha/lista (versão pública do miniapp), tudo funciona como antes.
**"💬 Gerar e enviar por WhatsApp"**: publica a lista cifrada e abre o WhatsApp com o **link**
para o médico (preencha o telefone, ou deixe em branco para escolher o contato). O WhatsApp
leva só o link — **a senha, que revela os nomes, vai por outro canal**.

**Tablet da CCIH + pasta espelhada** (decisão de 03/10/2026): em vez de site, a pasta de
publicação é uma pasta espelhada com o Drive da CCIH, e um **tablet Android** dedicado abre
os arquivos pelo Chrome (app do Drive → ⋮ → Abrir com → Chrome), offline, só com a senha.
Em Configurações → **📁 Miniapps na pasta espelhada**, "Gravar miniapps na pasta" grava
higiene das mãos, decisão de ATB e a visita sem lista, já com os setores e antibióticos do
hospital; a visita com a lista cifrada e a avaliação de antimicrobianos vão para a mesma
pasta pelas suas telas. Nada fica em site público. (iPad não serve: o Safari não executa
arquivo baixado — para iPhone/iPad existe a publicação na web, abaixo.)

**Planilha do Google para higiene das mãos e decisão de ATB** (decisão de 03/10/2026):
esses dois miniapps não carregam dado sensível, então enviam direto para um **Apps Script**
que grava numa **planilha do Google no Drive da CCIH** (uma aba por tipo, sem duplicar
reenvios; a equipe pode abrir a planilha a qualquer hora). O aplicativo **puxa de lá** o
que chegou desde a última vez — botão **☁ Sincronizar** no topo das abas Higiene de mãos e
Decisão ATB, ou "Sincronizar agora" em Configurações → **☁ Planilha do Google** — pela
mesma ingestão e deduplicação da importação, sem arquivo. Configuração: URL do app da Web e
segredo (gravados no config.xlsx); o script e o passo a passo de implantação estão em
`scripts/apps-script-recebimento.gs`. Depois de configurar, grave de novo os miniapps na
pasta espelhada: eles levam a URL e o segredo dentro. Sem a planilha, tudo segue como antes
(CSV + e-mail + aba Importar).

**Sem cliente do Drive no computador** (os computadores da CCIH são terminais): com a
planilha do Google configurada, "publicar" — os miniapps em Configurações, a visita cifrada
na aba UTI e a avaliação de antimicrobianos na aba Antibióticos — **envia o arquivo ao Apps
Script, que o grava na pasta "Miniapps" do Drive da CCIH** (propriedade `PASTA_MINIAPPS_ID`
do script), sobrescrevendo o anterior e mantendo o mesmo arquivo para o tablet. Não é
preciso espelhar pasta nenhuma; a pasta de publicação local fica só como alternativa quando
a planilha não está configurada.

**Decisão de ATB para os médicos, no celular deles (iPhone inclusive)** (03/10/2026): o
mesmo Apps Script **serve o miniapp por https** no endereço fixo `…/exec?app=decisao-atb`
(QR e link na aba Decisão ATB e em Configurações) — é o que roda no Safari. Para não haver
erro de identificação, o médico **digita o prontuário e vê o nome, ou digita parte do nome
e escolhe entre os internados de hoje**: a lista (prontuário, nome, setor, leito) é
publicada pelo aplicativo numa aba **privada** da planilha — sozinha a cada foto 2396, ou
pelo botão "Publicar lista de internados agora" — e cada busca devolve só os 8 melhores
resultados. O médico **entra com CRM + senha**, cadastrados pela CCIH na aba **`medicos`**
da planilha privada (colunas CRM, Nome, Senha, Ativo; o cabeçalho nasce no "Testar
conexão"; Ativo = N desliga o acesso sem apagar histórico); o nome volta do servidor e a
credencial fica no celular até "sair". Cada decisão registra **prontuário, CRM, ID do
fluxo** (síndrome + respostas, individual por caminho), **data/hora, versão do protocolo**
(data do último adendo) **e versão do miniapp** — nunca o nome do paciente. Sem a planilha
configurada, o miniapp é o de sempre (CRM e nome digitados, prontuário à mão).

**Um protocolo por público** (03/10/2026): emergência adulto, UTI/nosocomial, gestantes e
pediatria são protocolos separados — donos, versões e adendos próprios — e cada um tem o
seu link (`?app=decisao-atb`, `…-uti`, `…-gestante`, `…-pediatria`), para o pediatra nunca
ver o da emergência. Por ora só o da emergência tem fluxos; os outros abrem com aviso "em
construção" até a CCIH homologar os documentos de cada serviço. A adesão na aba Decisão
ATB é mostrada por protocolo › síndrome.

**Fluxos do PCDT do Ministério da Saúde** (03/10/2026), no protocolo de emergência: IST
(sífilis, corrimento uretral/cervicite, corrimento vaginal, DIP, úlcera genital, profilaxia
após violência sexual — PCDT-IST 2022/2024 e PCDT-PEP) e tuberculose (iniciar tratamento
com comprimidos por peso, formas meníngea/osteoarticular, HIV, hepatopatia; ILTB — Manual
MS 2019 e 3HP). Entram marcados **"PCDT MS — a homologar"**: a tela e o miniapp avisam que
o fluxo ainda não foi homologado pela CCIH do HNSC. A homologação vira adendo e tira o
aviso; qualquer ajuste local de conduta entra como adendo também.

**Protocolo de UTI Adulto e ampliação da Emergência** (05/10/2026, documentos da CCIH):
- **UTI Adulto** (protocolo próprio, homologado): PAV/PAH, corrente sanguínea/cateter, ITU
  de cateter, intra-abdominal, PAC grave, ferida/partes moles necrosante, ventriculite,
  neutropenia febril e sepse sem foco. A decisão empírica se apoia na **colonização/risco
  de MDR** (ESBL, KPC, NDM, CRAB, Pseudomonas DTR) e no choque.
- **Regra do HNSC**: **ceftazidima-avibactam e aztreonam não são padronizados**. Onde o
  esquema ideal os usaria (KPC, NDM, Pseudomonas DTR), o protocolo entrega o que está
  disponível (**polimixina B, tigeciclina, amicacina, ampicilina-sulbactam, carbapenêmico**)
  e marca o esquema com **asterisco**, com a observação "em casos graves, discutir com a
  CCIH o uso de … que não é padronizada". CRAB (ampicilina-sulbactam + polimixina B) não
  leva asterisco — as drogas estão disponíveis.
- **Emergência complementada** com o que faltava: encefalite herpética, neutropenia febril,
  bacteremia por S. aureus, endocardite empírica, endêmicas do Sul (leptospirose, febre
  maculosa, dengue, hantavirose, influenza) e situações específicas (mordedura, tétano,
  raiva, acidente com material biológico). SNC, intra-abdominal, trato biliar, osteoarticular
  e sepse de foco indeterminado já existiam e foram mantidos.
- **App clínico (celular) com tela de 3 botões**: **Escolher esquema antibiótico por sítio**
  (síndromes agrupadas por sítio; o esquema considera o **risco de resistência** do paciente,
  não a classificação de IRAS), **Troca de IV para VO** (critérios IVOS + tabela de
  equivalência) e **Situações específicas** (profilaxias de urgência, pós-exposição, IST,
  tuberculose). As doses e o ajuste renal continuam aparecendo na sequência da decisão,
  quando o antibiótico escolhido exige.

---

## 7. Isolamentos

Duas fontes se encontram na aba Isolamentos:

- A **lista diária de isolados** importada do hospital (foto do momento — encerra sozinha
  quem saiu).
- As **pendências geradas pelo app**: multirresistente novo sem precaução ativa nem
  decisão registrada. Para cada pendência, registre a precaução iniciada ou "não indicado"
  com justificativa.

Encerrar uma precaução manualmente também é feito ali. O painel inicial mostra o total de
pendências abertas.

---

## 8. Notificação de IRAS — dupla assinatura

A aba **Infecções** é dividida em cinco abas internas (05/11/2026): **A confirmar** (suspeitas
aguardando a segunda assinatura, mais os cartões de duplicatas e de indeterminados), **A digitar
no Tasy** (confirmadas aguardando a ficha/digitação), **Confirmadas e digitadas** (o que já é
IRAS oficial, com busca; clique na linha para ver/trocar o agente ou a cirurgia),
**Indicadores** (período, setor, série, gráficos e tabelas) e **Evoluções com sinais** (termos
de infecção achados nas evoluções do Tasy — apartados porque trazem muita infecção
comunitária; abra a suspeita só quando fizer sentido). Logo abaixo das abas há o filtro comum
às três listas de casos: **paciente** (nome ou prontuário) e **mês** da infecção — os
contadores das abas acompanham o filtro.

Toda suspeita de infecção hospitalar — venha da revisão de culturas, da avaliação remota,
do miniapp da UTI ou da vigilância pós-alta — entra como **"em investigação"**. A
notificação oficial só nasce na **aba Infecções**, onde um segundo profissional:

1. abre a suspeita (a lista fica no topo da aba, e o painel inicial avisa);
2. completa topografia, dispositivo, germe e critério;
3. **confirma** (fica registrado quem notificou e quem confirmou) ou **descarta**.

Se você tentar confirmar uma suspeita que você mesmo abriu, o app avisa — não impede,
mas o ideal é que sejam duas pessoas.

Quando a suspeita veio da **vigilância pós-alta**, o cartão de confirmação mostra em
destaque a **observação que a enfermeira registrou** (relato do paciente e avaliação) —
assim quem valida lê o que foi apurado sem abrir o prontuário.

**Lista oficial do IMAS (Tasy 2485)**: dá para importar a *Ficha de ocorrência por
classificação* pela aba Importar. Ela entra como casos de IRAS (topografia e, nas ISC, o
procedimento), **sem duplicar** o que você já tem e **sem mexer no status** de um caso
que já existe aqui — serve para conferir e completar contra o registro oficial.

**Agente da infecção**: na confirmação, o germe é escolhido entre as **culturas positivas
válidas do paciente em ±14 dias** (a cultura escolhida fica vinculada ao caso), ou
"Sem cultura positiva válida", ou outro nome digitado.

**Digitação no Tasy e conciliação** (o passo final do processo):

1. A aba Infecções lista as confirmadas **aguardando digitação**; marque-as e clique
   **Imprimir fichas** — saem 2 fichas por página (identificação, internação e passagem
   por setores, dispositivos invasivos, cirurgias, a infecção, o agente com as resistências)
   e o arquivo fica guardado em `fichas/` na pasta de dados, como registro.
2. Digite as infecções no prontuário (Tasy).
3. Importe o export de IRAS do Tasy (aba Importar, tipo **"IRAS digitadas no Tasy"**). A
   conciliação casa cada linha com o caso daqui (mesmo paciente, data em até 7 dias, mesma
   topografia) e o marca como **digitado**; o que existe só no Tasy entra aqui já como
   digitado, para revisão; e se o Tasy tiver **duas linhas para o mesmo episódio**, o app
   avisa e não deixa entrar a segunda — corrija no Tasy. Reimportar o mesmo export não
   duplica nada.
4. A partir da **data de início da conciliação** (Configurações → Rotina; 01/07/2026 no
   HNSC), **só a infecção digitada conta nos relatórios** — antes dela, a confirmada vale.
   É o que impede os dois sistemas de divergirem.

Importar a **lista oficial do IMAS (2485)** também concilia: como ela é a lista de IRAS do
Tasy, os casos confirmados aqui que aparecem nela são marcados **digitado** e **saem da fila
de digitação** (há um visto, ligado por padrão, para isso). E cada item da fila tem **Excluir**
(reversível) — para tirar à mão um caso que não vai ser digitado, com **Reabrir** depois.

**Sem duplicatas**: o mesmo episódio costuma ser detectado por mais de um caminho (uma
cultura revisada, o contato da pós-alta, uma planilha importada). O app reconhece o
episódio — mesmo paciente, mesmo **sítio** e datas até 14 dias entre si — e, em vez de abrir
um caso novo, completa os campos vazios do existente. Nomes diferentes do mesmo sítio contam
como o mesmo episódio: ISC superficial, profunda e de órgão/cavidade; traqueobronquite,
pneumonia e PAV; IPCS clínica e laboratorial; ITU com e sem cateter. Fica sempre a
topografia **mais profunda ou mais grave** (órgão/cavidade > profunda > superficial; PAV >
pneumonia > traqueobronquite; IPCS laboratorial > clínica) — inclusive quando o IMAS do Tasy
traz o episódio com um nome mais profundo que o daqui. Bacteremia secundária fica à parte
(é atribuída a outro sítio). Duplicatas antigas aparecem no topo da aba Infecções com o botão
**Fundir duplicatas**: fica o caso mais forte (digitado no Tasy > confirmado > descartado >
em investigação), com a topografia mais profunda/grave do grupo, e a fusão fica registrada
nas observações.

**Só acrescentar uma observação**: na segunda análise, quando ainda não dá para decidir (por
exemplo, a enfermeira ligou para o paciente da vigilância pós-alta e soube de mais alguma coisa),
escreva no campo de observação e use **Salvar observação (continua na lista)**. A anotação entra
no diário do caso, com data e autor, e a suspeita segue na lista para confirmar ou descartar depois.

**ISC ligada à cirurgia certa**: quem tem mais de uma cirurgia precisa que a infecção de
sítio cirúrgico aponte para a cirurgia de origem. Na segunda análise (e ao editar um caso já
registrado), quando a topografia é ISC, aparece a lista das cirurgias do paciente feitas até
180 dias antes da detecção — as que estão **na janela** (até 30 dias, ou até 90 com
prótese/implante) vêm primeiro, com quantos dias antes foram. A escolhida fica ligada ao caso
e marcada como ISC na própria cirurgia (a mesma ligação que a pós-alta já fazia). Se só uma
cirurgia está na janela, ela já vem selecionada. Ao ligar, **a data da infecção passa a ser a
data da cirurgia** (padrão da CCIH há anos); a data em que a infecção foi vista fica guardada
como data da detecção, com nota no diário.

**A cultura do agente vira a classificação da IRAS**: ao confirmar uma IRAS e escolher a
cultura que a definiu (ou ao trocar o agente de um caso confirmado/digitado), essa cultura é
reclassificada como "IRAS — topografia" — se estava como colonização ou presente na admissão,
era classificação errada. A classificação anterior fica guardada na cultura.

**Casos indeterminados**: casos que um sistema antigo classificou como IRAS sem verificação
(sem topografia; no sistema antigo a suspeita só durava até a alta) ficam no quadro **Casos
indeterminados — a checar**, na aba Infecções. Eles **não contam nas estatísticas** — nem como
IRAS, nem como presentes na admissão — e não se misturam com IRAS novas do mesmo paciente. A
cultura vinculada fica com a classificação **Indeterminada** (a anterior é guardada). Para
checar, clique na linha: **É IRAS** (escolhendo a topografia) confirma o caso e devolve a
classificação à cultura; **Não é IRAS** descarta o caso e manda a cultura de volta à fila de
revisão, sem classificação. O botão **Marcar como indeterminados** aparece enquanto houver casos
nessa situação ainda não marcados.

---

## 9. Notificáveis (doenças de notificação compulsória)

A aba **Notificáveis** complementa o Tasy e o SINAN: ela **aponta** internados que
parecem ter um agravo de notificação compulsória e **cruza** com o que já foi notificado.
Não é diagnóstico e **não substitui a notificação** — o app nunca notifica o SINAN sozinho;
a CCIH decide, notifica no SINAN e registra aqui o que foi feito.

**Como o app detecta** (determinístico, nunca "adivinha"):

- **Por cultura**: microrganismo notificável (tuberculose, meningococo, *H. influenzae*
  invasivo) e **qualquer germe no líquor** (sugere meningite).
- **Por evolução**: a doença **nomeada** no texto (ex.: "tuberculose", "meningite",
  "COVID/SRAG"), com as **negações tratadas** ("tuberculose descartada" não conta).

**Para cada suspeita (lista "A avaliar"), três ações:**

1. **Notificar** — você notifica no SINAN e marca aqui; o caso vai para a **lista de
   digitação de notificáveis** (separada das IH).
2. **Incluir observação** — um campo de texto para registrar ações (ex.: "coletado exame X,
   aguarda resultado"). Vira um **log datado e assinado**, visível para o **próximo que
   checar** e na **ficha do paciente**. A suspeita continua na fila.
3. **Não é de notificação** — descarta (sai da fila). Tudo é **reversível**: descartados e
   excluídos ficam numa seção recolhida, com **Reabrir**.

Os agravos de **notificação imediata** vêm marcados. A aba também mostra **Isolamento
indicado** (agravo transmissível sem precaução ativa) e leva para a aba Isolamentos.

**Lista "Para digitação"**: cada item tem **Excluir manualmente** (reversível), e o botão
**Imprimir lista para o SINAN** gera a folha com os casos (o arquivo fica em `fichas/`). Ao
importar o SINAN, os que já foram notificados **saem sozinhos** (dedup por episódio — mesma
internação, ou ±30 dias no ambulatório; assim um episódio novo do mesmo agravo volta a aparecer).

**Corpus de treinamento**: toda decisão sobre um sinal achado numa evolução — suspeita de IRAS
aberta, confirmada ou descartada, "não é infecção", agravo notificado ou descartado — fica
guardada com o texto da evolução (`evolucoes.xlsx`, aba `corpus`). É a base para, no futuro,
treinar um classificador que selecione melhor as suspeitas. Fica só na pasta de dados; para
sair dela precisa ser anonimizado. Na aba Infecções, a lista "Evoluções que sugerem infecção"
ganhou o botão **Não é infecção** para registrar os negativos.

**Importar as notificações do SINAN**: na aba Importar, solte o export **NINDINET (.dbf)**.
O app liga cada notificação ao paciente pela identidade (nome + nascimento) e guarda **só o
prontuário, o agravo e as datas** — nome, filiação, endereço e CNS **não** são gravados. Sem
esse import, tudo aparece como "a avaliar" (o app não sabe o que já foi notificado).

> A lista de agravos segue a LNC (Portaria GM/MS 420/2022) e é uma **semente para a CCIH
> validar** contra a Portaria vigente e a lista estadual/municipal.

---

## 10. Vigilância pós-alta (cirurgias)

A aba Pós-alta acompanha infecção de sítio cirúrgico depois da alta. No topo ficam o filtro
de mês, a **busca** e as **abas por situação** — **Triagem**, **Aguardando envio**,
**Enviados**, **Em investigação** e **Encerradas** —, cada uma com a quantidade de pacientes.
A busca aceita vários termos ao mesmo tempo (nome, prontuário, atendimento, telefone,
procedimento, data da cirurgia ou cirurgião: "maria quadril", "12/09", "1440176") e mostra em
quais abas o paciente aparece; se ele não está na aba aberta, a tela pula para a aba certa. Com
a busca ativa, "Confirmar triagem" vale só para as cirurgias listadas.

1. **Triagem**: cirurgias de 30 a 150 dias aparecem com checkbox — próteses/implantes e
   cesarianas já marcadas. Confirme para colocar **sob vigilância**.
   - Quem entra na triagem: **cirurgias limpas, cesarianas e próteses/implantes** (regra da
     CCIH). Como o anestesista raramente preenche o potencial de contaminação, o app
     **presume** limpa/não-limpa pelo tipo de cirurgia; o valor do anestesista, quando
     existe, sempre vence.
   - O tipo de cirurgia é definido sozinho pelo app a partir do nome que veio do Tasy:
     **categoria NHSN** (Colecistectomia, Artroplastia de quadril…), categoria própria para
     as frequentes fora do NHSN (Desbridamento, Cateter duplo J…) ou a especialidade
     "(outras)". Bloqueio anestésico, biópsia, drenagem e cateteres não são cirurgia e não
     entram. Só o que o app não reconhece aparece na importação para alguém decidir.
2. **WhatsApp**: mensagem-modelo editável (com {nome}, {procedimento}, {data}); o clique
   abre a conversa e marca "mensagem enviada" (reversível com ↩).
3. **Desfecho**: "✓ Sem infecção" encerra; "⚠ Investigação" abre a ficha (tipo de ISC,
   observações) e cria a suspeita de IRAS.
4. **Validação**: um segundo profissional valida — só então a infecção é confirmada.
5. Quem passa de 150 dias sem resposta é encerrado "sem contato".

---

**Contato de 90 dias (prótese/implante)**: nas cirurgias com prótese a vigilância tem duas
etapas. O contato de 30 dias segue o fluxo normal (Enviados → "Registrar resposta" → sem
infecção). Aos 90 dias a cirurgia reaparece na aba **"Contato de 90 dias"**, com o botão
"Registrar contato de 90 d": sem infecção (grava a data do 2º contato), abrir investigação
de ISC ou sem resposta. O rodapé diz quantas ainda vão completar 90 dias. Nos relatórios da
Anvisa, para prótese só conta como resposta o contato de 90 dias (ou a ISC). Cirurgias de
notificação à Anvisa não podem ser dispensadas na triagem (`scripts/reabrir-cirurgias-anvisa.js`
reabre as que foram).

**Relatório "ISC — procedimentos de notificação à Anvisa"** (aba Relatórios): cesariana,
artroplastia primária de quadril e de joelho, implante de prótese mamária, derivação
ventricular interna e revascularização do miocárdio, identificados pelo **nome cru** do
procedimento, com **um nome único por procedimento** no vocabulário ("Prótese de mama" só com
menção a prótese; "Derivação ventricular interna"; "Artroplastia de quadril/joelho" = primária,
"Revisão de artroplastia…" à parte; revisões, DVE, ponte periférica e cirurgia de mama sem
prótese ficam de fora, listadas com o motivo). Prazo pela NT 03/2025 da Anvisa: **superficial
até 30 dias sempre; profunda e órgão/cavidade até 90 dias** nos cinco procedimentos com
implante (cesariana: 30). Para cada um: cirurgias, quantas entraram na vigilância,
pendentes de triagem, dispensadas, janela vencida,
**efetividade** (desfecho conhecido quando a janela venceu), ISC por tipo e taxa; tabela mês ×
procedimento para a notificação; e a lista de **problemas a resolver antes de notificar**
(dispensada na triagem, pendente há mais de 7 dias, janela vencida sem contato, nome ambíguo).

**Relatório ANVISA (notificação mensal)** (aba Relatórios; o mês de vigilância é o do fim do
período escolhido — padrão: mês anterior): **só números**, no recorte dos formulários da Anvisa
(NT 01/2026 e 02/2026, envio até o dia 15). Tabela 1: cirurgias cuja vigilância de **30 dias
venceu** no mês (cesarianas realizadas no mês anterior ao de vigilância; mais a linha "outras
cirurgias em vigilância", de uso interno); tabela 2: cirurgias com prótese/implante cuja
vigilância de **90 dias venceu** (realizadas três meses antes). Colunas: cirurgias realizadas,
respostas da pós-alta, ISC, % ISC (ISC ÷ realizadas) e ISC por tipo (incisional · órgão/
cavidade). Em seguida, **UTI adulto** e **UTI neonatal**: pacientes-dia, dispositivo-dia,
nº de IPCS/PAV/ITU-AC, densidade por 1.000 e taxa de utilização (censo NISS do mês), e os
**agentes** da IPCS e da ITU-AC com nº de casos e resistência a carbapenem, cefalosporina de
3ª/4ª, oxacilina, vancomicina e polimixina (antibiograma da cultura vinculada ao caso).
Nenhum nome ou prontuário sai neste relatório.

## 11. As outras abas, em uma linha cada

**Várias abas do navegador ao mesmo tempo**: clique com o **botão direito** num item do menu
(Culturas, Antibióticos, Reunião CCIH…) e escolha "Abrir link em nova guia"; a aba nova
entra com o **mesmo nome** da aba de origem — no máximo um clique em "Continuar como … —
reconectar" (exigência do navegador para liberar a pasta); se for outra pessoa, use "não sou
… — trocar nome". A ficha do paciente também tem endereço próprio
(`#paciente=prontuário`), que pode ser copiado da barra do navegador. As abas não se
atropelam: cada gravação trava o arquivo, relê e só então grava.

- **Painel** — alertas do dia (surtos, MDR 10 dias, antimicrobianos, suspeitas de IRAS,
  pendências), o cartão **Rotina da equipe** (ver seção 2) e gráficos rápidos.
- **Pacientes** — cadastro, busca e unificação de registros provisórios do laboratório.
- **Pendências** (por paciente, 10/11/2026) — tudo que está aberto para a equipe decidir,
  agrupado por paciente (pela identidade, não pelo prontuário): culturas a revisar, cursos de
  antibiótico a avaliar, suspeitas de IRAS a confirmar e isolamentos a decidir. Lista à
  esquerda do mais prioritário (UTI, multirresistente, quantidade e idade das pendências) para
  o menos, e **internados antes de quem já teve alta**; à direita a ficha com o contexto comum
  (antibióticos em curso, culturas de 30 dias com antibiograma, última evolução médica) e um
  bloco por pendência. **Fase atual (em teste): cultura e antibiótico são decididos aqui** —
  cada bloco traz o mesmo formulário da aba de origem, com "— sem decisão —" como primeira
  opção; **"Salvar e próximo paciente"** grava só os blocos marcados (mesmo registro das abas
  Culturas e Antibióticos, que continuam funcionando) e abre o paciente seguinte. Suspeita de
  IRAS e isolamento ainda são decididos nas abas de origem (botão no bloco). Regra "uma
  pendência, um registro": a mesma pessoa avaliando o mesmo curso de antibiótico no mesmo dia
  por dois caminhos atualiza a avaliação em vez de duplicá-la.
- **Reunião da CCIH** — indicadores em formato de apresentação (um slide por tema, setas para
  avançar; o botão **"⬇ Exportar PDF"** abre a impressão com todos os slides, um por página A4
  deitada — escolha "Salvar como PDF"), na ordem decidida pela CCIH em 21/10/2026: (1) **IRAS do mês** — taxa por 1.000
  pacientes-dia, número de casos e barras por sítio; (2) **IRAS por mês** nos últimos 12 meses
  (colunas); (3) **Dispositivos** no CTI — taxa de utilização (dias de dispositivo ÷
  pacientes-dia do NISS) e densidade de IRAS por 1.000 dias, o mês ao lado dos 6 meses
  anteriores; (3b) **comparação com benchmarks externos** — o trimestre fechado do hospital
  (IPCS, PAV e ITU por 1.000 dias de dispositivo na UTI adulto, utilização, ISC por 100 cirurgias
  por categoria, higiene das mãos, DDD da UTI) ao lado da Anvisa 2024 (média e percentis
  nacionais P50/P75/P90, com a posição do hospital em cores), do NHSN 2012 (UTI
  médico-cirúrgica de hospital-escola, EUA) e do INICC 2015–20, com as referências e links no
  rodapé do slide; (4) **multirresistentes** do trimestre; (5) **consumo de antibióticos** desde
  janeiro do ano; (6) **avaliações de antibióticos na UTI adulto** feitas na visita (miniapp):
  pacientes avaliados, antibióticos avaliados/modificados/suspensos, retiradas de sonda vesical
  e de cateter central recomendadas; (7) **higiene das mãos** do trimestre, pelos 5 momentos e
  por setor; (8) **vigilância pós-alta** das cirurgias do **mês anterior** ao de referência (o
  contato é feito aos 30 dias): cirurgias sob vigilância, contatos realizados, respostas e
  ISC; depois isolamentos ativos e óbitos/permanência. Só contam IRAS **confirmadas** ou
  **digitadas no Tasy** (descartadas, em investigação e indeterminadas ficam fora).
  O slide de **consumo** traz, para a UTI adulto (CTI) e para
  o hospital inteiro, **DOT** (dias de terapia) e **DDD** (dose diária definida, OMS) por 1.000
  pacientes-dia, mês a mês. O DOT sai sempre; o DDD depende da dose, que só vem do relatório de
  prescrições do Tasy (desde ago/2026) — o mês só mostra DDD quando ao menos metade dos dias de
  terapia tem dose convertível, e a coluna "Dias com dose" diz a cobertura. Doses em frasco,
  ampola, bolsa ou comprimido são convertidas pela apresentação da farmácia; a tabela de DDD e
  apresentações fica no `config.xlsx`, aba `ddd_antibioticos` (semente da OMS, confirmada pela
  CCIH para meropenem 1 g, vancomicina 500 mg, metronidazol comprimido 400 mg e sulfa 800/160;
  edite no Excel para ajustar). Pacientes-dia da UTI: censo NISS; do hospital: censo individual.
- **Colonização** — controle das culturas de vigilância (swabs). O laudo diz o sítio
  (retal, orofaringe, nasal, axilar; perianal/vaginal = pesquisa de SGB) e a importação o
  guarda (`scripts/preencher-sitio-swab.js` recupera o sítio relendo os laudos PDF guardados em
  `importados/`); a separação das abas é **por setor** — swab sem sítio no laudo entra pelo
  setor, com sítio "—". Quatro abas: **Nasal — adultos**
  (rastreio de MRSA pré-operatório: cruza com cirurgia cardíaca e registra a
  **descolonização**), **Retal/orofaringe — fora da UTI** (admissão/transferidos),
  **Retal/orofaringe — UTI adulto** (vigilância semanal: tabela semana a semana com
  rastreados, positivos, **aquisições** — negativo → positivo na UTI — e **cluster** de 2+
  aquisições do mesmo mecanismo; lista de internados há mais de 9 dias sem swab) e
  **Outros** (neo/pediátrica e pesquisa de SGB). Positivo de vigilância = carbapenem-R, MRSA ou
  VRE (ESBL não entra). Alertas: MDR sem precaução de contato ativa, **Streptococcus do grupo
  B** (se gestante, avaliar profilaxia intraparto — não é isolamento), UTI sem swab e cluster.
  "Marcar visto" e a descolonização ficam gravados na cultura, com rastro.
- **Ficha do paciente** — tudo sobre uma pessoa numa linha do tempo (internações, culturas,
  antibióticos por curso, cirurgias, dispositivos, sepse, isolamentos, óbito); abre
  clicando no nome em qualquer tela. **Corrigir um registro errado**: cada evento da linha
  do tempo tem o botão **"✎ editar"** (cultura — classificação, sítio, material, germe,
  mecanismo; caso de IRAS — topografia, data, setor, dispositivo, situação, **cultura do
  agente** entre as culturas positivas do episódio e **cirurgia associada** entre as cirurgias
  do paciente, com os mesmos efeitos da aba Infecções: o agente define o microrganismo e
  revincula as culturas, a cirurgia ganha a marca de ISC; avaliação de
  antibiótico; cirurgia — categoria, ISC, situação da vigilância; isolamento; internação;
  protocolo de sepse). Nada é apagado: o que estava errado vira "descartado" pelo campo de
  situação, e toda correção fica registrada no próprio registro (quem, quando e cada campo
  "de → para", com o motivo que você escrever). Quando uma cultura deixa de ser IRAS, o app
  oferece descartar o caso vinculado; quando um caso de IRAS é descartado, oferece
  reclassificar as culturas vinculadas.
- **Sepse** — indicadores do protocolo (tempos, bundle, desfechos) e perfil
  microbiológico IRAS × admissão.
- **Surtos** — investigação das suspeitas do painel, com cruzamento automático do que os
  pacientes têm em comum e anexos. A suspeita exige pacientes com o mesmo germe **e o
  mesmo perfil de resistência** (antibiograma) em 14 dias, no mesmo setor ou após o mesmo
  procedimento cirúrgico: **3** para germe esporádico ou **clone resistente** (MRSA, VRE,
  carbapenem-resistente — sempre grupo à parte); germe **endêmico** no setor só alerta
  acima da própria linha de base dos 24 meses anteriores (o limiar aparece no alerta).
  Germe sensível só agrega quando o antibiograma confirma o mesmo perfil (sem antibiograma
  nenhum, vale só a espécie). Germe **muito frequente** (ex.: E. coli) só vira suspeita
  quando há **marcador de resistência**. Agregados de **bactéria multirresistente** aparecem
  **destacados** (selo MDR) no painel e na aba. Ocorrência contínua (caso novo em até 14
  dias do anterior) é **um surto só**, que se estende; um descarte da CCIH corta a
  sequência. Estafilococo coagulase-negativo e identificações preliminares só entram depois
  de classificados como infecção. Suspeita com mais de 6 meses sem avaliação vira **"antigo
  não avaliado"** — sai do painel e pode ser descartada em lote na aba. Pronto atendimento,
  emergência e ambulatórios ficam fora da detecção.
- **Higiene de mãos** — adesão por momento da OMS, setor e categoria profissional.
- **Eventos** — séries temporais de qualquer fonte do banco.
- **Atas** — atas de reunião vindas do miniaplicativo de atas. **Importar ata (.json)** abre a ata
  para conferir antes de gravar: ela vem de transcrição e entra como **rascunho**. Na tela da ata
  tudo é editável — título, comissão, data, pauta, resumo, participantes, cada assunto com o que foi
  discutido e as decisões, e os **encaminhamentos** (o que fazer, responsável, prazo, situação e
  andamento). O aplicativo aponta em vermelho o encaminhamento **sem responsável** ("a definir") e o
  que tem responsável **fora da lista de participantes** (nome trocado na transcrição), e lista no
  alto o que falta conferir. **Salvar e aprovar** registra quem aprovou; **Imprimir** gera a ata
  com as linhas de assinatura dos presentes. A lista mostra os **encaminhamentos em aberto** de todas
  as atas (atrasados primeiro, com o botão "Concluir"), filtro por comissão e busca no texto.
  Importar de novo a mesma reunião não duplica: abre a ata guardada, com as correções já feitas.
  Do arquivo entra só a ata — transcrição, áudio e fotos não são guardados.
  **Pendências**: (1) ao abrir a ata de uma comissão, o cartão **Pendências das reuniões anteriores**
  traz o que ficou em aberto nas reuniões anteriores da mesma comissão; para cada item diga
  **concluído**, **continua** (com prazo novo) ou **cancelado** (com motivo) — a mudança é feita no
  encaminhamento da ata de origem ao salvar, e o resultado sai na impressão da ata nova. (2) O
  **Painel** avisa quando há encaminhamento atrasado ou vencendo em até 7 dias. (3) **Cobrar por
  responsável** monta o texto com os itens em aberto da pessoa, para copiar e enviar por WhatsApp
  ou e-mail (o aplicativo não envia nada). (4) Prazo adiado deixa rastro: "adiado 2× (era …)".
- **Configurações** — usuário, equipe e funções, grupos de setores, rotina da instituição,
  vocabulários e distribuição dos miniapps (detalhado na seção 2).

---

## 12. Dossiê de internação para avaliação por IA

Ler evolução por evolução, antibiótico por antibiótico e cultura por cultura para achar uma
IRAS é retrabalho. O **dossiê de internação** junta, para cada internado, tudo que o banco sabe
num documento só, ordenado pelo **dia de internação** (D1 = dia da admissão; D3 em diante =
início hospitalar): trajetória por setor, cirurgias, dispositivos, cursos de antibiótico,
culturas com antibiograma, protocolos de sepse, decisões já registradas pela CCIH e o **texto
das evoluções das últimas 3 semanas**. Um modelo de linguagem **local** (na máquina da CCIH) lê o
dossiê e devolve faixa de probabilidade (alta / média / baixa / sem evidência), sítio provável,
dia de início e os **trechos literais** que sustentam a conclusão. A CCIH confere; o app não
decide nada sozinho.

- **Histórico de evoluções**: o Tasy exporta só um recorte diário. Por isso, a cada importação
  de evoluções, **todas** as evoluções do dia entram em `evolucoes_historico.xlsx` (sem autor),
  deduplicadas, e ficam enquanto o paciente estiver internado ou por 28 dias. É esse histórico
  que dá as 3 semanas do dossiê — então **importe as evoluções todos os dias**.
- **Triagem automática**: cada dossiê abre com sinais determinísticos (antibiótico novo a partir
  de D3, troca/escalonamento, cultura positiva a partir de D3, cirurgia, dispositivo, sinais no
  texto, vitais alterados, protocolo de sepse, suspeita na visita à UTI) e um escore que ordena a
  fila. Não é diagnóstico.
- **Gerar**: `PASTA_CCIH="…/Dados CCIH" node scripts/gerar-dossies.js` cria em `dossies/<data>/` um
  `.md` por internação (≥48 h, com evolução), `_indice.md` e `PROMPT-avaliacao.md` (a instrução
  para o modelo, com a convenção temporal e os critérios principais por sítio — **semente para a
  CCIH validar**). `--n=10` dá uma amostra estratificada por escore; `--todos` gera para todos os
  internados (rotina diária); `--atendimentos=…` escolhe casos.
- **Avaliar com o modelo local**: `node scripts/avaliar-dossies-ollama.js <pasta-dos-dossiês>` manda cada dossiê ao Ollama da própria máquina (padrão `qwen3:8b`) e grava a resposta ao lado, com a **conferência dos trechos citados** (literal, parcial ou não encontrado no dossiê). `--cego` no gerador tira as decisões da CCIH para medir a IA contra elas (`_gabarito.json`).
- **Formato por dia** (para classificador): cada internação sai também como `ATD-*.dias.txt` e `.dias.json`, uma linha por evento no eixo do dia, com as evoluções intercaladas — "D5 - Urocultura positiva: …", "D6 - Inserção de cateter venoso central", "D10 - Início de meropenem". Só eventos positivos e nunca as decisões da CCIH. Entram as evoluções **médicas, de enfermagem e de fisioterapia** (nutrição, plano multidisciplinar, boletim à família e similares ficam de fora); as notas da CCIH ("Pelo SCIH…", NHE) nunca entram em dossiê cego. Instalação e retirada registradas pela enfermagem ("Realizada retirada do dispositivo…") e o checklist de inserção da CCIH viram eventos de dispositivo com a data.
- **Fatias para classificador de 512 tokens**: `--treino` no gerador grava, para toda internação com evolução (inclusive as que já tiveram alta), uma fatia por dia em `_treino.jsonl` (≤1.800 caracteres, ajustável com `--max-caracteres`). Cada fatia tem o estado do dia (dispositivos e há quantos dias, antibióticos em curso, culturas positivas da semana, infecção da admissão), os eventos do dia e as evoluções resumidas (médica, fisioterapia e enfermagem; texto repetido entre turnos sai) e o rótulo da CCIH (início de IRAS a ±2 dias, ou caso descartado como negativo difícil). A resposta por fatia é juntada por internação: infecção se alguma fatia der sim, data na primeira, sítio pela maioria.
- **Anotação de fragmentos suspeitos** (1ª fase do classificador): `node scripts/pre-anotar-fragmentos.js <pasta>` pré-anota cada fragmento com o modelo local (suspeito sim/não, sítio, motivo; ~1–2 s cada, retoma de onde parou) e marca à parte o que a regra determinística sugere (antibiótico novo, cultura positiva, sepse, a partir de D3). `node scripts/montar-pagina-anotacao.js <pasta>` gera `anotar-fragmentos.html` na própria pasta: a CCIH abre no navegador, vê as duas sugestões e marca **Suspeito (S)** ou **Não suspeito (N)**. As marcações ficam no navegador daquele computador — **exporte com frequência** (`anotacoes-<data>.jsonl`, já com treino/teste separados por paciente); "Importar" retoma em outro computador.
- **IRAS já notificada**: suspeita da IA no mesmo sítio de uma IRAS já notificada nessa internação, com início a até 14 dias dela, é **desconsiderada** (mesma janela da aba Infecções). Se a CCIH tinha **descartado** aquele episódio, a suspeita volta com o aviso para conferir se é episódio novo.
- **Regras automáticas no dossiê**: o bloco **Infecção presente na admissão (D1–D2)** reúne o que já havia na entrada; cultura do mesmo sítio até D16 é marcada como provável mesma infecção, e contaminante de pele em hemocultura única é marcado como insuficiente para IPCS.
- **Privacidade**: os dossiês saem **sem nome e sem autor**, e o nome do paciente é apagado do
  texto; nomes de terceiros escritos no corpo da evolução não são. Por isso ficam **dentro da
  pasta de dados** e só podem ir para modelo que rode localmente — nunca para nuvem sem
  autorização institucional.

---

## 13. Segurança e boas práticas

- **Datas**: tudo que aparece na tela e nas impressões sai em DD/MM/AAAA. Por dentro, nos
  arquivos Excel do banco e nas exportações, as datas ficam em AAAA-MM-DD — é o formato que
  ordena certo; não altere à mão para o formato brasileiro.

- **Backup** = copiar a pasta de dados inteira. Os scripts de manutenção também deixam
  cópias em `backups/` antes de qualquer mudança em massa — essa pasta cresce (cada cópia tem
  o tamanho do banco); mova as cópias com mais de um mês para fora quando o espaço apertar.
- **"Sem espaço para gravar…"** ao salvar: o Chrome grava cada arquivo primeiro numa cópia de
  trabalho (`nome.xlsx.crswap`) e só depois substitui o original. Se o disco ou a cota da pasta
  (unidade de rede) não cabe essa cópia, a gravação falha e nada é alterado. Gravações
  interrompidas deixam esses `.crswap` para trás, do tamanho do banco; o aplicativo apaga os
  com mais de uma hora ao conectar e avisa. Se o erro persistir, libere espaço na unidade da
  pasta de dados (backups antigos, `importados/` de meses passados).
- **Multiusuário**: cada arquivo tem trava; se outra pessoa estiver gravando, o app pede
  para aguardar. Evite editar as planilhas no Excel com o app aberto.
- **LGPD**: arquivos que saem do app (miniapps, resumos por WhatsApp) carregam o mínimo —
  registro ou iniciais, nunca a ficha completa. A pasta de dados nunca deve ser publicada
  ou sincronizada em nuvem pública.
