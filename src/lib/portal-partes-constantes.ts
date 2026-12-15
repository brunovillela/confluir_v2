import { ASSUNTOS_ATENDIMENTO } from "@/lib/atendimento-constantes"

/**
 * Área do associado (Filiados › Área do associado): o catálogo das partes do
 * portal que a gestão habilita, suspende, desabilita e configura. Sem imports
 * de servidor: alimenta o formulário do painel, a casca do portal e as
 * mensagens. A leitura do que cada entidade escolheu mora em
 * src/lib/db/portal-partes.ts (tabela portal_partes).
 *
 * Estados:
 *  - habilitada: como sempre foi;
 *  - suspensa: continua no menu, a página mostra o aviso e tudo o que GRAVA
 *    fica bloqueado no servidor; o que já existe continua para consulta;
 *  - desabilitada: sai do menu, do Início, da Ajuda e dos avisos; a rota
 *    mostra "indisponível" e as ações ficam bloqueadas.
 *
 * Toda opção tem um padrão que reproduz o comportamento de antes, com duas
 * exceções que nascem ligadas: o Primeiro acesso (exigir) e Meu cadastro ›
 * Cadastrar conta bancária. Fora elas, sem linha na tabela (ou sem o SQL),
 * nada muda para o associado.
 */

export const ESTADOS_PARTE = ["habilitada", "suspensa", "desabilitada"] as const
export type EstadoParte = (typeof ESTADOS_PARTE)[number]

export const ROTULO_ESTADO_PARTE: Record<EstadoParte, string> = {
  habilitada: "Habilitada",
  suspensa: "Suspensa",
  desabilitada: "Desabilitada",
}

export const GRUPOS_PARTES = ["Geral", "Eu", "Serviços", "Participar", "Falar com o sindicato", "Mais"] as const
export type GrupoParte = (typeof GRUPOS_PARTES)[number]

type OpcaoBase = { readonly chave: string; readonly rotulo: string; readonly ajuda?: string }
export type OpcaoParte =
  | (OpcaoBase & { readonly tipo: "booleano"; readonly padrao: boolean })
  | (OpcaoBase & {
      readonly tipo: "texto"
      readonly padrao: string
      readonly max: number
      /** Mais de uma linha (Textarea). */
      readonly linhas?: number
      readonly placeholder?: string
    })
  | (OpcaoBase & {
      readonly tipo: "numero"
      readonly padrao: number
      readonly min: number
      readonly max: number
      readonly unidade?: string
    })
  | (OpcaoBase & {
      readonly tipo: "lista"
      readonly padrao: readonly string[]
      readonly itens: readonly { readonly valor: string; readonly rotulo: string }[]
      readonly min?: number
      readonly max?: number
    })

export type DefinicaoParte = {
  readonly chave: string
  readonly titulo: string
  readonly grupo: GrupoParte
  /** O que a parte é para o associado (uma frase, no painel). */
  readonly descricao: string
  /**
   * Rotas do portal que pertencem à parte (prefixos). A primeira é a do menu.
   * Também decide a que parte um link de aviso pertence (prefixo mais longo).
   */
  readonly rotas: readonly string[]
  readonly podeSuspender: boolean
  readonly podeDesabilitar: boolean
  /** O que a suspensão bloqueia (texto do painel, junto da escolha). */
  readonly efeitoSuspensa?: string
  /** O que a desabilitação tira (texto do painel). */
  readonly efeitoDesabilitada?: string
  /** Por que não dá para desligar, ou o cuidado que a escolha pede. */
  readonly observacao?: string
  /** Onde o resto do que a parte mostra já é configurado no painel. */
  readonly configuradoEm: readonly { readonly rotulo: string; readonly href: string }[]
  readonly opcoes: readonly OpcaoParte[]
}

/** Atalhos que podem ir para a barra inferior do celular. */
const ATALHOS_BARRA = [
  { valor: "/portal/inicio", rotulo: "Início" },
  { valor: "/portal/cadastro", rotulo: "Meu cadastro" },
  { valor: "/portal/carteirinha", rotulo: "Carteirinha" },
  { valor: "/portal/contribuicao", rotulo: "Contribuição" },
  { valor: "/portal/hospedagem", rotulo: "Hospedagem" },
  { valor: "/portal/convenios", rotulo: "Convênios" },
  { valor: "/portal/saude", rotulo: "Saúde" },
  { valor: "/portal/votacao", rotulo: "Votação" },
  { valor: "/portal/eventos", rotulo: "Eventos" },
  { valor: "/portal/noticias", rotulo: "Notícias" },
  { valor: "/portal/atendimento", rotulo: "Atendimento" },
  { valor: "/portal/sindicato", rotulo: "O sindicato" },
  { valor: "/portal/avisos", rotulo: "Avisos" },
] as const

