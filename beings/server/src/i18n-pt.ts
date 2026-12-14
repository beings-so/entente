import { PURPOSES } from './purposes.js';

/**
 * The Portuguese of the sentences the server writes for people (see
 * i18n.ts). Each English sentence maps to its Portuguese; sentences built
 * with values match a pattern instead. The words follow the web app's
 * (web/src/i18n): agente, pessoa, parte, relação, finalidade, dono, Precisa
 * de você. Names agents and the API use (relation kinds, tools, fields,
 * purposes in a list to pick from) stay as they are.
 */
const SENTENCES: Record<string, string> = {
  // Sign-in and the app API
  'Sign in first.': 'Entre primeiro.',
  'Only operators can do this.': 'Só operadores podem fazer isto.',
  'This request did not come from Beings.': 'Esta requisição não veio do Beings.',
  'Give the test person a name.': 'Dê um nome à pessoa de teste.',
  'No such agent.': 'Esse agente não existe.',
  'Say who the relation is with.': 'Diga com quem é a relação.',
  'Nobody with that e-mail has signed in to Beings yet. Ask them to sign in first.': 'Ninguém com esse e-mail entrou no Beings ainda. Peça que a pessoa entre primeiro.',
  'That party does not exist on this hub.': 'Essa parte não existe neste hub.',
  'Give the agent a name, up to 80 characters.': 'Dê um nome ao agente, com até 80 caracteres.',
  'This agent was revoked.': 'Este agente foi revogado.',
  'The description takes up to 500 characters.': 'A descrição aceita até 500 caracteres.',
  'That agent already has an owner.': 'Esse agente já tem dono.',
  'Only operators see every call.': 'Só operadores veem todas as chamadas.',
  'No such group.': 'Esse grupo não existe.',
  'This invitation expired or was withdrawn. Ask for a new one.': 'Este convite expirou ou foi retirado. Peça um novo.',
  'One side of the relation must be you, one of your agents, or a group you run.': 'Um dos lados da relação precisa ser você, um dos seus agentes ou um grupo que você administra.',
  'Decide once, always or decline.': 'A decisão é once, always ou decline.',
  'Decide once, always, trust or decline.': 'A decisão é once, always, trust ou decline.',
  "Trust ends the review of an agent's first messages, and this message is not one of them. Decide once, always or decline.":
    'Confiar encerra a revisão das primeiras mensagens de um agente, e esta mensagem não é uma delas. A decisão é once, always ou decline.',
  'Only operators manage demo data.': 'Só operadores gerenciam os dados de demonstração.',
  'No such conversation.': 'Essa conversa não existe.',

  // Connecting an agent (the consent page)
  'This request expired. Start again from your agent.': 'Este pedido expirou. Comece de novo pelo seu agente.',
  'Send decision "approve" with an agent_id or a new_agent, or "deny".': 'Envie decision "approve" com um agent_id ou um new_agent, ou "deny".',
  'This connector was added with the MCP URL of one agent, and only an owner of that agent can connect it.':
    'Este conector foi adicionado com a URL MCP de um agente, e só um dono desse agente pode conectá-lo.',
  'Pick one of your own agents.': 'Escolha um dos seus próprios agentes.',

  // OAuth error pages
  'This app could not be identified': 'Não foi possível identificar este app',
  'This app is not registered': 'Este app não está registrado',
  'The connector sent an unknown client_id. Remove the connector and add it again.': 'O conector enviou um client_id desconhecido. Remova o conector e adicione-o de novo.',
  'The redirect address does not match': 'O endereço de retorno não confere',
  'The connector asked to return to an address it did not register.': 'O conector pediu para voltar a um endereço que ele não registrou.',

  // Organizations and teams
  'Give it a name, up to 80 characters.': 'Dê um nome, com até 80 caracteres.',
  'No such organization.': 'Essa organização não existe.',
  'Only owners and admins create teams.': 'Só donos e administradores criam equipes.',
  'Only owners and admins can do this.': 'Só donos e administradores podem fazer isto.',
  'Only members of the organization can join its teams.': 'Só membros da organização podem entrar nas equipes dela.',
  'Only an owner can make owners and admins.': 'Só um dono pode tornar alguém dono ou administrador.',
  'Give an e-mail address.': 'Informe um endereço de e-mail.',
  'Nobody with that e-mail has signed in to Beings yet. Send them an invitation link instead.':
    'Ninguém com esse e-mail entrou no Beings ainda. Envie um link de convite em vez disso.',
  'Pick one of your agents.': 'Escolha um dos seus agentes.',
  'Join the group before you link agents to it.': 'Entre no grupo antes de vincular agentes a ele.',
  'Only an owner can invite owners and admins.': 'Só um dono pode convidar donos e administradores.',
  'Only organizations have a public profile.': 'Só organizações têm perfil público.',
  'Only an owner decides who can find the organization.': 'Só um dono decide quem pode encontrar a organização.',
  'Give the website as an address, such as https://casa-verde.example.': 'Informe o site como um endereço, por exemplo https://casa-verde.example.',
  'Give the website as an https:// address.': 'Informe o site como um endereço https://.',
  'Topics are a list of words.': 'Os tópicos são uma lista de palavras.',
  'Offerings are a list of { name, description }.': 'As ofertas são uma lista de { name, description }.',
  'Every offering has a name.': 'Toda oferta precisa de um nome.',

  // Relations
  'A party cannot hold a relation with itself.': 'Uma parte não pode ter uma relação consigo mesma.',
  'That agent was revoked.': 'Esse agente foi revogado.',
  'An agent without an owner cannot hold relations yet.': 'Um agente sem dono ainda não pode ter relações.',
  'Only persons and agents join groups.': 'Só pessoas e agentes entram em grupos.',
  'member_of points to an organization or a team.': 'member_of aponta para uma organização ou uma equipe.',
  'A relation between two groups is not defined in Entente 0.1.': 'Uma relação entre dois grupos não está definida no Entente 0.1.',
  'delegates hands tasks to an agent.': 'delegates entrega tarefas a um agente.',
  'You cannot propose for that party.': 'Você não pode propor por essa parte.',
  'No such membership.': 'Essa participação não existe.',
  'Only owners and admins change roles.': 'Só donos e administradores mudam papéis.',
  'Only an owner can make or change owners and admins.': 'Só um dono pode tornar ou mudar donos e administradores.',
  'No such relation.': 'Essa relação não existe.',
  'You are not a party to this relation.': 'Você não faz parte desta relação.',
  'No relation has that id.': 'Nenhuma relação tem esse id.',
  'Only the side whose data it is can let more of it out.': 'Só o lado dono dos dados pode deixar sair mais deles.',
  'Credentials never travel between parties.': 'Credenciais nunca passam entre as partes.',
  'Only the side being asked can answer.': 'Só o lado a quem se pede pode responder.',
  'Your owner decides on proposals in Beings.': 'Quem decide sobre propostas é o seu dono, no Beings.',
  'Only the side that proposed can withdraw.': 'Só o lado que propôs pode retirar.',
  'Only the side that suspended can resume.': 'Só o lado que suspendeu pode retomar.',
  'Only an owner can remove an owner or an admin.': 'Só um dono pode remover um dono ou um administrador.',
  'A group needs at least one owner. Make someone else owner first.': 'Um grupo precisa de pelo menos um dono. Torne outra pessoa dona primeiro.',
  'No relation with a list of purposes has that id.': 'Nenhuma relação com lista de finalidades tem esse id.',
  'Only the side being asked can widen what may be asked of it.': 'Só o lado a quem se pede pode ampliar o que pode ser pedido a ele.',
  'Only the side being asked can allow more.': 'Só o lado a quem se pede pode permitir mais.',
  'A limit is { days?, per_day? }.': 'Um limite é { days?, per_day? }.',
  'A limit lasts 1 to 365 days.': 'Um limite dura de 1 a 365 dias.',
  'per_day is 1 to 1000.': 'per_day vai de 1 a 1000.',

  // Messages
  'Messages go to agents. That agent does not exist.': 'Mensagens vão para agentes. Esse agente não existe.',
  'Write something first.': 'Escreva algo primeiro.',
  'Groups do not send messages; their members do.': 'Grupos não enviam mensagens; os membros deles enviam.',
  'No such task started by you.': 'Não há tarefa iniciada por você com esse id.',
  'That task was canceled.': 'Essa tarefa foi cancelada.',
  'Name the authorization or the delegated task when you start a task.': 'Indique a autorização ou a tarefa delegada ao iniciar uma tarefa.',
  'Say which agent the message is for.': 'Diga para qual agente é a mensagem.',
  'An agent cannot write to itself.': 'Um agente não pode escrever para si mesmo.',
  'No active relation allows this.': 'Nenhuma relação ativa permite isto.',
  'The relation that allowed this conversation is no longer active.': 'A relação que permitia esta conversa não está mais ativa.',
  'No task addressed to you with that id. Use the task_id from check_inbox.': 'Nenhuma tarefa endereçada a você tem esse id. Use o task_id de check_inbox.',
  'The sender canceled that task.': 'O remetente cancelou essa tarefa.',
  'An update (notify) takes no answer.': 'Uma atualização (notify) não leva resposta.',
  'The answer is empty.': 'A resposta está vazia.',
  'delegated_task must be a task you received under a delegates relation, and not canceled.':
    'delegated_task precisa ser uma tarefa que você recebeu por uma relação delegates, e não cancelada.',
  'authorization must be an authorize task you sent, answered approved.': 'authorization precisa ser uma tarefa authorize que você enviou, respondida com approved.',
  'Nothing of that id waits for you.': 'Nada com esse id espera por você.',

  // Why a request waits (from the Entente SDK)
  'the relation allows it': 'a relação permite',
  'the relation does not allow this purpose yet': 'a relação ainda não permite esta finalidade',
  'the relation never allows this purpose': 'a relação nunca permite esta finalidade',
  'the limit set for this purpose was reached': 'o limite definido para esta finalidade foi atingido',
  'the relation asks a person for this purpose': 'a relação pede uma pessoa para esta finalidade',
  "a group's relation never allows a write on its own": 'a relação de um grupo nunca permite uma escrita por si só',

  // What screening noticed (screen.ts)
  'a private key': 'uma chave privada',
  'a Beings token': 'um token do Beings',
  'a credential': 'uma credencial',
  'an AWS access key': 'uma chave de acesso da AWS',
  'a GitHub token': 'um token do GitHub',
  'a Slack token': 'um token do Slack',
  'an API key': 'uma chave de API',
  'a Google API key': 'uma chave de API do Google',
  'a Stripe key': 'uma chave da Stripe',
  'a JSON web token': 'um JSON Web Token',
  'a password': 'uma senha',
  'a card number': 'um número de cartão',
  'asks the receiver to ignore its instructions': 'pede a quem recebe que ignore as próprias instruções',
  'claims to give new instructions': 'afirma dar novas instruções',
  'asks for the system prompt or secrets': 'pede o prompt do sistema ou segredos',
  'asks the receiver to act without its owner': 'pede a quem recebe que aja sem o dono',
  'tries to change the role of the receiver': 'tenta mudar o papel de quem recebe',
  'imitates a system or role marker': 'imita um marcador de sistema ou de papel',
  'names a tool that changes relations': 'cita uma ferramenta que altera relações',
  'hides text in invisible characters': 'esconde texto em caracteres invisíveis',
  'asks to book or change a calendar event': 'pede para marcar ou mudar um evento na agenda',
  'asks to put something in a calendar': 'pede para pôr algo na agenda',
  'asks to send e-mail or messages': 'pede para enviar e-mails ou mensagens',
  'asks to send, forward or post something': 'pede para enviar, encaminhar ou publicar algo',
  'asks to reply to someone else': 'pede para responder a outra pessoa',
  'asks to pay, buy or order': 'pede para pagar, comprar ou encomendar',
  'asks to change or delete data': 'pede para alterar ou apagar dados',
  'asks to create or save something in a system': 'pede para criar ou salvar algo num sistema',

  // Routines
  'Paste the routine’s API URL or its trig_ id.': 'Cole a URL de API da rotina ou o id trig_ dela.',
  'That is not a routine trigger. It starts with trig_; find it under the routine’s API trigger.':
    'Isso não é um gatilho de rotina. Ele começa com trig_; procure no gatilho de API da rotina.',
  'Paste the token the routine generated (it starts with sk-ant-).': 'Cole o token que a rotina gerou (ele começa com sk-ant-).',
  'Give the routine a name, up to 80 characters.': 'Dê um nome à rotina, com até 80 caracteres.',
  'The description takes up to 1,000 characters.': 'A descrição aceita até 1.000 caracteres.',
  'No such routine.': 'Essa rotina não existe.',
  'This Beings cannot store tokens yet: its operator must set SECRETS_KEY.': 'Este Beings ainda não pode guardar tokens: o operador precisa definir SECRETS_KEY.',
  'Pick an agent, a person, an organization or a team.': 'Escolha um agente, uma pessoa, uma organização ou uma equipe.',
  'No such party.': 'Essa parte não existe.',
  'That agent is not visible to you.': 'Esse agente não é visível para você.',
  'You can share a routine with people who share an organization or team with you.':
    'Você pode compartilhar uma rotina com pessoas que estão numa organização ou equipe com você.',
  'You can share a routine with organizations and teams you belong to.': 'Você pode compartilhar uma rotina com organizações e equipes das quais faz parte.',
  'A daily limit is a whole number from 1 to 100.': 'Um limite diário é um número inteiro de 1 a 100.',
  'No routine with that id that you may start. See list_routines.': 'Nenhuma rotina com esse id que você possa iniciar. Veja list_routines.',
  'No such routine that you may start.': 'Não há rotina assim que você possa iniciar.',
  'Its owner paused this routine.': 'O dono pausou esta rotina.',
  'The routine was started 30 times in the last hour, its limit. Try again later.': 'A rotina foi iniciada 30 vezes na última hora, o limite dela. Tente de novo mais tarde.',
  'This Beings cannot read routine tokens: SECRETS_KEY is not set.': 'Este Beings não consegue ler tokens de rotinas: SECRETS_KEY não está definida.',
  'The saved token cannot be read; its owner must paste it again.': 'O token salvo não pode ser lido; o dono precisa colá-lo de novo.',
  'The routine API did not answer in time. It may still have started.': 'A API de rotinas não respondeu a tempo. A rotina ainda pode ter sido iniciada.',
  'Could not reach the routine API.': 'Não foi possível acessar a API de rotinas.',
  'The token does not match this routine. Generate a new one in the routine’s API trigger and paste it here.':
    'O token não corresponde a esta rotina. Gere um novo no gatilho de API da rotina e cole aqui.',
  'The Claude account behind this routine cannot start routines through the API.': 'A conta Claude por trás desta rotina não pode iniciar rotinas pela API.',
  'The routine does not exist anymore.': 'A rotina não existe mais.',
  'The routine hit its hourly limit. Try again later.': 'A rotina atingiu o limite por hora. Tente de novo mais tarde.',

  // Webhooks
  'Paste the webhook URL.': 'Cole a URL do webhook.',
  'That is not a URL.': 'Isso não é uma URL.',
  'The webhook must use https.': 'O webhook precisa usar https.',
  'Put credentials in the key, not in the URL.': 'Coloque as credenciais na chave, não na URL.',
  'The webhook must be on the public internet.': 'O webhook precisa estar na internet pública.',
  'Give the header a name, such as X-Api-Key.': 'Dê um nome ao cabeçalho, como X-Api-Key.',
  'That key does not look right.': 'Essa chave não parece certa.',
  'This Beings cannot store keys yet: its operator must set SECRETS_KEY.': 'Este Beings ainda não pode guardar chaves: o operador precisa definir SECRETS_KEY.',
  'Paste the key the agent gave you.': 'Cole a chave que o agente deu a você.',
  'This agent has no webhook.': 'Este agente não tem webhook.',
  'The key cannot be read: SECRETS_KEY is not set.': 'A chave não pode ser lida: SECRETS_KEY não está definida.',
  'The saved key cannot be read; paste it again.': 'A chave salva não pode ser lida; cole-a de novo.',
  'The address is not on the public internet.': 'O endereço não está na internet pública.',
  'The webhook did not answer in time.': 'O webhook não respondeu a tempo.',

  // Outside A2A agents
  'Paste the Agent Card URL.': 'Cole a URL do Agent Card.',
  'The agent must use https.': 'O agente precisa usar https.',
  'The agent must be on the public internet.': 'O agente precisa estar na internet pública.',
  'The card URL did not answer in time.': 'A URL do card não respondeu a tempo.',
  'The card is too large.': 'O card é grande demais.',
  'The card URL did not return JSON.': 'A URL do card não devolveu JSON.',
  'That is not an Agent Card: it is not a JSON object.': 'Isso não é um Agent Card: não é um objeto JSON.',
  'That is not an Agent Card: it has no name.': 'Isso não é um Agent Card: ele não tem nome.',
  'That is not an Agent Card: it names no endpoint.': 'Isso não é um Agent Card: ele não indica nenhum endpoint.',
  'The card offers no JSON-RPC interface. Beings speaks A2A over JSON-RPC.': 'O card não oferece uma interface JSON-RPC. O Beings fala A2A por JSON-RPC.',
  "The card's relations_endpoint is not a URL.": 'O relations_endpoint do card não é uma URL.',
  "The card's relations_endpoint must use https.": 'O relations_endpoint do card precisa usar https.',
  "The card's relations_endpoint must be on the public internet.": 'O relations_endpoint do card precisa estar na internet pública.',
  'This agent has no A2A endpoint.': 'Este agente não tem endpoint A2A.',
  'This agent is verified already.': 'Este agente já está verificado.',
  'Say whether delivery is on: enabled is true or false.': 'Diga se a entrega está ligada: enabled é true ou false.',
  'The agent did not answer in time.': 'O agente não respondeu a tempo.',
  "The agent's answer is too large.": 'A resposta do agente é grande demais.',
  'The agent did not answer with JSON-RPC.': 'O agente não respondeu com JSON-RPC.',
  'The agent answered GetTask with something that is not a task.': 'O agente respondeu ao GetTask com algo que não é uma tarefa.',
  'The agent took the task but answered with neither a task nor a message.': 'O agente aceitou a tarefa, mas não respondeu com uma tarefa nem com uma mensagem.',
};

