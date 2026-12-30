import { MODULOS } from "@/lib/permissoes"

/**
 * Manifesto da seção de Ajuda: fonte única da estrutura do manual (áreas e
 * artigos). A permissão de cada área é herdada do módulo correspondente em
 * `@/lib/permissoes` (MODULOS), para não duplicar regra — quem enxerga o
 * módulo no painel enxerga a ajuda dele.
 *
 * Cada artigo corresponde a um arquivo em
 * `src/conteudo/ajuda/<area>/<slug>.mdx` (o overview é `index.mdx`).
 */

export type ArtigoMeta = {
  /** slug do arquivo .mdx (sem extensão). O overview da área é "index". */
  slug: string
  titulo: string
  resumo: string
}

export type AreaAjuda = {
  slug: string
  titulo: string
  descricao: string
  /** Nome do ícone em `@/components/ajuda/icones`. */
  icone: string
  /** Permissão que libera a área (mesma chave do módulo no painel). */
  chave: string | null
  chavesAlternativas: string[]
  /** false = área ainda não escrita (aparece como "Em breve" no índice). */
  disponivel: boolean
  /** Artigos da área. O primeiro é sempre o overview (slug "index"). */
  artigos: ArtigoMeta[]
}

/** Copia a permissão do módulo do painel dono da rota. */
function permissaoDoModulo(href: string): {
  chave: string | null
  chavesAlternativas: string[]
} {
  const m = MODULOS.find((mod) => mod.href === href)
  return {
    chave: m ? m.chave : null,
    chavesAlternativas: m?.chavesAlternativas ?? [],
  }
}

