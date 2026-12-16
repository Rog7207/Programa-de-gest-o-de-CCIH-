# Guia de anotação — critérios de infecção em trechos de evolução

Cada trecho é uma frase (ou poucas frases) de evolução, já anonimizada: `[NOME]`, `[DATA]`, `[NUM]`,
`[REG]`, `[TEL]` substituem o que identificava alguém; `[D-3]` é uma data 3 dias antes da evolução,
`[D+0]` o próprio dia.

Para cada pergunta de `perguntas.json`, responda **sim** ou **nao**.

## O que é "sim"

O trecho **afirma** o achado como **presente no momento da evolução** (ou nas últimas 24 h).

## O que é "nao"

- o achado é **negado**: "afebril", "nega disúria", "sem secreção", "FO limpa e seca";
- é **passado**: "teve febre há uma semana", "febre em [D-6]", "ex-TQT", "retirada SVD";
- é **hipotético, condicional ou plano**: "se febre, colher culturas", "avaliar necessidade de CVC";
- é **risco, orientação ou rótulo de formulário**: "risco de infecção", "orientado sobre sinais de…";
- o trecho **não fala** do assunto (a grande maioria dos casos);
- há dúvida real que o trecho não resolve — na dúvida, **nao**, e marque `duvida: true`.

## Valores numéricos valem como afirmação

Muitos trechos trazem só o número, sem a palavra. O número decide:

| Pergunta | É "sim" quando o trecho traz | É "nao" |
|---|---|---|
| febre | Tax/T/temp de 38,0 °C ou mais | 37,9 ou menos; "subfebril"; "afebril" |
| hipotensao | PA sistólica abaixo de 90, ou PAM abaixo de 65, ou droga vasoativa em uso (noradrenalina, vasopressina, "c/ DVA") | "sem DVA", PA 100x60, "hipotensão postural?" como hipótese |
| taquicardia | FC acima de 100 bpm (adulto) ou "taquicárdico" | FC 100 ou menos; "normocárdico" |
| dispneia | FR acima de 22 ou "taquipneico", além de dispneia/tosse/tiragem | FR 22 ou menos em trecho sem queixa; FR programada do ventilador |
| troca_gasosa | saturação abaixo de 92% ou aumento de O₂/FiO₂/PEEP descrito | saturação 92% ou mais sem menção de piora |
| leuco | leucócitos acima de 12.000 ou abaixo de 4.000 (aceite "12,3" ou "12.3 mil" como 12.300) | entre 4.000 e 12.000; "sem leucocitose" |

Os limites desta tabela são os de adulto; os pediátricos estão no texto das perguntas `[criança…]`.

Vários valores no mesmo trecho (curva do dia): vale o mais recente ou, se não der para saber, o pior.

## Decisões tomadas depois do piloto (15/12/2026)

1. **Adulto e criança têm perguntas separadas.** As perguntas marcadas `[adulto]` usam o limite
   de adulto; as marcadas `[criança…]` / `[até 14 anos]` usam o limite pediátrico do critério da
   Anvisa. Responda TODAS para todo trecho, olhando só o número ou a palavra, sem tentar adivinhar
   a idade: "FC 181" é sim em taquicardia [adulto] e sim em fc_lactente; "FC 128" é sim em
   taquicardia [adulto] e nao em fc_lactente. Quem escolhe qual pergunta vale para o paciente é o
   fluxograma, pela idade do cadastro. Febre (38,0 °C ou mais) é a mesma para todas as idades.
2. **Exame "atual":** sem data, ou datado de [D-2] a [D+0]. De [D-3] para trás é nao.
3. **Dispositivo em lista** ("Invasivos: TOT, SVD, CVC"): conta como em uso, mesmo com data de
   inserção antiga ao lado. TOT listado ou parâmetros de ventilador (PEEP, FiO2, modo) = vm sim.
   Só "pressão de cuff" ou só "TQT" sem ventilador = vm nao.
