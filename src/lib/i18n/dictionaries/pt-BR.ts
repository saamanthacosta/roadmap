/**
 * PT-BR dictionary.
 *
 * The `Record<MessageKey, string>` annotation makes a missing or extra key a
 * compile error, so both locales always expose the same key set.
 */
import type { MessageKey } from './en-US'

export const ptBR: Record<MessageKey, string> = {
  'app.title': 'Gerador de Estudos',

  'header.changeLanguage': 'Alterar idioma',
  'header.languageTrigger': 'Alterar idioma — atual: {language}',
  'header.languageMenu': 'Selecionar idioma',
  'header.theme': 'Alterar tema',
  'header.themeTrigger': 'Alterar tema — atual: {theme}',
  'header.themeMenu': 'Selecionar tema',
  'header.openSettings': 'Abrir configurações de IA',
  'header.settingsTooltip': 'Configurações de IA',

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
  'chat.error': 'A resposta falhou antes do roteiro ficar pronto.',
  'chat.viewRawReply': 'Ver resposta bruta',

  'composer.ariaLabel': 'Pergunte sobre seu tópico de estudo',
  'composer.placeholder': 'Pergunte sobre seu tópico de estudo...',
  'composer.send': 'Enviar',
  'composer.stop': 'Parar',
  'composer.unconfiguredPrefix': 'Adicione sua chave de API do {provider} ou token de proxy em',
  'composer.unconfiguredSettings': 'configurações',
  'composer.unconfiguredSuffix': 'para habilitar Enviar.',

  'status.waiting': 'Aguardando {provider}…',
  'status.streaming': 'Recebendo resposta…',
  'status.stopped': 'Interrompido — resposta parcial mantida.',

  'roadmap.steps.one': '{count} etapa',
  'roadmap.steps.other': '{count} etapas',
  'roadmap.parsed.one': 'Roteiro analisado: {count} etapa',
  'roadmap.parsed.other': 'Roteiro analisado: {count} etapas',
  'roadmap.invalid': 'A resposta não é um roteiro válido — exibindo como texto.',
  'roadmap.selectStep': 'selecione uma etapa para detalhes',
  'roadmap.edgeTooltip': '{from} → {to}',
  'roadmap.edgeAriaLabel': 'Pré-requisito: {from} para {to}',
  'roadmap.edgesLabel': 'Setas de pré-requisitos',
  'roadmap.exportJpeg': 'Exportar JPEG',
  'roadmap.exportPdf': 'Exportar PDF',
  'roadmap.exporting': 'Exportando…',
  'roadmap.exportSuccess': 'Baixado como {filename}',
  'roadmap.exportFailed': 'Não foi possível exportar este roteiro. Tente novamente.',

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

  'errors.auth': 'Falha na autenticação — verifique sua chave de API.',
  'errors.rate_limit': 'Limite de requisições do provedor — aguarde um momento e tente novamente.',
  'errors.network': 'Erro de rede — verifique sua conexão e tente novamente.',
  'errors.bad_request': 'A requisição foi rejeitada — verifique as configurações do provedor.',
  'errors.provider': 'O provedor retornou um erro — tente novamente.',
  'errors.generic': 'Algo deu errado ao receber a resposta — tente novamente.',
}
