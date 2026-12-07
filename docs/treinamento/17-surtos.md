# Aba Surtos — da suspeita automática à investigação registrada

*Treinamento do Aplicativo CCIH, um documento por aba. Este é sobre a aba **Surtos**. Leia antes
o documento geral ("o que são IRAS"). Exemplos são inventados.*

---

## Parte 1 — Por que este processo importa

Um **surto** é quando aparecem mais casos de uma infecção (ou de uma bactéria) do que o
esperado, num mesmo lugar e num mesmo período. No hospital, o surto quase sempre tem uma
**fonte comum**: um equipamento mal limpo, uma solução contaminada, uma falha de técnica
repetida, ou a bactéria passando de paciente em paciente pelas mãos da equipe. Enquanto a
fonte não é achada, os casos continuam.

O difícil é **perceber** o surto a tempo. Três culturas com a mesma bactéria, em três dias
diferentes, revisadas por três pessoas diferentes, parecem três casos isolados. Só quem olha
o conjunto vê o padrão. O aplicativo faz esse olhar de conjunto todos os dias, sobre todas as
culturas, e levanta a suspeita. A investigação, a conclusão e as medidas são da CCIH.

A investigação de um surto também precisa ficar **documentada**: hipótese, fonte provável,
medidas tomadas, conclusão, e os documentos (atas, fotos, laudos de água, relatórios). A aba
Surtos guarda tudo isso junto da suspeita.

## Parte 2 — Como o aplicativo detecta uma suspeita

A detecção roda sozinha, sobre as culturas importadas, e segue regras decididas pela CCIH:

- **Mesmo germe e mesmo perfil de resistência.** Não basta ser a mesma espécie: o
  antibiograma (o teste que mostra a quais antibióticos a bactéria é sensível ou resistente)
  precisa ser parecido. Bactérias sem antibiograma nenhum agrupam só pela espécie.
- **Em 14 dias**, no **mesmo setor** ou **depois do mesmo procedimento cirúrgico**.
- **Quantos pacientes**: **3** para germe esporádico. Bactéria com **marcador de resistência**
  (resistente a carbapenêmicos, MRSA, VRE, ESBL e outros) forma sempre um **grupo à parte** e
  também precisa de 3. Para germe **endêmico** no setor (que aparece ali o tempo todo), o
  limiar é a própria **linha de base** do setor nos 24 meses anteriores: o alerta só sai quando
  passa do habitual, e o número usado aparece na coluna **Limiar**.
- **Germe muito frequente** (como *E. coli*) só vira suspeita com marcador de resistência. A
  lista desses germes é ajustável em Configurações.
- **Estafilococo coagulase-negativo** e identificações preliminares (só "coco gram-positivo",
  "levedura") só entram depois que a CCIH classificou a cultura como infecção, porque muitas
  vezes são contaminação.
- **Ficam de fora**: swabs de vigilância (eles têm a aba Colonização), pronto atendimento,
  emergência e ambulatórios.
- **Ocorrência contínua é um surto só**: se um caso novo chega em até 14 dias do anterior, o
  mesmo surto se estende em vez de virar outro.

Os agregados de bactéria multirresistente aparecem **destacados**, com o selo **MDR**.

## Parte 3 — Onde a suspeita aparece

Primeiro no **Painel**, na caixa vermelha **"Suspeita de surto"**. Cada linha diz o setor, o
germe, quantos pacientes e o período. Ali há três atalhos:

- a caixinha **"não é surto"**, que descarta a suspeita;
- o botão **Culturas**, que abre a aba Culturas já filtrada por aquele germe;
- o botão **Investigar** (ou **Ver investigação**, se já existe), que abre a aba Surtos na
  suspeita escolhida. Clicar no texto da linha faz o mesmo.

Descartar **não apaga**: a suspeita sai do Painel, mas continua listada na aba Surtos com a
situação "descartado", e o descarte fica assinado.

## Parte 4 — Como a aba é organizada

No alto, um texto lembra as regras de detecção. Abaixo, o filtro **Situação** e o botão
**Descartar antigos não avaliados**. Depois, a tabela:

| Coluna | O que mostra |
|---|---|
| **Setor** | onde ocorreu; "(encerrada)" se a suspeita já saiu da janela de detecção |
| **Microrganismo** | o germe, o mecanismo de resistência e o selo MDR quando houver |
| **Pacientes** | quantos pacientes diferentes |
| **Limiar** | quantos pacientes foram exigidos para alertar |
| **Período** | primeira e última cultura |
| **Situação** | sem registro, em investigação, confirmado, encerrado, descartado ou antigo não avaliado |
| **Documentos** | quantos anexos |