export const PARTES_PORTAL = [
  // ── Geral ────────────────────────────────────────────────────────────────
  {
    chave: "portal",
    titulo: "Portal inteiro",
    grupo: "Geral",
    descricao: "Interruptor geral do portal do associado, a tela de entrada e a barra de atalhos do celular.",
    rotas: [],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa:
      "O portal fica em modo de consulta: o associado entra e vê tudo, mas nada é gravado pelo portal (pedidos, inscrições, votos pelo portal, confirmação de vaga da lista de espera, solicitações, cadastro). Continuam: sair, desligar avisos, a contribuição assistencial, a desistência da filiação coletiva, o cancelamento de reservas e inscrições, o QR do Pix e o link pessoal de voto do e-mail.",
    efeitoDesabilitada:
      "O portal sai do ar: a tela de entrada mostra a mensagem e não deixa entrar. A contribuição assistencial (oposição) continua aberta, por ter prazo legal, e o link pessoal de voto do e-mail continua. Quem paga por Pix fica sem o QR, vagas oferecidas da lista de espera não se confirmam, e os avisos do portal por e-mail e celular param, menos os da contribuição assistencial e os e-mails da desfiliação: o de empresa informada (com a opção de Minha filiação ligada) e o de desfiliação concluída (quem está saindo não vê o sino). O lembrete da véspera dos eventos continua por e-mail aos confirmados (menos os filiados que desligaram os e-mails de Eventos nas preferências); para desligá-lo, use o próprio evento.",
    configuradoEm: [{ rotulo: "Nome e logomarca da entidade", href: "/painel/institucional/organizacao" }],
    opcoes: [
      {
        chave: "aviso_entrada",
        tipo: "texto",
        rotulo: "Aviso na tela de entrada",
        ajuda: "Aparece em destaque para quem vai entrar. Em branco, nenhum aviso.",
        padrao: "",
        max: 400,
        linhas: 2,
      },
      {
        chave: "orientacao_entrada",
        tipo: "texto",
        rotulo: "Orientação para quem não consegue entrar",
        ajuda: "Rodapé da tela de entrada. Diga como falar com a secretaria (telefone, WhatsApp, horário).",
        padrao: "Sem e-mail no cadastro, ou sem acesso a ele? Procure o sindicato para atualizar seus dados.",
        max: 300,
        linhas: 2,
      },
      {
        chave: "atalhos",
        tipo: "lista",
        rotulo: "Atalhos da barra inferior (celular)",
        // A barra tira o que saiu do menu (atalhosDaBarra, em
        // components/portal/navegacao-portal.ts): suspensa continua nela, sem
        // marca no atalho — o aviso fica na página.
        ajuda:
          "Até 4. Atalho de parte suspensa continua na barra, e o aviso aparece ao abrir a página. A barra mostra só os das seções que estão no menu: partes desabilitadas, a Hospedagem sem hotel que aceite pedido (com Manter no menu desligado) e os Convênios sem convênio vigente ficam de fora. As seções do menu que não viraram atalho ficam em \"Mais\".",
        padrao: ["/portal/inicio", "/portal/contribuicao", "/portal/carteirinha", "/portal/atendimento"],
        itens: ATALHOS_BARRA,
        min: 1,
        max: 4,
      },
    ],
  },
  {
    chave: "inicio",
    titulo: "Início",
    grupo: "Geral",
    descricao: "A primeira página: situação, pendências, novidades, compromissos e os atalhos das partes.",
    rotas: ["/portal/inicio"],
    podeSuspender: false,
    podeDesabilitar: false,
    observacao: "É a porta do portal: não se desliga. Cada bloco segue o estado da parte de onde vem.",
    configuradoEm: [
      { rotulo: "Notícias", href: "/painel/comunicacao/noticias" },
      { rotulo: "Agenda (caixa \"No portal do filiado\")", href: "/painel/ferramentas/agenda" },
    ],
    opcoes: [
      {
        chave: "recado",
        tipo: "texto",
        rotulo: "Recado no topo do Início",
        ajuda: "Para todos os associados (ex.: horário de fim de ano, mudança de endereço). Em branco, nenhum recado.",
        padrao: "",
        max: 500,
        linhas: 3,
      },
    ],
  },

  {
    // Pedido do Bruno (18/10/2026): depois de filiado, o associado só usa o
    // portal depois de aceitar o termo LGPD e completar o cadastro.
    chave: "primeiro_acesso",
    titulo: "Primeiro acesso",
    grupo: "Geral",
    descricao:
      "Antes de usar o portal, o associado aceita o termo de privacidade em vigor e completa os dados obrigatórios.",
    rotas: ["/portal/primeiro-acesso"],
    podeSuspender: false,
    podeDesabilitar: false,
    observacao:
      "Liga e desliga pelas opções. Vale também para quem já usa o portal (no próximo acesso) e de novo quando um termo novo entra em vigor. A contribuição assistencial, a desistência da filiação coletiva, o pedido de desfiliação, a Votação, as preferências de avisos, a Ajuda e O sindicato continuam abertos sem ele; Hospedagem e Eventos abrem só para cancelar o que já foi pedido. Em Meu cadastro, pedir a conta bancária e informar mudança de emprego esperam por ele.",
    configuradoEm: [{ rotulo: "Termo de privacidade (LGPD)", href: "/painel/filiados/termos" }],
    opcoes: [
      {
        chave: "exigir",
        tipo: "booleano",
        rotulo: "Exigir o primeiro acesso antes de usar o portal",
        padrao: true,
      },
      {
        chave: "exigir_termo",
        tipo: "booleano",
        rotulo: "Aceite do termo de privacidade em vigor",
        ajuda: "Sem termo publicado em Termos legais, este passo não é pedido.",
        padrao: true,
      },
      {
        chave: "campos_obrigatorios",
        tipo: "lista",
        rotulo: "Dados obrigatórios",
        ajuda: "Só se exige o que o associado pode alterar em Meu cadastro.",
        padrao: ["email", "telefone", "endereco"],
        itens: [
          { valor: "email", rotulo: "Um e-mail (pessoal ou corporativo)" },
          { valor: "telefone", rotulo: "Um telefone" },
          { valor: "endereco", rotulo: "Endereço completo (CEP, rua, número, bairro, cidade e UF)" },
          { valor: "contato_emergencia", rotulo: "Um contato de emergência" },
        ],
      },
    ],
  },

  // ── Eu ───────────────────────────────────────────────────────────────────
  {
    chave: "cadastro",
    titulo: "Meu cadastro",
    grupo: "Eu",
    descricao:
      "O associado confere e atualiza contato, endereço e contatos de emergência, pede a inclusão ou a troca da conta bancária (com a opção ligada) e avisa a mudança de emprego.",
    rotas: ["/portal/cadastro"],
    podeSuspender: true,
    podeDesabilitar: false,
    // Um efeito por cartão, como a página faz (cadastro/page.tsx): as contas
    // ficam à vista sem os botões, e o cartão da mudança de emprego perde o
    // formulário (o pedido já enviado continua à vista; sem pedido, some).
    efeitoSuspensa:
      "O associado vê os dados, mas não salva alterações nem contatos de emergência. As contas bancárias ficam só para consulta (não pede, troca, exclui nem cancela pedido). Ele também não informa mudança de emprego; a mudança já informada continua à vista.",
    observacao: "Não se desabilita: é o canal de correção dos dados do titular (LGPD, art. 18, III).",
    configuradoEm: [{ rotulo: "Cadastro de cada filiado", href: "/painel/filiados/lista" }],
    opcoes: [
      {
        chave: "campos_editaveis",
        tipo: "lista",
        rotulo: "O que o associado pode alterar",
        ajuda: "O que ficar de fora aparece só para consulta; a mudança é pedida à secretaria.",
        padrao: ["email_pessoal", "email_corporativo", "telefones", "endereco"],
        itens: [
          { valor: "email_pessoal", rotulo: "E-mail pessoal" },
          { valor: "email_corporativo", rotulo: "E-mail corporativo" },
          { valor: "telefones", rotulo: "Telefones" },
          { valor: "endereco", rotulo: "Endereço" },
        ],
      },
      {
        chave: "contatos_emergencia",
        tipo: "booleano",
        rotulo: "Mostrar contatos de emergência",
        ajuda: "O associado cadastra e edita quem avisar numa emergência.",
        padrao: true,
      },
      {
        // Nasce LIGADA: a função foi anunciada como ativa (revisão da
        // Filiação, item 34) — é a segunda exceção do cabeçalho, ao lado do
        // Primeiro acesso, e o painel e o manual dizem isso. Mudar o padrão
        // não é neutro: normalizarOpcoes completa a chave que falta com ele,
        // então trocar para false desliga o cartão em toda entidade que nunca
        // salvou Meu cadastro depois desta opção (e só nelas).
        chave: "dados_bancarios",
        tipo: "booleano",
        rotulo: "Cadastrar conta bancária",
        ajuda: "O associado informa a conta em que recebe reembolsos e outros pagamentos. O Financeiro confirma antes de valer.",
        padrao: true,
      },
    ],
  },
  {
    chave: "carteirinha",
    titulo: "Carteirinha",
    grupo: "Eu",
    descricao: "Carteira digital com QR de verificação e a declaração de filiação em PDF.",
    rotas: ["/portal/carteirinha"],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa: "O cartão continua na tela, com o aviso; a declaração em PDF fica bloqueada.",
    efeitoDesabilitada:
      "Sai do menu, da barra e do Início. A verificação pública dos QR já apresentados continua respondendo.",
    configuradoEm: [{ rotulo: "Nome, CNPJ e logomarca da declaração", href: "/painel/institucional/organizacao" }],
    opcoes: [
      { chave: "titulo", tipo: "texto", rotulo: "Título do cartão", padrao: "Carteira de filiado(a)", max: 60 },
      {
        chave: "mostrar_fontes",
        tipo: "booleano",
        rotulo: "Mostrar o vínculo (fonte pagadora)",
        ajuda: "No cartão e na declaração.",
        padrao: true,
      },
      { chave: "declaracao_pdf", tipo: "booleano", rotulo: "Oferecer a declaração de filiação em PDF", padrao: true },
    ],
  },
  {
    chave: "contribuicao",
    titulo: "Contribuição",
    grupo: "Eu",
    descricao: "Situação da mensalidade, histórico, cobranças Pix e extrato anual.",
    rotas: ["/portal/contribuicao"],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa: "A página mostra o aviso e o extrato em PDF fica bloqueado. O QR das cobranças Pix continua, para pagar.",
    efeitoDesabilitada:
      "Sai do menu, da barra e do Início (Minha situação). As cobranças Pix continuam sendo geradas, mas o associado deixa de ver o QR no portal.",
    observacao: "Quem paga por Pix só vê o QR aqui: com cobrança Pix em uso, prefira suspender.",
    configuradoEm: [
      { rotulo: "Cobranças Pix (valor, vencimento, mensagem)", href: "/painel/filiados/cobrancas" },
      { rotulo: "Regra de inadimplência", href: "/painel/filiados/direitos" },
    ],
    opcoes: [
      { chave: "extrato_pdf", tipo: "booleano", rotulo: "Oferecer o extrato anual em PDF", padrao: true },
      {
        chave: "texto_atraso",
        tipo: "texto",
        rotulo: "O que acontece com quem está em atraso",
        ajuda: "Aparece em Contribuição e no Início quando a situação é \"Em atraso\".",
        padrao:
          "Nada é suspenso automaticamente: a secretaria analisa cada caso e pode limitar serviços enquanto o atraso constar.",
        max: 400,
        linhas: 3,
      },
      {
        chave: "prazo_pix_dias_uteis",
        tipo: "numero",
        rotulo: "Prazo para reconhecer o pagamento Pix",
        padrao: 2,
        min: 1,
        max: 10,
        unidade: "dias úteis",
      },
      {
        chave: "lembrete_pix_dias",
        tipo: "numero",
        rotulo: "Lembrete do Pix antes do vencimento",
        ajuda: "0 desliga o lembrete.",
        padrao: 3,
        min: 0,
        max: 15,
        unidade: "dias",
      },
    ],
  },
  {
    chave: "desfiliacao",
    titulo: "Minha filiação",
    grupo: "Eu",
    descricao: "Situação da filiação, desistência da filiação coletiva e como pedir a desfiliação.",
    rotas: ["/portal/desfiliacao"],
    podeSuspender: false,
    podeDesabilitar: false,
    observacao:
      "Não se desliga: a desfiliação é direito do associado e a desistência da coletiva tem prazo. O prazo se ajusta no processo da coletiva.",
    configuradoEm: [{ rotulo: "Filiação coletiva (prazo de desistência)", href: "/painel/representacao/filiacao-coletiva" }],
    opcoes: [
      {
        chave: "texto_orientacao",
        tipo: "texto",
        rotulo: "Como pedir a desfiliação",
        padrao:
          "A desfiliação é pedida à entidade pelo Atendimento: o pedido fica registrado, a entidade comunica a sua empresa para encerrar o desconto e você acompanha a resposta por aqui.",
        max: 600,
        linhas: 3,
      },
      {
        chave: "solicitacao_online",
        tipo: "booleano",
        rotulo: "Formulário para pedir a desfiliação pelo portal",
        ajuda: "O pedido chega à equipe como solicitação no Atendimento. Desligado, fica só o texto acima.",
        padrao: true,
      },
      {
        // Decisão de 15/12/2026 (análise da Área do associado, item 37): o
        // aviso "Sua empresa foi informada da desfiliação" sai por e-mail, também
        // com o portal fora do ar, e a equipe confirma numa caixa antes de
        // avançar. Ligada repete o de antes com o portal no ar (sino + e-mail
        // pela preferência): não é exceção do cabeçalho. Lida em
        // lib/db/filiacao-condicao-avisos.ts (o envio e a caixa do painel).
        chave: "email_empresa_informada",
        tipo: "booleano",
        rotulo: "E-mail quando a empresa for informada da desfiliação",
        ajuda:
          "Ligada: ao avançar para Desfiliação aguarda fonte com Avisar o filiado marcado, a equipe confirma numa caixa de advertência, e o trabalhador recebe o e-mail (se tiver e-mail no cadastro e não tiver desligado os avisos de Filiação e oposição), mesmo com o portal fora do ar. Desligada: não sai e-mail nem aparece a caixa. O aviso fica registrado no sino e vai ao celular de quem ligou as notificações — mas quem está em desfiliação não vê o sino: vê a etapa no Acompanhamento quando entrar no portal.",
        padrao: true,
      },
    ],
  },

  // ── Serviços ─────────────────────────────────────────────────────────────
  {
    chave: "hospedagem",
    titulo: "Hospedagem",
    grupo: "Serviços",
    descricao: "Cupons e reservas nos hotéis de convênio, lista de espera e avaliação da estadia.",
    rotas: ["/portal/hospedagem"],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa:
      "Novos pedidos, a lista de espera e a confirmação das vagas oferecidas ficam bloqueados — a vaga já oferecida não se confirma (nem pelo link do e-mail) e vence no prazo. Cancelar o que já foi pedido continua (senão vira falta).",
    efeitoDesabilitada:
      "Sai do menu, e a fila de espera para de ofertar vagas; as já oferecidas não se confirmam e vencem no prazo. Reservas já confirmadas continuam valendo no hotel. No Início ficam só as reservas garantidas dos próximos 30 dias e os pedidos em aberto, com o link para cancelar o que ainda se cancela.",
    configuradoEm: [
      { rotulo: "Condições de uso, cotas e não comparecimento", href: "/painel/filiados/direitos" },
      { rotulo: "Hotéis", href: "/painel/hospedagem/hoteis" },
    ],
    opcoes: [
      {
        chave: "mostrar_pago",
        tipo: "booleano",
        rotulo: "Mostrar quanto o sindicato pagou",
        ajuda: "Coluna \"Pago pelo sindicato\" e o total dos últimos 12 meses.",
        padrao: true,
      },
      {
        chave: "manter_no_menu",
        tipo: "booleano",
        rotulo: "Manter no menu mesmo sem hotel com convênio vigente",
        ajuda: "Desligado (padrão), a Hospedagem some sozinha quando nenhum hotel aceita pedido.",
        padrao: false,
      },
    ],
  },
  {
    chave: "convenios",
    titulo: "Convênios",
    grupo: "Serviços",
    descricao: "Descontos e serviços negociados para o associado, com unidades e regulamentos.",
    rotas: ["/portal/convenios"],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa: "A lista continua visível, com o aviso (ex.: convênios em renegociação).",
    efeitoDesabilitada: "Sai do menu e do Início, e convênio novo deixa de avisar os associados.",
    // A mesma regra da casca (secoesSemOferta, em src/lib/db/sindicato-portal.ts).
    observacao:
      "Sem convênio vigente, sai do menu, do Início e da barra do celular sozinha; a página continua abrindo pelos links.",
    configuradoEm: [
      { rotulo: "Convênios", href: "/painel/filiados/convenios" },
      { rotulo: "Categorias", href: "/painel/filiados/convenios/categorias" },
    ],
    opcoes: [
      {
        chave: "texto_topo",
        tipo: "texto",
        rotulo: "Orientação no topo da página",
        padrao: "Descontos e serviços negociados pelo sindicato para você. Apresente sua carteira de associado no atendimento.",
        max: 300,
        linhas: 2,
      },
      {
        chave: "avisar_novo",
        tipo: "booleano",
        rotulo: "Avisar os associados quando um convênio passa a valer",
        padrao: true,
      },
    ],
  },
  {
    chave: "saude",
    titulo: "Saúde",
    grupo: "Serviços",
    descricao: "Agendamentos, histórico de atendimentos e CATs do associado.",
    rotas: ["/portal/saude"],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa: "A página mostra o aviso e os pedidos ao serviço de saúde pelo Atendimento ficam bloqueados.",
    efeitoDesabilitada: "Sai do menu e do Início, e o assunto Saúde some do Atendimento.",
    configuradoEm: [
      { rotulo: "Agenda e atendimentos de saúde", href: "/painel/saude" },
      { rotulo: "Profissionais", href: "/painel/saude/profissionais" },
    ],
    opcoes: [
      { chave: "mostrar_agendamentos", tipo: "booleano", rotulo: "Mostrar os próximos agendamentos", padrao: true },
      { chave: "mostrar_cats", tipo: "booleano", rotulo: "Mostrar as CATs (acidentes de trabalho)", padrao: true },
    ],
  },

  // ── Participar ───────────────────────────────────────────────────────────
  {
    chave: "votacao",
    titulo: "Votação",
    grupo: "Participar",
    descricao: "Assembleias com voto online no portal, histórico e resultado.",
    rotas: ["/portal/votacao"],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa: "O voto e o cadastro do e-mail de votação pelo portal ficam bloqueados; o histórico continua.",
    efeitoDesabilitada: "Sai do menu, do Início e dos avisos do portal.",
    observacao:
      "Vale só para o portal: o link pessoal de voto (/votar), a urna e o comprovante de cada assembleia continuam. Para pausar uma votação, use a própria assembleia.",
    configuradoEm: [{ rotulo: "Votações (assembleias, janelas e aptos)", href: "/painel/representacao/votacoes" }],
    opcoes: [
      { chave: "mostrar_resultado", tipo: "booleano", rotulo: "Mostrar o resultado apurado no histórico", padrao: true },
      {
        chave: "email_votacao",
        tipo: "booleano",
        rotulo: "Permitir cadastrar um e-mail de votação",
        ajuda: "Seção recolhida em Votação, para quem vota com outro e-mail.",
        padrao: true,
      },
      { chave: "lembrete_ultimo_dia", tipo: "booleano", rotulo: "Lembrete no último dia para votar", padrao: true },
    ],
  },
  {
    chave: "eventos",
    titulo: "Eventos",
    grupo: "Participar",
    descricao: "Inscrição em eventos, minhas inscrições, presença e calendário.",
    rotas: ["/portal/eventos"],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa:
      "Novas inscrições e confirmações de presença pelo portal ficam bloqueadas; as inscrições feitas continuam visíveis.",
    // O lembrete da véspera por e-mail (lembretesVesperaInscritos) roda mesmo
    // sem a parte: leva os filiados quando o lembrete do portal não roda.
    efeitoDesabilitada:
      "Sai do menu e dos avisos do portal; no Início ficam só as inscrições dos próximos 30 dias que ainda se cancelam, com o link até lá. A página pública de cada evento continua. O lembrete da véspera continua por e-mail aos confirmados (menos os filiados que desligaram os e-mails de Eventos nas preferências); para desligá-lo, use o próprio evento.",
    // Decisão registrada no layout de Eventos do portal: as páginas públicas
    // servem também a quem não é filiado, então a parte não as trava.
    observacao:
      "Vale só para o portal: a página pública de cada evento (onde se faz a inscrição) e a página da inscrição aberta pelo e-mail (foto e \"vou\" ou \"não vou\") continuam, porque servem também a quem não é filiado. Para pausar as inscrições ou a pergunta de presença, use o próprio evento em Eventos.",
    configuradoEm: [
      { rotulo: "Eventos", href: "/painel/eventos" },
      { rotulo: "Foto e retenção (LGPD)", href: "/painel/eventos/configuracao" },
    ],
    opcoes: [
      {
        chave: "permitir_cancelar",
        tipo: "booleano",
        rotulo: "Permitir cancelar a inscrição pelo portal",
        padrao: true,
      },
      {
        // Desligada, só o sino (e o e-mail e o celular dele) param: os filiados
        // confirmados recebem o e-mail da véspera dos inscritos sem sino —
        // menos quem desligou o e-mail de "Eventos" (decisão de 15/12/2026).
        chave: "lembrete_vespera",
        tipo: "booleano",
        rotulo: "Lembrete da véspera também no portal (sino)",
        ajuda:
          "Ligado, o filiado recebe no sino e, conforme as preferências dele, por e-mail e no celular. Desligado, os filiados confirmados recebem o lembrete só por e-mail, como os convidados — menos quem desligou os e-mails de Eventos nas preferências do portal, que fica sem lembrete. Para não lembrar ninguém, desmarque \"Lembrar os confirmados na véspera\" no próprio evento (Eventos → Editar).",
        padrao: true,
      },
    ],
  },
  {
    chave: "agenda",
    titulo: "Agenda de atividades",
    grupo: "Participar",
    descricao: "Compromissos da entidade marcados para o portal.",
    rotas: ["/portal/agenda", "/portal/eventos/agenda"],
    podeSuspender: false,
    podeDesabilitar: true,
    efeitoDesabilitada: "A agenda sai do Início e da página de Eventos.",
    configuradoEm: [{ rotulo: "Agenda (caixa \"No portal do filiado\")", href: "/painel/ferramentas/agenda" }],
    opcoes: [{ chave: "mostrar_no_inicio", tipo: "booleano", rotulo: "Mostrar a agenda no Início", padrao: true }],
  },
  {
    chave: "noticias",
    titulo: "Notícias",
    grupo: "Participar",
    descricao: "Notícias publicadas pela entidade.",
    rotas: ["/portal/noticias"],
    podeSuspender: false,
    podeDesabilitar: true,
    efeitoDesabilitada: "Sai do menu e do Início, e notícia publicada deixa de avisar no sino.",
    configuradoEm: [{ rotulo: "Notícias", href: "/painel/comunicacao/noticias" }],
    opcoes: [
      { chave: "avisar_no_sino", tipo: "booleano", rotulo: "Avisar no sino quando sai notícia", padrao: true },
      { chave: "permitir_compartilhar", tipo: "booleano", rotulo: "Botão de compartilhar a notícia", padrao: true },
    ],
  },

  // ── Falar com o sindicato ────────────────────────────────────────────────
  {
    chave: "atendimento",
    titulo: "Atendimento",
    grupo: "Falar com o sindicato",
    descricao: "Solicitações do associado à entidade, com anexos e conversa.",
    rotas: ["/portal/atendimento"],
    podeSuspender: true,
    podeDesabilitar: true,
    efeitoSuspensa: "Novas solicitações, respostas e reaberturas ficam bloqueadas; a conversa continua para leitura.",
    efeitoDesabilitada:
      "Sai do menu, da barra e do Início; os botões \"Avisar o sindicato\" das outras páginas somem. As solicitações em aberto deixam de aparecer no portal (quem ainda está com a filiação ou a desfiliação em andamento continua vendo a conversa na página de acompanhamento) e as respostas da equipe não chegam ao associado (nem por e-mail) — para uma pausa, prefira suspender.",
    observacao: "Atendimento e O sindicato não ficam desabilitados ao mesmo tempo: o associado precisa de um canal.",
    configuradoEm: [{ rotulo: "Atendimentos (respostas e prazos)", href: "/painel/filiados/atendimentos?aba=portal" }],
    opcoes: [
      {
        chave: "assuntos",
        tipo: "lista",
        rotulo: "Assuntos que o associado pode escolher",
        padrao: ASSUNTOS_ATENDIMENTO.map((a) => a.chave),
        itens: ASSUNTOS_ATENDIMENTO.map((a) => ({ valor: a.chave, rotulo: a.rotulo })),
        min: 1,
      },
      { chave: "permitir_anexo", tipo: "booleano", rotulo: "Permitir anexos", padrao: true },
      {
        chave: "prazo_reabrir_dias",
        tipo: "numero",
        rotulo: "Prazo para o associado reabrir uma solicitação concluída",
        ajuda: "0: não reabre pelo portal.",
        padrao: 15,
        min: 0,
        max: 90,
        unidade: "dias",
      },
    ],
  },
  {
    chave: "sindicato",
    titulo: "O sindicato",
    grupo: "Falar com o sindicato",
    descricao: "Canais oficiais, sedes e diretoria vigente.",
    rotas: ["/portal/sindicato"],
    podeSuspender: false,
    podeDesabilitar: true,
    efeitoDesabilitada: "Sai do menu e do Início.",
    configuradoEm: [
      { rotulo: "E-mail, site e sedes", href: "/painel/institucional/organizacao" },
      { rotulo: "Diretoria", href: "/painel/institucional/diretoria" },
    ],
    opcoes: [
      { chave: "mostrar_diretoria", tipo: "booleano", rotulo: "Mostrar a diretoria vigente", padrao: true },
      {
        chave: "destacar_base",
        tipo: "booleano",
        rotulo: "Destacar os diretores da base do associado",
        padrao: true,
      },
      {
        chave: "texto_canais",
        tipo: "texto",
        rotulo: "Horário e outros canais",
        ajuda: "Ex.: horário de atendimento, WhatsApp. Em branco, nada a mais.",
        padrao: "",
        max: 500,
        linhas: 3,
      },
    ],
  },
  {
    chave: "avisos",
    titulo: "Avisos",
    grupo: "Falar com o sindicato",
    descricao: "Sino, lista de avisos e as preferências de e-mail e celular do associado.",
    rotas: ["/portal/avisos"],
    podeSuspender: false,
    podeDesabilitar: false,
    observacao:
      "Não se desliga: as preferências de e-mail e celular precisam continuar ao alcance. Os avisos seguem as partes: parte desabilitada não manda aviso, menos os que tratam do que já está no nome do associado, como a falta numa reserva ou a reserva e o cupom que a equipe ou o hotel fez ou cancelou — esses continuam no sino.",
    configuradoEm: [{ rotulo: "Comunicados (mala direta)", href: "/painel/comunicacao/mensagens" }],
    opcoes: [],
  },

  // ── Mais ─────────────────────────────────────────────────────────────────
  {
    chave: "oposicao",
    titulo: "Contribuição assistencial",
    grupo: "Mais",
    descricao: "Oposição à contribuição assistencial, comprovante e carta.",
    rotas: ["/portal/oposicao"],
    podeSuspender: false,
    podeDesabilitar: false,
    observacao:
      "Não se desliga: é direito do trabalhador, com prazo. Para pausar, use a situação e os prazos da própria campanha.",
    configuradoEm: [{ rotulo: "Campanhas de oposição", href: "/painel/representacao/oposicao" }],
    opcoes: [
      {
        chave: "mostrar_sempre",
        tipo: "booleano",
        rotulo: "Mostrar no menu para todos",
        ajuda: "Desligado (padrão), só aparece para quem tem campanha aberta ou histórico de oposição.",
        padrao: false,
      },
      {
        // Análise de 10/12/2026, item 1 (decisão de 15/12/2026): como a
        // entidade trata o e-mail do filiado sem e-mail no cadastro. Ligada
        // é o comportamento de antes. Lida em lib/db/oposicao-acesso-cpf.ts
        // (emailSemCadastroAguarda), sem recair no padrão quando a leitura
        // falha: na dúvida, a entrada pede para tentar de novo.
        chave: "email_sem_cadastro_direto",
        tipo: "booleano",
        rotulo: "E-mail do filiado sem e-mail entra direto no cadastro",
        ajuda:
          "Vale para o filiado ativo sem e-mail no cadastro que entra na Oposição informando nome, data de nascimento e um e-mail (como a identidade é conferida está em Oposição › Decisões jurídicas). Ligada: assim que nome e nascimento conferem, o e-mail vai para a ficha, antes de o código ser conferido; com ele a pessoa entra na Área do associado e nas votações, e os próximos códigos vão para esse e-mail. Desligada: a ficha não muda; depois do código, o e-mail vale só para a Oposição e aparece em Pedidos do portal até a equipe confirmar (ou arquivar). Até lá, esse e-mail não abre a Área do associado nem as votações, e a Oposição não mostra nem altera o cadastro (nem a fonte pagadora e a matrícula) nem oferece “Não quero me opor”. Mudar a opção não mexe nos e-mails já gravados.",
        padrao: true,
      },
    ],
  },
  {
    chave: "lgpd",
    titulo: "Privacidade e dados",
    grupo: "Mais",
    descricao: "Termo de privacidade, cópia dos dados e preferências de comunicados.",
    rotas: ["/portal/lgpd"],
    podeSuspender: false,
    podeDesabilitar: false,
    observacao: "Não se desliga: é o canal dos direitos do titular (LGPD).",
    configuradoEm: [
      { rotulo: "Termos legais", href: "/painel/filiados/termos" },
      { rotulo: "E-mail de contato da entidade", href: "/painel/institucional/organizacao" },
    ],
    opcoes: [
      {
        chave: "encarregado_nome",
        tipo: "texto",
        rotulo: "Encarregado pelo tratamento de dados (nome)",
        ajuda: "Em branco, a página mostra só o e-mail de contato da entidade.",
        padrao: "",
        max: 120,
      },
      {
        chave: "encarregado_email",
        tipo: "texto",
        rotulo: "E-mail do encarregado",
        padrao: "",
        max: 160,
      },
    ],
  },
  {
    chave: "ajuda",
    titulo: "Ajuda",
    grupo: "Mais",
    descricao: "Artigos de ajuda do portal.",
    rotas: ["/portal/ajuda"],
    podeSuspender: false,
    podeDesabilitar: false,
    observacao: "Sempre ligada. Os artigos das partes desabilitadas saem do índice e da busca.",
    configuradoEm: [],
    opcoes: [],
  },
] as const satisfies readonly DefinicaoParte[]

