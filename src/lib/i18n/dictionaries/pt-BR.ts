/**
 * PT-BR dictionary.
 *
 * The `Record<MessageKey, string>` annotation makes a missing or extra key a
 * compile error, so both locales always expose the same key set.
 */
import type { MessageKey } from './en-US'

export const ptBR: Record<MessageKey, string> = {
  'app.title': 'Roadmap',

  'header.changeLanguage': 'Alterar idioma',
  'header.languageTrigger': 'Alterar idioma — atual: {language}',
  'header.languageMenu': 'Selecionar idioma',
  'header.theme': 'Alterar tema',
  'header.themeTrigger': 'Alterar tema — atual: {theme}',
  'header.themeMenu': 'Selecionar tema',
  'header.openSettings': 'Abrir configurações de IA',
  'header.settingsTooltip': 'Configurações de IA',

  'sidebar.open': 'Abrir lista de roadmaps',
  'sidebar.newChat': 'Novo roadmap',
  'sidebar.sessionsLabel': 'Roadmaps',
  'sidebar.untitled': 'Novo roadmap',
  'sidebar.rename': 'Renomear',
  'sidebar.renameLabel': 'Renomear roadmap',
  'sidebar.delete': 'Excluir',
  'sidebar.deleteConfirmTitle': 'Excluir este roadmap?',
  'sidebar.deleteConfirmBody': 'Isso removerá "{title}" permanentemente.',
  'sidebar.cancel': 'Cancelar',
  'sidebar.sessionMenu': 'Opções do roadmap',
  'sidebar.empty': 'Nenhum roadmap ainda. Comece um novo.',
  'sidebar.persistenceWarning':
    'Os roadmaps não serão salvos neste navegador — o armazenamento está bloqueado ou cheio. Eles duram até você recarregar a página.',

  'locale.en-US': 'English (United States)',
  'locale.pt-BR': 'Português (Brasil)',

  'theme.system': 'Sistema',
  'theme.light': 'Claro',
  'theme.dark': 'Escuro',

  'empty.heading': 'Descreva o que você quer aprender.',
  'empty.hint': 'Escolha um exemplo para começar e envie quando estiver pronto.',

  'examples.rust': 'Aprender Rust',
  'examples.aws': 'Passar no AWS SAA',
  'examples.kubernetes': 'Entender Kubernetes',
  'examples.ielts': 'Estudar para o IELTS',

  'chat.you': 'Você',
  'chat.thinking': 'Pensando…',
  'chat.drafting': 'Montando seu roteiro…',
  'chat.refining': 'Refinando…',
  'chat.stopped': 'Interrompido antes do roteiro ficar pronto.',
  'chat.viewRawReply': 'Ver resposta bruta',
  'chat.errorTitle': 'Não foi possível falar com o provedor',
  'chat.errorHint.missingKey':
    'Este provedor exige uma chave de API. Adicione-a nas configurações de IA para continuar.',
  'chat.errorHint.auth':
    'O provedor rejeitou suas credenciais. Verifique a chave de API ou o token de proxy.',
  'chat.errorHint.model':
    'O nome do modelo não foi aceito. Verifique o campo Modelo nas configurações de IA.',
  'chat.errorHint.baseUrl':
    'A URL base parece incorreta. Verifique se ela aponta para o provedor e termina em /v1 quando necessário.',
  'chat.errorHint.network':
    'Não foi possível alcançar o endpoint. Verifique a conexão, o servidor e o CORS.',
  'chat.errorHint.timeout': 'O provedor demorou demais para responder. Tente novamente em instantes.',
  'chat.errorHint.rateLimit':
    'O provedor limitou a requisição. Aguarde um momento e tente novamente.',
  'chat.errorHint.provider':
    'O provedor falhou ao concluir a requisição. Tente novamente em instantes.',
  'chat.errorHint.generic':
    'Verifique o Modelo e a URL base nas configurações de IA e tente novamente.',
  'chat.errorStatus': 'HTTP {status}',
  'chat.errorDetailSummary': 'Detalhes do provedor',
  'chat.openSettings': 'Abrir configurações de IA',
  'chat.warningTitle': 'Esta resposta não é um roteiro válido',
  'chat.warningHint': 'Exibindo a resposta como texto. Envie novamente para tentar de novo.',
  'chat.offTopicTitle': 'Só posso ajudar com roteiros de estudo',
  'chat.offTopicHint':
    'Descreva um tópico que você quer aprender — por exemplo "Aprender Rust" ou "Estudar para o IELTS".',
  'chat.offTopicFallback': 'Só consigo montar roteiros de estudo, não responder a esse pedido.',

  'composer.ariaLabel': 'Pergunte sobre seu tópico de estudo',
  'composer.placeholder': 'Pergunte sobre seu tópico de estudo...',
  'composer.send': 'Enviar',
  'composer.stop': 'Parar',
  'composer.stepSize': 'Passos aproximados',
  'composer.stepSizeAria': 'Passos aproximados — atual: {min} a {max}',
  'composer.stepSize.auto': 'Automático ({min}–{max})',
  'composer.stepSize.compact': 'Rápido ({min}–{max})',
  'composer.stepSize.standard': 'Padrão ({min}–{max})',
  'composer.stepSize.detailed': 'Detalhado ({min}–{max})',
  'composer.unconfiguredPrefix': 'Adicione sua chave de API do {provider} ou token de proxy em',
  'composer.unconfiguredSettings': 'configurações',
  'composer.unconfiguredSuffix': 'para habilitar Enviar.',

  'status.waiting': 'Aguardando {provider}…',
  'status.streaming': 'Recebendo resposta…',
  'status.stopped': 'Interrompido — resposta parcial mantida.',

  'roadmap.steps.one': '{count} etapa',
  'roadmap.steps.other': '{count} etapas',
  'roadmap.selectStep': 'selecione uma etapa para detalhes',
  'roadmap.edgeTooltip': '{from} → {to}',
  'roadmap.edgeAriaLabel': 'Pré-requisito: {from} para {to}',
  'roadmap.edgesLabel': 'Setas de pré-requisitos',
  'roadmap.exportJpeg': 'Exportar JPEG',
  'roadmap.exportPdf': 'Exportar PDF',
  'roadmap.exporting': 'Exportando…',
  'roadmap.exportSuccess': 'Baixado como {filename}',
  'roadmap.exportFailed': 'Não foi possível exportar este roteiro. Tente novamente.',

  'study.open': 'Abrir ferramentas de estudo',
  'study.close': 'Fechar ferramentas de estudo',
  'study.title': 'Ferramentas de estudo',
  'study.noRoadmap':
    'Envie uma mensagem e gere um roadmap antes de usar as ferramentas de estudo.',
  'study.notConfigured':
    'Adicione uma chave de provedor nas configurações de IA para gerar material de estudo.',
  'study.openSettings': 'Abrir configurações de IA',
  'study.storageWarning':
    'O material de estudo não será salvo neste navegador — o armazenamento está bloqueado ou cheio. Ele dura até você recarregar.',
  'study.generate': 'Gerar',
  'study.generating': 'Gerando…',
  'study.regenerate': 'Gerar novamente',
  'study.regenerateConfirm': 'Gerar {tool} novamente?',
  'study.regenerateBody':
    'Isso substitui o conteúdo atual e apaga seu progresso nesta ferramenta.',
  'study.cancel': 'Cancelar',
  'study.confirmRegenerate': 'Gerar novamente',
  'study.retry': 'Tentar novamente',
  'study.error': 'Não foi possível gerar {tool}.',
  'study.noArtifact': 'Nada gerado ainda.',
  'study.tool.questionCards': 'Cartões de perguntas',
  'study.tool.interviewQuestions': 'Perguntas de entrevista',
  'study.tool.resumePdf': 'PDF resumo',
  'study.tool.studyCards': 'Cartões de estudo',
  'study.tool.mindMap': 'Mapa mental',
  'study.tool.cheatSheet': 'Folha de consulta',

  'study.progress.title': 'Progresso',
  'study.progress.questions': '{attempted} / {total} praticados',
  'study.progress.questionsLabel': 'Cartões de perguntas praticados',
  'study.progress.studyCards': '{known} sabidos · {review} para revisar',
  'study.progress.studyCardsLabel': 'Cartões de estudo sabidos',
  'study.progress.interviews': '{confident} com confiança · {review} para revisar',
  'study.progress.interviewsLabel': 'Perguntas de entrevista com confiança',
  'study.review.action': 'Revisar {count} pontos fracos',
  'study.review.title': 'Revisar pontos fracos',
  'study.review.nothingDue': 'Nada pendente — você não tem pontos fracos.',
  'study.review.practice': 'Praticar',
  'study.review.emptyArtifact': 'Nada para revisar aqui no momento.',

  'study.question.progress': 'Cartão {current} de {total}',
  'study.question.score': 'Pontuação: {correct}',
  'study.question.choiceLabel': 'Escolha uma resposta',
  'study.question.inputLabel': 'Sua resposta',
  'study.question.emptyAnswer': 'Digite uma resposta antes de verificar.',
  'study.question.check': 'Verificar',
  'study.question.showAnswer': 'Mostrar resposta',
  'study.question.hideAnswer': 'Ocultar resposta',
  'study.question.reset': 'Reiniciar',
  'study.question.correct': 'Correto',
  'study.question.incorrect': 'Quase',
  'study.question.correctAnswer': 'Resposta: {answer}',
  'study.question.explanation': 'Por quê: {explanation}',
  'study.question.empty': 'Nenhum cartão de pergunta ainda.',
  'study.question.getFeedback': 'Receber feedback',
  'study.question.feedbackLoading': 'Recebendo feedback…',
  'study.question.feedbackTitle': 'Feedback do coach',
  'study.question.feedbackFailed':
    'Não foi possível receber feedback. Seu resultado não mudou.',
  'study.question.feedbackNeedsAnswer':
    'Verifique uma resposta primeiro para pedir feedback.',
  'study.question.previous': 'Anterior',
  'study.question.next': 'Próximo',

  'study.interview.empty': 'Nenhuma pergunta de entrevista ainda.',
  'study.interview.progress': 'Pergunta {current} de {total}',
  'study.interview.showAnswer': 'Mostrar resposta',
  'study.interview.hideAnswer': 'Ocultar resposta',
  'study.interview.modelAnswer': 'Resposta modelo',
  'study.interview.tips': 'Dicas',
  'study.interview.confident': 'Confiante',
  'study.interview.review': 'Revisar',

  'study.cards.empty': 'Nenhum cartão de estudo ainda.',
  'study.cards.progress': 'Cartão {current} de {total}',
  'study.cards.shuffle': 'Embaralhar',
  'study.cards.flip': 'Virar cartão',
  'study.cards.front': 'Frente',
  'study.cards.back': 'Verso',
  'study.cards.previous': 'Anterior',
  'study.cards.next': 'Próximo',
  'study.cards.known': 'Sei',
  'study.cards.review': 'Revisar',

  'study.mindMap.empty': 'Nenhum mapa mental ainda.',
  'study.mindMap.ariaLabel': 'Mapa mental',

  'study.cheatSheet.empty': 'Nenhuma folha de consulta ainda.',
  'study.cheatSheet.ariaLabel': 'Folha de consulta',

  'study.pdf.exporting': 'Exportando…',
  'study.pdf.success': 'Baixado como {filename}',
  'study.pdf.failed': 'Não foi possível exportar o plano de estudo. Tente novamente.',

  'difficulty.beginner': 'iniciante',
  'difficulty.intermediate': 'intermediário',
  'difficulty.advanced': 'avançado',

  'settings.title': 'Configurações de IA',
  'settings.close': 'Fechar configurações',
  'settings.provider': 'Provedor',
  'settings.apiKey': 'Chave de API ou token de proxy',
  'settings.apiKeyPlaceholder': 'Cole sua chave de API ou token de proxy',
  'settings.proxyTokenPlaceholder': 'Token de proxy (opcional para endpoints locais diretos)',
  'settings.clearKey': 'Limpar chave',
  'settings.model': 'Modelo',
  'settings.baseUrl': 'URL base',
  'settings.baseUrlHelperPrefix':
    'Usa {baseUrl} por padrão. Para usar o proxy, cole a URL da função com o prefixo do provedor — ',
  'settings.baseUrlHelperOr': ' ou ',
  'settings.baseUrlHelperSuffix': ' — e cole o token do proxy no campo acima.',
  'settings.storageNote':
    'As chaves salvas ficam apenas neste navegador — são armazenadas no localStorage e enviadas somente para a URL base acima. Com o proxy, essa URL é sua e a chave do provedor fica no servidor.',
  'settings.save': 'Salvar',
  'settings.test': 'Testar configuração',
  'settings.testing': 'Testando…',
  'settings.testSuccess': 'Conexão OK — o modelo {model} respondeu em {seconds} s',
  'settings.testFailed': 'Falha no teste',
  'settings.unsaved': 'Alterações não salvas',
  'settings.saved': 'Salvo',
  'settings.saveFailed': 'Falha ao salvar',
  'settings.storageBlocked':
    'As configurações não serão salvas neste navegador — o armazenamento está bloqueado ou cheio. Suas alterações ainda se aplicam a esta aba por enquanto.',
  'settings.externalUpdateDirty':
    'As configurações mudaram em outra aba. Suas edições não salvas foram mantidas — salve para substituí-las ou feche e reabra as configurações para usar os novos valores.',
  'settings.externalUpdate': 'As configurações foram atualizadas em outra aba.',
  'settings.dismiss': 'Dispensar',

  'dialog.close': 'Fechar detalhes',
  'dialog.resources': 'Recursos',
  'dialog.none': 'Nenhum',
  'dialog.prerequisites': 'Pré-requisitos',
  'dialog.noPrerequisites': 'Nenhum — esta é uma etapa inicial.',

  'nodeChat.title': 'Conversar sobre esta etapa',
  'nodeChat.intro':
    'Pergunte sobre esta etapa — explicações, exemplos ou por que ela vem nesta posição.',
  'nodeChat.composerAria': 'Pergunte sobre esta etapa',
  'nodeChat.placeholder': 'Pergunte sobre esta etapa...',
  'nodeChat.send': 'Enviar',
  'nodeChat.stop': 'Parar',
  'nodeChat.starterExplain': 'Explique esta etapa de forma mais simples',
  'nodeChat.starterExample': 'Me dê um exercício prático para esta etapa',
  'nodeChat.starterPrerequisite': 'Por que esta etapa vem nesta posição?',
  'nodeChat.thinking': 'Pensando…',
  'nodeChat.answering': 'Respondendo…',
  'nodeChat.stopped': 'Interrompido — resposta parcial mantida.',
  'nodeChat.tabsLabel': 'Visões da etapa',
  'nodeChat.tabDetails': 'Detalhes',
  'nodeChat.tabChat': 'Conversa',
}