4. **Sonda vesical de alívio / intermitente:** svd nao.
5. **Cateter umbilical (CUV, CUA), PICC, Shilley, Permcath, cateter de diálise:** cvc sim.
6. **dx_infeccao** inclui diagnóstico infeccioso ativo sem a palavra "infecção": apendicite,
   abscesso, celulite, pielonefrite, colecistite aguda, otite, meningite, empiema, osteomielite.
   Abscesso responde sim nas duas (abscesso e dx_infeccao). "PO de cirurgia por apendicite" sem
   infecção em curso é nao.
7. **troca_gasosa:** sim se saturação abaixo de 92 (o número basta, mesmo em DPOC) OU se o trecho
   descreve piora/aumento de suporte. Meta de saturação ("meta SpO2 88-90") não é medida: nao.
8. **PA:** "PA MÁX" é a sistólica e "PA MÍN" a diastólica; número com "x" ou "/" e mmHg vale como
   PA mesmo sem rótulo. Valor impossível (sistólica abaixo de 40, diastólica de um dígito): nao,
   com `duvida: true`.
9. **Faixas e curvas do dia** ("FC 108-139", "PAM 67-70-53-51"): vale o pior valor.
10. **Formulário de triagem:** "Nome do fluxo" e "Descritor" são rótulos e não contam; conta o
    valor medido e o que o paciente relata.
11. **Relato do paciente ou do acompanhante** de sintoma de hoje ("refere febre hoje") é sim;
    "há 2 dias", "antes da internação", "em casa ontem" é nao.
12. **Valor ilegível ou truncado:** nao, com `duvida: true`.
13. **Tosse:** só conta em dispneia se nova, em piora ou produtiva; "tosse eficaz" descrita pela
    fisioterapia é nao.

## Segunda leva de decisões (confirmadas pela CCIH em 15/12/2026)

14. **CPAP, VNI, BiPAP, cateter nasal de alto fluxo:** não são ventilação invasiva — vm nao, mesmo
    com PEEP e FiO2 escritos.
15. **Dispositivo com data de retirada** ("CVC [D-9] a [D-2]", "sacou SVD"): nao.
16. **Port-a-cath / cateter totalmente implantado:** cvc sim quando puncionado ou em uso; só
    "portador de port-a-cath" é nao.
17. **Diagnóstico com interrogação** ("pneumonia?", "ITU?"): dx_infeccao sim (é suspeita declarada).
    "Não descarto infecção", "afastar infecção" e "sem sinais de infecção": nao. "Choque?" sozinho
    não é hipotensao.
18. **insercao_cateter** vale para qualquer cateter venoso, central ou periférico (flebite com
    hiperemia, dor ou secreção no local da punção: sim). Gastrostomia, traqueostomia e dreno não
    são cateter vascular: nao.
19. **ferida_purulenta, ferida_flogose, deiscencia** são só de ferida operatória, incisão ou dreno.
    Lesão por pressão, úlcera crônica e lesão de pele sem cirurgia: nao.
20. **consciencia:** sim quando o trecho descreve o estado alterado agora (sonolento, confuso,
    desorientado, rebaixado, Glasgow abaixo de 15). É nao quando o trecho diz que é o basal do
    paciente, ou que é por sedação em curso.
21. **atb_novo:** antibiótico iniciado como profilaxia (cirúrgica, de parto) é nao.

### Decisões da CCIH de 15/12/2026 (22 a 27)

22. **imagem_torax:** conta consolidação, infiltrado, opacidade, cavitação e **derrame pleural**.
    **Atelectasia sozinha não conta.** Derrame pericárdico não é imagem de pulmão: nao.
23. **Laudo do radiologista conta** como achado: se o laudo traz as palavras acima ou a palavra
    "pneumonia", imagem_torax é sim (e "pneumonia" no laudo também vale para dx_infeccao).