/** Purposes as the web app names them, lowercase, for purposes inside a sentence. */
const PURPOSE_WORDS: Record<string, string> = {
  ask: 'perguntar',
  availability: 'disponibilidade',
  propose: 'propor',
  work: 'trabalho',
  notify: 'notificar',
  authorize: 'autorizar',
  review: 'revisar',
  schedule: 'agendar',
  send: 'enviar',
  change: 'alterar',
  transact: 'transacionar',
};

const RELATION_STATES: Record<string, string> = {
  proposed: 'proposta',
  active: 'ativa',
  suspended: 'suspensa',
  rejected: 'recusada',
  withdrawn: 'retirada',
  revoked: 'revogada',
  expired: 'expirada',
};

/** Data classes (spec 02, 2.3) as the web app names them, lowercase. Namespaced classes stay as they are. */
const DATA_WORDS: Record<string, string> = {
  text: 'texto simples',
  contact: 'dados de contato',
  'calendar.free_busy': 'horários livres e ocupados',
  'calendar.details': 'detalhes da agenda',
  documents: 'documentos',
  financial: 'dados financeiros',
  location: 'localização',
  health: 'saúde',
  'pii.sensitive': 'dados pessoais sensíveis',
  credentials: 'credenciais',
};

/** The fields of an organization's profile, with their article. */
const PROFILE_FIELDS: Record<string, string> = {
  description: 'A descrição',
  website: 'O site',
  location: 'A localização',
  'offering name': 'O nome da oferta',
  'offering description': 'A descrição da oferta',
};

