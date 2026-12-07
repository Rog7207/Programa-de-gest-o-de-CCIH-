# Aba Colonização — os swabs de vigilância e os portadores de bactéria resistente

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Colonização**.
Leia antes o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Muitos pacientes carregam uma bactéria multirresistente **sem estar doentes**: ela vive no
intestino, na garganta ou no nariz, quieta. Isso se chama **colonização**. O paciente colonizado
não precisa de antibiótico, mas é um **reservatório**: pelas mãos da equipe, por um
estetoscópio ou por uma grade de cama, a bactéria passa para o vizinho de leito. E no vizinho,
que talvez esteja intubado ou com cateter, ela pode causar uma infecção grave e difícil de
tratar.

Como a colonização não dá sintoma, ela só é descoberta se alguém **procurar**. É para isso que
existem os **swabs de vigilância**: uma haste com algodão passada no reto, na orofaringe ou no
nariz e mandada ao laboratório, que pesquisa as bactérias resistentes que interessam. Achar o
portador cedo permite colocá-lo em **precaução de contato** (luva e avental) antes que ele
espalhe a bactéria.

A aba Colonização junta todos esses swabs e responde a quatro perguntas: quem está colonizado
e ainda sem precaução? Quem está na UTI há muitos dias sem swab? Algum paciente **adquiriu** a
bactéria dentro da UTI? E, quando aparecem várias aquisições juntas, isso pode ser
transmissão entre pacientes?

## Parte 2 — De onde vêm os dados

Os swabs chegam junto com as outras culturas, pela importação do laboratório na aba Importar.
Não há nada a digitar. O aplicativo reconhece que é um swab de vigilância pelo nome do
material e lê no laudo o **sítio** (onde foi colhido): retal, orofaringe, nasal,
axilar/inguinal, e perianal ou vaginal (que são pesquisa de **Streptococcus do grupo B**, o
SGB, uma bactéria que importa na gestante).

Alguns laudos chegam sem sítio, só como "swab de vigilância". Eles não se perdem: entram pelo
**setor** onde o paciente estava, com o sítio aparecendo como "—". Um aviso no alto da tela diz
quantos swabs do período estão nessa situação.

**O que conta como positivo de vigilância.** Decisão da CCIH: só três tipos de resistência —
**resistente a carbapenêmicos** (como a KPC), **MRSA** (estafilococo resistente à oxacilina) e
**VRE** (enterococo resistente à vancomicina). **ESBL não entra** como positivo de
vigilância. Um swab em que cresceu bactéria sem um desses marcadores aparece com o nome do
germe, mas não como positivo.

## Parte 3 — Como a tela é organizada

No alto fica o seletor **Período** (últimos 30, 90, 180 ou 365 dias). Logo abaixo, a caixa de
**Alertas**, que vale para todos os grupos. Depois vêm quatro botões que funcionam como
sub-abas; ao lado do nome de cada uma aparecem o número de swabs e, se houver, quantos MDR
(multirresistentes).

| Sub-aba | Para que serve |
|---|---|
| **Nasal — adultos** | rastreio de MRSA antes de cirurgia cardíaca; registra a descolonização |
| **Retal/orofaringe — fora da UTI** | admissão e transferidos de outras instituições: gram-negativos resistentes |
| **Retal/orofaringe — UTI adulto** | vigilância semanal da UTI: aquisições e agrupamentos |
| **Outros** | neonatal e pediátrica, e pesquisa de SGB (perianal/vaginal) |

A separação é feita pelo **setor** do paciente. Só o swab nasal de adulto tem aba própria;
criança e SGB vão para "Outros".

Dentro de cada sub-aba há uma fileira de **números** (swabs, pacientes, positivos MDR,
pacientes com MDR, MDR sem precaução, SGB, positivos não vistos) e a **tabela dos swabs**, com
as colunas Coleta, Paciente, Setor, Sítio, Resultado, Precaução e Visto. Na aba nasal aparecem
também **Cirurgia cardíaca** e **Descolonização**. Linha de positivo sem precaução fica
destacada.

### Os quatro alertas

- **MDR em swab sem precaução de contato** — o mais urgente; vem aberto.
- **Streptococcus do grupo B** — não é caso de isolamento. Se a paciente é gestante, a equipe
  avalia a profilaxia na hora do parto.
- **UTI: sem swab há mais de 9 dias** — paciente internado na UTI sem swab recente.
- **Possível transmissão cruzada na UTI** — o "cluster" (explicado abaixo).

Clicar num alerta abre a ficha do paciente.