type Partes = (typeof PARTES_PORTAL)[number]
export type ChaveParte = Partes["chave"]
export type DefinicaoDe<K extends ChaveParte> = Extract<Partes, { chave: K }>

type ValorOpcao<O> = O extends { tipo: "booleano" }
  ? boolean
  : O extends { tipo: "numero" }
    ? number
    : O extends { tipo: "lista" }
      ? string[]
      : string

/** As opções de uma parte, já com o tipo de cada uma. */
export type OpcoesDe<K extends ChaveParte> = {
  [O in DefinicaoDe<K>["opcoes"][number] as O["chave"]]: ValorOpcao<O>
}

export const CHAVES_PARTES = PARTES_PORTAL.map((p) => p.chave) as ChaveParte[]

export function definicaoDaParte<K extends ChaveParte>(chave: K): DefinicaoDe<K> {
  return PARTES_PORTAL.find((p) => p.chave === chave) as DefinicaoDe<K>
}

export function ehChaveParte(v: unknown): v is ChaveParte {
  return typeof v === "string" && (CHAVES_PARTES as string[]).includes(v)
}

/** Estados que a gestão pode escolher para a parte (habilitada sempre). */
export function estadosPermitidos(def: DefinicaoParte): EstadoParte[] {
  return ESTADOS_PARTE.filter(
    (e) => e === "habilitada" || (e === "suspensa" && def.podeSuspender) || (e === "desabilitada" && def.podeDesabilitar)
  )
}

