# Servidor de teste — banco estruturado (fase 2)

**Teste isolado.** Vive só no ramo `teste/servidor-banco` e na pasta `servidor/`. Não altera o
aplicativo (`index.html`, `js/`), não entra no `main` nem no pacote da CCIH, e **nunca grava na
pasta de dados**: o importador copia os Excel para `servidor/dados/copia-<carimbo>/` e monta o
SQLite a partir da cópia. `servidor/dados/` e `servidor/.venv/` ficam fora do git (dados de
pacientes).

## Como rodar

```bash
cd servidor
~/.local/python312/bin/python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # 1ª vez
node exportar_esquemas.js                                   # esquemas do app → esquemas.json
.venv/bin/python importar.py --pasta "/caminho/Dados CCIH HNSC"   # cópia + SQLite (~10 s)
.venv/bin/uvicorn app:app --host 127.0.0.1 --port 8090       # servidor (só nesta máquina)
.venv/bin/python medir.py                                    # Excel × servidor
```

## Acesso pela rede Tailscale (02/12/2026)

- **Senha:** autenticação básica do navegador em todas as rotas (inclusive `/docs`). Usuário
  `ccih`; a senha é gerada na 1ª subida e fica em `servidor/dados/senha.txt` (fora do git, só o
  dono lê). Para trocar: apagar o arquivo e reiniciar o servidor.
- **Só a rede Tailscale:** o servidor escuta no endereço Tailscale deste computador — os
  computadores da conta Tailscale alcançam; a rede local e a internet não.

```bash
.venv/bin/uvicorn app:app --host 100.96.74.1 --port 8090     # Tailscale (rogerio001)
```

  Abrir em outro computador da rede Tailscale: `http://100.96.74.1:8090/docs`.
- `tailscale serve` (HTTPS com nome) precisa ser ativado uma vez no painel da conta Tailscale;
  **nunca** usar `tailscale funnel` (abre para a internet).

## Senha curta por pessoa (15/12/2026)

A senha longa (`dados/senha.txt`, usuário `ccih`) abre a porta do servidor e é a mesma para todos.
O **nome** pedido em "Quem está usando?" passa a valer só com a **senha curta da pessoa**:

- primeiro acesso de um nome: a própria pessoa cria a senha (mínimo 4 caracteres);
- 5 erros seguidos bloqueiam aquele nome por 15 minutos;
- fica em `dados/usuarios.sqlite` (fora do `ccih.sqlite`, que é refeito a cada importação), só como
  PBKDF2-SHA256 com sal;
- a sessão é um cookie de 12 h guardado na memória do servidor (reiniciar pede a senha de novo);
  toda rota `/api/` exige sessão, menos `/api/usuarios/` e `/api/saude`;
- "Esqueci a senha" apaga a senha curta daquele nome, exigindo a senha longa do servidor;
- "trocar" (rodapé do menu) encerra a sessão.

É o primeiro passo do controle de acesso por pessoa (perfis por profissão: a construir). Vale só no
modo servidor; no aplicativo de sempre (pasta de dados) nada muda — lá quem tem a pasta tem os
arquivos, e uma senha na tela não protegeria nada.

## O aplicativo pelo servidor (02/12/2026)

Abrir `http://100.96.74.1:8090/` (usuário `ccih` + senha) num computador da rede Tailscale: o
servidor entrega o PRÓPRIO aplicativo (`index.html`, `js/`, `css/`, `lib/`) com a marca
`window.CCIH_SERVIDOR`, que liga `js/dados-servidor.js`:
- `lerBanco`/`gravarBanco` viram chamadas à API, com cache por versão (o banco fica na memória
  da aba; o servidor responde 304 se nada mudou);
- a "pasta de dados" vira uma pasta virtual no servidor (`dados/pasta/`): travas, originais
  importados, fichas e anexos funcionam pelo mesmo código de sempre;
- sem escolha de pasta. Aberto do jeito de sempre (index.html + pasta), o app é o de antes.

Medido na 1ª versão: Infecções abre em 1,9 s, Culturas e Pós-alta em 0,5 s; gravação completa
(trava → ler → alterar → gravar) em 30 ms; 2ª leitura de um banco 0,08–0,2 s.

Teste automatizado: uma instância extra em 127.0.0.1 com `CCIH_SEM_SENHA=1` dispensa a senha só
para conexões locais — nunca ligar essa variável na instância da rede Tailscale.

## Emergência sem servidor (a fazer)

Ideia da CCIH: de tempos em tempos, cada computador guarda uma cópia COMPACTADA do SQLite; numa
falha, descompacta e sobe um servidor local com ela (os Excel são lentos demais para isso).

## O que existe

| Arquivo | Papel |
|---|---|
| `exportar_esquemas.js` | lê `js/esquemas.js` do app — o servidor usa as MESMAS tabelas e colunas |
| `importar.py` | copia os `.xlsx` (e `arquivo/`) e monta `dados/ccih.sqlite`: uma tabela por banco + aba, colunas texto, índices em Prontuario, Atendimento, ID_* e Data*; arquivo morto com `_arquivo` |
| `app.py` | API (FastAPI): ler banco inteiro (mesmo formato do `lerBanco`), consulta filtrada por paciente/atendimento/período, ficha completa do paciente, alteração de UMA linha |
| `medir.py` | compara os tempos com a leitura do Excel como o app faz hoje |

## Primeira medição (02/12/2026, cópia do banco local)