export const AREAS_AJUDA: AreaAjuda[] = [
  {
    slug: "introducao",
    titulo: "Introdução",
    descricao:
      "Primeiro acesso, interfaces, navegação, permissões e notificações",
    icone: "BookOpen",
    chave: null,
    chavesAlternativas: [],
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Bem-vindo ao Confluir",
        resumo: "Como acessar, as interfaces do sistema e como se orientar",
      },
      {
        slug: "meu-perfil",
        titulo: "Meu perfil",
        resumo: "Seus dados e contatos, contatos corporativos, dados bancários com o Financeiro ciente e as áreas do quadro e da diretoria",
      },
      {
        slug: "seguranca",
        titulo: "Segurança da conta",
        resumo: "Verificação em duas etapas com aplicativo autenticador: ativar, entrar, redefinir",
      },
      {
        slug: "avisos",
        titulo: "Avisos e caixa de entrada",
        resumo: "O que espera a sua ação, por onde o aviso chega e o lembrete diário",
      },
      {
        slug: "busca",
        titulo: "Busca global (Ctrl+K)",
        resumo: "Filiados, fornecedores, usuários, ordens, contratos, veículos e páginas num lugar só",
      },
      {
        slug: "indicadores",
        titulo: "Indicadores (painel executivo)",
        resumo: "Filiação, arrecadação, caixa, despesa e o que está vencido, em uma tela só",
      },
      {
        slug: "celular",
        titulo: "No celular: app, Aprovar e aba Gestão",
        resumo: "Instalar o Confluir, receber avisos no aparelho, aprovar e assinar com o polegar",
      },
      {
        slug: "telegram",
        titulo: "Bot do Telegram",
        resumo: "Vincular a conta, comandos, resolver pendências, pedir viagem e mandar comprovantes pelo bot",
      },
      {
        slug: "suporte",
        titulo: "Ajuda, novidades e feedback",
        resumo: "O menu ? do cabeçalho: ajuda desta tela, o que há de novo e como relatar um problema",
      },
    ],
  },
  {
    slug: "pessoal",
    titulo: "Pessoal",
    descricao: "Funcionários, contracheques, ponto e férias",
    icone: "BriefcaseBusiness",
    ...permissaoDoModulo("/painel/pessoal"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral do Pessoal",
        resumo:
          "O painel do departamento: alertas de pendência e áreas disponíveis",
      },
      {
        slug: "funcionarios",
        titulo: "Funcionários",
        resumo: "Cadastro, vínculos e o perfil completo do funcionário",
      },
      {
        slug: "roteiros",
        titulo: "Admissões e desligamentos",
        resumo:
          "Admitir e desligar funcionários, o roteiro de cada entrada e saída e o contrato de experiência",
      },
      {
        slug: "contracheques",
        titulo: "Contracheques",
        resumo: "Remessas mensais, 13º, férias e liberação ao funcionário",
      },
      {
        slug: "ponto",
        titulo: "Controle de ponto",
        resumo: "Remessas de espelho de ponto e horas extras 70%/100%",
      },
      {
        slug: "ferias",
        titulo: "Férias",
        resumo: "Períodos aquisitivos, gozos e autorização com regras da CLT",
      },
      {
        slug: "anuenios-niveis",
        titulo: "Anuênios e níveis",
        resumo: "A tabela de níveis, o reajuste linear e a progressão por anuênio",
      },
      {
        slug: "diarias",
        titulo: "Diárias",
        resumo: "Tipos de diária, solicitação e a ordem de pagamento",
      },
      {
        slug: "atestados-aso",
        titulo: "Atestados e ASO",
        resumo: "Atestados e ausências e o exame ocupacional (ASO)",
      },
      {
        slug: "faltas",
        titulo: "Faltas justificadas",
        resumo: "Pedido no Meu perfil, autorização e limites por ano, mês e semana",
      },
      {
        slug: "treinamentos",
        titulo: "Treinamentos",
        resumo: "Cursos, participantes e os certificados com validade",
      },
      {
        slug: "atribuicoes-sst",
        titulo: "Atribuições e SST",
        resumo:
          "Atividades, perigos e riscos, plano de cargos, matriz de treinamento e revalidação",
      },
      {
        slug: "reembolsos",
        titulo: "Reembolsos do ACT",
        resumo: "Tipos de reembolso do ACT, avaliação e pagamento em folha",
      },
      {
        slug: "plano-saude",
        titulo: "Plano de saúde",
        resumo: "Contrato, tabelas por faixa etária, regras de custeio e de dependentes, e a conferência do mês",
      },
      {
        slug: "informes",
        titulo: "Informes de rendimentos",
        resumo: "A geração dos informes anuais e a liberação ao funcionário",
      },
      {
        slug: "movimento-folha",
        titulo: "Movimento da folha",
        resumo: "O que mudou na competência, conferido e enviado à contabilidade",
      },
    ],
  },

  {
    slug: "filiados",
    titulo: "Filiados",
    descricao: "Cadastro, vínculos e situação dos associados",
    icone: "Users",
    ...permissaoDoModulo("/painel/filiados"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral dos Filiados",
        resumo: "As áreas do módulo e a situação da filiação",
      },
      {
        slug: "perfil",
        titulo: "Perfil do filiado",
        resumo: "Identificação, vínculos, outros registros do CPF e consentimentos",
      },
      {
        slug: "acompanhamento",
        titulo: "Acompanhamento de etapas",
        resumo:
          "Os processos de filiação e desfiliação: o gráfico de etapas e a fila por etapa",
      },
      {
        slug: "solicitacoes",
        titulo: "Solicitações de filiação",
        resumo: "A ficha pública, a assinatura gov.br e a aprovação",
      },
      {
        slug: "cobrancas",
        titulo: "Cobranças Pix da contribuição",
        resumo: "Para quem paga por Pix: valor, vencimento, QR por competência e baixa pelo extrato",
      },
      {
        slug: "atendimentos",
        titulo: "Atendimentos",
        resumo: "Os atendimentos registrados, o relatório por atendente e as solicitações do portal",
      },
      {
        slug: "receitas",
        titulo: "Receitas",
        resumo: "Remessas de recebimento de contribuições por fonte pagadora",
      },
      {
        slug: "controle-envio",
        titulo: "Controle de envio das relações",
        resumo: "Quais empresas mandaram a relação de descontos e depositaram, as cobranças e as inclusões e exclusões de desconto",
      },
      {
        slug: "prontuarios",
        titulo: "Prontuários",
        resumo: "A linha do tempo de cada filiado",
      },
      {
        slug: "direitos",
        titulo: "Configurações de filiação",
        resumo:
          "Carência por direito, regra de inadimplência e termos legais",
      },
      {
        slug: "area-do-associado",
        titulo: "Área do associado",
        resumo: "Habilitar, suspender e configurar cada parte do portal do associado",
      },
      {
        slug: "cadastros-pendentes",
        titulo: "Cadastros pendentes",
        resumo: "Filiados ativos com dado, termo ou histórico de vínculos incompleto",
      },
      {
        slug: "duplicidades",
        titulo: "Possíveis duplicidades",
        resumo: "A mesma pessoa em mais de um cadastro: mesclar ou descartar",
      },
      {
        slug: "atualizar-por-lista",
        titulo: "Atualizar cadastros por lista",
        resumo: "A lista de trabalhadores da empresa, lida por IA, completa e corrige os cadastros",
      },
      {
        slug: "relatorios",
        titulo: "Relatórios de filiados",
        resumo: "Em carência, plenos, inadimplentes e o relatório personalizado",
      },
      {
        slug: "convenios",
        titulo: "Convênios",
        resumo: "A carteira de convênios e as unidades onde o filiado é atendido",
      },
      {
        slug: "reembolsos",
        titulo: "Reembolsos a filiados",
        resumo: "Devoluções ao filiado (greve, cobrança indevida, despesa), com a ordem de pagamento gerada no ato",
      },
      {
        slug: "termos",
        titulo: "Termos legais",
        resumo: "LGPD e autorização de desconto, versionados por entidade",
      },
      {
        slug: "importar",
        titulo: "Importar filiados",
        resumo: "Carga em massa a partir de uma planilha",
      },
    ],
  },

  // ——— Próximas áreas (estrutura já mapeada, conteúdo em produção) ———
  {
    slug: "representacao",
    titulo: "Representação Sindical",
    descricao: "Votações, oposição, acordos, negociações, empregadores e filiação coletiva",
    icone: "Megaphone",
    ...permissaoDoModulo("/painel/representacao"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral da Representação",
        resumo: "Votações, oposição, acordos, negociações, empregadores e filiação coletiva",
      },
      {
        slug: "votacoes",
        titulo: "Votações",
        resumo: "Campanha, rodada, assembleias, perguntas, aptos e o voto",
      },
      {
        slug: "congressos",
        titulo: "Congressos e conferências",
        resumo: "Configuração, delegações, participantes, programa, inscrição pública e importação de listas",
      },
      {
        slug: "congressos-dia",
        titulo: "Congressos: o dia do evento",
        resumo: "Credenciamento, crachás, troca de titular por suplente, presença por sessão e quórum",
      },
      {
        slug: "congressos-relatoria",
        titulo: "Congressos: propostas, grupos e consolidação",
        resumo: "Caderno de propostas, relatoria dos grupos, apontamentos e o que vai à plenária",
      },
      {
        slug: "congressos-plenaria",
        titulo: "Congressos: plenária e moções",
        resumo: "Mesa da plenária, fila de fala, votação eletrônica e moções com assinaturas",
      },
      {
        slug: "congressos-encerramento",
        titulo: "Congressos: encerramento, resoluções e eleição",
        resumo: "Encerrar o congresso, resoluções, eleição da delegação, certificados e relatório final",
      },
      {
        slug: "congressos-preparacao",
        titulo: "Congressos: preparação, regimento e ensaio",
        resumo: "Regimento em versões, cronograma da comissão, nova edição por cópia e o ensaio geral com participantes fictícios",
      },
      {
        slug: "congressos-entidades",
        titulo: "Congressos: entidades, creche, logística e custos",
        resumo: "Link da entidade, indicação da delegação, taxa, creche, viagens, orçamento e rateio entre entidades",
      },
      {
        slug: "congressos-poderes",
        titulo: "Congressos: verificação de poderes e mesa diretora",
        resumo: "Impugnações e recursos com decisão registrada, parecer, e a mesa que conduz a plenária",
      },
      {
        slug: "congressos-eleicoes",
        titulo: "Congressos: eleição de direção e urnas",
        resumo: "Chapas, candidaturas, urnas, fiscais, apuração proporcional com paridade e posse",
      },
      {
        slug: "votacao-presencial",
        titulo: "Montar uma votação presencial",
        resumo: "Guia operacional: materiais, urnas, lacres, mesários, apuradores e o dia da votação (inclusive offline)",
      },
      {
        slug: "oposicao",
        titulo: "Oposição à contribuição assistencial",
        resumo: "Decisões jurídicas, campanha pronta para abrir, avaliação e relação às empresas",
      },
      {
        slug: "acordos",
        titulo: "Acordos coletivos",
        resumo: "Cláusulas tiradas do PDF, comparador de acordos e o mesmo tema entre empresas",
      },
      {
        slug: "negociacoes",
        titulo: "Negociações sindicais",
        resumo: "Pauta, propostas por rodada, quadro vigente × pauta × proposta e o acordo final",
      },
      {
        slug: "filiacao-coletiva",
        titulo: "Filiação coletiva",
        resumo:
          "Cláusula no ACT: aptos a votar viram filiados, prazo de desistência e reversão",
      },
      {
        slug: "empregadores",
        titulo: "Empregadores",
        resumo: "Fontes pagadoras, documentação e acordos coletivos",
      },
    ],
  },
  {
    slug: "financeiro",
    titulo: "Financeiro",
    descricao: "Ordens de pagamento, caixa, receitas e despesas",
    icone: "Landmark",
    ...permissaoDoModulo("/painel/financeiro"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral do Financeiro",
        resumo: "Ordens, caixa, centros de custo e receitas",
      },
      {
        slug: "ordens",
        titulo: "Ordens de pagamento",
        resumo: "O ciclo da despesa: autorização por alçada e pagamento",
      },
      {
        slug: "caixa",
        titulo: "Caixa",
        resumo: "Saldo, movimentação e administração dos caixas",
      },
      {
        slug: "centros-custo",
        titulo: "Centros de custo",
        resumo: "A classificação de despesas e receitas",
      },
      {
        slug: "cartoes",
        titulo: "Cartões",
        resumo: "Os cartões da entidade usados para pagar compras",
      },
      {
        slug: "tributos",
        titulo: "Tributos",
        resumo: "DARF, FGTS, GPS, IPTU e alvarás: guias por competência e as ordens",
      },
      {
        slug: "remessas",
        titulo: "Remessas bancárias (CNAB 240)",
        resumo: "Conta da entidade, arquivo de pagamento das ordens a pagar e o retorno do banco",
      },
      {
        slug: "conciliacao",
        titulo: "Conciliação bancária",
        resumo: "Importar o extrato e casar cada lançamento com a ordem paga ou o depósito da fonte",
      },
      {
        slug: "gerencial",
        titulo: "Financeiro gerencial",
        resumo: "Fluxo projetado, despesa por centro de custo, orçado × realizado, vencidas e fontes em atraso",
      },
      {
        slug: "estornos",
        titulo: "Estornos de pagamento",
        resumo: "Pagamento devolvido pelo banco: a ordem regride e quem lançou corrige e reencaminha",
      },
    ],
  },
  {
    slug: "saude",
    titulo: "Saúde",
    descricao: "CATs, CIPA e atendimentos do serviço de saúde",
    icone: "HeartPulse",
    ...permissaoDoModulo("/painel/saude"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral da Saúde",
        resumo: "CAT, CIPA e atendimentos — e o cuidado com dados sensíveis",
      },
      {
        slug: "cat",
        titulo: "CATs",
        resumo: "Painel, listagem, formulário oficial e inclusão em massa",
      },
      {
        slug: "indicadores",
        titulo: "Painel analítico",
        resumo: "Gráficos interativos das CATs com filtro cruzado, no estilo Power BI",
      },
      {
        slug: "cipa",
        titulo: "CIPA",
        resumo: "O convite como registro, representantes e frequência",
      },
      {
        slug: "atendimentos",
        titulo: "Atendimentos",
        resumo: "Sigilo do relatório clínico e o que o assistido vê",
      },
    ],
  },
  {
    slug: "compras",
    titulo: "Aquisição",
    descricao: "Solicitações, cotações e aprovações por alçada",
    icone: "ShoppingCart",
    ...permissaoDoModulo("/painel/compras"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral de Aquisição",
        resumo: "As áreas: comprar, avaliar, receber, contratos e fornecedores",
      },
      {
        slug: "comprar",
        titulo: "Comprar",
        resumo: "Aquisição direta × via Aquisição, cotação e alçada",
      },
      {
        slug: "contratos",
        titulo: "Contratos",
        resumo: "Vigência derivada das datas, aditivos e geração de ordens",
      },
      {
        slug: "minutas",
        titulo: "Minutas de contrato",
        resumo: "A IA redige, você revisa e ajusta, e as partes assinam eletronicamente",
      },
      {
        slug: "fornecedores",
        titulo: "Fornecedores",
        resumo: "Painel com indicadores, lista com alertas do cadastro, dados bancários e excluir × inativar",
      },
    ],
  },
  {
    slug: "viagens",
    titulo: "Viagens",
    descricao: "Passagens e hospedagens de diretores, funcionários e convidados",
    icone: "Plane",
    // O pedido é de todo diretor e funcionário, não só da equipe: a área fica
    // aberta a quem entra no painel, como Meu perfil.
    chave: null,
    chavesAlternativas: [],
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral de Viagens",
        resumo: "Como pedir passagem e hospedagem e acompanhar em Minhas viagens",
      },
      {
        slug: "atendimento",
        titulo: "Atendimento",
        resumo: "A lista com filtros e CSV, lançar por convidado, reservas e o aviso",
      },
      {
        slug: "faturas",
        titulo: "Faturas",
        resumo: "Fatura da agência, contas do de-para, rateio e desfazer",
      },
    ],
  },
  {
    slug: "veiculos",
    titulo: "Veículos",
    descricao: "Frota, checklist, manutenções, agendamentos e infrações",
    icone: "Car",
    ...permissaoDoModulo("/painel/veiculos"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral dos Veículos",
        resumo: "Frota, checklist, manutenções, agendamentos e infrações",
      },
      {
        slug: "agendamentos",
        titulo: "Agendamentos de veículos",
        resumo: "Reserva, retirada e devolução por hodômetro; abastecimentos",
      },
      {
        slug: "checklist",
        titulo: "Checklist da frota",
        resumo:
          "Verificação periódica, recorrência por veículo e itens verificados",
      },
      {
        slug: "abastecimentos",
        titulo: "Abastecimentos",
        resumo: "Lista com filtros, relatório lido pela IA, vínculo de placa e condutor, edição e exclusão",
      },
      {
        slug: "manutencoes",
        titulo: "Manutenções",
        resumo:
          "Prontuário, preventivas por data ou km, garantia e nota fiscal",
      },
      {
        slug: "infracoes",
        titulo: "Infrações de trânsito",
        resumo: "Multas, cobrança do infrator e baixa no Financeiro",
      },
      {
        slug: "condutores",
        titulo: "Condutores",
        resumo: "CNH e autorização, histórico de CNH, cadastros repetidos e a página do condutor",
      },
    ],
  },
  {
    slug: "espacos",
    titulo: "Cessão de espaços",
    descricao: "Os espaços que a entidade cede, com agenda e bloqueios",
    icone: "DoorOpen",
    ...permissaoDoModulo("/painel/espacos"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Cadastrar um espaço cedível",
        resumo: "Ambientes, lotação, regras da cessão, agenda e bloqueios",
      },
      {
        slug: "publico",
        titulo: "O pedido pelo link público",
        resumo: "Quem pode pedir, a agenda à vista e as exigências calculadas",
      },
      {
        slug: "pedidos",
        titulo: "Analisar um pedido",
        resumo: "Visita técnica, autorização, custeio e confirmação",
      },
      {
        slug: "termo",
        titulo: "O termo de cessão",
        resumo: "Modelo versionado com ajuda da IA e a assinatura das duas partes",
      },
    ],
  },
  {
    slug: "patrimonio",
    titulo: "Patrimônio",
    descricao: "Bens patrimoniais: itens, recintos, notas fiscais e cautelas",
    icone: "Boxes",
    ...permissaoDoModulo("/painel/patrimonio"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral do Patrimônio",
        resumo: "Itens, recintos, notas fiscais e a cautela",
      },
      {
        slug: "itens",
        titulo: "Itens patrimoniais",
        resumo: "O bem, sua situação, o recinto e a cautela",
      },
      {
        slug: "recintos",
        titulo: "Recintos",
        resumo: "Onde os bens ficam e quem responde por eles",
      },
      {
        slug: "notas",
        titulo: "Notas fiscais do patrimônio",
        resumo: "As notas de entrada e saída dos bens",
      },
    ],
  },
  {
    slug: "hospedagem",
    titulo: "Hospedagem",
    descricao: "Hotéis, tarifas, cupons e reservas",
    icone: "Hotel",
    ...permissaoDoModulo("/painel/hospedagem"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral da Hospedagem",
        resumo: "Hotéis, tarifas, cupons, reservas e faturamento",
      },
      {
        slug: "reservas",
        titulo: "Reservas",
        resumo: "Cupons e reservas no pagamento por uso, com tarifa e comparecimento",
      },
      {
        slug: "demanda-garantida",
        titulo: "Demanda garantida",
        resumo: "Reserva na hora, mapa de hóspedes, lista de espera e não comparecimentos",
      },
      {
        slug: "faturamento",
        titulo: "Faturamento",
        resumo: "Nota, fatura e a ordem de pagamento do hotel",
      },
      {
        slug: "avaliacoes",
        titulo: "Avaliações da hospedagem",
        resumo: "Notas dos filiados, indicadores, notas baixas e moderação",
      },
    ],
  },
  {
    slug: "juridico",
    titulo: "Jurídico",
    descricao: "Homologações, processos, encaminhamentos e reembolsos",
    icone: "Scale",
    ...permissaoDoModulo("/painel/juridico"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral do Jurídico",
        resumo: "Homologações, processos, encaminhamentos e reembolsos",
      },
      {
        slug: "homologacoes",
        titulo: "Homologações",
        resumo: "Rescisões homologadas, filiado × não-filiado e parecer",
      },
      {
        slug: "processos",
        titulo: "Processos",
        resumo: "Registro das ações judiciais e o escritório responsável",
      },
      {
        slug: "encaminhamentos",
        titulo: "Encaminhamentos a escritórios",
        resumo: "Autorização da pessoa, carta ao escritório, retornos e resultado",
      },
      {
        slug: "politico",
        titulo: "Painel político",
        resumo: "Rescisões, irregularidades e ações por período e empregador",
      },
      {
        slug: "reembolsos",
        titulo: "Reembolsos",
        resumo: "Despesas do escritório em duas etapas de aprovação",
      },
    ],
  },
  {
    slug: "ferramentas",
    titulo: "Ferramentas",
    descricao: "Projetos, demandas, documentos, agenda, ofícios e e-mails",
    icone: "Wrench",
    ...permissaoDoModulo("/painel/ferramentas"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral das Ferramentas",
        resumo: "Projetos, demandas, documentos, agenda, ofícios e e-mails",
      },
      {
        slug: "projetos",
        titulo: "Projetos e demandas",
        resumo: "Projetos e o acompanhamento de tarefas e anomalias",
      },
      {
        slug: "documentos",
        titulo: "Documentos",
        resumo: "O repositório de arquivos por categoria",
      },
      {
        slug: "agenda",
        titulo: "Agenda",
        resumo: "Compromissos da entidade e o compromisso avulso",
      },
      {
        slug: "oficios",
        titulo: "Ofícios",
        resumo: "Emissão com numeração, signatário da diretoria e PDF",
      },
    ],
  },
  {
    slug: "institucional",
    titulo: "Institucional",
    descricao: "Organização, diretoria, registro sindical, atas, ajudas e custeios",
    icone: "Building2",
    ...permissaoDoModulo("/painel/institucional"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral do Institucional",
        resumo: "Organização, diretoria, atas, MTE, e-mails, ajudas e custeios",
      },
      {
        slug: "diretoria",
        titulo: "Diretoria",
        resumo: "Mandatos, integrantes, atas e os signatários dos ofícios",
      },
      {
        slug: "ajudas",
        titulo: "Ajudas institucionais",
        resumo: "Apoios a organizações e o cadastro de entidades apoiadas",
      },
      {
        slug: "custeios",
        titulo: "Custeio institucional",
        resumo:
          "Custeios a diretores, demitidos políticos e convidados, com autorização",
      },
      {
        slug: "lgpd",
        titulo: "LGPD: retenção e descarte",
        resumo: "Prazos de guarda, simulação do descarte, bloqueios por litígio, encarregado e política de privacidade",
      },
    ],
  },
  {
    slug: "gestao",
    titulo: "Gestão",
    descricao: "Inteligência artificial, integrações, usuários, perfis de acesso e auditoria",
    icone: "Settings",
    ...permissaoDoModulo("/painel/gestao"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral da Gestão",
        resumo: "O painel do administrador: saúde dos acessos, integrações e IA num lugar só",
      },
      {
        slug: "ia",
        titulo: "Inteligência Artificial",
        resumo: "Chave de API própria guardada cifrada, modelo, teto mensal, IA por módulo e o uso por pessoa, processo, departamento e módulo",
      },
      {
        slug: "email",
        titulo: "E-mail",
        resumo: "Os e-mails que o sistema envia, por processo, pessoa e departamento, se chegaram, e a busca pelo destinatário",
      },
      {
        slug: "usuarios",
        titulo: "Usuários e permissões",
        resumo: "Acesso ao painel, permissões por área e alçada",
      },
      {
        slug: "responsaveis",
        titulo: "Quem cuida de quê",
        resumo: "Os responsáveis por cada fila da Caixa de entrada e dos avisos de pedido novo; Outras filas e Acompanhar",
      },
      {
        slug: "retrospectiva",
        titulo: "Retrospectiva do ano",
        resumo: "Marcos do ano, cálculo, liberação e aviso da retrospectiva de cada funcionário; privacidade, perfis e piso",
      },
      {
        slug: "linha-do-tempo",
        titulo: "Linha do tempo",
        resumo: "O que mudou na Gestão, de quem foi e quando: acessos, revisão, IA, e-mail, API e os avisos do sistema",
      },
      {
        slug: "api",
        titulo: "API e webhooks",
        resumo: "Chaves de leitura para contador, Power BI e site; webhooks com assinatura e reenvio",
      },
      {
        slug: "controle-acesso",
        titulo: "Controle de acesso",
        resumo: "Agente da recepção que liga o Confluir às catracas: cadastro, código de pareamento e verificação da conexão",
      },
      {
        slug: "auditoria",
        titulo: "Auditoria das ordens",
        resumo: "Regras que o sistema confere antes de criar cada ordem",
      },
    ],
  },
  {
    slug: "noticias",
    titulo: "Comunicação",
    descricao: "Notícias, IA que resume e escreve textos, QR Codes, slides para TV, página de links e etiquetas para os Correios",
    icone: "Newspaper",
    ...permissaoDoModulo("/painel/comunicacao"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral da Comunicação",
        resumo: "Notícias, as duas áreas de IA, QR Codes e a página de links",
      },
      {
        slug: "noticias",
        titulo: "Notícias",
        resumo: "Publicar, editar e onde as notícias aparecem",
      },
      {
        slug: "resumo-ia",
        titulo: "Resumo de notícias por IA",
        resumo: "Fontes, tamanho, recorrência, prompt e geração",
      },
      {
        slug: "assistente-redacao",
        titulo: "Assistente de redação",
        resumo:
          "Política editorial, locais de distribuição, pedido de texto e as versões",
      },
      {
        slug: "qrcodes",
        titulo: "QR Codes",
        resumo: "Emitir QR dinâmico, baixar em vários tamanhos, ativo/inativo e leituras",
      },
      {
        slug: "slides-tv",
        titulo: "Slides para TV",
        resumo: "Conjuntos horizontais e verticais com logo e faixa de notícias num link público para as TVs",
      },
      {
        slug: "pagina-links",
        titulo: "Página de links",
        resumo: "O link na bio: página pública com os canais da entidade e cliques por link",
      },
      {
        slug: "etiquetas",
        titulo: "Etiquetas para os Correios",
        resumo: "Etiquetas Pimaco com o endereço dos filiados: qual comprar, folha de teste, lotes e remetente",
      },
      {
        slug: "aniversariantes",
        titulo: "Aniversariantes",
        resumo: "Parabéns por e-mail no dia ou na véspera, na hora escolhida; mensagem padrão e específicas por perfil, com IA",
      },
      {
        slug: "mala-direta",
        titulo: "Mala direta",
        resumo: "E-mail a um recorte de filiados: teste, envio ou agendamento, WhatsApp e descadastro",
      },
    ],
  },
  {
    slug: "eventos",
    titulo: "Eventos",
    descricao:
      "Inscrição, convidados, avisos por e-mail, recepção e dados dos participantes",
    icone: "CalendarDays",
    ...permissaoDoModulo("/painel/eventos"),
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral dos Eventos",
        resumo:
          "Do cadastro do evento à confirmação de presença na porta",
      },
      {
        slug: "criar",
        titulo: "Criar e publicar um evento",
        resumo:
          "Datas, lotação, overbooking, travas de inscrição e campos próprios",
      },
      {
        slug: "convidados",
        titulo: "Convidados",
        resumo:
          "Vagas guardadas para a lista da diretoria, por planilha ou uma a uma",
      },
      {
        slug: "inscricoes",
        titulo: "Inscrições e avisos",
        resumo:
          "O que o inscrito vive, como avaliar e quais e-mails o sistema envia",
      },
      {
        slug: "recepcao",
        titulo: "Recepção no dia",
        resumo: "A tela da porta: QR Code, busca por nome ou CPF e presença",
      },
      {
        slug: "dados-participantes",
        titulo: "Foto, termos e dados dos participantes",
        resumo:
          "Os três modos de foto, o que cada um exige e como atender pedidos de LGPD",
      },
    ],
  },
  {
    slug: "fluxos-publicos",
    titulo: "Fluxos públicos",
    descricao: "As telas que o trabalhador usa sem login: filiação, oposição, votação, eventos, congressos e assinatura",
    icone: "Globe",
    // Referência transversal (filiados + representação) — visível a toda a equipe.
    chave: null,
    chavesAlternativas: [],
    disponivel: true,
    artigos: [
      {
        slug: "index",
        titulo: "Visão geral dos fluxos públicos",
        resumo: "As telas públicas, quem as usa e onde a equipe acompanha",
      },
      {
        slug: "filiacao",
        titulo: "Filiação pública",
        resumo: "Do formulário público ao código, à ficha e à assinatura gov.br",
      },
      {
        slug: "oposicao",
        titulo: "Oposição à contribuição assistencial",
        resumo: "Como o trabalhador (filiado ou não) registra a oposição",
      },
      {
        slug: "votacao",
        titulo: "Votação pública",
        resumo: "A cédula das assembleias e como o votante se identifica",
      },
      {
        slug: "evento",
        titulo: "Inscrição em evento",
        resumo:
          "A página do evento, a página da inscrição e o canal Meus dados",
      },
      {
        slug: "assinatura",
        titulo: "Assinatura eletrônica",
        resumo: "O que o assinante vê no link: documento, código, assinatura e recusa",
      },
      {
        slug: "congresso",
        titulo: "Inscrição em congresso",
        resumo: "A página pública de inscrição, o link pessoal do inscrito e o que ele acompanha por ali",
      },
    ],
  },
]

export function areaAjuda(slug: string): AreaAjuda | undefined {
  return AREAS_AJUDA.find((a) => a.slug === slug)
}

export function artigoAjuda(
  areaSlug: string,
  artigoSlug: string
): { area: AreaAjuda; artigo: ArtigoMeta } | undefined {
  const area = areaAjuda(areaSlug)
  if (!area) return undefined
  const artigo = area.artigos.find((a) => a.slug === artigoSlug)
  if (!artigo) return undefined
  return { area, artigo }
}