/**
 * Opções gravadas → opções válidas. Valor ausente, de outro tipo ou fora dos
 * limites vira o padrão; lista guarda só os itens conhecidos, sem repetir.
 */
export function normalizarOpcoes<K extends ChaveParte>(chave: K, bruto: unknown): OpcoesDe<K> {
  const def: DefinicaoParte = definicaoDaParte(chave)
  const obj = bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : {}
  const saida: Record<string, unknown> = {}
  for (const o of def.opcoes) {
    const v = obj[o.chave]
    switch (o.tipo) {
      case "booleano":
        saida[o.chave] = typeof v === "boolean" ? v : o.padrao
        break
      case "texto":
        saida[o.chave] = typeof v === "string" ? v.trim().slice(0, o.max) : o.padrao
        break
      case "numero": {
        const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN
        saida[o.chave] = Number.isInteger(n) && n >= o.min && n <= o.max ? n : o.padrao
        break
      }
      case "lista": {
        if (!Array.isArray(v)) {
          saida[o.chave] = [...o.padrao]
          break
        }
        const validos = o.itens.map((i) => i.valor)
        const lista = [...new Set(v.filter((x): x is string => typeof x === "string" && validos.includes(x)))]
        const cabe = lista.length >= (o.min ?? 0) && (o.max === undefined || lista.length <= o.max)
        saida[o.chave] = cabe ? lista : [...o.padrao]
        break
      }
    }
  }
  return saida as OpcoesDe<K>
}