| Operação | Excel (hoje) | Servidor |
|---|---|---|
| Ler pacientes inteiro | 5,3 s | 0,54 s |
| Ler culturas inteiro | 2,8 s | 0,34 s |
| Ler antibióticos inteiro | 3,2 s | 0,31 s |
| Ler denominadores inteiro | 4,2 s | 0,42 s |
| Ficha de 1 paciente (tudo, com arquivo morto) | 13,7 s | 4 ms |
| Culturas de um mês | 2,8 s | 19 ms |
| Alterar 1 linha | regrava o arquivo (segundos, com trava) | 3 ms, transação |

Importação completa (17 bancos, 55 tabelas, 196 MB): 9 s.

## Próximos passos (a decidir)

1. Uma cópia de teste do aplicativo com a camada de dados (`lerBanco`/`gravarBanco`/`comTrava`)
   apontando para este servidor — o original continua com os Excel.
2. Gravação por linha nas telas que mais travam (avaliação de cultura, pós-alta, antibióticos).
3. Rodar num computador da CCIH; acesso pela rede interna (hoje só 127.0.0.1), com usuário.
4. Exportação de volta para Excel (backup legível e plano B).

## Análise noturna em lote pelo Drive (03/12/2026)

Para o hospital usar a IA sem Tailscale: o aplicativo (Configurações → "🤖 Análise noturna por
IA") envia ao fim do dia as suspeitas de IRAS a confirmar (IPCS, ITU) e os cursos de antibiótico da
fila, SEM identificação e CIFRADOS (AES-256-GCM), por POST ao Apps Script
`scripts/apps-script-ia-lote.gs` (caixa de correio numa pasta do Drive da CCIH — o script só guarda
cifra, não tem a chave). Aqui no consultório:

```bash
cp servidor/ia-lote.env.exemplo servidor/dados/ia-lote.env   # preencher URL, segredo e chave
node servidor/ia-lote.js            # roda uma vez: baixa, decifra em memória, analisa, devolve cifrado, apaga
node servidor/ia-lote.js --vigiar   # fica no ar e roda todo dia na hora de IA_LOTE_HORA
```

Nada é gravado aqui (só o log com códigos opacos e tempos). De manhã, no hospital, "Buscar
respostas" traz as análises para os cartões. Testado ponta a ponta com uma caixa de correio falsa
local (44 casos: 24 IRAS, 20 antibióticos; pacote de 824 KB).

## Contas, administrador e registro (17/12/2026)

Primeiro passo do controle de acesso por perfil. Página **`/admin`** ("Contas e acessos", atalho no
menu do aplicativo para o administrador).

- **Primeiro administrador**: quem está logado e confirma com a senha longa do servidor (só enquanto
  não existe nenhum). Os seguintes são nomeados por um administrador.
- **Depois que há administrador**: só entra o nome que ele **liberou** (a pessoa continua criando a
  própria senha no primeiro acesso — o administrador não conhece a senha de ninguém); senha
  esquecida é ele quem redefine (a senha longa deixa de servir para isso); bloquear ou remover
  derruba a sessão na hora; não se bloqueia/remove a própria conta nem o único administrador.
- **Registro**: cada ação fica em `usuarios.sqlite`, tabela `registro` (quando, quem, o quê, em quem).
- **Perfil**: cada conta tem um (`PERFIS` em `app.py`); por ora só "Equipe da CCIH (acesso
  completo)". Os perfis restritos entram aqui, com a regra conferida pelo SERVIDOR.
- **Socorro da TI** (único administrador saiu ou esqueceu a senha): `administrador.py --listar |
  --nomear "Nome" | --redefinir "Nome"` (no pacote Linux: `5-administrador.sh`).
- **Testes**: `.venv/bin/python testar_contas.py` — sobe o servidor numa pasta temporária
  (`CCIH_DADOS`) e não toca no banco nem nas contas de verdade.
- Contas já existentes (criadas antes desta versão) continuam valendo, com perfil "ccih".

## Pasta de relatórios no servidor (18/12/2026)

Os relatórios do Tasy ficam numa pasta DO SERVIDOR; a tela Importar lista o que há de novo e importa
tudo de uma vez, na ordem do procedimento (censo primeiro — `ordenarParaImportar`, em `js/alertas.js`).

- **Onde se define**: Configurações → "Pasta de relatórios no servidor" (só o administrador; fica em
  `dados/servidor.json` e no registro). Recusadas: a raiz, caminho relativo, pasta inexistente e
  qualquer pasta que contenha ou esteja dentro da pasta de dados do servidor.
- **O servidor só lê**: primeiro nível da pasta, só arquivos comuns .xlsx/.xls/.csv/.txt/.dbf/.pdf;
  atalho (link) e nome com barra são recusados. Nada é movido nem apagado; o que já entrou fica
  anotado por nome + tamanho + data (arquivo reenviado com outro conteúdo volta a aparecer como novo).
- **O que entra sozinho**: arquivo com perfil de importação salvo (ou pacote de miniapp). O resto
  (relatório novo, ou os que têm tela própria: 2396, evoluções, sinais vitais…) aparece com o botão
  "Abrir no importador"; depois de importado assim, marcar com "já importei".
- "Importar uma pasta deste computador" continua; servido por http, o navegador usa o seletor
  antigo de pasta (`webkitdirectory`), porque o moderno só existe em https/localhost.
- O usuário do serviço (`ccih`) precisa de permissão de LEITURA na pasta.

