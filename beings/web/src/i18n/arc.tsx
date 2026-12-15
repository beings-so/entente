import { defaultArcMessages, type ArcMessages } from '@/components/arc/lib/arc-messages';

/** The words Arc components show on their own. English is Arc's own default; see components/arc/lib/arc-messages.ts. */

export const en: ArcMessages = defaultArcMessages;

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
const firstName = (name: string): string => name.split(' ')[0]!;

export const pt: typeof en = {
  copyButton: { copy: 'Copiar', copied: 'Copiado', failed: 'Falhou' },
  dialog: { close: 'Fechar janela' },
  select: { placeholder: 'Selecione uma opção' },
  holdToConfirm: {
    done: 'Feito',
    hint: (seconds) => `Pressione e segure por ${seconds} segundos para confirmar. No teclado, segure Espaço ou Enter.`,
  },
  skeleton: { loading: 'Carregando conteúdo' },
  searchField: { clear: 'Limpar busca' },
  splitButton: { more: (label) => `Mais opções para ${label}` },
  filterToolbar: {
    label: 'Filtros aplicados',
    addFilter: 'Adicionar filtro',
    backToFields: 'Voltar aos campos',
    empty: 'Nenhum filtro aplicado',
    clearAll: 'Limpar tudo',
    remove: (filter) => `Remover ${filter}`,
    added: (filter) => `${filter} adicionado`,
    removed: (filter) => `${filter} removido`,
    changed: (field, value) => `${field} mudou para ${value}`,
    any: 'qualquer',
    allCleared: 'Todos os filtros removidos',
  },
  tabs: { scrollLeft: 'Rolar abas para a esquerda', scrollRight: 'Rolar abas para a direita' },
  passwordField: { showPassword: 'Mostrar senha', hidePassword: 'Ocultar senha' },
  table: {
    caption: 'Tabela de dados',
    empty: 'Nenhuma linha para mostrar',
    itemName: { one: 'linha', other: 'linhas' },
    selected: 'selecionadas',
    ascending: 'crescente',
    descending: 'decrescente',
    sortedBy: (column, direction) => `Ordenado por ${column}, ${direction}`,
    sortBy: (column, current) => `Ordenar por ${column}${current ? `, atualmente ${current}` : ''}`,
    someSelected: (count, total) => `${count} de ${total} selecionadas`,
    selectionCleared: 'Seleção limpa',
    selectAll: 'Selecionar todas as linhas',
    selectRow: (name) => `Selecionar ${name}`,
    clearSelection: 'Limpar seleção',
  },
  json: {
    label: 'JSON',
    search: 'Buscar no JSON',
    searchPlaceholder: 'Buscar chaves e valores',
    previousMatch: 'Resultado anterior',
    nextMatch: 'Próximo resultado',
    expandAll: 'Expandir tudo',
    collapseAll: 'Recolher tudo',
    copyValue: 'Copiar valor',
    copyPath: 'Copiar caminho',
    copied: 'Copiado',
    copyFailed: 'Falha ao copiar',
    copiedPath: (path) => `Caminho ${path} copiado`,
    copiedValue: (path) => `Valor de ${path} copiado`,
    items: (count) => plural(count, 'item', 'itens'),
    keys: (count) => plural(count, 'chave', 'chaves'),
    showMore: (count) => `Mostrar mais ${count}`,
    hidden: (count) => (count === 1 ? '1 oculto' : `${count} ocultos`),
  },
  userMenu: {
    signOut: 'Sair',
    signingOut: 'Saindo',
    accountMenu: (name, status) => `Menu da conta, ${name}${status ? `, ${status}` : ''}`,
    status: 'Status',
    theme: 'Tema',
    statuses: { available: 'Disponível', busy: 'Ocupado', away: 'Ausente' },
    themes: { light: 'Claro', dark: 'Escuro', system: 'Sistema' },
  },
  chat: {
    send: 'Enviar',
    attach: 'Anexar arquivos',
    attachments: 'Anexos',
    removeFile: (name) => `Remover ${name}`,
    sending: 'Enviando',
    sent: 'Enviada',
    delivered: 'Entregue',
    read: 'Lida',
    failed: 'Não entregue',
    retry: 'Tentar de novo',
    readBy: (names) => `Lida por ${names.join(', ')}`,
    typing: (names) =>
      names.length === 1
        ? `${firstName(names[0]!)} está digitando`
        : names.length === 2
          ? `${firstName(names[0]!)} e ${firstName(names[1]!)} estão digitando`
          : 'Várias pessoas estão digitando',
    newMessages: (count) => (count === 1 ? '1 nova mensagem' : `${count} novas mensagens`),
    jumpToLatest: 'Ir para a mais recente',
    unknownAuthor: 'Desconhecido',
    addReaction: 'Adicionar reação',
    reactions: 'Reações',
    reactWith: (emoji) => `Reagir com ${emoji}`,
    reactionCount: (emoji, count, includesYou) => `${emoji} ${count}${includesYou ? ', incluindo você' : ''}`,
    placeholder: 'Mensagem',
    label: 'Conversa',
  },
  sidebarRail: {
    expand: 'Expandir a barra lateral',
    collapse: 'Recolher a barra lateral',
    expanded: 'Barra lateral expandida',
    collapsed: 'Barra lateral recolhida',
    openNavigation: 'Abrir a navegação',
    closeNavigation: 'Fechar a navegação',
    navigation: 'Navegação',
    breadcrumb: 'Caminho',
    newItems: 'novos',
  },
};