/** As opções padrão (o comportamento de antes) de uma parte. */
export function opcoesPadrao<K extends ChaveParte>(chave: K): OpcoesDe<K> {
  return normalizarOpcoes(chave, {})
}

/**
 * Mesmo valor de opção? O número digitado chega como texto e vale pelo número
 * (a gravação usa Number: "05" e "5.0" gravam 5 — comparar o texto deixaria o
 * cartão "alterado" depois de salvar); o texto conta sem os espaços das pontas
 * (a gravação apara); a lista, sem a ordem.
 */
export function mesmoValor(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    const x = Array.isArray(a) ? [...(a as unknown[])].sort() : []
    const y = Array.isArray(b) ? [...(b as unknown[])].sort() : []
    return x.length === y.length && x.every((v, i) => v === y[i])
  }
  if (typeof a === "boolean" || typeof b === "boolean") return a === b
  const x = String(a ?? "").trim()
  const y = String(b ?? "").trim()
  if ((typeof a === "number" || typeof b === "number") && x !== "" && y !== "") {
    const nx = Number(x)
    const ny = Number(y)
    if (Number.isFinite(nx) && Number.isFinite(ny)) return nx === ny
  }
  return x === y
}

/** Uma parte como a página a mostra (e como o formulário a envia). */
export type SituacaoParaComparar = {
  estado: EstadoParte
  mensagem: string | null
  retornoPrevisto: string | null
  opcoes: Readonly<Record<string, unknown>>
}