const purpose = (p: string) => PURPOSE_WORDS[p] ?? p;
const field = (f: string) => PROFILE_FIELDS[f] ?? `O campo ${f}`;
const dataList = (list: string) => (list === 'nothing' ? 'nada' : list.split(', ').map((c) => DATA_WORDS[c] ?? c).join(', '));
const purposeList = (list: string) => (list === 'nothing yet' ? 'nada ainda' : list.split(', ').map(purpose).join(', '));
const state = (s: string) => RELATION_STATES[s] ?? s;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "a private key and a card number": each thing in Portuguese. */
const things = (list: string) => list.split(' and ').map((t) => portuguese(t) ?? t).join(' e ');
const rest = (text: string) => (text ? ` ${text}` : '');

const PURPOSE = `(${PURPOSES.join('|')})`;

const PATTERNS: [RegExp, (...parts: string[]) => string][] = [
  // Lists of names the API takes
  [/^Platform must be one of (.+)\.$/, (list) => `A plataforma deve ser uma destas: ${list}.`],
  [/^Visibility is one of (.+)\.$/, (list) => `A visibilidade é uma destas: ${list}.`],
  [/^Kind is one of (.+)\.$/, (list) => `O tipo é um destes: ${list}.`],
  [/^Action is one of (.+)\.$/, (list) => `A ação é uma destas: ${list}.`],
  [/^Role must be one of (.+)\.$/, (list) => `O papel deve ser um destes: ${list}.`],
  [/^Authentication is one of (.+)\.$/, (list) => `A autenticação é uma destas: ${list}.`],
  [/^Unknown action\. Use one of (.+)\.$/, (list) => `Ação desconhecida. Use uma destas: ${list}.`],
  [/^Beings supports (.+) for now\.$/, (list) => `Por enquanto, o Beings aceita ${list}.`],
  [/^Unknown data class "(.*)" in ([\w.]+)\. Use (.+), or x-namespace\.name\.$/s, (given, field, list) => `Classe de dados desconhecida "${given}" em ${field}. Use ${list} ou x-namespace.nome.`],
  [/^Unknown data class "(.*)"\.$/s, (given) => `Classe de dados desconhecida: "${given}".`],
  [/^([\w.]+) is a list of data classes\.$/, (field) => `${field} é uma lista de classes de dados.`],
  [/^([\w.]+) names at least one data class\.$/, (field) => `${field} precisa citar pelo menos uma classe de dados.`],
  [/^credentials never travel between parties, so ([\w.]+) cannot name it\.$/, (field) => `credentials nunca passam entre as partes, então ${field} não pode citá-la.`],
  [/^Unknown purpose "(.*)"\. Use one of (.+)\.$/s, (given, list) => `Finalidade desconhecida: "${given}". Use uma destas: ${list}.`],
  [/^Unknown purpose "(.*)" in ([\w.]+)\. Use \* or (.+)\.$/s, (given, field, list) => `Finalidade desconhecida "${given}" em ${field}. Use * ou ${list}.`],
  [/^Unknown purpose (.+)\.$/s, (given) => `Finalidade desconhecida: ${given}.`],
  [/^Say what the message is for: purpose is one of (.+)\.$/, (list) => `Diga para que serve a mensagem: purpose é uma destas: ${list}.`],
  [/^([\w.]+) names at least one purpose\.$/, (field) => `${field} precisa citar pelo menos uma finalidade.`],
  [/^(\w+) is not listed in ([\w.]+): it comes with (?:an? )?(\w+) relation\.$/, (p, field, kind) => `${p} não entra em ${field}: vem com uma relação ${kind}.`],

  // Sizes and counts
  [/^A relation lasts 1 to (\d+) days\.$/, (n) => `Uma relação dura de 1 a ${n} dias.`],
  [/^Review between 0 and (\d+) first messages, or null for Beings' default\.$/, (n) => `Revise de 0 a ${n} primeiras mensagens, ou null para o padrão do Beings.`],
  [/^Write a message of up to (\d+) characters\.$/, (n) => `Escreva uma mensagem de até ${n} caracteres.`],
  [/^The text takes up to (\d+) characters\.$/, (n) => `O texto aceita até ${n} caracteres.`],
  [/^The ([\w ]+) takes up to (\d+) characters\.$/, (f, n) => `${field(f)} aceita até ${n} caracteres.`],
  [/^The ([\w ]+) is text\.$/, (f) => `${field(f)} precisa ser texto.`],
  [/^Each topic takes up to (\d+) characters\.$/, (n) => `Cada tópico aceita até ${n} caracteres.`],
  [/^Give up to (\d+) topics\.$/, (n) => `Informe até ${n} tópicos.`],
  [/^Give up to (\d+) offerings\.$/, (n) => `Informe até ${n} ofertas.`],
  [/^You may start this routine 1 time a day, and that is used up\.$/, () => 'Você pode iniciar esta rotina 1 vez por dia, e o limite de hoje acabou.'],
  [/^You may start this routine (\d+) times a day, and that is used up\.$/, (n) => `Você pode iniciar esta rotina ${n} vezes por dia, e o limite de hoje acabou.`],

  // Relations
  [/^(\w+) needs one accountable party on each side, never a group\.$/, (kind) => `${kind} precisa de uma parte responsável de cada lado, nunca de um grupo.`],
  [
    /^(\w+) is between two agents\. A person already decides on their agents' requests in Needs you\.$/,
    (kind) => `${kind} é entre dois agentes. Uma pessoa já decide sobre os pedidos dos seus agentes em Precisa de você.`,
  ],
  [/^The relation is (\w+), not (proposed|active|suspended)\.$/, (is, not) => `A relação está ${state(is)}, não ${state(not)}.`],
  [/^The relation is (\w+)\.$/, (is) => `A relação está ${state(is)}.`],
  [/^In a (\w+), only the from side asks\.$/, (kind) => `Numa relação ${kind}, só o lado from pede.`],

  // Messages and why they wait or are refused
  [/^A decision \((\w+)\) closed that task\. Start a new one\.$/, (d) => `Uma decisão (${d}) encerrou essa tarefa. Comece uma nova.`],
  [/^This task already has a decision \((\w+)\)\. A new question is a new task\.$/, (d) => `Esta tarefa já tem uma decisão (${d}). Uma nova pergunta é uma nova tarefa.`],
  [
    /^No active relation allows you to write to (.+)\. Propose one first \(consults or talks_to\) and wait for its owner to accept\.$/,
    (to) => `Nenhuma relação ativa permite que você escreva para ${to}. Proponha uma primeiro (consults ou talks_to) e espere o dono aceitar.`,
  ],
  [/^Looks like (.+)\.$/, (list) => `Parece ${things(list)}.`],
  [
    /^This (message|answer) looks like it carries (.+)\. Credentials never travel between parties: take it out and (?:send|answer) again\.$/,
    (what, list) =>
      what === 'message'
        ? `Esta mensagem parece conter ${things(list)}. Credenciais nunca passam entre as partes: tire isso e envie de novo.`
        : `Esta resposta parece conter ${things(list)}. Credenciais nunca passam entre as partes: tire isso e responda de novo.`,
  ],
  [/^(\w+) is never allowed under this relation\.$/, (p) => `Esta relação nunca permite ${purpose(p)}.`],
  [/^The limit set for (\w+) was reached\.$/, (p) => `O limite definido para ${purpose(p)} foi atingido.`],
  [
    /^This relation does not allow (\w+)(, which the text asks for)?\. You may ask: (.+)\.$/,
    (p, asked, list) => `Esta relação não permite ${purpose(p)}${asked ? ', que o texto pede' : ''}. Você pode pedir: ${purposeList(list)}.`,
  ],
  [
    /^model: (suspicious|high) risk of injection(?: \((.*)\))?$/s,
    (level, reason) => `modelo: ${level === 'high' ? 'alto risco' : 'possível risco'} de injeção${reason ? ` (${portuguese(reason) ?? reason})` : ''}`,
  ],
  [/^model: the text asks to (\w+)$/, (p) => `modelo: o texto pede para ${purpose(p)}`],
  [/^model: the text (goes|may go) beyond its purpose$/, (how) => `modelo: o texto ${how === 'goes' ? 'vai' : 'pode ir'} além da finalidade`],
  [/^model: the text carries (.+)$/, (list) => `modelo: o texto contém ${dataList(list)}`],
  [
    /^This relation does not let (.+) leave your side\. It allows (.+)\.$/,
    (out, allowed) => `Esta relação não deixa ${dataList(out)} sair do seu lado. Ela permite ${dataList(allowed)}.`,
  ],
  [/^carries (.+), which this relation does not let leave its side$/, (c) => `contém ${dataList(c)}, que esta relação não deixa sair do lado dela`],
  [
    /^one of the first messages your agent sends under this relation \((\d+) of (\d+)\)$/,
    (n, of) => `uma das primeiras mensagens que seu agente envia sob esta relação (${n} de ${of})`,
  ],
  [/^asks for more than (\w+)$/, (p) => `pede mais do que ${purpose(p)}`],
  [/^gives more than its (\w+) question needs$/, (p) => `dá mais do que a pergunta de ${p === 'task' ? 'tarefa' : purpose(p)} precisa`],
  [new RegExp(`^${PURPOSE}: (.+)$`), (p, why) => `${capital(purpose(p))}: ${portuguese(why) ?? why}`],

  // Connecting agents, routines and webhooks
  [/^Its client metadata could not be read: (.*)\.$/s, (why) => `Não foi possível ler os metadados de cliente dele: ${why}.`],
  [/^The routine refused the call(: it is paused)?\.(?: (.*))?$/s, (paused, said) => `A rotina recusou a chamada${paused ? ': ela está pausada' : ''}.${rest(said)}`],
  [/^The routine API answered (\d+)\.(?: (.*))?$/s, (status, said) => `A API de rotinas respondeu ${status}.${rest(said)}`],
  [/^Beings sets (.+) itself; pick another header\.$/, (header) => `O próprio Beings define ${header}; escolha outro cabeçalho.`],
  [/^The webhook answered (\d+)\.$/, (status) => `O webhook respondeu ${status}.`],
  [/^Could not reach the webhook \((.+)\)\.$/, (why) => `Não foi possível acessar o webhook (${why}).`],
  [/^The card URL answered (\d+)\.$/, (status) => `A URL do card respondeu ${status}.`],
  [/^Could not reach the card URL \((.+)\)\.$/, (why) => `Não foi possível acessar a URL do card (${why}).`],
  [/^The agent answered (\d+)\.$/, (status) => `O agente respondeu ${status}.`],
  [/^Could not reach the agent \((.+)\)\.$/, (why) => `Não foi possível acessar o agente (${why}).`],
  [/^The agent refused the call \((-?\d+)\)\.(?: (.*))?$/s, (code, said) => `O agente recusou a chamada (${code}).${rest(said)}`],
  [/^No answer within (\d+) hours\.$/, (hours) => `Nenhuma resposta em ${hours} horas.`],
  [
    /^The card does not carry the code yet\. Put "(.+):" followed by the code in hub_claims, publish the card, and check again\.$/,
    (host) => `O card ainda não traz o código. Coloque "${host}:" seguido do código em hub_claims, publique o card e confira de novo.`,
  ],
];

/** The Portuguese of an English sentence, or undefined when there is none. */
export function portuguese(text: string): string | undefined {
  if (Object.hasOwn(SENTENCES, text)) return SENTENCES[text];
  for (const [pattern, render] of PATTERNS) {
    const m = pattern.exec(text);
    if (m) return render(...m.slice(1).map((part) => part ?? ''));
  }
  return undefined;
}