### O bloco da UTI adulto

Na sub-aba da UTI aparece uma tabela **semana a semana** (segunda a domingo) com: swabs,
pacientes rastreados, pacientes com MDR, **aquisições na UTI** e **cluster**.

- **Aquisição** é o paciente que tinha um swab **negativo** e, até 45 dias depois, teve um
  **positivo** na UTI. Ou seja: chegou sem a bactéria e pegou aqui.
- **Cluster** é quando há **duas ou mais aquisições do mesmo tipo de resistência na mesma
  semana**. Isso sugere que a bactéria pode estar passando de um paciente para outro.

Embaixo, a lista **"Internados na UTI sem swab há mais de 9 dias"**, com leito, data de
internação, último swab e quantos dias se passaram. A rotina da UTI é colher no 4º dia e
depois a cada 7 (essa rotina está em revisão pela CCIH); como o resultado leva cerca de 48
horas, mais de 9 dias sem swab quer dizer que uma coleta foi esquecida.

## Parte 4 — Passo a passo

1. Abra a aba e confira o **Período** (90 dias é o padrão).
2. Leia a caixa de **Alertas**, começando por "MDR sem precaução". Para cada paciente, abra a
   ficha, confirme que ele segue internado e acione a precaução de contato pela aba
   **Isolamentos**, seguindo a rotina da CCIH.
3. Vá à sub-aba **UTI adulto**. Olhe a semana atual: houve aquisição? Há cluster? Um cluster
   é motivo para avisar a equipe da CCIH no mesmo dia.
4. Confira a lista de **sem swab há mais de 9 dias** e avise o setor para colher.
5. Na tabela, para cada positivo ou SGB que você já avaliou, clique **"marcar visto"**. O
   aplicativo grava seu nome. Assim o colega não revisa o mesmo caso de novo, e o número
   "Positivos não vistos" diminui.
6. Na sub-aba **Nasal — adultos**, para cada MRSA, veja se a cirurgia cardíaca aparece na
   coluna própria. Quando a descolonização for feita, clique **"registrar"**, informe a data
   e o esquema usado e clique **Salvar**.

O "visto" e a descolonização ficam gravados **na própria cultura**, com rastro de quem fez e
quando. O botão **ficha** em cada linha abre a ficha do paciente.

## Parte 5 — Exemplos

**Exemplo inventado.** Na sub-aba UTI adulto, a semana de 07 a 13 mostra 2 aquisições e, na
coluna Cluster, "Resistente a carbapenêmicos". Dois pacientes de leitos vizinhos tinham swab
retal negativo na admissão e, oito e dez dias depois, swabs positivos para Klebsiella KPC. A
enfermeira da CCIH abre as duas fichas, confirma que ambos já estão em precaução de contato e
leva o caso à equipe, que decide reforçar a higiene das mãos e a limpeza do box e acompanhar
a aba Surtos nos dias seguintes.

**Outro exemplo inventado.** Um paciente de 70 anos vai fazer revascularização do miocárdio.
O swab nasal do pré-operatório cresce MRSA. A linha aparece na sub-aba Nasal com a cirurgia
na coluna "Cirurgia cardíaca" e o botão "registrar" na coluna Descolonização. Feita a
descolonização conforme a orientação da CCIH, a técnica clica "registrar", põe a data e
escreve o esquema no campo. O número "MRSA sem descolonização" cai em um.

## Parte 6 — Erros comuns e como evitar

- **Confundir colonização com infecção.** Swab positivo não é IRAS e não vai para a aba
  Infecções. Ele pede precaução, não antibiótico.
- **Esperar que ESBL apareça como positivo.** Pela decisão da CCIH, ele não entra na
  vigilância de colonização.
- **Tratar o SGB como isolamento.** O alerta é para a avaliação da gestante, não para
  colocar a paciente em precaução.
- **Ignorar a lista "sem swab".** Paciente sem swab é paciente cuja colonização ninguém sabe.
  Avise o setor.
- **Esquecer o "marcar visto".** Sem ele, todos os positivos parecem novos e o trabalho se
  repete.
- **Achar que a lista da UTI está vazia porque está tudo bem.** Se o relatório de internados
  do dia não foi importado, a lista também fica vazia. Confira a aba Importar.

## Parte 7 — Em uma frase

*A aba Colonização procura quem carrega bactéria resistente sem estar doente, aponta quem
ainda está sem precaução, cobra o swab atrasado da UTI e avisa quando a bactéria parece estar
passando de um paciente para outro.*