/**
 * A parte mudou? A mesma regra na tela (o Salvar só acende com mudança) e na
 * gravação (salvarParte não regrava sem mudança, e o autor da última
 * alteração não troca): estado diferente; alguma opção do catálogo diferente
 * (a que falta vale o padrão); e, fora de "habilitada", o aviso (sem os
 * espaços das pontas) ou a volta diferente — habilitada, a gravação descarta
 * os dois. Em branco e ausente são o mesmo. Compara com o estado que vale
 * hoje: depois da volta automática, salvar "Habilitada" não é mudança.
 */
export function parteMudou(chave: ChaveParte, antes: SituacaoParaComparar, depois: SituacaoParaComparar): boolean {
  const def: DefinicaoParte = definicaoDaParte(chave)
  if (antes.estado !== depois.estado) return true
  if (def.opcoes.some((o) => !mesmoValor(depois.opcoes[o.chave] ?? o.padrao, antes.opcoes[o.chave] ?? o.padrao))) {
    return true
  }
  if (depois.estado === "habilitada") return false
  return (
    (depois.mensagem ?? "").trim() !== (antes.mensagem ?? "").trim() ||
    (depois.retornoPrevisto ?? "").trim() !== (antes.retornoPrevisto ?? "").trim()
  )
}

// ── Regras da gravação (salvarParte, em src/lib/db/portal-partes.ts) ────────
// Puras, para o teste de unidade alcançar: aquele módulo é só do servidor.

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/

/** Por que a gravação recusa, com o campo do formulário onde a frase aparece. */
export type RecusaDaGravacao = { erro: string; campo: string }

/** A volta automática que a gravação guarda: habilitada descarta a volta; em branco é nenhuma. */
export function voltaDoPedido(estado: EstadoParte, retornoPrevisto: string | null | undefined): string | null {
  return estado === "habilitada" ? null : retornoPrevisto?.trim() || null
}

/**
 * O que se confere no pedido antes de ler o que está gravado: o estado que a
 * parte admite e a volta automática a partir de amanhã (`hoje` em São Paulo,
 * AAAA-MM-DD). null: pode seguir.
 */
export function conferirPedidoDaParte(p: {
  parte: ChaveParte
  estado: EstadoParte
  retornoPrevisto: string | null | undefined
  hoje: string
}): RecusaDaGravacao | null {
  const def: DefinicaoParte = definicaoDaParte(p.parte)
  if (!estadosPermitidos(def).includes(p.estado)) {
    // Só com página antiga ou envio forjado: a tela oferece os estados que a
    // parte admite. Frase neutra, sem concordar com o título ("Meu cadastro").
    return { erro: `“${def.titulo}” não admite esse estado. Recarregue a página.`, campo: "estado" }
  }
  const retorno = voltaDoPedido(p.estado, p.retornoPrevisto)
  if (retorno && (!DATA_ISO.test(retorno) || retorno <= p.hoje)) {
    return { erro: "A volta automática precisa ser uma data a partir de amanhã.", campo: "retorno_previsto" }
  }
  return null
}