**Antigo não avaliado** é a suspeita que terminou há mais de 6 meses sem ninguém ter olhado.
Ela sai do Painel e pode ser descartada em lote pelo botão do topo: cada uma ganha uma
investigação "descartado" assinada por quem clicou.

### Dentro de uma suspeita

Clique na linha. Abre um cartão com:

1. **Cruzamento automático dos dados dos pacientes** — o que os pacientes da suspeita têm
   **em comum** no banco: mesmo leito, mesmo setor de internação, internações simultâneas
   (quantos dias juntos, se no mesmo setor), mesmo procedimento cirúrgico, mesmo cirurgião,
   mesmo tipo de dispositivo, mesmo mecanismo de resistência, mesmo material de coleta. São
   **coincidências a verificar, não conclusões**. Se nada aparece, pode faltar importar
   internações, cirurgias ou dispositivos do período.
2. **Pacientes envolvidos** — prontuário, nome e datas das culturas; clicar abre a ficha.
3. **Registro da investigação** — Situação, Responsável, Hipótese, Fonte provável, Medidas
   adotadas e Conclusão.
4. **Documentos do surto** — a lista dos anexos, um campo de descrição e o botão **Anexar
   documentos**. Os arquivos são copiados para a subpasta `surtos/<código>` da pasta de dados,
   para acompanharem o banco na rede e não ficarem no computador de quem anexou.
5. O botão **Salvar investigação**.

## Parte 5 — Passo a passo

1. Veja no Painel se há suspeita nova. Clique **Investigar**.
2. Leia o cruzamento automático. Ele aponta onde procurar: um leito, um procedimento, um
   período em que os pacientes estiveram juntos.
3. Abra as fichas dos pacientes e confirme se as culturas são infecção ou colonização, e se
   fazem sentido juntas.
4. Mude a **Situação** para "em investigação", preencha a **Hipótese** e clique **Salvar
   investigação**. O código do surto aparece no cartão.
5. Conforme a investigação anda, registre a **Fonte provável** e as **Medidas adotadas** e anexe
   os documentos.
6. Ao concluir, escreva a **Conclusão** e mude a situação para "confirmado", "encerrado" ou
   "descartado".
7. Se logo de início ficar claro que não é surto, use a caixinha **"não é surto"** no Painel ou
   a situação "descartado" aqui. Um descarte também **corta a sequência**: casos novos depois
   dele formam uma suspeita nova.

## Parte 6 — Exemplos

**Exemplo inventado.** O Painel mostra "UTI adulto: *Acinetobacter baumannii* (resistente a
carbapenêmicos) — 3 pacientes", selo MDR. No cruzamento automático aparecem "internações
simultâneas: os três juntos por 6 dias no mesmo setor" e "mesmo tipo de dispositivo: ventilação
mecânica". A enfermeira registra a hipótese de transmissão cruzada, as medidas (reforço de
higiene das mãos, coorte dos pacientes, revisão da limpeza dos ventiladores) e anexa a ata da
reunião com a equipe da UTI. Três semanas sem caso novo; a situação passa a "encerrado".

**Outro exemplo inventado.** Três *Klebsiella pneumoniae* numa enfermaria, todas sensíveis e
com antibiogramas diferentes entre si, **não** geram suspeita: perfis diferentes indicam cepas
diferentes. Já três com o mesmo perfil, colhidas após o mesmo tipo de cirurgia, geram, e o
cruzamento mostra o procedimento em comum.

## Parte 7 — Erros comuns e como evitar

- **Tratar a suspeita como surto confirmado.** O aplicativo aponta coincidência; quem confirma
  é a CCIH, depois de investigar.
- **Descartar sem escrever o motivo.** Preencha a Conclusão: daqui a um ano alguém vai querer
  saber por quê.
- **Deixar a investigação só no papel ou no e-mail.** Anexe na aba; o anexo fica na pasta de
  dados, com o banco.
- **Achar que "nenhuma coincidência" quer dizer "nada em comum".** Pode ser falta de dado
  importado.
- **Deixar acumular "antigos não avaliados".** Revise o Painel toda semana.

## Parte 8 — Em uma frase

*O aplicativo olha todas as culturas juntas e levanta a suspeita quando o mesmo germe, com o
mesmo perfil, se agrupa acima do esperado; a CCIH investiga com o cruzamento automático,
registra hipótese, medidas e conclusão, anexa os documentos e decide, sem nunca apagar nada.*
