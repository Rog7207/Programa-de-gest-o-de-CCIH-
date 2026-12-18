/* Esquemas do banco (arquivos Excel) e tipos de relatório do importador. */

const ESQUEMAS = {
  pacientes: {
    arquivo: 'pacientes.xlsx',
    arquivoMorto: true,
    abas: {
      pacientes: ['Prontuario', 'Nome', 'DataNascimento', 'Sexo', 'Telefone', 'Descartado', 'DescartadoPor', 'DescartadoEm', 'CriadoPor', 'CriadoEm'],
      internacoes: ['ID_Internacao', 'Prontuario', 'Atendimento', 'DataInternacao', 'DataAlta', 'SetorAtual', 'Leito', 'Clinica', 'Desfecho', 'Obito', 'CriadoPor', 'CriadoEm', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao', 'NumeroProntuario'],
      obitos: ['ID_Obito', 'Prontuario', 'Atendimento', 'Nome', 'DataEntrada', 'DataObito', 'Idade', 'Sexo', 'Medico', 'Setor', 'CriadoPor', 'CriadoEm']
    }
  },
  culturas: {
    arquivo: 'culturas.xlsx',
    arquivoMorto: true,
    abas: {
      culturas: ['ID_Cultura', 'IDOrigem', 'Prontuario', 'DataColeta', 'DataResultado', 'Setor', 'Material', 'Sitio', 'Resultado', 'Microrganismo', 'MecanismoResistencia', 'Antibiograma', 'StatusRevisao', 'AvaliacaoCCIH', 'CriadoPor', 'CriadoEm', 'ID_IRAS',
        /* Resultado do LACEN (18/12/2026): a cultura enviada ao laboratório de referência volta
           com a identificação e a resistência confirmadas e o mecanismo (teste fenotípico e, quando
           feito, o gene). Registrado à mão na aba Culturas; NÃO substitui o laudo do hospital. */
        'LacenDataLaudo', 'LacenMicrorganismo', 'LacenResistencia', 'LacenMecanismoFenotipico', 'LacenMecanismoGenotipico', 'LacenObservacao',
        /* Regra automática que classificou (ou mandou avaliar por exceção) — 16/10/2026. */
        'TriagemRegra', 'SitioSwab', 'VigilanciaVistoPor', 'VigilanciaVistoEm', 'DescolonizacaoEm', 'DescolonizacaoObs',
        /* Recado de quem classificou a cultura para quem vai confirmar a IRAS (09/11/2026); quando
           abre caso, a mesma nota entra no diário (Observacoes) do caso. */
        'ObservacaoAvaliacao', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao'],
      sensibilidade: ['ID_Cultura', 'Antibiotico', 'Resultado']
    }
  },
  /* Tela "Bom dia, CCIH" (08/12/2026): edições de leitura curta que trocam a cada 48–72 h.
     A edição inteira vai em Conteudo (JSON validado por validarEdicao, inicio.js). Leituras dizem
     quem já viu a edição no dia (abre no 1º acesso do dia, nunca interrompe o trabalho). */
  inicio: {
    arquivo: 'inicio.xlsx',
    abas: {
      edicoes: ['ID_Edicao', 'Data', 'ProximaEm', 'Conteudo', 'PublicadoPor', 'PublicadoEm'],
      leituras: ['ID_Edicao', 'Usuario', 'Data', 'Em'],
      reacoes: ['ID_Edicao', 'Bloco', 'Tipo', 'Usuario', 'Em'],
      respostas: ['ID_Edicao', 'Bloco', 'Usuario', 'Opcao', 'Certa', 'Em'],
      comentarios: ['ID_Edicao', 'Usuario', 'Texto', 'Em']
    }
  },
  surtos: {
    arquivo: 'surtos.xlsx',
    abas: {
      investigacoes: ['ID_Surto', 'Setor', 'Microrganismo', 'Mecanismo', 'DataInicio', 'DataFim', 'PacientesEnvolvidos',
        'Situacao', 'Hipotese', 'FonteProvavel', 'MedidasAdotadas', 'Conclusao', 'Responsavel',
        'DataAbertura', 'DataEncerramento', 'CriadoPor', 'CriadoEm', 'AtualizadoPor', 'AtualizadoEm'],
      documentos: ['ID_Surto', 'Arquivo', 'Descricao', 'CriadoPor', 'CriadoEm'],
      pacientes_surto: ['ID_Surto', 'Prontuario', 'ID_Cultura', 'DataColeta', 'Observacao']
    }
  },
  /* Atas de reunião (15/12/2026): vêm do miniaplicativo de atas (JSON "ata/v1") e são conferidas e
     editadas na aba Atas. Da reunião fica só a ata — transcrição, áudio e fotos não entram no banco.
     Os encaminhamentos (tarefas) são linhas próprias, para acompanhar responsável, prazo e estado. */
  atas: {
    arquivo: 'atas.xlsx',
    abas: {
      atas: ['ID_Ata', 'IdOrigem', 'Titulo', 'Comissao', 'Local', 'Data', 'HoraInicio', 'HoraFim', 'Pauta', 'Resumo',
        'Status', 'AprovadoPor', 'AprovadoEm', 'Origem', 'ImportadoPor', 'ImportadoEm', 'CriadoPor', 'CriadoEm', 'EditadoPor', 'EditadoEm'],
      participantes: ['ID_Ata', 'Ordem', 'Nome', 'Funcao', 'Lotacao', 'Presente'],
      secoes: ['ID_Ata', 'Ordem', 'Titulo', 'Texto', 'Decisoes'],
      tarefas: ['ID_Tarefa', 'ID_Ata', 'Ordem', 'Descricao', 'Responsavel', 'Prazo', 'Status', 'ConcluidaEm', 'Observacao',
        /* rastro do prazo e das revisões nas reuniões seguintes (pendências, 15/12/2026) */
        'PrazoOriginal', 'Adiamentos', 'Revisoes']
    }
  },
  sepse: {
    arquivo: 'sepse.xlsx',
    abas: {
      casos: ['ID_Caso', 'Prontuario', 'Setor', 'DataProtocolo', 'DataEntrada', 'DataSaida', 'Desfecho',
        'SepseConfirmada', 'FocoInfeccioso', 'ClassificacaoNEWS', 'SBAR',
        'HoraNEWS', 'HoraNEWSEnf', 'HoraPrescricaoEnf', 'HoraChegadaMedico', 'HoraAntibiotico',
        'MinutosReavaliacaoNEWS', 'MinutosPrescricao', 'MinutosChegadaMedico', 'MinutosAntibiotico',
        'SituacaoAntibiotico', 'AntibioticoAte1h', 'HemoculturaAntesATB', 'SoroFisiologico1h', 'Lactato1h', 'DebitoUrinario1h',
        'O2ConformeProtocolo', 'ConformeProtocolo', 'BundleCompleto', 'Reavaliado1h', 'Reavaliado3h',
        'EvoluidoConfirmado', 'Medico', 'MotivoNaoConformidade', 'Observacoes',
        'ExcluidoIndicadores', 'MotivoExclusao', 'CriadoPor', 'CriadoEm', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao',
        /* Protocolos vindos da conversa do WhatsApp (11/12/2026, sepse-whatsapp.js): de onde veio o caso,
           o atendimento e as iniciais (nunca o nome), e os campos que só a mensagem-modelo traz. */
        'Fonte', 'Atendimento', 'Iniciais', 'SinaisApresentados', 'NEWSTecnico', 'NEWSEnf',
        'HoraLabAvisado', 'HoraChegadaLab', 'HoraChamadoMedico', 'HoraChamadoTRR', 'HoraChegadaTRR',
        'LactatoValor', 'Diurese1h', 'ExpansaoVolemica']
    }
  },
  antibioticos: {
    arquivo: 'antibioticos.xlsx',
    abas: {
      /* Atendimento/IDOrigem e os campos de análise vêm do relatório "análise de
         antibióticos" do Tasy (tipo analise_atb): DataSuspensao é o fim EFETIVO do uso
         (o DOT usa ela quando existe); DiasSolicitados × DiasLiberados + DataFimCCIH
         registram a intervenção da CCIH sobre o curso. */
      prescricoes: ['ID_Prescricao', 'Prontuario', 'Atendimento', 'IDOrigem', 'Antibiotico', 'Dose', 'Via', 'Frequencia', 'DataInicio', 'DataFim', 'DataSuspensao', 'SuspensoPor', 'DiasSolicitados', 'DiasLiberados', 'DataFimCCIH', 'DiaTerapia', 'Setor', 'Indicacao', 'UltimaEvolucao', 'Restrito', 'ParecerInfecto', 'CriadoPor', 'CriadoEm'],
      /* SetorRelatorio/SetorConferido/NaoInternado (09/12/2026): onde o paciente está de verdade,
         anotado na avaliação — para entender os cursos que chegam sem setor ou depois da alta. */
      avaliacoes: ['ID_Prescricao', 'Prontuario', 'Antibiotico', 'Indicacao', 'Topografia', 'OrigemInfeccao', 'Avaliacao', 'Recomendacao', 'ParecerTexto', 'Avaliador', 'DataDados', 'CriadoEm', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao',
        'SetorRelatorio', 'SetorConferido', 'NaoInternado',
        /* Curso prolongado (11/12/2026): quando o alerta de tempo excessivo deve voltar */
        'AvisarDeNovoEm'],
      /* Decisões empíricas registradas pelos médicos assistentes no miniapp: o que foi
         perguntado (Respostas), o que o protocolo sugeriu e o que foi de fato prescrito.
         É a matéria-prima do cruzamento futuro entre conduta e desfecho microbiológico. */
      decisoes_empiricas: ['ID_Decisao', 'Data', 'Hora', 'Prontuario', 'CRM', 'Protocolo', 'Sindrome', 'ID_Fluxo', 'Respostas',
        'EsquemaSugerido', 'AvisosLocais', 'CondutaAdotada', 'SeguiuProtocolo', 'AntibiogramaPeriodo',
        'VersaoProtocolo', 'VersaoMiniapp', 'CriadoPor', 'CriadoEm', 'ImportadoPor', 'ImportadoEm'],
      /* Dispensação da farmácia por mês × setor × apresentação (Tasy 2381; 2380 agregado):
         é a base do DDD oficial — o DOT pelas prescrições fica inflado por cursos sem fim
         registrado (06/12/2026: meropenem nov = 1.511 frascos dispensados × 2.889 DOT). */
      consumo_farmacia: ['ID_Consumo', 'Competencia', 'Setor', 'Antibiotico', 'Apresentacao', 'ConcentracaoPorUnidade',
        'UnidadeConcentracao', 'Quantidade', 'Valor', 'Fonte', 'CriadoPor', 'CriadoEm']
    }
  },
  cirurgias: {
    arquivo: 'cirurgias.xlsx',
    abas: {
      cirurgias: ['ID_Cirurgia', 'Prontuario', 'Telefone', 'DataCirurgia', 'Procedimento', 'ProcedimentoNHSN', 'Cirurgiao', 'PotencialContaminacao', 'ASA', 'DuracaoMin', 'IndiceNNIS', 'Atendimento', 'Carater', 'ProfilaxiaAntibiotico', 'ProfilaxiaInicio', 'IntervaloProfilaxia', 'Obito', 'StatusVigilancia', 'VigilanciaPor', 'MensagemEnviadaEm', 'UltimoContato', 'ObservacoesVigilancia', 'ISC', 'TipoISC', 'ID_IRAS', 'InvestigadoPor', 'ValidadoPor', 'ValidadoEm', 'Contato90Em', 'Contato90Por', 'CriadoPor', 'CriadoEm', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao']
    }
  },
  uti: {
    arquivo: 'uti.xlsx',
    abas: {
      visitas: ['ID_Visita', 'Data', 'Setor', 'Leito', 'Prontuario', 'CVC', 'CVC_Qtd', 'CVC_Indicacoes', 'CVC_Retirar', 'VM', 'VM_Indicacao', 'VM_Retirar', 'SVD', 'SVD_Indicacao', 'SVD_Retirar', 'NPT', 'SuspeitaIRAS', 'FocoSuspeito', 'Observacoes', 'CriadoPor', 'CriadoEm'],
      avaliacoes_atb: ['Data', 'Setor', 'Leito', 'Prontuario', 'Antibiotico', 'Indicacao', 'Avaliacao', 'Recomendacao', 'CriadoPor', 'CriadoEm', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao']
    }
  },
  /* Foto OPERACIONAL das evoluções do Tasy: substituída a cada importação do arquivo
     diário e retida só enquanto o paciente tem pendência (cultura no painel de revisão
     ou antibiótico em curso) — sem pendência, a evolução é apagada na importação
     seguinte, por decisão do usuário (16/09/2026). Texto aparado; NUNCA sai em
     exportação ou miniapp. */
  evolucoes: {
    arquivo: 'evolucoes.xlsx',
    abas: {
      evolucoes: ['ID_Evolucao', 'Atendimento', 'Prontuario', 'Setor', 'Categoria', 'DataEvolucao', 'Autor', 'Texto', 'SinaisInfeccao', 'CriadoPor', 'CriadoEm'],
      /* Sinais vitais estruturados (relatório 2411 do Tasy): uma linha por medida, foto dos
         últimos 7 dias. */
      sinais_vitais: ['ID_SinalVital', 'Atendimento', 'Prontuario', 'Setor', 'DataMedida', 'PAS', 'PAD', 'PAM', 'FC', 'FR', 'Temp', 'SatO2', 'Peso', 'CriadoPor', 'CriadoEm'],
      /* CORPUS de treinamento (pedido de 15/10/2026): cada vez que a CCIH decide sobre um
         sinal achado numa evolução (suspeita de IRAS aberta/confirmada/descartada; agravo
         notificável notificado/descartado), guardamos a decisão + o texto da evolução. É a
         matéria-prima para um classificador futuro. Fica SÓ na pasta de dados; para sair
         daqui precisa ser anonimizado (texto pode conter nomes). */
      corpus: ['ID_Corpus', 'Tipo', 'Decisao', 'Sinais', 'Trecho', 'TextoEvolucao', 'ID_Evolucao', 'ID_Caso',
        'Prontuario', 'DataEvolucao', 'Setor', 'DecididoPor', 'DecididoEm', 'AtualizadoPor', 'AtualizadoEm']
    }
  },
  /* HISTÓRICO acumulado das evoluções (pedido de 16/10/2026): o Tasy exporta um recorte
     diário, e o dossiê de internação para a IA precisa das últimas 3 semanas — então cada
     importação ACRESCENTA aqui todas as evoluções do dia (deduplicadas), e a retenção guarda
     enquanto o paciente está internado ou a evolução tem menos de DOSSIE_RETENCAO_HISTORICO_DIAS.
     Sem autor (minimização). Texto NUNCA sai da pasta de dados. Arquivo separado da foto
     operacional para não inchar o que a ficha lê a cada abertura. */
  evolucoes_historico: {
    arquivo: 'evolucoes_historico.xlsx',
    abas: {
      evolucoes: ['ID_Evolucao', 'Atendimento', 'Prontuario', 'Setor', 'Categoria', 'DataEvolucao', 'Texto', 'SinaisInfeccao', 'ImportadoEm']
    }
  },
  higiene_maos: {
    arquivo: 'higiene_maos.xlsx',
    abas: {
      observacoes: ['ID_Observacao', 'Data', 'Setor', 'Turno', 'Observador', 'Tecnica', 'TipoHigienizacao', 'Categoria', 'Momento', 'Acao', 'DuracaoSegundos', 'Ocorrencia', 'CriadoEm'],
      consumo_alcool: ['Mes', 'Setor', 'Volume_ml']
    }
  },
  iras: {
    arquivo: 'iras.xlsx',
    abas: {
      /* AgenteOriginal + ID_CulturaAgente: rastro das correções de agente pela cultura
         vinculada (scripts/corrigir-agentes-iras.js) — a cultura ligada pode ser a errada,
         então toda correção fica visível e reversível. AgenteOriginal guarda o valor
         PRIMITIVO (nunca sobrescrito por correções posteriores). */
      /* Ciclo (CCIH do HNSC, 22/09/2026): em investigação → confirmado → DIGITADO no Tasy.
         ID_Tasy é o id da linha no export do Tasy (conciliação sem duplicar na reentrada);
         FichaEm é quando a ficha de notificação foi impressa. */
      casos: ['ID_IRAS', 'Prontuario', 'DataInfeccao', 'Topografia', 'CriterioDiagnostico', 'Setor', 'DispositivoAssociado', 'Microrganismo', 'AgenteOriginal', 'ID_CulturaAgente', 'Desfecho', 'StatusInvestigacao', 'NotificadoANVISA', 'Observacoes', 'ConfirmadoPor', 'ConfirmadoEm', 'ID_Tasy', 'DigitadoPor', 'DigitadoEm', 'FichaEm', 'ForaDigitacaoPor', 'ForaDigitacaoEm', 'CriadoPor', 'CriadoEm',
        /* ISC: a cirurgia a que a infecção pertence (21/10/2026) — o paciente pode ter feito
           mais de uma; a pós-alta já sabia (ID_IRAS na cirurgia), as outras detecções não. */
        'ID_CirurgiaAssociada',
        /* ISC: a data da infecção passa a ser a DATA DA CIRURGIA (padrão da CCIH há anos);
           a data em que a infecção foi detectada fica aqui. */
        'DataDeteccao', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao'],
      /* Fichas de notificação impressas: o arquivo fica em fichas/ dentro da pasta de dados
         (registro do que foi usado na digitação); Casos = IDs separados por ';'. */
      fichas: ['ID_Ficha', 'Arquivo', 'Casos', 'CriadoPor', 'CriadoEm']
    }
  },
  /* Censo mensal agregado por setor: os denominadores que o censo individual não dá.
     É o que permite densidade de IRAS POR SETOR — sem ele só há o total do hospital,
     porque lá o censo registra o setor de entrada, não onde o paciente ficou. */
  denominadores: {
    arquivo: 'denominadores.xlsx',
    abas: {
      censo_setor: ['ID_Censo', 'Competencia', 'Setor', 'Admitidos', 'Altas', 'Obitos',
        'Internados', 'PacientesDia', 'MediaPermanencia', 'CriadoPor', 'CriadoEm'],
      /* Contagem DIÁRIA de dispositivos, formato longo (um dia × estrato × dispositivo por
         linha). É o denominador das taxas por 1.000 dias de dispositivo. */
      dispositivos_dia: ['ID_Dispositivo', 'Data', 'Competencia', 'Setor', 'Estrato',
        'Dispositivo', 'Contagem', 'CriadoPor', 'CriadoEm'],
      /* Passagem de setor (transferências): uma linha por estada em setor, com entrada e
         saída datadas. Dá pacientes-dia POR SETOR de verdade — o único que sabe ONDE o
         paciente ficou, não só por onde entrou. */
      /* CodigoPessoa = a coluna "Prontuário" do 2536. Conferido com o 2655 em 16/12/2026 (11.658
         atendimentos): é o NÚMERO DO PRONTUÁRIO verdadeiro — quem guardava o código da pessoa física
         era a chave `Prontuario` do censo 50023. O nome da coluna ficou (não se renomeia coluna do
         banco). Prontuario fica vazio nas passagens: a ligação com o paciente é pelo Atendimento. */
      passagem_setor: ['ID_Passagem', 'Atendimento', 'Setor', 'EntradaSetor', 'SaidaSetor',
        'CriadoPor', 'CriadoEm', 'Prontuario', 'Leito', 'CodigoPessoa'],
      /* Atendimentos que o 2536 mostrou passando por setor de OUTRO estabelecimento do mesmo Tasy
         (07/12/2026): ficam lembrados para que nenhum outro relatório (cirurgias, por exemplo) os
         traga para dentro — a pós-alta nunca deve ligar para paciente operado em outro hospital. */
      atendimentos_fora: ['Atendimento', 'SetorDeFora', 'VistoEm']
    }
  },
  dispositivos: {
    arquivo: 'dispositivos.xlsx',
    abas: {
      dispositivos: ['ID_Dispositivo', 'Prontuario', 'Nome', 'Dispositivo', 'Categoria', 'DataInstalacao', 'DataRetirada', 'Status', 'CriadoPor', 'CriadoEm'],
      /* Checklists de bundle do Tasy (relatórios 1116 CVC/SVD e 2166 PAV, 16/11/2026): uma
         linha por avaliação feita à beira do leito (atendimento, data/hora, avaliador, leito).
         Tipo = PAV/CVC/SVD; Dispositivo = VM/CVC/SVD. Prontuário resolvido pelo censo. */
      checklists: ['ID_Checklist', 'Atendimento', 'Prontuario', 'Setor', 'Leito', 'Data', 'Hora', 'Avaliador', 'Tipo', 'Dispositivo', 'TipoAvaliacao', 'CriadoPor', 'CriadoEm']
    }
  },
  isolamentos: {
    arquivo: 'isolamentos.xlsx',
    abas: {
      /* Observacoes: diário datado e assinado da CCIH sobre o isolamento (16/09/2026). */
      precaucoes: ['ID_Precaucao', 'Prontuario', 'Setor', 'Leito', 'TipoPrecaucao', 'Motivo', 'DataInternacao', 'DataInicio', 'DataFim', 'Status', 'VistoEm', 'Observacoes', 'CriadoPor', 'CriadoEm', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao'],
      decisoes: ['ID_Cultura', 'Prontuario', 'Decisao', 'Justificativa', 'CriadoPor', 'CriadoEm']
    }
  },
  /* Notificações do SINAN (export NINDINET da própria CCIH/NHE). O app NÃO notifica o SINAN —
     guarda a notificação já feita para CRUZAR com os internados (notificado ✓ × pendente ⚠).
     Minimização LGPD: resolvemos o Prontuario pela identidade e NÃO gravamos nome, mãe, endereço
     ou CNS; quando não resolve a um paciente conhecido, fica só o agravo/datas (Identificado=nao). */
  /* Registro de cada carga de relatório (10/11/2026): é o que a lista de conferência da aba
     Importar usa para dizer o que já entrou hoje/nesta semana/neste mês. Relatorio = id do
     CATALOGO_CARGAS (alertas.js); Tipo = tipo de importação. */
  cargas: {
    arquivo: 'cargas.xlsx',
    abas: { cargas: ['Data', 'Hora', 'Relatorio', 'Tipo', 'Arquivo', 'Linhas', 'Por'] }
  },
  sinan: {
    arquivo: 'sinan.xlsx',
    abas: {
      notificacoes: ['ID_Notificacao', 'NumeroSinan', 'Prontuario', 'Agravo', 'CID', 'Prazo',
        'DataNotificacao', 'DataSintomas', 'Municipio', 'Unidade', 'Classificacao', 'Evolucao',
        'Identificado', 'NotificadoPor', 'CriadoPor', 'CriadoEm',
        /* O NINDINET vem SEM nome (10/12/2026): para reconhecer o caso já notificado guardamos só o
           sexo, a INICIAL do nome (1ª letra do SOUNDEX) e a idade — nada que identifique sozinho. */
        'Sexo', 'Inicial', 'IdadeAnos'],
      /* Decisão da CCIH sobre cada suspeita de agravo notificável (aba Notificáveis). Uma linha
         por (paciente + agravo + episódio). Status: descartado (não é de notificação) / a_digitar
         (notificar — vai para a lista de digitação) / digitado (conciliado com o SINAN importado) /
         excluido (tirado da lista à mão). Observacoes é um LOG datado e assinado de ações. Tudo
         reversível — nada é apagado. */
      casos: ['ID_Caso', 'Prontuario', 'Agravo', 'CID', 'Prazo', 'EpisodioInicio', 'Fonte', 'DataSinal',
        'Status', 'Observacoes', 'NumeroSinan', 'NotificarPor', 'NotificarEm', 'DigitadoPor', 'DigitadoEm',
        'DescartadoPor', 'DescartadoEm', 'ExcluidoPor', 'ExcluidoEm', 'CriadoPor', 'CriadoEm', 'AtualizadoPor', 'AtualizadoEm', 'EditadoPor', 'EditadoEm', 'HistoricoEdicao']
    }
  },
  config: {
    arquivo: 'config.xlsx',
    abas: {
      perfis: ['Fingerprint', 'Tipo', 'Nome', 'LinhaCabecalho', 'MapeamentoJSON', 'CriadoPor', 'CriadoEm'],
      aliases: ['Campo', 'De', 'Para'],
      setores: ['Nome'],
      materiais: ['Nome'],
      microrganismos: ['Nome'],
      antibioticos: ['Nome'],
      topografias: ['Nome'],
      focos_sepse: ['Nome'],
      procedimentos_nhsn: ['Nome', 'Codigo', 'TempoCorteHoras'],
      /* DDD (dose diária definida, OMS ATC/DDD) e apresentação da farmácia por antibiótico
         (21/10/2026): DDD_mg = DDD parenteral em mg (DDD_VO_mg quando a oral difere);
         MgPorUnidade = mg de um frasco/ampola/bolsa; MgPorComprimido; UI_* para penicilina
         e polimixina. Semente em TABELA_DDD_PADRAO (relatorios.js); editável no Excel. */
      ddd_antibioticos: ['Antibiotico', 'DDD_mg', 'DDD_VO_mg', 'MgPorUnidade', 'MgPorComprimido', 'UI_DDD', 'UI_PorUnidade', 'Fonte'],
      antimicrobianos: ['Nome', 'Classe', 'Grupo', 'Apresentacao', 'Codigo', 'Padronizado'],
      categorias_profissionais: ['Nome'],
      momentos_higiene: ['Nome'],
      motivos_precaucao: ['Nome'],
      atb_avaliados: ['Nome'],
      mdr_monitorados: ['Nome'],
      vigilancia_categorias: ['Nome'],
      germes_so_com_resistencia: ['Nome'],
      profissionais: ['Nome', 'Funcao', 'CadaDias'],
      grupos_setores: ['Grupo', 'Setor'],
      /* Renotificação por agravo (11/12/2026): Grupo (vida, gestacao, unica, tratamento, episodio,
         evento) e Dias. Vazia = semente RENOTIFICACAO_PADRAO (notificaveis.js). */
      renotificacao: ['Agravo', 'Grupo', 'Dias'],
      meta: ['Chave', 'Valor']
    }
  }
};

/* Funções da equipe da CCIH. A CHAVE é estável — é por ela que a lista de pendências
   saberá que fila pertence a quem; o rótulo é só apresentação. "A cada N dias" é a
   periodicidade com que a pessoa deve zerar a fila daquela função. */
const FUNCOES_CCIH = [
  ['gestor', 'Gestor'],
  ['importacao_tasy', 'Entrada dos relatórios do Tasy'],
  ['deteccao_iras', 'Detecção de IRAS (revisão de culturas)'],
  ['validacao_iras', 'Validação de IRAS (segunda assinatura)'],
  ['vigilancia_pos_alta', 'Vigilância pós-alta'],
  ['controle_antibioticos', 'Controle de antibióticos'],
  ['visita_uti', 'Visita à UTI'],
  /* Controle de dispositivos invasivos (CVC/VM/SVD): infectologista + enfermeiro. Perfil
     de cadastro; o medidor automático entra quando chegarmos à tela de dispositivos/UTI. */
  ['controle_procedimentos_invasivos', 'Controle de procedimentos invasivos'],
  ['investigacao_surtos', 'Investigação de surtos'],
  /* Isolamento em dois passos, como as IRAS: quem identifica a necessidade e o
     infectologista que valida — mas só os DUVIDOSOS (a maioria não precisa). A chave
     'isolamentos' é a identificação (não renomear — é por ela que a rotina reconhece a
     fila). 'isolamento_validacao' é perfil de cadastro por ora; o encaminhamento do
     duvidoso e o medidor entram na tela de Isolamentos. */
  ['isolamentos', 'Identificação de isolamentos'],
  ['isolamento_validacao', 'Validação de isolamentos (infectologista, casos duvidosos)'],
  ['higiene_maos', 'Auditoria de higiene das mãos']
];

/* Aumente quando os vocabulários de fábrica mudarem — dispara a fusão nas pastas existentes. */
const VOCAB_VERSAO = 6;

/* Onde cada vocabulário aparece nos dados — usado pela unificação de termos. */
const VOCAB_APLICACAO = {
  materiais: [['culturas', 'culturas', 'Material']],
  microrganismos: [['culturas', 'culturas', 'Microrganismo'], ['iras', 'casos', 'Microrganismo']],
  antibioticos: [['culturas', 'sensibilidade', 'Antibiotico'], ['antibioticos', 'prescricoes', 'Antibiotico'],
    ['antibioticos', 'avaliacoes', 'Antibiotico'], ['antibioticos', 'consumo_farmacia', 'Antibiotico'], ['uti', 'avaliacoes_atb', 'Antibiotico']],
  setores: [['sepse', 'casos', 'Setor'], ['culturas', 'culturas', 'Setor'], ['antibioticos', 'prescricoes', 'Setor'], ['antibioticos', 'consumo_farmacia', 'Setor'],
    ['pacientes', 'internacoes', 'SetorAtual'], ['pacientes', 'obitos', 'Setor'], ['iras', 'casos', 'Setor'],
    ['isolamentos', 'precaucoes', 'Setor'], ['uti', 'visitas', 'Setor'], ['uti', 'avaliacoes_atb', 'Setor'],
    ['evolucoes', 'evolucoes', 'Setor'],
    ['evolucoes', 'sinais_vitais', 'Setor'],
    ['evolucoes', 'corpus', 'Setor'],
    ['evolucoes_historico', 'evolucoes', 'Setor'],
  ['dispositivos', 'checklists', 'Setor'],
    ['higiene_maos', 'observacoes', 'Setor'], ['higiene_maos', 'consumo_alcool', 'Setor'],
    ['surtos', 'investigacoes', 'Setor'],
    ['denominadores', 'censo_setor', 'Setor'], ['denominadores', 'dispositivos_dia', 'Setor'],
    ['denominadores', 'passagem_setor', 'Setor']],
  topografias: [['iras', 'casos', 'Topografia']],
  focos_sepse: [['sepse', 'casos', 'FocoInfeccioso']],
  procedimentos_nhsn: [['cirurgias', 'cirurgias', 'ProcedimentoNHSN']],
  categorias_profissionais: [['higiene_maos', 'observacoes', 'Categoria']],
  momentos_higiene: [['higiene_maos', 'observacoes', 'Momento']],
  motivos_precaucao: [['isolamentos', 'precaucoes', 'Motivo']]
};

/* Classificações que a CCIH dá a uma cultura. A lista é única para o app inteiro:
   revisão de culturas, página remota dos médicos e importação de relatórios já classificados. */
const CLASSIFICACOES_CULTURA = [
  'Presente na admissão', 'IRAS', 'Bacteremia secundária', 'Colonização', 'Contaminação',
  'Repetição', 'Informativa', 'Negativa', 'Água', 'Leite', 'Controle ambiental/alimentar', 'Não é cultura',
  /* Indeterminada (21/10/2026): classificada como IRAS por um sistema antigo SEM verificação
     (as suspeitas só duravam até a alta). Fica para checagem e NÃO conta nem como IRAS nem
     como presente na admissão. */
  'Indeterminada'
];

/* Classificações que o app atribui sozinho na triagem (ver preClassificarCultura) e que,
   por não representarem infecção do paciente, ficam fora do painel e dos relatórios até
   que se peça para incluí-las. Nenhuma delas depende de julgamento clínico: ou a cultura
   não cresceu, ou o material é de vigilância, ou nem é do paciente (água, leite, e os
   controles de vigilância alimentar/ambiental — ex.: resultado de coliformes). */
const CLASSES_TRIAGEM = ['Negativa', 'Colonização', 'Água', 'Leite', 'Controle ambiental/alimentar'];

/* Como cada relatório de origem escreve as classificações acima. */
const SINONIMOS_CLASSIFICACAO = {
  'admissao': 'Presente na admissão', 'presentenaadmissao': 'Presente na admissão',
  'comunitaria': 'Presente na admissão', 'infeccaocomunitaria': 'Presente na admissão',
  'iras': 'IRAS', 'infeccaohospitalar': 'IRAS', 'ih': 'IRAS',
  'bacteremiasecundaria': 'Bacteremia secundária',
  'colonizacao': 'Colonização', 'contaminacao': 'Contaminação',
  'repeticao': 'Repetição', 'informativo': 'Informativa', 'informativa': 'Informativa',
  'negativa': 'Negativa', 'negativo': 'Negativa', 'semcrescimento': 'Negativa',
  'agua': 'Água', 'controledeagua': 'Água', 'aguacontrole': 'Água',
  'leite': 'Leite', 'leitematerno': 'Leite', 'leitehumano': 'Leite',
  'leitehumanocontrole': 'Leite', 'controledeleite': 'Leite',
  /* Gram/BAAR é resultado preliminar, não lixo: fica visível (perfil, ficha) fora da fila —
     decisão da CCIH em 23/09/2026 (antes caía em "Não é cultura" e sumia). */
  'bacterioscopia': 'Informativa', 'baar': 'Informativa', 'naoecultura': 'Não é cultura',
  'indeterminada': 'Indeterminada', 'indeterminado': 'Indeterminada'
};

const VOCAB_ROTULOS = {
  setores: 'Setores',
  materiais: 'Materiais',
  microrganismos: 'Microrganismos',
  antibioticos: 'Antibióticos',
  topografias: 'Topografias de IRAS',
  focos_sepse: 'Focos infecciosos (sepse)',
  procedimentos_nhsn: 'Procedimentos cirúrgicos (NHSN)',
  categorias_profissionais: 'Categorias profissionais (higiene das mãos)',
  momentos_higiene: 'Momentos da higiene das mãos',
  motivos_precaucao: 'Motivos de isolamento'
};

/* Vocabulários iniciais gravados na criação do config.xlsx */
const VOCABULARIO_INICIAL = {
  focos_sepse: [
    'Pulmonar', 'Abdominal', 'Urinário', 'Cutâneo / partes moles', 'Corrente sanguínea',
    'Sistema nervoso central', 'Osteoarticular', 'Hematológico', 'Cateter', 'Outro', 'Sem foco definido',
    'Sepse descartada'
  ],
  materiais: [
    'Hemocultura', 'Urocultura', 'Secreção traqueal', 'Lavado broncoalveolar',
    'Ponta de cateter', 'Líquor', 'Ferida operatória', 'Swab de vigilância',
    'Líquido pleural', 'Líquido ascítico', 'Escarro', 'Fezes', 'Secreção de partes moles',
    'Swab vaginal (pesquisa de SGB)', 'Fragmento de tecido', 'Outros'
  ],
  microrganismos: [
    'Staphylococcus aureus', 'Staphylococcus epidermidis', 'Staphylococcus haemolyticus',
    'Staphylococcus saprophyticus', 'Staphylococcus lugdunensis', 'Staphylococcus coagulase-negativo',
    'Enterococcus faecalis', 'Enterococcus faecium', 'Enterococcus spp',
    'Streptococcus pneumoniae', 'Streptococcus pyogenes (grupo A)', 'Streptococcus agalactiae (grupo B)',
    'Streptococcus grupo viridans', 'Streptococcus spp', 'Listeria monocytogenes', 'Corynebacterium spp',
    'Escherichia coli', 'Klebsiella pneumoniae', 'Klebsiella oxytoca', 'Klebsiella aerogenes',
    'Enterobacter cloacae (complexo)', 'Serratia marcescens', 'Proteus mirabilis', 'Proteus vulgaris',
    'Morganella morganii', 'Citrobacter freundii', 'Citrobacter koseri', 'Providencia stuartii',
    'Providencia rettgeri', 'Salmonella spp', 'Shigella spp',
    'Pseudomonas aeruginosa', 'Pseudomonas putida', 'Acinetobacter baumannii',
    'Stenotrophomonas maltophilia', 'Burkholderia cepacia (complexo)', 'Elizabethkingia meningoseptica',
    'Haemophilus influenzae', 'Moraxella catarrhalis', 'Neisseria meningitidis', 'Neisseria gonorrhoeae',
    'Clostridioides difficile', 'Bacteroides fragilis',
    'Mycobacterium tuberculosis', 'Micobactéria não tuberculosa',
    'Candida albicans', 'Candida glabrata', 'Candida tropicalis', 'Candida parapsilosis',
    'Candida krusei', 'Candida auris', 'Candida spp', 'Aspergillus spp', 'Cryptococcus neoformans', 'Fusarium spp',
    'Staphylococcus spp', 'Klebsiella spp', 'Enterobacter spp', 'Proteus spp', 'Citrobacter spp',
    'Providencia spp', 'Serratia spp', 'Pseudomonas spp', 'Acinetobacter spp', 'Escherichia spp',
    'Haemophilus spp', 'Neisseria spp', 'Bacteroides spp', 'Morganella spp',
    'Bacilo Gram negativo (não identificado)'
  ],
  antibioticos: [
    'Amicacina', 'Amoxicilina', 'Amoxicilina-clavulanato', 'Ampicilina', 'Ampicilina-sulbactam',
    'Aztreonam', 'Cefalotina', 'Cefazolina', 'Cefepima', 'Cefoxitina', 'Ceftazidima',
    'Ceftazidima-avibactam', 'Ceftriaxona', 'Cefuroxima', 'Ciprofloxacino', 'Clindamicina',
    'Colistina', 'Daptomicina', 'Ertapenem', 'Eritromicina', 'Gentamicina', 'Imipenem',
    'Levofloxacino', 'Linezolida', 'Meropenem', 'Metronidazol', 'Nitrofurantoína', 'Norfloxacino',
    'Oxacilina', 'Penicilina', 'Piperacilina-tazobactam', 'Polimixina B', 'Rifampicina',
    'Sulfametoxazol-trimetoprima', 'Teicoplanina', 'Tigeciclina', 'Vancomicina'
  ],
  /* Os 5 momentos da OMS, com a redação do Vigispec — é como o observador vê na tela. */
  momentos_higiene: [
    'Antes do contato com paciente', 'Antes de realizar procedimento',
    'Após risco de exposição a fluidos corporais', 'Após contato com paciente',
    'Após contato com áreas próxima ao paciente'
  ],
  categorias_profissionais: [
    'Médico', 'Enfermeiro', 'Técnico Enfermagem', 'Fisioterapeuta', 'Equipe Multidisciplinar',
    'Nutricionista', 'Farmacêutico', 'Higienização', 'Estudante', 'Outro'
  ],
  motivos_precaucao: [
    'Bactéria Identificada resistente aos carbapenêmicos',
    'Bactéria Identificada resistente aos carbapenêmicos (Swab de vigilância)',
    'Staphylococcus aureus Resistente a Oxacilina',
    'Enterococo resistente à vancomicina',
    'Provenientes de Outra Instituição de Saúde e outras condições',
    'Tuberculose Notificada', 'Tuberculose Suspeita',
    'Vírus Influenza', 'Vírus Adenovírus', 'Vírus Sincicial Respiratório',
    'COVID-19', 'Diarreia infecciosa', 'Escabiose', 'Meningite', 'Outro'
  ],
  setores: [],
  topografias: [
    'IPCS com confirmação laboratorial', 'IPCS clínica',
    'Pneumonia associada à ventilação mecânica (PAV)', 'Pneumonia não associada à VM',
    'Traqueobronquite', 'ITU associada a cateter vesical', 'ITU não associada a cateter',
    'ISC incisional superficial', 'ISC incisional profunda', 'ISC de órgão/espaço',
    'Infecção de pele e partes moles', 'Enterocolite por C. difficile', 'Gastroenterite',
    'Meningite/ventriculite', 'Sinusite', 'Conjuntivite', 'Endometrite', 'Endocardite', 'Osteomielite'
  ],
  /* Categorias de procedimento do NHSN traduzidas — MESMOS nomes de NHSN_CATEGORIAS em
     importacao.js (o classificador grava estes nomes em ProcedimentoNHSN; testes conferem).
     TempoCorteHoras = ponto de corte de duração (percentil 75) usado no índice NNIS —
     conferir/completar na aba procedimentos_nhsn do config.xlsx. As categorias próprias e
     por especialidade do classificador entram pelo config.carregar. */
  procedimentos_nhsn: [
    { Nome: 'Apendicectomia', Codigo: 'APPY', TempoCorteHoras: '1' },
    { Nome: 'Cesariana', Codigo: 'CSEC', TempoCorteHoras: '1' },
    { Nome: 'Colecistectomia', Codigo: 'CHOL', TempoCorteHoras: '2' },
    { Nome: 'Cirurgia de cólon', Codigo: 'COLO', TempoCorteHoras: '3' },
    { Nome: 'Cirurgia de reto', Codigo: 'REC', TempoCorteHoras: '' },
    { Nome: 'Cirurgia de intestino delgado', Codigo: 'SB', TempoCorteHoras: '3' },
    { Nome: 'Cirurgia gástrica', Codigo: 'GAST', TempoCorteHoras: '3' },
    { Nome: 'Cirurgia de vias biliares, fígado ou pâncreas', Codigo: 'BILI', TempoCorteHoras: '' },
    { Nome: 'Laparotomia exploradora', Codigo: 'XLAP', TempoCorteHoras: '' },
    { Nome: 'Herniorrafia', Codigo: 'HER', TempoCorteHoras: '2' },
    { Nome: 'Esplenectomia', Codigo: 'SPLE', TempoCorteHoras: '' },
    { Nome: 'Cirurgia cardíaca', Codigo: 'CARD', TempoCorteHoras: '5' },
    { Nome: 'Revascularização do miocárdio', Codigo: 'CBGB', TempoCorteHoras: '5' },
    { Nome: 'Cirurgia torácica', Codigo: 'THOR', TempoCorteHoras: '3' },
    { Nome: 'Bypass vascular periférico', Codigo: 'PVBY', TempoCorteHoras: '' },
    { Nome: 'Craniotomia', Codigo: 'CRAN', TempoCorteHoras: '4' },
    { Nome: 'Derivação ventricular interna', Codigo: 'VSHN', TempoCorteHoras: '1' },
    { Nome: 'Prótese de mama', Codigo: 'BRSTP', TempoCorteHoras: '3' },
    { Nome: 'Revisão de artroplastia de quadril', Codigo: 'HPROR', TempoCorteHoras: '2' },
    { Nome: 'Revisão de artroplastia de joelho', Codigo: 'KPROR', TempoCorteHoras: '2' },
    { Nome: 'Laminectomia', Codigo: 'LAM', TempoCorteHoras: '2' },
    { Nome: 'Artrodese de coluna', Codigo: 'FUSN', TempoCorteHoras: '4' },
    { Nome: 'Artroplastia de quadril', Codigo: 'HPRO', TempoCorteHoras: '2' },
    { Nome: 'Artroplastia de joelho', Codigo: 'KPRO', TempoCorteHoras: '2' },
    { Nome: 'Redução aberta de fratura', Codigo: 'FX', TempoCorteHoras: '' },
    { Nome: 'Amputação de membro', Codigo: 'AMP', TempoCorteHoras: '' },
    { Nome: 'Histerectomia abdominal', Codigo: 'HYST', TempoCorteHoras: '2' },
    { Nome: 'Histerectomia vaginal', Codigo: 'VHYS', TempoCorteHoras: '2' },
    { Nome: 'Cirurgia de ovário', Codigo: 'OVRY', TempoCorteHoras: '' },
    { Nome: 'Cirurgia de próstata', Codigo: 'PRST', TempoCorteHoras: '4' },
    { Nome: 'Nefrectomia', Codigo: 'NEPH', TempoCorteHoras: '' },
    { Nome: 'Cirurgia de mama', Codigo: 'BRST', TempoCorteHoras: '3' },
    { Nome: 'Tireoidectomia', Codigo: 'THYR', TempoCorteHoras: '' },
    { Nome: 'Cirurgia de cabeça e pescoço', Codigo: 'NECK', TempoCorteHoras: '' },
    { Nome: 'Implante de marca-passo', Codigo: 'PACE', TempoCorteHoras: '' }
  ]
};

/* Tipos de relatório externo que o importador aceita. */
const TIPOS_RELATORIO = {
  culturas: {
    rotulo: 'Culturas (laboratório)',
    destino: 'culturas',
    abaDestino: 'culturas',
    prefixoID: 'CUL',
    campoID: 'ID_Cultura',
    permiteAntibiograma: true,
    chaveNatural: ['Prontuario', 'DataColeta', 'Material', 'Microrganismo'],
    chaveOrigem: 'IDOrigem',
    campos: [
      { id: 'IDOrigem', rotulo: 'ID do exame no laboratório', tipo: 'texto', sinonimos: ['idcultura', 'idexame', 'idamostra', 'codigoexame', 'numeroexame', 'numeroamostra', 'requisicao', 'pedido', 'idorigem'] },
      { id: 'Prontuario', rotulo: 'Prontuário', obrigatorio: true, tipo: 'texto', sinonimos: ['prontuario', 'pront', 'nprontuario', 'numprontuario', 'registro', 'matricula', 'codigopaciente', 'codpaciente', 'atendimento'] },
      { id: 'NomePaciente', rotulo: 'Nome do paciente', tipo: 'texto', paraPacientes: true, sinonimos: ['nome', 'paciente', 'nomepaciente', 'nomedopaciente'] },
      { id: 'Telefone', rotulo: 'Telefone', tipo: 'texto', paraPacientes: true, sinonimos: ['telefone', 'fone', 'celular', 'contato'] },
      { id: 'DataColeta', rotulo: 'Data da coleta', obrigatorio: true, tipo: 'data', sinonimos: ['datacoleta', 'dtcoleta', 'coleta', 'datadacoleta', 'dataexame', 'dtexame'] },
      { id: 'DataResultado', rotulo: 'Data do resultado', tipo: 'data', sinonimos: ['dataresultado', 'dtresultado', 'dataliberacao', 'dtliberacao', 'liberacao'] },
      { id: 'Setor', rotulo: 'Setor', tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'unidade', 'clinica', 'setorsolicitante', 'localizacao'] },
      { id: 'Material', rotulo: 'Material', obrigatorio: true, tipo: 'vocab', vocab: 'materiais', sinonimos: ['material', 'amostra', 'especime', 'tipoamostra', 'sitio', 'exame'] },
      { id: 'Resultado', rotulo: 'Resultado', tipo: 'texto', sinonimos: ['resultado', 'conclusao'] },
      { id: 'Microrganismo', rotulo: 'Microrganismo', tipo: 'vocab', vocab: 'microrganismos', sinonimos: ['microrganismo', 'microorganismo', 'germe', 'bacteria', 'agente', 'micro'] },
      { id: 'Sitio', rotulo: 'Sítio (agrupado)', tipo: 'texto', sinonimos: ['sitio', 'sitioagrupado', 'sitiodecoleta', 'sitiocoleta', 'sitioinfeccao', 'focoagrupado'] },
      { id: 'MecanismoResistencia', rotulo: 'Mecanismo de resistência', tipo: 'texto', sinonimos: ['mecanismo', 'mecanismoresistencia', 'resistencia', 'fenotipo', 'perfilresistencia'] },
      { id: 'AvaliacaoCCIH', rotulo: 'Classificação da CCIH', tipo: 'texto', sinonimos: ['classificacao', 'classificacaoccih', 'avaliacao', 'avaliacaoccih', 'conclusaoccih', 'classificacaofinal'] }
    ],
    fixos: { StatusRevisao: 'pendente' }
  },
  sepse: {
    rotulo: 'Protocolo de sepse (ficha de investigação)',
    destino: 'sepse',
    abaDestino: 'casos',
    prefixoID: 'SEP',
    campoID: 'ID_Caso',
    permiteAntibiograma: false,
    chaveNatural: ['Prontuario', 'DataProtocolo'],
    campos: [
      { id: 'Prontuario', rotulo: 'Prontuário', obrigatorio: true, tipo: 'texto', sinonimos: ['registro', 'prontuario', 'pront', 'matricula', 'atendimento'] },
      { id: 'NomePaciente', rotulo: 'Nome do paciente', tipo: 'texto', paraPacientes: true, sinonimos: ['nome', 'paciente', 'nomepaciente'] },
      { id: 'Setor', rotulo: 'Setor', tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'unidade'] },
      { id: 'DataProtocolo', rotulo: 'Data do protocolo', obrigatorio: true, tipo: 'data', sinonimos: ['datadoprotocolo', 'dataprotocolo', 'dataabertura', 'data'] },
      { id: 'DataEntrada', rotulo: 'Entrada hospitalar', tipo: 'data', sinonimos: ['entrada', 'dataentrada', 'datadeentrada', 'internacao'] },
      { id: 'DataSaida', rotulo: 'Saída hospitalar', tipo: 'data', sinonimos: ['datadasaidahospitalar', 'datasaida', 'saidahospitalar', 'saida'] },
      { id: 'Desfecho', rotulo: 'Desfecho', tipo: 'texto', sinonimos: ['desfechogeral', 'desfecho'] },
      { id: 'SepseConfirmada', rotulo: 'Confirmou a sepse', tipo: 'simnao', sinonimos: ['confirmouasepse', 'confirmousepse', 'sepseconfirmada'] },
      { id: 'FocoInfeccioso', rotulo: 'Foco infeccioso', tipo: 'vocab', vocab: 'focos_sepse', sinonimos: ['focoinfeccioso', 'foco', 'sitioinfeccioso'] },
      { id: 'ClassificacaoNEWS', rotulo: 'Classificação NEWS', tipo: 'texto', sinonimos: ['classificacaonews', 'news', 'escorenews', 'pontuacaonews'] },
      { id: 'SBAR', rotulo: 'Comunicação SBAR aberta', tipo: 'simnao', sinonimos: ['comunicacaosbaraberta', 'sbar', 'comunicacaosbar'] },
      { id: 'HoraNEWS', rotulo: 'Horário do NEWS', tipo: 'hora', sinonimos: ['horariodonews', 'horanews'] },
      { id: 'HoraNEWSEnf', rotulo: 'Horário do NEWS pelo enfermeiro', tipo: 'hora', sinonimos: ['horariodonewsenf', 'horariodonewsenfermeiro', 'horanewsenf'] },
      { id: 'HoraPrescricaoEnf', rotulo: 'Horário da prescrição do enfermeiro', tipo: 'hora', sinonimos: ['horariodaprescricaoenf', 'horariodaprescricao', 'horaprescricao'] },
      { id: 'HoraChegadaMedico', rotulo: 'Horário de chegada do médico', tipo: 'hora', sinonimos: ['horariochegadamedico', 'horariodachegadadomedico', 'horachegadamedico'] },
      { id: 'HoraAntibiotico', rotulo: 'Horário do antibiótico', tipo: 'hora', sinonimos: ['horariodaadministracaodoantibiotico', 'horarioantibiotico', 'horaantibiotico'] },
      { id: 'AntibioticoAte1h', rotulo: 'Antibiótico em até 1 hora', tipo: 'simnao', sinonimos: ['recebeuantibioticoemmenosde1hora', 'recebeuantibioticoemmenosde1horacontardo1', 'antibioticoem1hora', 'atbem1hora'] },
      { id: 'ConformeProtocolo', rotulo: 'De acordo com o protocolo', tipo: 'simnao', sinonimos: ['deacordocomoprotocolo', 'conformeprotocolo'] },
      { id: 'O2ConformeProtocolo', rotulo: 'O2 conforme protocolo', tipo: 'simnao', sinonimos: ['o2conformeprotocolo', 'oxigenioconformeprotocolo'] },
      { id: 'HemoculturaAntesATB', rotulo: 'Hemoculturas antes do antibiótico', tipo: 'simnao', sinonimos: ['coletadoashemoculturasantesdoantibioticos', 'hemoculturaantesdoantibiotico', 'hemoculturas'] },
      { id: 'SoroFisiologico1h', rotulo: 'Volume na 1ª hora', tipo: 'simnao', sinonimos: ['500mldesfna1hora', '500mldesfna1horaacontardohorariodonew', 'expansaovolemica', 'volumena1hora'] },
      { id: 'Lactato1h', rotulo: 'Lactato na 1ª hora', tipo: 'simnao', sinonimos: ['lactatovistoem1hora', 'lactatovistoem1horacontardohorariodonews', 'lactatoem1hora', 'lactato'] },
      { id: 'DebitoUrinario1h', rotulo: 'Débito urinário na 1ª hora', tipo: 'simnao', sinonimos: ['medicaododebitona1hora', 'debitourinario', 'medicaodedebito'] },
      { id: 'BundleCompleto', rotulo: 'Bundle completo', tipo: 'simnao', sinonimos: ['bundlecompleto', 'pacotecompleto'] },
      { id: 'EvoluidoConfirmado', rotulo: 'Evoluído sepse confirmada/descartada', tipo: 'simnao', sinonimos: ['evoluidosepseconfirmadadescartada', 'evoluido'] },
      { id: 'Reavaliado1h', rotulo: 'Reavaliado na 1ª hora', tipo: 'simnao', sinonimos: ['reavaliado1hora', 'reavaliado1hora1', 'reavaliadonaprimeirahora'] },
      { id: 'Reavaliado3h', rotulo: 'Reavaliado na 3ª hora', tipo: 'simnao', sinonimos: ['reavaliado3hora', 'reavaliado3hora1', 'reavaliadonaterceirahora'] },
      { id: 'Medico', rotulo: 'Médico', tipo: 'texto', sinonimos: ['medico', 'medicoresponsavel'] },
      { id: 'Observacoes', rotulo: 'Observações', tipo: 'texto', sinonimos: ['observacoes', 'observacao'] },
      { id: 'MotivoExclusao', rotulo: 'Nota de exclusão dos indicadores', tipo: 'texto', sinonimos: ['motivoexclusao', 'excluirindicador'] }
    ],
    fixos: {}
  },
  /* Relatório "análise de antibióticos" do Tasy: uma linha por prescrição de
     antimicrobiano, identificada pelo Nº do atendimento (sem prontuário — o importador
     resolve pelo censo de internações) e pelo Nº de sequência (identidade estável para
     reimportação). Traz início/fim previsto, suspensão real e a análise da CCIH
     (dias solicitados × liberados, fim imposto). */
  analise_atb: {
    rotulo: 'Análise de antibióticos (Tasy 2362)',
    destino: 'antibioticos',
    abaDestino: 'prescricoes',
    prefixoID: 'PRE',
    campoID: 'ID_Prescricao',
    permiteAntibiograma: false,
    resolvePorAtendimento: true,
    /* SEM chaveOrigem de propósito: a chave composta (com o prontuário resolvido) faz a
       prescrição do Tasy deduplicar contra a MESMA prescrição vinda do relatório antigo;
       valorDeChave cai para o atendimento quando o prontuário não resolveu. */
    chaveNatural: ['Prontuario', 'Antibiotico', 'DataInicio'],
    campos: [
      { id: 'Atendimento', rotulo: 'Nº do atendimento', obrigatorio: true, tipo: 'texto', sinonimos: ['nratendimento', 'atendimento', 'numerodoatendimento'] },
      { id: 'IDOrigem', rotulo: 'Nº de sequência (Tasy)', tipo: 'texto', sinonimos: ['nrsequencia', 'sequencia', 'nrseq'] },
      { id: 'Antibiotico', rotulo: 'Antibiótico', obrigatorio: true, tipo: 'vocab', vocab: 'antibioticos', sinonimos: ['dsmedicamento', 'medicamento', 'antibiotico', 'antimicrobiano'] },
      { id: 'DataInicio', rotulo: 'Data de início', obrigatorio: true, tipo: 'data', sinonimos: ['dtinicio', 'datainicio', 'inicio'] },
      { id: 'DataFim', rotulo: 'Fim previsto', tipo: 'data', sinonimos: ['dtfim', 'datafim', 'fim'] },
      { id: 'DataSuspensao', rotulo: 'Suspensão', tipo: 'data', sinonimos: ['dtsuspensao', 'datasuspensao', 'suspensao'] },
      { id: 'SuspensoPor', rotulo: 'Suspenso por', tipo: 'texto', sinonimos: ['nmusuariosusp', 'usuariosuspensao', 'suspensopor'] },
      { id: 'DiasSolicitados', rotulo: 'Dias solicitados', tipo: 'texto', sinonimos: ['qtdiassolicitado', 'diassolicitados'] },
      { id: 'DiasLiberados', rotulo: 'Dias liberados', tipo: 'texto', sinonimos: ['qtdiasliberado', 'diasliberados'] },
      { id: 'DataFimCCIH', rotulo: 'Fim imposto pela CCIH', tipo: 'data', sinonimos: ['dtfimcih', 'fimcih', 'datafimccih'] }
    ],
    fixos: {}
  },
  antibioticos: {
    rotulo: 'Antibióticos prescritos',
    destino: 'antibioticos',
    abaDestino: 'prescricoes',
    prefixoID: 'PRE',
    campoID: 'ID_Prescricao',
    permiteAntibiograma: false,
    chaveNatural: ['Prontuario', 'Antibiotico', 'DataInicio'],
    /* 06/12/2026: o "Nr atendimento" do 2365 ia para Prontuario e criava um cadastro SEM NOME por
       atendimento (3.176 no banco). Agora vai para Atendimento e o prontuário é resolvido pelo
       censo; quem não resolver fica com prontuário vazio até o censo chegar. */
    exigeUmDe: ['Prontuario', 'Atendimento'],
    resolvePorAtendimento: true,
    campos: [
      { id: 'Prontuario', rotulo: 'Prontuário', tipo: 'texto', sinonimos: ['prontuario', 'pront', 'nprontuario', 'numprontuario', 'registro', 'matricula', 'codigopaciente', 'codpaciente'] },
      { id: 'Atendimento', rotulo: 'Nº do atendimento', tipo: 'texto', sinonimos: ['nratendimento', 'atendimento', 'numerodoatendimento', 'atend'] },
      { id: 'NomePaciente', rotulo: 'Nome do paciente', tipo: 'texto', paraPacientes: true, sinonimos: ['nome', 'paciente', 'nomepaciente', 'nomedopaciente'] },
      { id: 'Antibiotico', rotulo: 'Antibiótico', obrigatorio: true, tipo: 'vocab', vocab: 'antibioticos', sinonimos: ['antibiotico', 'antimicrobiano', 'atb', 'medicamento', 'droga', 'farmaco', 'item'] },
      { id: 'Dose', rotulo: 'Dose', tipo: 'texto', sinonimos: ['dose', 'dosagem'] },
      { id: 'Via', rotulo: 'Via', tipo: 'texto', sinonimos: ['via', 'viaadm', 'viaadministracao'] },
      { id: 'Frequencia', rotulo: 'Frequência', tipo: 'texto', sinonimos: ['frequencia', 'freq', 'intervalo', 'posologia', 'aprazamento'] },
      { id: 'DataInicio', rotulo: 'Data de início', obrigatorio: true, tipo: 'data', sinonimos: ['datainicio', 'dtinicio', 'inicio', 'dataprescricao', 'dtprescricao'] },
      { id: 'DataFim', rotulo: 'Data de fim', tipo: 'data', sinonimos: ['datafim', 'dtfim', 'fim', 'datasuspensao', 'dtsuspensao', 'termino'] },
      { id: 'Setor', rotulo: 'Setor', tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'unidade', 'clinica', 'localizacao'] },
      { id: 'Indicacao', rotulo: 'Indicação', tipo: 'texto', sinonimos: ['indicacao', 'justificativa', 'motivo'] },
      { id: 'UltimaEvolucao', rotulo: 'Última evolução', tipo: 'texto', sinonimos: ['evolucao', 'ultimaevolucao', 'evolucaomedica', 'historia', 'quadroclinico'] },
      /* "Nr dia util" do relatório diário de prescrições do Tasy: o contador de dias de
         terapia do próprio Tasy. Dia 1 = esquema novo — separa o curso mesmo quando um fim
         previsto antigo (2362) ainda "corre" (23/10/2026). */
      { id: 'DiaTerapia', rotulo: 'Dia de terapia (Tasy)', tipo: 'texto', sinonimos: ['nrdiautil', 'diautil', 'diadeterapia', 'diaterapia', 'diadotratamento'] },
      /* Alguns relatórios trazem, na MESMA linha, a prescrição e o parecer do
         infectologista. Preenchidos, estes campos geram também um registro na aba de
         avaliações — é a fila de stewardship alimentada pelo próprio relatório. */
      { id: 'DataAvaliacao', rotulo: 'Data da avaliação do infectologista', tipo: 'data', sinonimos: ['dataavaliacao', 'dtavaliacao', 'dtavaliacaoinfecto', 'dataavaliacaoinfecto', 'dataparecer'] },
      { id: 'Avaliador', rotulo: 'Infectologista que avaliou', tipo: 'texto', sinonimos: ['infectologista', 'avaliador', 'medicoavaliador', 'parecerista'] },
      { id: 'DefinicaoInfecto', rotulo: 'Definição do infectologista', tipo: 'texto', sinonimos: ['definicaoinfecto', 'definicao', 'parecer', 'parecerinfecto', 'conduta'] },
      { id: 'Topografia', rotulo: 'Topografia da infecção', tipo: 'texto', sinonimos: ['topografia', 'sitio', 'foco', 'focoinfeccioso'] },
      { id: 'OrigemInfeccao', rotulo: 'Origem da infecção (comunitária/hospitalar)', tipo: 'texto', sinonimos: ['origeminfeccao', 'origem', 'origemdainfeccao', 'procedencia'] },
      { id: 'ObservacaoAvaliacao', rotulo: 'Observação do parecer', tipo: 'texto', sinonimos: ['observacao', 'obs', 'observacoes'] }
    ],
    fixos: { Restrito: '', ParecerInfecto: '' }
  },
  internacoes: {
    rotulo: 'Internações (censo)',
    destino: 'pacientes',
    exigeUmDe: ['Prontuario', 'Atendimento'],
    abaDestino: 'internacoes',
    prefixoID: 'INT',
    campoID: 'ID_Internacao',
    permiteAntibiograma: false,
    chaveNatural: ['Atendimento', 'Prontuario', 'DataInternacao'],
    campos: [
      /* 07/12/2026: o 391 (IMAS, pacientes de alta) vem SEM prontuário — só atendimento + nome +
         nascimento. O prontuário é resolvido pelo censo (atendimento) ou pelo nome único no
         cadastro; quem não resolver entra como AT-<atendimento>, que a unificação funde depois. */
      { id: 'Prontuario', rotulo: 'Prontuário', tipo: 'texto', sinonimos: ['prontuario', 'numerodoprontuario', 'nprontuario', 'numprontuario', 'registro', 'matricula'] },
      /* 2655 (16/12/2026): o censo novo traz os TRÊS números com o nome certo. A chave `Prontuario`
         do banco sempre guardou o CÓDIGO DA PESSOA FÍSICA (era o que o 50023 rotulava de
         "prontuário" — conferido em 13.650 internações). Quando o relatório traz a coluna do código
         da pessoa, é ela que vira a chave, e o número do prontuário vai para NumeroProntuario
         (ver codigoDaPessoaViraChave em importacao.js). Sem essa coluna (50023, 391) nada muda. */
      { id: 'CodigoPessoa', rotulo: 'Código da pessoa física (2655)', tipo: 'texto', sinonimos: ['codigopessoafisica', 'codigodapessoafisica', 'codpessoafisica', 'cdpessoafisica', 'codigodapessoa', 'codigopessoa'] },
      { id: 'NumeroProntuario', rotulo: 'Nº do prontuário verdadeiro (preenchido sozinho pelo 2655)', tipo: 'texto', sinonimos: [] },
      { id: 'NomePaciente', rotulo: 'Nome do paciente', tipo: 'texto', paraPacientes: true, sinonimos: ['nome', 'paciente', 'nomepaciente', 'nomedopaciente'] },
      { id: 'Sexo', rotulo: 'Sexo', tipo: 'texto', paraPacientes: true, sinonimos: ['sexo'] },
      { id: 'DataNascimento', rotulo: 'Data de nascimento', tipo: 'data', paraPacientes: true, sinonimos: ['datanascimento', 'datanasc', 'dtnascimento', 'nascimento', 'datadenascimento'] },
      /* 50023: não traz nascimento, traz a IDADE na entrada em anos/meses/dias — dá a data de
         nascimento exata (entrada − idade), preenchida no cadastro (07/12/2026) */
      { id: 'IdadeAnos', rotulo: 'Idade na entrada — anos', tipo: 'texto', paraPacientes: true, sinonimos: ['anos', 'idadeanos'] },
      { id: 'IdadeMeses', rotulo: 'Idade na entrada — meses', tipo: 'texto', paraPacientes: true, sinonimos: ['meses', 'idademeses'] },
      { id: 'IdadeDias', rotulo: 'Idade na entrada — dias', tipo: 'texto', paraPacientes: true, sinonimos: ['dias', 'idadedias'] },
      { id: 'Atendimento', rotulo: 'Nº do atendimento', tipo: 'texto', sinonimos: ['atendimento', 'numerodoatendimento', 'nratendimento', 'atend'] },
      { id: 'DataInternacao', rotulo: 'Data de entrada', obrigatorio: true, tipo: 'data', sinonimos: ['datadaentrada', 'dataentrada', 'dtentrada', 'datainternacao', 'entrada', 'admissao'] },
      { id: 'DataAlta', rotulo: 'Data da alta', tipo: 'data', sinonimos: ['datadaalta', 'dataalta', 'dtalta', 'alta', 'saida'] },
      { id: 'SetorAtual', rotulo: 'Setor', tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'setordeatendimento', 'unidade', 'setoratual'] },
      { id: 'Leito', rotulo: 'Leito', tipo: 'texto', sinonimos: ['leito', 'numeroleito'] },
      { id: 'Clinica', rotulo: 'Clínica', tipo: 'texto', sinonimos: ['clinica', 'nomedaclinica', 'especialidade'] },
      { id: 'Desfecho', rotulo: 'Motivo da alta', tipo: 'texto', sinonimos: ['motivodealta', 'motivoalta', 'desfecho', 'dsmotivoalta'] }
    ],
    fixos: { Obito: '' }
  },
  altas: {
    rotulo: 'Altas (atualiza internações pelo atendimento)',
    destino: 'pacientes',
    abaDestino: 'internacoes',
    modo: 'atualizar_internacoes',
    prefixoID: 'INT',
    campoID: 'ID_Internacao',
    permiteAntibiograma: false,
    chaveNatural: ['Atendimento', 'DataAlta'],
    campos: [
      { id: 'Atendimento', rotulo: 'Nº do atendimento', obrigatorio: true, tipo: 'texto', sinonimos: ['atendimento', 'nratendimento', 'numerodoatendimento', 'atend'] },
      { id: 'DataAlta', rotulo: 'Data da alta', obrigatorio: true, tipo: 'data', sinonimos: ['dtalta', 'dataalta', 'datadaalta'] },
      { id: 'Desfecho', rotulo: 'Motivo da alta', tipo: 'texto', sinonimos: ['dsmotivoalta', 'motivodealta', 'motivoalta'] },
      { id: 'Obito', rotulo: 'Óbito (S/N)', tipo: 'texto', sinonimos: ['ieobito', 'obito'] }
    ],
    fixos: {}
  },
  cirurgias: {
    rotulo: 'Cirurgias realizadas',
    destino: 'cirurgias',
    abaDestino: 'cirurgias',
    prefixoID: 'CIR',
    campoID: 'ID_Cirurgia',
    permiteAntibiograma: false,
    chaveNatural: ['Prontuario', 'DataCirurgia', 'Procedimento'],
    exigeUmDe: ['Prontuario', 'Atendimento'],
    campos: [
      { id: 'Prontuario', rotulo: 'Prontuário', tipo: 'texto', sinonimos: ['prontuario', 'pront', 'nprontuario', 'numprontuario', 'registro', 'matricula', 'codigopaciente', 'codpaciente'] },
      { id: 'Atendimento', rotulo: 'Nº do atendimento', tipo: 'texto', sinonimos: ['atendimento', 'atend', 'nratendimento', 'numerodoatendimento'] },
      { id: 'NomePaciente', rotulo: 'Nome do paciente', tipo: 'texto', paraPacientes: true, sinonimos: ['nome', 'paciente', 'nomepaciente', 'nomedopaciente'] },
      { id: 'Telefone', rotulo: 'Telefone (vigilância pós-alta)', tipo: 'texto', paraPacientes: true, sinonimos: ['telefone', 'fone', 'celular', 'contato', 'telefonecontato', 'telefonepaciente'] },
      { id: 'DataCirurgia', rotulo: 'Data da cirurgia', obrigatorio: true, tipo: 'data', sinonimos: ['datacirurgia', 'datadacirurgia', 'dtcirurgia', 'datarealizacao', 'data', 'inicioreal'] },
      { id: 'Procedimento', rotulo: 'Procedimento', obrigatorio: true, tipo: 'vocab', vocab: 'procedimentos_nhsn', sinonimos: ['procedimento', 'descricaocirurgia', 'procedimentorealizado', 'descricaoprocedimento', 'nomedacirurgia'] },
      { id: 'Cirurgiao', rotulo: 'Cirurgião', tipo: 'texto', sinonimos: ['cirurgiao', 'medico', 'responsavel', 'equipe', 'cirurgiaoresponsavel'] },
      { id: 'PotencialContaminacao', rotulo: 'Potencial de contaminação', tipo: 'texto', sinonimos: ['potencialcontaminacao', 'potencialdecontaminacao', 'contaminacao', 'classificacaodaferida', 'ferida', 'potencial'] },
      { id: 'ASA', rotulo: 'ASA', tipo: 'texto', sinonimos: ['asa', 'classificacaoasa', 'riscoanestesico'] },
      { id: 'DuracaoMin', rotulo: 'Duração (minutos)', tipo: 'texto', sinonimos: ['duracao', 'duracaomin', 'tempocirurgico', 'tempo', 'duracaominutos'] },
      { id: 'HoraInicio', rotulo: 'Hora de início', tipo: 'texto', sinonimos: ['horainicio', 'horarioinicio', 'inicio', 'horainicial', 'iniciodoprocedimento'] },
      { id: 'HoraFim', rotulo: 'Hora de término', tipo: 'texto', sinonimos: ['horafim', 'horariofim', 'fim', 'termino', 'horafinal'] },
      { id: 'Carater', rotulo: 'Caráter (urgência/eletiva)', tipo: 'texto', sinonimos: ['carater', 'caraterdacirurgia', 'caratercirurgia'] },
      { id: 'ProfilaxiaAntibiotico', rotulo: 'Profilaxia — antibiótico', tipo: 'texto', sinonimos: ['antibiotico', 'antibioticoprofilaxia', 'profilaxia'] },
      { id: 'ProfilaxiaInicio', rotulo: 'Profilaxia — início adm.', tipo: 'texto', sinonimos: ['inicioadm', 'iniciodaadm', 'inicioadministracao'] },
      { id: 'IntervaloProfilaxia', rotulo: 'Intervalo antibiótico', tipo: 'texto', sinonimos: ['intervaloantibiotico', 'intervaloatb'] },
      { id: 'Obito', rotulo: 'Óbito / desfecho', tipo: 'texto', sinonimos: ['obito', 'desfecho', 'evolucao', 'tipodealta', 'motivoalta', 'motivodaalta', 'situacao', 'condicaoalta', 'statusalta'] }
    ],
    fixos: { ProcedimentoNHSN: '', IndiceNNIS: '', StatusVigilancia: 'pendente', ISC: '', TipoISC: '' }
  },
  dispositivos: {
    rotulo: 'Dispositivos invasivos',
    destino: 'dispositivos',
    abaDestino: 'dispositivos',
    prefixoID: 'DIS',
    campoID: 'ID_Dispositivo',
    permiteAntibiograma: false,
    chaveNatural: ['Nome', 'Dispositivo', 'DataInstalacao'],
    campos: [
      { id: 'Nome', rotulo: 'Nome do paciente', obrigatorio: true, tipo: 'texto', sinonimos: ['nome', 'paciente', 'nomedopaciente'] },
      { id: 'Prontuario', rotulo: 'Prontuário', tipo: 'texto', sinonimos: ['prontuario'] },
      { id: 'Dispositivo', rotulo: 'Dispositivo', obrigatorio: true, tipo: 'texto', sinonimos: ['dispositivo'] },
      { id: 'DataInstalacao', rotulo: 'Data de instalação', obrigatorio: true, tipo: 'data', sinonimos: ['datainstalacao', 'dtinstalacao', 'instalacao'] },
      { id: 'DataRetirada', rotulo: 'Data de retirada', tipo: 'data', sinonimos: ['dataretirada', 'dtretirada', 'retirada'] },
      { id: 'Status', rotulo: 'Status', tipo: 'texto', sinonimos: ['status', 'situacao'] }
    ],
    fixos: { Categoria: '' }
  },
  iras: {
    rotulo: 'Casos de IRAS (outro sistema)',
    destino: 'iras',
    abaDestino: 'casos',
    prefixoID: 'IRA',
    campoID: 'ID_IRAS',
    permiteAntibiograma: false,
    chaveNatural: ['Prontuario', 'DataInfeccao', 'Topografia'],
    campos: [
      { id: 'Prontuario', rotulo: 'Prontuário', obrigatorio: true, tipo: 'texto', sinonimos: ['prontuario', 'pront', 'nprontuario', 'numprontuario', 'registro', 'matricula', 'codigopaciente', 'codpaciente', 'atendimento'] },
      { id: 'NomePaciente', rotulo: 'Nome do paciente', tipo: 'texto', paraPacientes: true, sinonimos: ['nome', 'paciente', 'nomepaciente', 'nomedopaciente'] },
      { id: 'DataInfeccao', rotulo: 'Data da infecção', obrigatorio: true, tipo: 'data', sinonimos: ['datainfeccao', 'datadainfeccao', 'datadiagnostico', 'dtinfeccao', 'data'] },
      { id: 'Topografia', rotulo: 'Topografia', obrigatorio: true, tipo: 'vocab', vocab: 'topografias', sinonimos: ['topografia', 'sitio', 'tipodeinfeccao', 'tipoinfeccao', 'infeccao', 'topografiainfeccao', 'sitioinfeccao'] },
      { id: 'CriterioDiagnostico', rotulo: 'Critério diagnóstico', tipo: 'texto', sinonimos: ['criterio', 'criteriodiagnostico', 'criteriosdiagnosticos'] },
      { id: 'Setor', rotulo: 'Setor', tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'unidade', 'clinica', 'localizacao'] },
      { id: 'DispositivoAssociado', rotulo: 'Dispositivo associado', tipo: 'texto', sinonimos: ['dispositivo', 'dispositivoassociado', 'dispositivoinvasivo'] },
      { id: 'Microrganismo', rotulo: 'Microrganismo', tipo: 'vocab', vocab: 'microrganismos', sinonimos: ['microrganismo', 'microorganismo', 'germe', 'bacteria', 'agente', 'micro'] },
      { id: 'Desfecho', rotulo: 'Desfecho', tipo: 'texto', sinonimos: ['desfecho', 'evolucao', 'resultado'] }
    ],
    fixos: { StatusInvestigacao: 'confirmado', NotificadoANVISA: '' }
  },
  /* Export de IRAS do Tasy (conciliação). A linha do Tasy NÃO vira caso novo quando já
     existe o episódio aqui: o caso daqui ganha status "digitado" e o id do Tasy (ver
     conciliarComTasy). Só o que existe apenas no Tasy entra, já como digitado. */
  iras_tasy: {
    rotulo: 'IRAS digitadas no Tasy (conciliação)',
    destino: 'iras',
    abaDestino: 'casos',
    prefixoID: 'IRA',
    campoID: 'ID_IRAS',
    permiteAntibiograma: false,
    chaveOrigem: 'ID_Tasy',
    chaveNatural: ['Prontuario', 'DataInfeccao', 'Topografia'],
    exigeUmDe: ['Prontuario', 'Atendimento'],
    resolvePorAtendimento: true,
    campos: [
      { id: 'ID_Tasy', rotulo: 'Id da linha no Tasy', tipo: 'texto', sinonimos: ['id', 'nrsequencia', 'sequencia', 'codigo', 'idiras', 'nriras', 'nrinfeccao'] },
      { id: 'Prontuario', rotulo: 'Prontuário', tipo: 'texto', sinonimos: ['prontuario', 'pront', 'nprontuario', 'numprontuario', 'registro', 'matricula', 'codigopaciente', 'codpaciente'] },
      { id: 'Atendimento', rotulo: 'Nº do atendimento', tipo: 'texto', sinonimos: ['atendimento', 'nratendimento', 'numerodoatendimento', 'atend'] },
      { id: 'NomePaciente', rotulo: 'Nome do paciente', tipo: 'texto', paraPacientes: true, sinonimos: ['nome', 'paciente', 'nomepaciente', 'nomedopaciente', 'pacientenome'] },
      { id: 'DataInfeccao', rotulo: 'Data da infecção', obrigatorio: true, tipo: 'data', sinonimos: ['datainfeccao', 'datadainfeccao', 'datadiagnostico', 'dtinfeccao', 'data'] },
      { id: 'Topografia', rotulo: 'Topografia', obrigatorio: true, tipo: 'vocab', vocab: 'topografias', sinonimos: ['topografia', 'sitio', 'tipodeinfeccao', 'tipoinfeccao', 'infeccao', 'tipoiras', 'grupoiras'] },
      { id: 'StatusOrigem', rotulo: 'Situação no Tasy', tipo: 'texto', sinonimos: ['status', 'statusdesc', 'situacao'] },
      { id: 'Setor', rotulo: 'Setor', tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'setordesc', 'unidade'] },
      { id: 'Microrganismo', rotulo: 'Microrganismo', tipo: 'vocab', vocab: 'microrganismos', sinonimos: ['microrganismo', 'microorganismo', 'culturamicrorganismo', 'germe', 'agente'] },
      { id: 'MecanismoResistencia', rotulo: 'Resistência', tipo: 'texto', sinonimos: ['culturaresistencia', 'resistencia', 'mecanismo'] },
      { id: 'Procedimento', rotulo: 'Procedimento cirúrgico', tipo: 'texto', sinonimos: ['cirurgiaprocedimento', 'procedimento'] }
    ],
    fixos: { StatusInvestigacao: 'digitado', CriterioDiagnostico: 'Registrado no Tasy', NotificadoANVISA: '' }
  },
  censo_setor: {
    rotulo: 'Censo mensal por setor (denominadores)',
    destino: 'denominadores',
    abaDestino: 'censo_setor',
    prefixoID: 'CEN',
    campoID: 'ID_Censo',
    permiteAntibiograma: false,
    /* Um setor por mês: reimportar o mesmo arquivo não duplica. A competência não vem
       na tabela — sai do NOME do arquivo (ver competenciaDoNome). */
    chaveNatural: ['Competencia', 'Setor'],
    /* O rodapé traz "Total:" — somaria de novo todos os setores. */
    campoDeTotais: 'Setor',
    campos: [
      { id: 'Competencia', rotulo: 'Competência (AAAA-MM)', tipo: 'texto', sinonimos: ['competencia', 'mes', 'mesreferencia', 'periodo', 'referencia'] },
      { id: 'Setor', rotulo: 'Setor', obrigatorio: true, tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'setoratendimento', 'unidade', 'clinica', 'localizacao'] },
      { id: 'PacientesDia', rotulo: 'Pacientes-dia', obrigatorio: true, tipo: 'texto', sinonimos: ['pacdia', 'pacientesdia', 'pacientedia', 'paciendia', 'diasdeinternacao'] },
      { id: 'Admitidos', rotulo: 'Admitidos', tipo: 'texto', sinonimos: ['admitidos', 'admissoes', 'entradas', 'internacoes'] },
      { id: 'Altas', rotulo: 'Altas', tipo: 'texto', sinonimos: ['altas', 'saidas'] },
      { id: 'Obitos', rotulo: 'Óbitos', tipo: 'texto', sinonimos: ['obitos', 'obito', 'falecimentos'] },
      { id: 'Internados', rotulo: 'Internados', tipo: 'texto', sinonimos: ['internados', 'pacientesinternados'] },
      { id: 'MediaPermanencia', rotulo: 'Média de permanência', tipo: 'texto', sinonimos: ['mediaperm', 'mediapermanencia', 'permanenciamedia', 'tempomedio'] }
    ],
    fixos: {}
  },
  passagem_setor: {
    rotulo: 'Transferências (passagem de setor)',
    destino: 'denominadores',
    abaDestino: 'passagem_setor',
    prefixoID: 'PSS',
    campoID: 'ID_Passagem',
    permiteAntibiograma: false,
    /* Uma estada em setor é única pelo atendimento + entrada no setor. */
    chaveNatural: ['Atendimento', 'Setor', 'EntradaSetor'],
    campos: [
      { id: 'Atendimento', rotulo: 'Atendimento', obrigatorio: true, tipo: 'texto', sinonimos: ['atendimento', 'atend', 'nratendimento', 'numeroatendimento'] },
      { id: 'Setor', rotulo: 'Setor', obrigatorio: true, tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'unidade', 'clinica', 'localizacao'] },
      { id: 'EntradaSetor', rotulo: 'Entrada no setor', obrigatorio: true, tipo: 'texto', sinonimos: ['entradasetor', 'entrada', 'datahoraentrada', 'inicio'] },
      { id: 'SaidaSetor', rotulo: 'Saída do setor', tipo: 'texto', sinonimos: ['saidasetor', 'saida', 'datahorasaida', 'fim'] }
    ],
    fixos: {}
  },
  obitos: {
    rotulo: 'Óbitos (desfecho das internações)',
    destino: 'pacientes',
    abaDestino: 'obitos',
    prefixoID: 'OBI',
    campoID: 'ID_Obito',
    permiteAntibiograma: false,
    chaveNatural: ['Atendimento', 'DataObito'],
    campos: [
      { id: 'Atendimento', rotulo: 'Atendimento', obrigatorio: true, tipo: 'texto', sinonimos: ['atendimento', 'natendimento', 'numeroatendimento', 'internacao', 'prontuario', 'registro'] },
      { id: 'Nome', rotulo: 'Nome do paciente', tipo: 'texto', sinonimos: ['paciente', 'nome', 'nomepaciente', 'nomedopaciente'] },
      { id: 'DataEntrada', rotulo: 'Entrada hospitalar', tipo: 'data', sinonimos: ['dataentrada', 'entrada', 'datainternacao', 'internacao', 'admissao'] },
      { id: 'DataObito', rotulo: 'Data do óbito', obrigatorio: true, tipo: 'data', sinonimos: ['dataobito', 'obito', 'dataoobito', 'datadoobito', 'falecimento'] },
      { id: 'Idade', rotulo: 'Idade', tipo: 'texto', sinonimos: ['idade', 'anos'] },
      { id: 'Sexo', rotulo: 'Sexo', tipo: 'texto', sinonimos: ['sexo', 'genero'] },
      { id: 'Medico', rotulo: 'Médico', tipo: 'texto', sinonimos: ['medico', 'medicoresponsavel', 'assistente'] },
      { id: 'Setor', rotulo: 'Setor', tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'unidade', 'clinica', 'localizacao'] }
    ],
    fixos: { Prontuario: '' }
  },
  antimicrobianos: {
    rotulo: 'Catálogo de antimicrobianos (farmácia)',
    destino: 'config',
    abaDestino: 'antimicrobianos',
    prefixoID: 'ATM',
    /* A identidade é o código do material no sistema da farmácia — nosso ID nunca é usado,
       porque o campo `Codigo` vem preenchido do arquivo e sobrescreve o gerado. */
    campoID: 'Codigo',
    chaveOrigem: 'Codigo',
    permiteAntibiograma: false,
    chaveNatural: ['Apresentacao'],
    campos: [
      { id: 'Codigo', rotulo: 'Código do material', tipo: 'texto', sinonimos: ['cdmaterialestoque', 'codigo', 'codmaterial', 'cdmaterial'] },
      { id: 'Apresentacao', rotulo: 'Descrição / apresentação', obrigatorio: true, tipo: 'texto', sinonimos: ['dsmaterialestoquemestre', 'dsmaterialestoque', 'descricao', 'material', 'medicamento', 'produto'] },
      { id: 'Grupo', rotulo: 'Grupo (subgrupo do material)', tipo: 'texto', sinonimos: ['dssubgrupomaterial', 'subgrupo', 'grupo'] },
      { id: 'Classe', rotulo: 'Classe farmacológica', tipo: 'texto', sinonimos: ['dsclassematerial', 'classe', 'classematerial'] },
      { id: 'Padronizado', rotulo: 'Padronizado', tipo: 'texto', sinonimos: ['iepadronizado', 'padronizado'] }
    ]
  },
  higiene_maos: {
    rotulo: 'Higiene das mãos (observações)',
    destino: 'higiene_maos',
    abaDestino: 'observacoes',
    prefixoID: 'HIG',
    campoID: 'ID_Observacao',
    permiteAntibiograma: false,
    /* Duas observações idênticas no mesmo dia são normais — dois técnicos, mesmo momento,
       mesma ação. `Ocorrencia` numera as repetições dentro do lote para que a reimportação
       do mesmo arquivo case linha a linha em vez de colapsar tudo numa só. */
    chaveNatural: ['Data', 'Setor', 'Turno', 'Categoria', 'Momento', 'Acao', 'TipoHigienizacao', 'Ocorrencia'],
    numerarRepetidas: true,
    campos: [
      { id: 'Data', rotulo: 'Data', obrigatorio: true, tipo: 'data', sinonimos: ['data', 'dataobservacao', 'dtobservacao', 'dataoportunidade'] },
      { id: 'Setor', rotulo: 'Setor', obrigatorio: true, tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'unidade', 'local', 'clinica'] },
      { id: 'Turno', rotulo: 'Turno', tipo: 'texto', sinonimos: ['turno', 'periodo'] },
      { id: 'Categoria', rotulo: 'Categoria profissional', tipo: 'vocab', vocab: 'categorias_profissionais', sinonimos: ['profissional', 'categoria', 'categoriaprofissional', 'funcao', 'cargo'] },
      { id: 'Momento', rotulo: 'Momento', obrigatorio: true, tipo: 'vocab', vocab: 'momentos_higiene', sinonimos: ['momento', 'momentoomsn', 'oportunidade', 'indicacao'] },
      { id: 'Adesao', rotulo: 'Adesão (o que foi feito)', obrigatorio: true, tipo: 'texto', sinonimos: ['adesao', 'acao', 'resultado', 'higienizacao', 'conduta'] },
      { id: 'Observador', rotulo: 'Observador', tipo: 'texto', sinonimos: ['observador', 'auditor', 'responsavel'] },
      { id: 'DuracaoSegundos', rotulo: 'Duração (segundos)', tipo: 'texto', sinonimos: ['duracao', 'duracaosegundos', 'tempo', 'segundos'] }
    ]
  },
  isolamentos: {
    rotulo: 'Pacientes em isolamento (foto do momento)',
    destino: 'isolamentos',
    abaDestino: 'precaucoes',
    prefixoID: 'PRE',
    campoID: 'ID_Precaucao',
    permiteAntibiograma: false,
    chaveNatural: ['Prontuario', 'TipoPrecaucao', 'DataInicio'],
    /* O setor não vem na linha do paciente: vem numa faixa acima do grupo, como no
       relatório impresso. Ver `faixaDeSetor` em importacao.js. */
    faixa: { campo: 'Setor' },
    /* Relatório paginado: repete título e cabeçalho a cada página e às vezes parte uma
       linha ao meio, deixando o fim dela logo depois do cabeçalho seguinte. */
    paginado: true,
    identidade: ['Prontuario', 'NomePaciente'],
    campos: [
      { id: 'Prontuario', rotulo: 'Atendimento / prontuário', obrigatorio: true, tipo: 'texto', sinonimos: ['atendimento', 'prontuario', 'pront', 'registro', 'matricula', 'codigopaciente'] },
      { id: 'NomePaciente', rotulo: 'Nome do paciente', tipo: 'texto', paraPacientes: true, sinonimos: ['paciente', 'nome', 'nomepaciente', 'nomedopaciente'] },
      { id: 'Setor', rotulo: 'Setor', tipo: 'vocab', vocab: 'setores', sinonimos: ['setor', 'unidade', 'clinica', 'localizacao'] },
      { id: 'Leito', rotulo: 'Leito', tipo: 'texto', sinonimos: ['leito', 'cama', 'quarto'] },
      { id: 'TipoPrecaucao', rotulo: 'Precaução', obrigatorio: true, tipo: 'texto', sinonimos: ['precaucao', 'tipoprecaucao', 'tipodeprecaucao', 'isolamento'] },
      { id: 'Motivo', rotulo: 'Motivo do isolamento', tipo: 'vocab', vocab: 'motivos_precaucao', sinonimos: ['motivoisolamento', 'motivo', 'indicacao', 'causa'] },
      { id: 'DataInternacao', rotulo: 'Data da internação', tipo: 'data', sinonimos: ['internacao', 'datainternacao', 'dtinternacao', 'admissao'] },
      { id: 'DataInicio', rotulo: 'Início do isolamento', obrigatorio: true, tipo: 'data', sinonimos: ['isolamento', 'datainicio', 'dtinicio', 'inicio', 'dataisolamento'] }
    ],
    fixos: { Status: 'ativo', DataFim: '' }
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ESQUEMAS, TIPOS_RELATORIO, VOCABULARIO_INICIAL, VOCAB_ROTULOS, VOCAB_VERSAO, VOCAB_APLICACAO,
    CLASSIFICACOES_CULTURA, CLASSES_TRIAGEM, SINONIMOS_CLASSIFICACAO, FUNCOES_CCIH };
}