/** A outra parte do canal do associado com a entidade (Atendimento ↔ O sindicato), ou null. */
export function outraParteDoCanal(parte: ChaveParte): "atendimento" | "sindicato" | null {
  if (parte === "atendimento") return "sindicato"
  if (parte === "sindicato") return "atendimento"
  return null
}

/**
 * O que se confere contra a configuração gravada, nesta ordem:
 *  - a trava de versão: `versaoLida` (quando a parte tinha sido gravada pela
 *    última vez na página que enviou; "" = nunca, null = não confere)
 *    diferente da gravada devolve "versao" — quem chama monta a frase com o
 *    autor e a data, que pedem o banco;
 *  - Atendimento e O sindicato nunca desabilitados juntos (o associado
 *    precisa de um canal). `estadoDaOutraParteDoCanal`: o estado que vale
 *    hoje da outra parte do canal (null fora delas).
 * null: pode gravar.
 */
export function conferirContraOGravado(p: {
  parte: ChaveParte
  estado: EstadoParte
  versaoLida: string | null | undefined
  atualizadaEm: string | null
  estadoDaOutraParteDoCanal: EstadoParte | null
}): "versao" | RecusaDaGravacao | null {
  if (p.versaoLida != null && (p.atualizadaEm ?? "") !== p.versaoLida) return "versao"
  if (p.estado === "desabilitada" && outraParteDoCanal(p.parte) && p.estadoDaOutraParteDoCanal === "desabilitada") {
    return {
      erro: "Atendimento e O sindicato não podem ficar desabilitados ao mesmo tempo: o associado precisa de um canal.",
      campo: "estado",
    }
  }
  return null
}

/**
 * A que parte um link do portal pertence ("/portal/eventos#inscricao-x" →
 * eventos; "/portal/eventos/agenda/1/calendario" → agenda). Prefixo mais
 * longo; null para o que não é de nenhuma parte (/portal, links de fora).
 */