24. **Imagem sem data conta** (trata-se como atual). Imagem com data antiga segue a decisão 2.
25. **abscesso:** "coleção" afirmada (em exame ou no leito cirúrgico) conta, mesmo sem a palavra
    abscesso. "Sem coleção", "avaliar coleção" e coleção de internação anterior: nao.
26. **insercao_cateter:** cateter arterial (PAI) e introdutor **não** contam; só cateter venoso,
    central ou periférico.
27. **calafrio:** tremor sozinho **não** é calafrio (nem em recém-nascido); precisa estar escrito
    calafrio.

### Decisões da CCIH de 16/12/2026, depois do primeiro teste (28 a 34)

28. **febre em curso × febre passada:** "febre há 5 dias", "com febre desde [D-3]", "episódios
    de febre" na queixa atual = o paciente ainda tem febre: **sim**. "Teve febre há 5 dias",
    "apresentou febre em [D-5]", "hoje afebril" = parou: nao.
29. **atb_novo — contagem de dias:** antibiótico listado com "D0" ou "D1" (ou D2, D5…) é
    antibiótico em uso, não decisão nova: nao. Só é sim com "novo esquema", "inicio", "troco",
    "escalono" escritos.
30. **atb_novo — decisão do médico:** "será necessário ATB", "indicado antibiótico", "vou
    iniciar" = o médico vai colocar antibiótico: **sim**. Condicional continua nao ("se febre,
    iniciar ATB", "avaliar necessidade de ATB").
31. **troca_gasosa:** paciente que estava sem oxigênio e passa a precisar ("necessitando de O₂
    2 L", "instalado CN"), ou "hipoxemia"/"cianose" escritos: **sim**. Oxigênio estável já em
    uso ("mantém CN 2 L") continua nao.
32. **dispneia:** FR alta em paciente no ventilador ou em VNI (FR do aparelho, junto de PEEP,
    PIP, PSV, FiO₂) **não conta**. Só conta FR do paciente em respiração espontânea ou a
    palavra (taquipneico, dispneico).
33. **dx_infeccao em lista de problemas:** diagnóstico infeccioso na lista "Atual" ou de
    problemas vale sim mesmo com data antiga ao lado ("Choque séptico de foco abdominal
    ([D-7])"): pela frase não dá para saber que acabou. Só é nao quando o trecho diz que foi
    tratado, resolvido ou é de internação anterior.
34. **Infestação não é infecção:** pediculose e escabiose são nao em dx_infeccao.

## Trechos sobre outra pessoa

"Pai faleceu de pneumonia", "filha com febre em casa", história familiar: tudo **nao**. Só conta
o que é do paciente.

## Regras por pergunta que costumam gerar erro

- **secrecao_resp**: secreção clara/hialina em pequena quantidade é nao; purulenta, espessa amarelada/esverdeada, ou "aumento da secreção/aspirações" é sim.
- **troca_gasosa**: precisa de PIORA (dessaturou, passou a precisar de O₂, aumentou O₂/FiO₂/PEEP); "em AA, sat 96%" e "mantém CN 2 L" são nao.
- **vm / svd / cvc**: sim só se o dispositivo está em uso agora; "retirado", "sacou", "previsto" são nao.
- **ferida_purulenta** × **secrecao_resp**: purulenta de ferida/dreno não é respiratória, e vice-versa.
- **dx_infeccao**: diagnóstico ou suspeita de infecção ativa escrita pelo profissional; antecedente ("ITU de repetição"), profilaxia e "sem sinais de infecção" são nao.
- **atb_novo**: iniciar, trocar ou escalonar agora; "em uso de", "D5 de" e "mantém" são nao.
- **outra_causa**: só quando uma causa não infecciosa é NOMEADA para os sinais.

## Formato da resposta (uma linha por trecho)

`{"id": "F…", "sim": ["febre", "taquicardia"], "duvida": false}`

`sim` lista só as perguntas com resposta sim (lista vazia quando nenhuma); todas as outras são nao.