export function parteDoLink(link: string | null | undefined): ChaveParte | null {
  if (!link) return null
  const caminho = link.split(/[?#]/)[0]
  let melhor: { chave: ChaveParte; tamanho: number } | null = null
  for (const p of PARTES_PORTAL) {
    for (const rota of p.rotas as readonly string[]) {
      if ((caminho === rota || caminho.startsWith(`${rota}/`)) && (!melhor || rota.length > melhor.tamanho)) {
        melhor = { chave: p.chave, tamanho: rota.length }
      }
    }
  }
  return melhor?.chave ?? null
}

/** Rota do menu da parte (a primeira), ou null para a parte "portal". */
export function rotaDoMenu(chave: ChaveParte): string | null {
  const rotas = definicaoDaParte(chave).rotas as readonly string[]
  return rotas[0] ?? null
}

/**
 * Partes que o primeiro acesso pendente não trava: os caminhos de cumpri-lo
 * (Meu cadastro, Privacidade e dados), os direitos com prazo (Minha filiação,
 * contribuição assistencial e a Votação — o voto grava sem esperar o termo
 * nem o cadastro, decisão de 16/11/2026), os avisos, a Ajuda e O sindicato
 * (só leitura). É a lista do servidor: bloqueioDaParte
 * (src/lib/db/portal-partes.ts) não confere o primeiro acesso nelas.
 * As rotas abertas do portão (ROTAS_LIVRES_DO_PRIMEIRO_ACESSO, em
 * src/app/portal/primeiro-acesso/regras.ts) incluem também Hospedagem e
 * Eventos, mas só para cancelar: elas NÃO entram aqui (ver
 * PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO), e pedir, confirmar vaga,
 * inscrever-se e responder presença continuam recusados.
 *
 * "cadastro" libera a página, não só os campos do passo: é por ela que a
 * pessoa completa os dados. Pedir a conta bancária/Pix (incluir, trocar ou
 * excluir) e avisar a mudança de emprego ESPERAM o primeiro acesso (decisão de
 * 15/12/2026: primeiro o termo aceito e os dados completos): as actions
 * chamam bloqueioDaParte com `esperaPrimeiroAcesso`. Cancelar um pedido já
 * feito continua aberto. "cadastro" fica nesta lista: tirá-lo travaria o
 * próprio passo de completar os dados.
 *
 * Liberar uma parte (a Contribuição, por exemplo) pede mexer nesta lista E
 * nas rotas do portão: o teste de unidade area-do-associado-lote-lm.spec.ts
 * confere que as duas batem.
 */
export const PARTES_LIVRES_DO_PRIMEIRO_ACESSO: readonly ChaveParte[] = [
  "portal",
  "primeiro_acesso",
  "cadastro",
  "lgpd",
  "desfiliacao",
  "oposicao",
  "votacao",
  "avisos",
  "ajuda",
  "sindicato",
]

/**
 * Abertas no portão só para CANCELAR o que já foi pedido (reserva que vira
 * falta, inscrição que prende a vaga): as rotas delas entram em
 * ROTAS_LIVRES_DO_PRIMEIRO_ACESSO, mas as partes ficam fora de
 * PARTES_LIVRES_DO_PRIMEIRO_ACESSO — o servidor continua recusando pedir,
 * entrar na fila, confirmar vaga, inscrever-se e responder presença.
 */
export const PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO: readonly ChaveParte[] = ["hospedagem", "eventos"]

/** Hoje em São Paulo, AAAA-MM-DD (sem depender do servidor). */
function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
}

/**
 * O estado que vale hoje: com retorno previsto já alcançado, a parte volta
 * sozinha (a linha fica gravada como estava, para o painel mostrar).
 */
export function estadoEfetivo(estado: EstadoParte, retornoPrevisto: string | null, hoje = hojeEmSaoPaulo()): EstadoParte {
  if (estado !== "habilitada" && retornoPrevisto && retornoPrevisto <= hoje) return "habilitada"
  return estado
}

function dataBR(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

/**
 * O texto que o associado lê (na faixa, na página "indisponível" e na recusa
 * das ações): a mensagem da gestão ou a frase padrão, e a volta prevista.
 */
export function mensagemDaSituacao(
  chave: ChaveParte,
  situacao: { estado: EstadoParte; mensagem: string | null; retornoPrevisto: string | null }
): string {
  if (situacao.estado === "habilitada") return ""
  const padrao =
    chave === "portal"
      ? situacao.estado === "suspensa"
        ? "O portal está em modo de consulta: dá para ver tudo, mas nada pode ser enviado agora."
        : "O portal do associado está fora do ar no momento."
      : situacao.estado === "suspensa"
        ? "Esta parte do portal está suspensa no momento."
        : "Esta parte do portal não está disponível."
  const texto = situacao.mensagem?.trim() || padrao
  const volta = situacao.retornoPrevisto ? ` Previsão de retorno: ${dataBR(situacao.retornoPrevisto)}.` : ""
  return `${texto}${volta}`
}

/**
 * Por que o portal recusa agora o que o associado faria numa parte
 * (inscrever-se, confirmar a vaga da lista de espera, reabrir a solicitação).
 * É a régua de bloqueioDaParte (src/lib/db/portal-partes.ts) sem o primeiro
 * acesso, com o portal inteiro antes da parte. null: o portal aceita.
 *
 * Serve ao painel: as confirmações que prometem o portal (reabrir as
 * inscrições, cancelar a reserva, concluir o atendimento) mudam a frase
 * quando o envio está parado. Fica aqui, e não em atendimento-constantes.ts,
 * porque este catálogo importa aquele (o contrário daria import circular).
 */
export type ParadaNoPortal = "portal_fora_do_ar" | "portal_em_consulta" | "parte_desabilitada" | "parte_suspensa"

export function paradaNoPortal({ portal, parte }: { portal: EstadoParte; parte: EstadoParte }): ParadaNoPortal | null {
  if (portal === "desabilitada") return "portal_fora_do_ar"
  if (portal === "suspensa") return "portal_em_consulta"
  if (parte === "desabilitada") return "parte_desabilitada"
  if (parte === "suspensa") return "parte_suspensa"
  return null
}

/**
 * A parada em palavras, para a equipe ler no painel: "o portal está fora do
 * ar", "a parte Hospedagem está suspensa". "A parte" evita o gênero do nome.
 */
export function fraseDaParada(chave: ChaveParte, parada: ParadaNoPortal): string {
  switch (parada) {
    case "portal_fora_do_ar":
      return "o portal está fora do ar"
    case "portal_em_consulta":
      return "o portal está em modo de consulta"
    case "parte_desabilitada":
      return `a parte ${definicaoDaParte(chave).titulo} está desabilitada`
    case "parte_suspensa":
      return `a parte ${definicaoDaParte(chave).titulo} está suspensa`
  }
}

/** Os cartões do painel que falam do canal do associado com a entidade. */
export type CartaoDoCanal = "portal" | "atendimento" | "sindicato"

/**
 * Os avisos do painel (Filiados › Área do associado) sobre o canal do
 * associado com a entidade, cartão a cartão. Não impedem de salvar: a regra
 * gravada (salvarParte) só recusa o Atendimento e O sindicato desabilitados
 * ao mesmo tempo, e o próprio painel aconselha suspender numa pausa. Mas,
 * com O sindicato desabilitado, o Atendimento só é canal se recebe pedidos
 * (ele e o portal habilitados): suspenso, ou com o portal em modo de
 * consulta, o portal fica sem canal e as páginas mostram só os contatos da
 * entidade (canalComOSindicato, em components/portal/guarda-parte.tsx).
 *
 *  - Portal fora do ar: nada — a manutenção já mostra os contatos.
 *  - O sindicato desabilitado e o Atendimento sem receber: o aviso de
 *    "hoje" nos três cartões.
 *  - O sindicato desabilitado e o Atendimento recebendo: o cuidado ao
 *    suspender, nos cartões do Atendimento e do Portal inteiro.
 *  - O sindicato no ar e o Atendimento suspenso (ou o portal em consulta): o
 *    cuidado ao desabilitar, no cartão de O sindicato. Com o Atendimento
 *    desabilitado, nada: salvarParte já recusa desabilitar O sindicato.
 *  - O sindicato desabilitado, o Atendimento recebendo e o Primeiro acesso
 *    pedindo algo (`primeiroAcessoExigido`): quem tem pendência fica sem
 *    canal — o Atendimento espera o primeiro acesso, e a página dele mostra
 *    só os contatos. O aviso de "hoje" vai aos cartões de O sindicato e do
 *    Primeiro acesso.
 *
 * `semContatos`: a entidade não tem e-mail, site nem sede cadastrados (só
 * com a leitura feita e completa). Os avisos dizem que não há contato a
 * mostrar, em vez de prometer os contatos.
 */
export function avisosSemCanal(
  e: Record<CartaoDoCanal, EstadoParte> & { primeiroAcessoExigido?: boolean; semContatos?: boolean }
): Partial<Record<CartaoDoCanal | "primeiro_acesso", string>> {
  if (e.portal === "desabilitada") return {}
  const semContato = "a entidade não tem e-mail, site nem sede cadastrados em Institucional › Organização"
  const contatos = e.semContatos
    ? `${semContato}, e ele fica sem contato nenhum`
    : "ele verá só os contatos da entidade"
  // Por que o Atendimento não recebe pedidos hoje (null: recebe).
  const parado =
    e.atendimento === "desabilitada"
      ? "o Atendimento desabilitado"
      : e.atendimento === "suspensa"
        ? e.portal === "suspensa"
          ? "o Atendimento suspenso e o portal em modo de consulta"
          : "o Atendimento suspenso"
        : e.portal === "suspensa"
          ? "o portal em modo de consulta"
          : null
  if (e.sindicato === "desabilitada") {
    if (parado) {
      const mostram = e.semContatos
        ? `as páginas mostrariam os contatos da entidade, mas ${semContato}`
        : "as páginas mostram só os contatos da entidade (e-mail, site e telefones das sedes, de Institucional › Organização)"
      const hoje = `Hoje o associado está sem canal no portal: com O sindicato desabilitado e ${parado}, ${mostram}. Habilite O sindicato para devolver um canal a ele.`
      return { portal: hoje, atendimento: hoje, sindicato: hoje }
    }
    const cuidado = {
      atendimento: `Com O sindicato desabilitado, suspender o Atendimento deixa o associado sem canal no portal: ${contatos}.`,
      portal: `Com O sindicato desabilitado, pôr o portal em modo de consulta deixa o associado sem canal no portal: ${contatos}.`,
    }
    if (!e.primeiroAcessoExigido) return cuidado
    const pagina = e.semContatos
      ? `não tem contato a mostrar, porque ${semContato}`
      : "mostra só os contatos da entidade"
    const pendente = `Hoje quem ainda não concluiu o primeiro acesso está sem canal no portal: com O sindicato desabilitado, o Atendimento só abre depois do primeiro acesso, e a página do primeiro acesso ${pagina}. Habilite O sindicato para devolver um canal a essas pessoas.`
    return { ...cuidado, sindicato: pendente, primeiro_acesso: pendente }
  }
  if (parado && e.atendimento !== "desabilitada") {
    return {
      sindicato: `Com ${parado}, desabilitar O sindicato deixa o associado sem canal no portal: ${contatos}.`,
    }
  }
  return {}
}

/**
 * O que o associado faz no portal, para completar "No portal do associado
 * você …" nos e-mails de boas-vindas e de filiação aprovada: só cita a
 * Contribuição e a Carteirinha quando a parte não está desabilitada (ela some
 * do menu, da barra e do Início). Na dúvida (leitura que falhou), quem chama
 * passa `true`: cita, como sempre.
 *
 * "acompanha a sua contribuição, vê a carteirinha e usa os serviços para associados"
 */
export function oQueSeFazNoPortal(p: { comContribuicao: boolean; comCarteirinha: boolean }): string {
  const itens = [
    p.comContribuicao ? "acompanha a sua contribuição" : null,
    p.comCarteirinha ? "vê a carteirinha" : null,
    "usa os serviços para associados",
  ].filter((t): t is string => t !== null)
  // "a, b e c"
  return itens.length === 1 ? itens[0] : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`
}
