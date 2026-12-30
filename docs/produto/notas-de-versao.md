<!-- GERADO por scripts/gerar-notas-versao.mjs a partir de src/lib/novidades.ts. Não editar à mão: acrescente o item em novidades.ts, com o módulo (regra da ADR 0024 e do AGENTS.md), e rode `npm run produto:notas`. -->

# Notas de versão

O que mudou para quem usa o Confluir, da entrega mais recente para a mais antiga, separado por módulo. É o mesmo conteúdo do aviso "O que há de novo" dentro do sistema. O detalhe técnico de cada entrega está no histórico do git; as decisões de arquitetura, em [`docs/arquitetura/adr/`](../arquitetura/adr/LEIA-ME.md).

## 30/12/2026 — Jurídico: homologação com verbas, irregularidades, ressalvas e prazo, ligada à desfiliação

### Filiados

- Desfiliações por homologação: reúne quem teve a rescisão homologada e ainda está com o vínculo aberto na empresa. A entidade escolhe se a homologação não mexe na filiação, propõe a desfiliação ou desfilia ao salvar. De partida, ela só propõe.

### Representação Sindical

- Empregadores → aba Jurídico (nova): o resumo jurídico da empresa nos últimos 12 meses, para preparar a negociação.

### Jurídico

- Homologações: cada uma registra o resultado, as ressalvas, as verbas (no termo e devidas) e as irregularidades, com o valor recuperado. O sistema mostra o prazo de dez dias do pagamento e os dias de atraso.
- Homologações → Encaminhar a um escritório: abre o encaminhamento já preenchido com a pessoa, o empregador, as irregularidades em aberto e as ressalvas.
- Painel político (novo): rescisões, irregularidades, encaminhamentos e processos somados por período e por empregador, só em números. Avisa quando as rescisões de uma empresa aumentam e exporta para o Excel.
- Processos: informe a data do acordo ou da decisão e quantos trabalhadores a ação alcança. Os dois entram no painel político.

## 29/12/2026 — Documentos: políticas, manuais e procedimentos controlados, envio de vários arquivos e prazo de guarda; Treinamentos: turmas com ficha de presença

### Geral

- O que há de novo: o ponto no ? do cabeçalho some quando a página é aberta por qualquer caminho (aviso, busca ou menu), e fica até ela ser aberta: recarregar o painel não apaga mais o ponto.

### Meu perfil

- Treinamentos: o quadro Próximas turmas mostra data, horário e local dos treinamentos em que você está inscrito.

### Filiados

- Atendimentos: a solicitação de assunto Jurídico feita pelo portal ganhou o botão Encaminhar a escritório, para quem também tem acesso ao Jurídico. O formulário já abre preenchido.
- LGPD: a anonimização do cadastro, que dava erro, voltou a funcionar. Ela também apaga os encaminhamentos jurídicos que nunca foram enviados.

### Pessoal

- Treinamentos: agora há turmas. Marque as datas, o local e quem conduz, inclua vários funcionários de uma vez, imprima a ficha de presença e, no fim, registre quem participou. O treinamento só conta para quem estava presente, e quem entra numa turma futura é avisado.
- Treinamentos: a mesma pessoa pode fazer o mesmo treinamento mais de uma vez. Na reciclagem, o registro anterior fica no histórico e deixa de contar como vencido.
- Treinamentos: o cadastro ganhou público-alvo, objetivos, conteúdo programático, metodologia e avaliação.
- Treinamentos: cursos antigos que não apareciam no catálogo voltaram, com quem os fez. Se algum certificado deles estiver vencido, o aviso de vencimento passa a aparecer.
- Atribuições e SST: cada atividade pode ter os documentos que dizem como fazê-la. Eles aparecem também na página do funcionário que a executa, sempre na versão vigente.

### Jurídico

- Homologações: os registros vindos do sistema anterior voltaram a mostrar o nome do trabalhador não-filiado e o empregador, que estavam em branco. A busca e a exportação também passam a encontrá-los.
- Processos: as publicações do Diário de Justiça Eletrônico Nacional são buscadas todo dia pelo número do processo, e o responsável é avisado quando sai uma nova. A IA pode explicar cada uma em linguagem simples; a conferência é do advogado.
- Processos: cada um tem agora uma linha do tempo com publicações, andamentos, audiências e prazos, e um lugar para os documentos. Audiências e prazos entram no resumo diário de vencimentos. A data do prazo é a que a equipe informar: o sistema não calcula prazo processual.
- Processos: o cadastro ganhou empregador envolvido, o que se discute, valor da causa e valor obtido, também na busca e na exportação.
- Encaminhamentos (novo): registre quem a entidade manda a um escritório de advocacia, seja filiado, dependente ou não filiado. A pessoa autoriza o envio dos dados por um link ou em papel, a carta sai em PDF, e o sistema lembra de cobrar o retorno. No fim, você registra o resultado e vê os números por escritório e por empregador.

### Eventos

- Catracas (novo): na página do evento, marque em quais recepções os confirmados devem passar. Eles são cadastrados nas catracas Control iD perto do evento e apagados depois; quem cancela sai sozinho. Precisa do agente instalado na recepção.

### Ferramentas

- Documentos controlados (novo): políticas, manuais, procedimentos, instruções e formulários passam a ter código, revisão e aprovação. Quem cuida da área começa em Documentos → Regras: são 10 etapas curtas, e o sistema escreve o procedimento com as regras da entidade. Depois que ele é aprovado, aparece o botão Novo documento controlado. Alvarás, estatuto e certidões continuam como estavam, sem código nem aprovação.
- Documentos → Confirmação de leitura: quem precisa ler um documento novo passa a ser avisado no sino e por e-mail. Dá para definir um prazo para a leitura, cobrar quem falta com um botão e gerar a lista em PDF de quem confirmou, com data e hora.
- Documentos → Base de informações (novo): quem cuida da área escolhe os textos que a IA pode usar ao sugerir a redação de um documento controlado. A IA só sugere: quem escreve e aprova são as pessoas.
- Documentos → Enviar vários: guarde até 50 PDFs de uma vez. A IA lê cada um e sugere título, categoria e vigência; você confere antes de guardar. A renovação de um documento que já existe pode entrar como versão nova dele.
- Documentos → Guarda e descarte: cada categoria pode ter um prazo de guarda para as versões antigas e os documentos arquivados. Vencido o prazo, quem cuida da área decide se o arquivo é apagado, e fica um termo com a lista, o motivo e quem autorizou. Sem prazo definido, nada vence.

### Gestão

- Controle de acesso: novo sistema Control iD — direto nas catracas e leitores, com regras por recepção (grupo, foto, QR Code e antecedência). Quem já instalou o agente precisa baixá-lo e instalá-lo de novo.

## 28/12/2026 — Aquisição: cancelar o lançamento de compra do setor; Painel: a tarefa pendente abre a demanda; Demandas: situação automática e modelo no formulário; Documentos: versão vigente, arquivamento e consulta em Meu perfil

### Geral

- Painel: em Tarefas pendentes, clicar na tarefa abre a página dela em Demandas, e "abrir" leva à lista das que estão em aberto (para quem tem acesso a Demandas ou Tarefas).
- Caixa de entrada: se uma das contagens demora a responder, o sistema tenta de novo e segue sem ela. As páginas do painel não ficam mais presas esperando, e o número se completa sozinho em seguida.

### Meu perfil

- Documentos (novo): reúne os documentos que a entidade liberou para consulta, sempre na versão vigente.

### Aquisição

- Cancelar lançamento agora vale também para a compra feita pelo setor de Aquisição, e não só para a compra direta: lançada em duplicidade ou por engano, ela é cancelada junto com as ordens que não foram pagas pelo banco. Podem cancelar o comprador, quem edita compras e o Financeiro.

### Ferramentas

- Demandas: a situação agora é automática e segue as tarefas. Sem nenhuma tarefa em andamento ou concluída, A fazer; com alguma em andamento ou parte delas concluída, Fazendo; com todas concluídas, Feito. Ela aparece numa etiqueta ao lado do nome da demanda, no lugar da caixa de escolha.
- Demandas: na página da demanda, o botão Iniciar (novo) põe a tarefa em andamento; a seta ao lado a devolve para A fazer.
- Modelos e pedidos agora fica dentro de Demandas e tarefas, numa aba ao lado de Demandas e Tarefas. As tarefas e os marcos de um modelo podem ser editados (lápis na linha), e os formulários só abrem quando você clica.
- Nova demanda: a chave Criar a partir de um modelo substitui o botão Nova a partir de modelo. Escolha o modelo e a data, e a tela mostra as tarefas que serão criadas, com o prazo de cada uma.
- Tarefas: a tarefa avulsa é criada pelo botão Nova tarefa avulsa, e o formulário não fica mais aberto na tela.
- Documentos: cada documento mostra a versão que está valendo, separada das anteriores. A renovação com início futuro fica programada e passa a valer na data; e dá para voltar a uma versão anterior. Os avisos de vencimento e o procedimento das tarefas seguem sempre a versão vigente.
- Documentos: nada mais é apagado. O documento que sai de uso é arquivado, com motivo, e pode voltar; a página guarda o histórico do que foi feito. O PDF agora pode ter até 20 MB.
- Documentos: no quadro Quem vê, dá para mostrar o documento em Meu perfil para todos que usam o painel, ou restringir a leitura às pessoas e aos departamentos escolhidos. O acesso à área agora tem três níveis: consultar; criar e editar; e cuidar de categorias, acesso e arquivamento. Quem já usava a área recebeu os três.

## 22/12/2026 — Meu caixa: lembrete de quem está com dinheiro; Contratos e Ajudas: nota fiscal junto do lançamento do pagamento; Uso fora do expediente: marcar como visto

### Meu perfil

- Meu caixa: o quadro Quem está com dinheiro guarda a quem você entregou dinheiro (nome, valor e data; a pessoa não precisa de cadastro), há quantos dias, e quanto deve haver na gaveta. É só um lembrete seu: ninguém mais vê, e o saldo, o extrato e a prestação de contas não mudam. O cartão Meu caixa do Painel mostra o total que está com outras pessoas.

### Financeiro

- Auditoria das ordens: nova regra Nota fiscal que não confere, para contratos e ajudas. Começa em Aceitar com alerta e pode ser desligada ou passar a bloquear.
- Contas de caixa: a conta com dinheiro, prestação aguardando, aporte a confirmar ou despesa a reconhecer não é mais desativada; a página diz o que falta. Se o responsável não puder prestar contas, dá para acertar o saldo, com motivo, e desativar. E a conta só é reativada se a pessoa não tiver outra ativa.

### Aquisição

- Contratos: ao anexar a nota fiscal, a IA confere o valor e o CNPJ ou CPF do emitente com a ordem e avisa se a mesma nota já está em outra ordem. Se algo não bate, a tela pede para ajustar ou explicar antes de gravar, e a ordem passa pela autorização em vez de seguir direto para pagamento.
- Contratos: ao registrar um pagamento avulso, ou gerar uma única parcela, dá para anexar a nota fiscal no mesmo formulário (opcional). A parcela no valor contratado, com a nota, já segue para pagamento; sem a nota, tudo continua como antes e ela pode ser anexada depois.

### Pessoal

- Controle de ponto → Uso fora do expediente: o botão Marcar como visto, com observação opcional, tira o funcionário do aviso da caixa de entrada. A página mostra quem viu e quando, com Desfazer. O aviso volta se surgir algo novo no mês: outro dia de uso em férias ou afastamento, ou mais 4 h fora do expediente.

### Institucional

- Ajudas institucionais: a IA também confere a nota ou o recibo anexado; se não bate com a ordem, ela ganha um alerta e, quando gerada já com o documento, passa pela autorização.
- Ajudas institucionais: ao gerar uma ordem só (periodicidade Única ou uma parcela), dá para anexar a nota ou o recibo no mesmo formulário (opcional).

## 21/12/2026 — Custeio: dois níveis de acesso e convidado do cadastro de fornecedores; Retrospectiva 2026: votos nas assembleias e prazo da faixa no painel; Pergunte à IA: ocultar por 7 dias

### Geral

- Retrospectiva 2026: a faixa "Sua Retrospectiva chegou!" do painel some para quem já abriu a sua e, para todos, depois do prazo definido pela administração (padrão: 31/01/2027).
- Pergunte à IA: o x do ícone flutuante agora o oculta por 7 dias (depois ele volta sozinho), com um aviso que permite Desfazer na hora, caso o clique tenha sido sem querer.
- Retrospectiva 2026: o card dos números da entidade passa a mostrar também os votos de trabalhadores nas assembleias do ano (só o total; ninguém é identificado). Aparece depois que a administração recalcular.

### Meu perfil

- Minha diretoria: o quadro Custeios em meu nome virou Meus custeios, com os custeios de qualquer mandato e, ao clicar, as parcelas com vencimento, valor e situação.
- Conexões e atalhos: novo atalho Minha Retrospectiva 2026, para rever a sua quando quiser, mesmo depois que a faixa sair do painel.

### Filiados

- Prontuário: o filiado beneficiário de custeio institucional ganha o quadro Custeios, com as parcelas e o que já foi pago, e a linha do tempo registra o custeio submetido para autorização, autorizado, reprovado ou cancelado.

### Financeiro

- Ordens de pagamento: a ordem de um custeio que você não pode abrir mostra o custeio de origem sem link, em vez de levar a uma página não encontrada.
- Ordens de pagamento: as ordens geradas por custeio perderam o prefixo CUST- no código, inclusive as já existentes; o sufixo da parcela continua (por exemplo, 2026.1002.1610.1692-1).

### Saúde

- CAT: a leitura do PDF pela IA passa a reconhecer os arquivos gerados pelo PDFCreator, cujo texto vem embaralhado, e lê esses PDFs pela imagem. Antes saíam nome, CPF, CNPJ e datas errados. O número da CAT do eSocial lido pela imagem não perde mais um zero.

### Ferramentas

- Projetos: nas despesas do projeto, o custeio que você não pode abrir aparece com o código, sem link.

### Institucional

- Custeio institucional: dois níveis de acesso. Quem tem só Lançar e editar vê os custeios que cadastrou (lista, quadros, CSV e página de cada um); com a nova permissão Ver os lançamentos de todos, vê os de qualquer pessoa. Quem autoriza vê todos. Quem já usava o custeio recebeu a permissão nova, e as Finalidades só se editam no nível superior.
- Custeio institucional: o tipo de beneficiário Filiado (demitido político) passa a se chamar Filiado.
- Custeio institucional: o Convidado externo sai do cadastro de fornecedores, com busca por nome ou CPF, e usa o Pix e as contas de lá. Cadastrar convidado grava a pessoa como fornecedor pessoa física (ou reaproveita o CPF que já está lá) e volta ao Novo custeio com ela escolhida. O botão Convidados saiu da lista.
- Custeio institucional: o custeio submetido entra na caixa de entrada de quem autoriza (Custeios aguardando sua autorização, com o atalho para a lista filtrada) e sai dela quando é decidido; os vencidos (primeiro vencimento já passado) e os parados há mais de 7 dias aparecem à frente, em destaque. O aviso Custeio institucional submetido para autorização pode chegar por e-mail, Telegram ou celular, conforme Meu perfil → Avisos.
- Custeio institucional: pelo Telegram, o aviso do custeio submetido chega com Autorizar e Reprovar (o motivo vai numa resposta ao bot), e o /pendencias lista os custeios que esperam por você. Autorizar gera as ordens de pagamento como na tela.
- Custeio institucional: o link Editar contato e contas, ao lado do convidado na página do custeio, corrige o telefone, o e-mail, a conta e a chave Pix dele sem precisar de acesso a Aquisição.
- Custeio institucional: a página do custeio mostra quando ele foi submetido para autorização, e o alerta de custeio esperando autorização há mais de 7 dias conta dessa data; anexar a formalização depois não reinicia o prazo.
- Custeio institucional: quem lançou o custeio também é avisado quando o Financeiro cancela a última ordem de pagamento dele (o custeio fica cancelado) e quando reabre uma ordem (o custeio volta a autorizado).
- Custeio institucional: o código do custeio perdeu o prefixo CUST- e segue o padrão das outras origens de pagamento (por exemplo, 2026.1002.1610.1692). Os custeios já lançados também mudaram; a busca pelo número continua achando.
- Custeio institucional: quem lançou o custeio recebe no sino o aviso de que ele foi autorizado, reprovado (com o motivo) ou cancelado por outra pessoa, com o link para ele; por e-mail, Telegram ou celular, se marcar o aviso em Meu perfil → Avisos.

### Gestão

- Retrospectiva do ano: novo campo Faixa no painel até, que define o último dia do aviso no painel (em branco, 31 de janeiro do ano seguinte).

### Manual

- Custeio institucional: novas seções Quem vê o quê e Onde o custeio aparece para o beneficiário; Convidados refeita para o cadastro de fornecedores. Prontuários e Meu perfil explicam os quadros de custeio.
- Gestão → Retrospectiva do ano: explica até quando a faixa fica no painel e onde rever a retrospectiva depois.
- Introdução → Suporte: explica o prazo de 7 dias e o Desfazer do ícone do Pergunte à IA.
- Gestão → Retrospectiva do ano: explica os números da entidade e como os votos são contados.

## 19/12/2026 — Retrospectiva 2026 dos funcionários; Filiados: verificar filiação por lista; Meu perfil: lembrete do contato de emergência; Votações: Reunião de trabalhadores, com resultado lançado pela ata, e cadastro guiado

### Geral

- Retrospectiva 2026: quando a administração liberar, cada funcionário vê no painel, em formato de stories, como foi o seu ano no sindicato: tempo de casa, os números da entidade, o seu ano em números, curiosidades, o marco da categoria e o seu perfil do ano. É privada: só você vê a sua. No último card dá para baixar ou compartilhar a imagem do perfil, sem números, com o seu nome e o da entidade só se você marcar.

### Meu perfil

- Avisos: novo aviso Sua Retrospectiva do ano liberada, para receber por Telegram, e-mail ou celular (no sino ele chega sempre).
- Quem trabalha na entidade e ainda não tem contato de emergência vê um aviso no topo do perfil; o link Cadastrar desce até o cartão Contatos de emergência, e o aviso some assim que o primeiro contato é salvo.
- Faltas justificadas: o histórico passa a mostrar a observação que você escreveu no pedido (ela era gravada, mas não aparecia). Nas faltas antigas do sistema anterior sem motivo, a coluna diz "Não informada no sistema anterior".
- Faltas justificadas no celular: o comprovante anexado aparece na própria linha ("abrir o arquivo"), junto com os botões Anexar comprovação e Cancelar, logo abaixo da justificativa — antes ficavam em colunas fora da tela, e parecia que o arquivo não tinha sido gravado.
- Ponto: compensação do banco de horas — peça para não vir o dia inteiro ou parte dele, abatendo o saldo positivo do banco. Vai para o coordenador do departamento ou o Pessoal autorizar; o pedido feito depois do dia vai com o aviso de que foi informado depois, e sem saldo positivo a página avisa que o banco pode ficar negativo.

### Filiados

- Verificar filiação por lista: novo cartão em Filiados. Suba uma lista de pessoas (planilha, CSV, PDF, foto ou Word) e a IA lê o arquivo; o sistema procura cada pessoa pelo CPF, pela matrícula ou pelo nome com o nascimento e mostra, linha a linha, quem é filiado, quem está em filiação ou desfiliação, quem tem cadastro sem filiação ativa e quem não foi encontrado, com link para o cadastro e planilha do resultado. Quem foi achado só pelo nome aparece para conferir. O resultado é apagado sozinho 90 dias depois do envio.
- Atualizar cadastros por lista: aceita também documentos do Word (.docx e .doc), ODT e RTF.

### Representação Sindical

- Votações: a modalidade Reunião de colaboradores passa a se chamar Reunião de trabalhadores, em todas as telas, no portal, nos comprovantes e nos relatórios.
- Votações: a Reunião de trabalhadores ganhou o cartão Resultado da reunião, na aba Apuração, para lançar pela ata os presentes e os votos de cada opção. A soma de cada pergunta não passa dos presentes, a tela mostra quantos não votaram, e a apuração só encerra com a ata anexada; o resultado congela com hash e entra no resultado da rodada.
- Votações: a Reunião de trabalhadores pode ser editada e excluída até a apuração ser encerrada, mesmo depois da data, e com o período da rodada encerrado ainda dá para Cadastrar reunião já realizada. Numa rodada só de reuniões, as perguntas mudam até o primeiro resultado lançado.
- Votações: os Dados da rodada, com nome e período, saíram da aba Divulgação e ficam no alto da Visão geral, com o botão Editar rodada.
- Votações: novo cadastro guiado, uma pergunta por tela: tema e fontes da campanha, nome e período da rodada, tipos de assembleia, edital, perguntas com opções prontas (Aprovo / Rejeito / Abstenção, Sim / Não…), lista de aptos quando há votação online, e cada assembleia. Data fora do período da rodada? A tela oferece ajustar o período. Reunião que já aconteceu segue direto para o resultado e a ata. No fim, a revisão aponta o que falta, com o botão Resolver.
- Votações: cada etapa do cadastro guiado já fica gravada. A rodada com o básico faltando (período, perguntas, opções, aptos da votação online ou assembleias) mostra o aviso Cadastro incompleto, com o botão Continuar no cadastro guiado, e o selo aparece também na linha do tempo da campanha. Na página da campanha há o botão Nova rodada guiada; o cadastro completo, de uma vez, continua disponível.
- Votações: o alto da rodada e o da assembleia mostram a lista do que falta, com o link Resolver em cada item. Além do básico, entram assembleia sem data ou fora do período, presencial com urnas sem urna ou sem mesário ativo e, como atenção, votação online sem edital, aptos repetidos, sala virtual sem data ou hora e assembleia fechada sem apuração encerrada. O painel de Votações troca os avisos soltos de sem assembleia, sem perguntas e sem aptos (este último aparecia até em rodada só de reuniões) por um alerta Cadastro incompleto, com o botão Completar.
- Votações: no cadastro guiado, a rodada pode nascer sem período (Ainda não sei: definir pela primeira assembleia); a primeira assembleia gravada define o período.

### Pessoal

- Faltas justificadas: a lista Faltas do ano e a página das faltas de cada funcionário mostram a observação do pedido abaixo da justificativa; as faltas antigas sem motivo aparecem como "Não informada no sistema anterior".
- Controle de ponto: atalho Compensações, com os pedidos de compensação do banco de horas para autorizar ou recusar (o coordenador decide pela equipe, na aba Coordenação). O dia inteiro autorizado vira a ausência Compensação de banco de horas; o pedido informado depois do início, e a justificativa do mês com o motivo Compensação sem pedido prévio, aparecem com alerta.
- Controle de ponto: a ausência Compensação de banco de horas agora desconta do banco. Antes, ela casava com a abreviação COMPE do Secullum nas ocorrências que abonam e o dia saía abonado; vale para os meses recalculados daqui em diante.
- Controle de ponto → Compensações: a gestão do Pessoal pode desfazer uma compensação do banco de horas já autorizada, antes ou depois do dia, com o motivo. A ausência do dia sai, a pessoa é avisada e o pedido fica como "Desfeita pelo Pessoal".

### Gestão

- Retrospectiva do ano: nova página para cadastrar os marcos da categoria, calcular, liberar e avisar os funcionários. A página mostra só totais, nunca a retrospectiva de alguém.

### Manual

- Gestão: nova seção Retrospectiva do ano, com o que conta em cada perfil, o piso e a privacidade.
- Votações: nova seção Resultado da reunião de trabalhadores, e O que trava, e quando explica a exceção da reunião.
- Votações: Montar uma votação explica o cadastro guiado, o aviso Cadastro incompleto e a lista O que falta numa rodada.

## 15/12/2026 — Caixa de entrada por responsável; Área do associado: textos fiéis à regra e canais certos; Manual: as viagens de uma pessoa

### Geral

- Caixa de entrada: as filas que têm outro responsável ficam recolhidas em "Outras filas que você pode ver", fora do número e do lembrete, com o botão Acompanhar para trazê-las de volta.

### Filiados

- Área do associado: se outra pessoa salvar a mesma parte enquanto você edita, o seu Salvar é recusado com o nome de quem salvou e quando, em vez de gravar por cima. O Salvar só acende quando há mudança, e sair da página com alteração não salva (link, menu ou Sair) pede confirmação; o Ver como o associado pede para salvar antes.
- Área do associado: cada cartão mostra as últimas 5 alterações da parte — quem fez, quando e o que mudou, com os nomes das opções. Quem tem acesso à Auditoria vê também Ver histórico, com tudo; na Auditoria, essas mudanças aparecem como Área do associado (partes do portal), com o texto inteiro em ver tudo.
- Área do associado: com o Primeiro acesso exigido, ligar o aceite do termo ou acrescentar um dado obrigatório pede confirmação e diz o que passa a ser pedido. Ver o primeiro acesso dele, sem nada a pedir, diz Não pede nada agora, em vez de afirmar que o associado já aceitou o termo.
- Área do associado: os cartões do Atendimento, de O sindicato e do Portal inteiro avisam quando uma combinação deixa o associado sem canal no portal — e, nesses casos, o portal mostra os contatos da entidade (e-mail, site e telefones das sedes). Com o Atendimento desabilitado, o aviso diz que quem está em processo ainda vê a conversa no acompanhamento.
- Área do associado: Convênios e Hospedagem avisam Fora do menu agora quando saem do menu do associado por falta de convênio vigente ou de hotel que aceite pedido, e a ajuda dos atalhos da barra do celular diz o que fica de fora e o que continua. Quando não dá para conferir o que está em uso ou ler a configuração, o cartão e o topo da página avisam, e o cartão no painel de Filiados deixa de dizer Tudo habilitado.
- Área do associado: Meu cadastro cita a conta bancária e a mudança de emprego e diz o que acontece com cada uma em pausa; Cadastrar conta bancária já começa ligada (a conta só vale depois que o Financeiro confirma). Em Minha filiação, a opção passa a se chamar Formulário para pedir a desfiliação pelo portal e, desligada, o pedido é recusado também para quem estava com a página aberta.
- Área do associado: Eventos diz que suspender ou desabilitar vale só para o portal (a página pública e a da inscrição pelo e-mail continuam), e o lembrete da véspera explica que, desligado ali, os confirmados continuam recebendo o e-mail — menos quem desligou os e-mails de Eventos nas preferências do portal, que agora é respeitado. O Portal inteiro lista o que continua saindo por e-mail fora do ar. Sem a Área do associado ativada na instalação, a página diz isso sem termos técnicos.
- Acompanhamento e ficha do filiado: avançar de Desfiliação não informada à fonte para aguarda fonte com Avisar o filiado marcado mostra antes a caixa O trabalhador será avisado por e-mail (no lote, com a quantidade), e o e-mail de empresa informada sai também com o portal fora do ar. Em Área do associado › Minha filiação, a nova opção E-mail quando a empresa for informada da desfiliação desliga o e-mail e a caixa.
- Área do associado › Contribuição assistencial: nova opção E-mail do filiado sem e-mail entra direto no cadastro, ligada como antes (o e-mail vai para a ficha assim que nome e nascimento conferem, antes de o código ser conferido). Desligada, o e-mail que o filiado ativo sem e-mail informa ao entrar na Oposição vale só para ela e chega em Pedidos do portal como E-mail a confirmar (Oposição); até lá, a Oposição não mostra o cadastro, nem a fonte e a matrícula da ficha, e mostra só as oposições desse e-mail (o registro do mesmo CPF feito por outro acesso não aparece nem é refeito por ela), sem o Não quero me opor. A equipe confere com a pessoa e confirma (o e-mail vai para a ficha e abre a Área do associado e as votações) ou arquiva; as duas ações pedem confirmação numa caixa de advertência, e arquivar corta o acesso na hora e impede usar o mesmo e-mail de novo para a ficha. Na avaliação, o checklist mostra a situação de agora desse e-mail, e a oposição sem o e-mail confirmado fica fora da aprovação em lote.
- Visualizar área: para quem ainda não está ativo, a faixa explica que a pessoa não vê este portal (em processo, vê só o acompanhamento) e, na filiação coletiva, aponta Minha filiação, onde fica o link de desistência.
- Cobranças da contribuição: com a Contribuição desabilitada ou o portal fora do ar, uma faixa avisa antes de gerar, e o resultado da geração e da baixa diz por que ninguém foi avisado, em vez de só 0 avisado(s).
- Atendimentos: com o portal fora do ar, a solicitação avisa que a resposta fica guardada e nenhum e-mail sai; com o envio pelo portal parado, Responder e concluir não promete reabertura. O cartão Portal inteiro, na Área do associado, avisa das solicitações em aberto.
- Convênios: com a parte Convênios desabilitada na Área do associado, a lista avisa que o associado não vê nenhum convênio, a ficha deixa de dizer que ele vê, e o cadastro e a edição avisam que convênio novo não é anunciado. Ficha de filiação e e-mail de aprovação: com a Carteirinha desabilitada, não se diz mais que ela está no portal.

### Representação Sindical

- Filiação coletiva: o link de desistência fora do prazo avisa quando o pedido pelo portal está pausado e dá o contato da entidade; depois de reverter um processo, o link diz que não está mais disponível também após o prazo; e, depois da desistência, a página só diz que o comprovante foi por e-mail quando ele saiu de fato.

### Hospedagem

- Mapa de hóspedes: com a lista de espera parada na Área do associado, Cancelar reserva avisa que a vaga só é oferecida quando a Hospedagem e o portal voltarem.

### Eventos

- Confirmação de presença: o "vou" só é aceito enquanto a pergunta está aberta no evento — desmarcar a confirmação ou adiar a abertura vale também para quem estava com a página aberta; o "não vou" passa sempre. Ao reabrir as inscrições com Eventos ou o portal parados na Área do associado, a confirmação diz que só o link público volta a aceitar inscrições.

### Comunicação

- Notícias: a frase abaixo de Publicar notícia diz o que vai acontecer de fato — com a parte Notícias desabilitada na Área do associado, a notícia fica guardada e ninguém é avisado, nem quando a parte voltar; com o aviso no sino desligado, ela aparece no portal sem avisar.

### Gestão

- Quem cuida de quê: nova página para a administração nomear os responsáveis por cada fila da Caixa de entrada, por área ou por fila. A fila com responsável vai só para ele, na Caixa e nos avisos de pedido novo; sem responsável, continua indo para todos com acesso.

### Portal do associado

- Antes de concluir o primeiro acesso, os caminhos para falar com o sindicato (Votação, Privacidade e dados, comprovante da oposição, tela de erro e o artigo de boas-vindas da Ajuda) levam aos canais de O sindicato, e não ao Atendimento, que só abre depois. Quando levam ao Atendimento, o formulário já vem aberto.
- Atendimento: o endereço antigo do pedido de desfiliação leva a Minha filiação, onde o pedido sai com o motivo e não se repete. Quem chega de outra página com um assunto que a entidade não oferece encontra Outro assunto ou escolhe o assunto; o formulário nunca vem com Saúde marcado por engano.
- Acompanhamento da filiação: as confirmações e os erros não se repetem ao recarregar a página, e a desistência da filiação coletiva mostra a data e o protocolo conferidos no cadastro. Sem o Atendimento disponível, o cartão Fale com a entidade abre com um aviso de que o atendimento pelo portal não está habilitado, mostra as conversas só para leitura e aponta os canais da entidade.
- Meu cadastro e primeiro acesso: e-mail salvo com erro óbvio de digitação (ponto repetido, ponto no fim) é gravado já corrigido, sem ser tratado como troca do e-mail de acesso. E-mail ou CEP fora do padrão aparece com uma dica embaixo do campo, e a dica dos e-mails diz que dá para trocar o e-mail de acesso ali mesmo, com um código enviado ao novo endereço.
- Privacidade e dados e primeiro acesso: se o registro do aceite do termo falhar, o portal pede para tentar de novo, em vez de dar o aceite como feito. No primeiro acesso, depois de cada passo concluído, o foco vai direto para o passo seguinte.
- Meu cadastro: mudança de emprego ou de lotação vai pelo cartão próprio, e Avisar que algo mudou fica para aposentadoria e matrícula; com a página em pausa, a mudança já informada continua à vista. Com o primeiro acesso pendente, pedir a conta bancária e informar mudança de emprego esperam por ele (o aviso no topo leva até lá); cancelar um pedido de conta continua possível. A Ajuda ganhou a seção Conta bancária.
- Portal fora do ar: as páginas que continuam abertas ganham, no topo, Ver o que continua disponível (volta à página com os canais da entidade) e, no fim, a lista Continua disponível (com Minhas reservas e Minhas inscrições sempre — mesmo sem hotel aceitando pedidos e com Hospedagem ou Eventos desabilitados —, para cancelar o que já foi pedido), e quem já estava com o portal aberto vê a mudança ao abrir outra seção, sem recarregar.
- Hospedagem: o aviso do cupom emergencial feito pelo hotel e o de reserva confirmada pela equipe chegam ao sino mesmo com a Hospedagem fora do portal. Eventos: quando a entidade não permite cancelar pelo portal, o e-mail da inscrição confirmada e o lembrete da véspera pedem para avisar o sindicato.
- Ajuda: Como entrar diz que o código vai para os e-mails do cadastro (o pessoal e o da empresa) e que quem está com filiação, filiação coletiva ou desfiliação em andamento também entra para acompanhar. O artigo de desfiliação descreve as duas etapas depois do pedido.
- Leitor de tela: avisos fixos (pausa de uma parte, recado do sindicato, primeiro acesso, Minha situação) não interrompem mais a leitura; o título da tela de entrada é lido como título da página; e, no computador, o menu lateral é anunciado como região de navegação.
- Celular: botões pequenos ganharam área de toque de 44 px — Concluir o primeiro acesso, Sair e Enviar no acompanhamento, os Voltar da Oposição, Baixar meus dados e Enviar foto.
- Oposição: o filiado com e-mail fora do padrão no cadastro, que informa um e-mail novo para receber o código, agora entra com o código recebido. Antes, o e-mail novo não ficava gravado no cadastro e qualquer código era recusado como inválido ou expirado.
- Oposição: nas campanhas sem vídeo, as instruções e a pergunta frequente Mudei de ideia não mandam mais usar o botão Não quero me opor, que só aparece na tela do vídeo. Quem já tinha lido as instruções de uma campanha sem vídeo e ainda não confirmou a oposição lê a versão nova antes de seguir.

### Manual

- Gestão: nova página Quem cuida de quê.
- Notícias: Erros comuns diz que corrigir a manchete já atualiza o aviso no sino e que publicar de novo manda um segundo aviso a todos. Termos: o erro do resumo O que mudou explica que só o resumo ficou de fora e indica avisar o suporte.
- Viagens › Atendimento: nova seção sobre o cartão Viagens e hospedagens — o quadro por ano e as últimas viagens de uma pessoa, onde ele aparece (ficha do diretor, página do funcionário e Minhas viagens) e quem vê os valores.
- Oposição (página pública e Contribuição assistencial do portal): campanha sem vídeo não tem o botão Não quero me opor; quem não quer se opor não precisa registrar nada.

## 11/12/2026 — Nome do filiado abre o cadastro nas listas

### Geral

- Impressão: o aviso de uso fora do horário de trabalho não sai mais no papel.

### Meu perfil

- Contatos de emergência: quem trabalha na entidade cadastra, corrige e remove as pessoas que devem ser avisadas se passar mal ou se acidentar no trabalho.

### Filiados

- Inadimplentes: o nome do filiado abre o cadastro dele direto, na lista de faltas e na de quem veio sem desconto.
- Nas outras listas também: Cadastros pendentes, Atendimentos (pedidos do portal), Direitos (benefício de hospedagem e efeitos suspensivos), Receitas › Controle de envio (inclusões e exclusões de desconto) e Histórico das receitas — clicar no nome abre o cadastro.
- Atendimentos registrados e Prontuários: o nome do filiado passa a abrir o cadastro (antes abria o prontuário, que continua a um clique, dentro do cadastro).
- Área do associado: o efeito de desabilitar Eventos ou Hospedagem diz o que continua no Início do associado (inscrições e reservas dos próximos 30 dias e pedidos em aberto, com o caminho para cancelar).

### Representação Sindical

- Participantes do congresso e conciliação dos aptos da filiação coletiva — clicar no nome do filiado abre o cadastro dele, para quem tem acesso a Filiados.
- Votações: aptos da rodada, votantes da assembleia e votos em separado (urnas e apuração) — clicar no nome abre o cadastro do filiado, para quem tem acesso a Filiados (o cadastro é achado pelo CPF; quem não é filiado continua só com o nome).

### Financeiro

- Contas bancárias › Alterações — clicar no nome do filiado abre o cadastro dele, para quem tem acesso a Filiados.
- Ordens de pagamento: o favorecido que é filiado (reembolso ou custeio) abre o cadastro, na lista e na ficha da ordem, para quem tem acesso a Filiados.

### Aquisição

- Fornecedores: busca rápida no painel — ao digitar o nome fantasia, a razão social ou o CPF/CNPJ (com ou sem pontos), os fornecedores aparecem na hora, com o documento e a situação; clique para abrir o cadastro ou tecle Enter para ver todos na lista.
- Avaliações e Aprovar: o Extrato (PDF) da ordem abre para quem avalia ordens mesmo sem acesso ao Financeiro (antes caía em "sem acesso"), enquanto a ordem está em autorização ou quando foi você quem a decidiu. Em Aprovar, cada ordem ganhou o link Extrato (PDF), ao lado de Ver a compra. Nas páginas do contrato e do custeio, quem não tem o Financeiro abre o extrato da ordem em vez de cair em "sem acesso".

### Pessoal

- Funcionários → Relatório: no Resumo, a barra de departamento agora bate com o filtro que aplica (quem está em dois departamentos conta nos dois) e as faixas de tempo de casa também filtram; o salário-base e as férias contam só quem está ativo. Novo filtro por anos de casa e opção "Mês corrente" no aniversário (o modelo de aniversariantes acompanha o mês). O mês do plano de saúde aparece nas colunas de valor, no resumo e na impressão, e a tela avisa se a conta do plano não puder ser feita. Na impressão, os textos longos quebram linha em vez de serem cortados.
- Funcionários → Relatório: a impressão ficou pronta para papel. O topo diz o recorte usado (situação, filtros e ordem), quem emitiu e quando; com mais de cinco colunas a folha sai deitada, o cabeçalho da tabela se repete em cada página, nenhuma linha se parte entre páginas e o rodapé numera as páginas. O resumo sai mais compacto, sem as instruções da tela.
- Funcionários → Relatório: nos filtros de lista (lotação, cargo, departamento, função, jornada, nível, estado civil, escolaridade…) dá para marcar mais de um valor. Filtros novos por função, estado civil, escolaridade, nível salarial, faixa de salário-base e período de desligamento (que já inclui quem saiu). Novo atalho Pendências de cadastro, com a coluna do que falta preencher (CPF, estado civil, jornada, departamento, nível, nascimento de dependente…) e ordem por quem tem mais pendências; também dá para ordenar por salário-base e por desligamento.
- Funcionários → Relatório: novo botão Exportar Excel. A planilha sai com as colunas e filtros marcados na tela, datas como datas, salário e valores do plano como números (prontos para somar), matrícula com o zero à esquerda e filtro no cabeçalho, mais uma aba Recorte dizendo o que foi exportado, quando e por quem. O CSV continua disponível.
- Funcionários → Relatório: clique no título de qualquer coluna da tabela para ordenar por ela; clique de novo para inverter. Números e datas ordenam como números e datas (tempo de casa pelos meses), quem está sem o dado fica no fim, e a ordem vale para a impressão, o Excel e os modelos salvos.
- Funcionários → Relatório: a tabela rola dentro do próprio quadro e o cabeçalho das colunas fica sempre à vista; a barra de rolagem lateral também fica logo abaixo das linhas. Na impressão, nada muda.
- Funcionários → Relatório: a busca livre procura também em função, lotação, departamento, e-mails, WhatsApp, jornada e nível. Com várias palavras, cada uma precisa aparecer ("ana sede" acha a Ana lotada na Sede); CPF e telefone funcionam com ou sem pontos, traços e parênteses.
- Funcionários → Relatório: dá para escolher a ordem das colunas. Em Colunas, a faixa Ordem na tabela tem setas para mover cada coluna para a esquerda ou a direita; as recém-marcadas entram no fim e Voltar à ordem padrão desfaz. A ordem vale para a impressão, o Excel, o CSV e os modelos salvos.
- Funcionários → Relatório: colunas novas de ASO (último exame, vencimento e situação), cidade, bairro e endereço completo, treinamentos feitos e conta bancária (só se há conta e o banco). Filtros por cidade e por situação do ASO, e o atalho Exames (ASO), que mostra primeiro quem está sem ASO ou com ele vencido ou vencendo.
- Ficha do funcionário: novo cartão Contatos de emergência — nome, telefone com DDD e parentesco de quem avisar em caso de acidente ou urgência no trabalho, até 5 por pessoa; no celular, um toque no telefone liga. Os que o próprio funcionário cadastrou aparecem marcados "informado pelo funcionário". No relatório de funcionários, nova coluna Contato de emergência (grupo Contato e modelo Contatos) e filtro com ou sem contato, para ver quem ainda não tem nenhum.

### Saúde

- CATs, Atendimentos, Agenda e representantes da CIPA — clicar no nome do filiado abre o cadastro dele, para quem tem acesso a Filiados.
- Ficha do assistido: quando ele é filiado, o nome no topo abre o cadastro dele, para quem tem acesso a Filiados.

### Veículos

- Ficha do veículo: o botão Inativar veículo fica na mesma fileira das outras ações, em vez de sozinho e esticado embaixo.

### Hospedagem

- Últimos cupons, Mapa da noite e Não comparecimentos — clicar no nome do filiado abre o cadastro dele, para quem tem acesso a Filiados.

### Jurídico

- Homologações e Processos — clicar no nome do filiado abre o cadastro dele, para quem tem acesso a Filiados. Na homologação de um filiado, a etiqueta Filiado também abre o cadastro.

### Cessão de espaços

- Pedidos: o solicitante, na lista e na ficha do pedido — clicar no nome abre o cadastro do filiado, para quem tem acesso a Filiados (o cadastro é achado pelo CPF; quem não é filiado continua só com o nome).

### Eventos

- Inscrições, Convidados e Certificados — clicar no nome do filiado abre o cadastro dele, para quem tem acesso a Filiados.

### Ferramentas

- Ofícios: os filiados citados no ofício — clicar no nome do filiado abre o cadastro dele, para quem tem acesso a Filiados.

### Institucional

- Integrantes e liberações da diretoria e beneficiário do custeio (lista e ficha) — clicar no nome do filiado abre o cadastro dele, para quem tem acesso a Filiados.

### Portal do associado

- Entrada com CPF e senha: passa a valer também a senha criada depois de entrar pelo código que chegou no e-mail da empresa. Em Meu cadastro, ao mexer nos e-mails, um aviso diz quando a senha com que você entrava deixa de valer e como criar outra — inclusive quando você salva pelo primeiro acesso.
- Eventos e Hospedagem fora do portal: as suas inscrições, reservas e pedidos por vir continuam na página, com o caminho para cancelar o que ainda se cancela (e o envio da foto, quando o evento pede); os dos próximos 30 dias aparecem também no Início, com uma nota.
- Minha filiação: o pedido de desfiliação é aceito mesmo quando o Atendimento não oferece o assunto Cadastro, e o Acompanhar leva direto ao pedido. Quem perdeu o prazo de desistência da filiação coletiva é levado a Minha filiação para pedir a desfiliação.
- Esqueci minha senha: a senha nova vale na entrada por CPF mesmo quando o código chegou no e-mail da empresa e ainda havia uma senha antiga no outro e-mail — vale sempre a última senha criada.

## 10/12/2026 — Plano de saúde no relatório de funcionários, e-mails bloqueados e campos de formulário iguais

### Geral

- Formulários e filtros: listas de escolha, caixas de texto e campos passam a ter a mesma altura, o mesmo canto e o mesmo fundo em todo o sistema (antes, na mesma linha, uns eram mais altos ou mais escuros que outros). Ao navegar com a tecla Tab, o campo em foco agora ganha o contorno laranja — em muitas listas de escolha nada indicava onde se estava. Os botões Buscar e Limpar dos filtros ficaram da altura dos campos.
- Quando o servidor fica fora do ar, o endereço da entidade passa a mostrar "Sistema temporariamente indisponível", com o pedido de tentar de novo em alguns minutos. Antes aparecia "Organização não encontrada", como se o endereço estivesse errado, e a mensagem continuava por mais um minuto mesmo depois de o servidor voltar.
- Busca das listas no celular: o campo de busca não encolhe mais até sobrar só a lupa quando divide a linha com filtros (era o caso de Pessoal → Funcionários); o que não cabe desce para a linha de baixo.
- Selos de situação: a mesma situação tem a mesma cor em todo o sistema — verde para concluído (pago, aprovado, assinado), amarelo para o que aguarda alguém, azul para o que está em andamento e vermelho para problema (recusado, vencido). Antes, a mesma situação aparecia com fundo numa tela e sem fundo em outra, e algumas (fatura aberta, negociação em curso) usavam o laranja dos botões.
- Textos miúdos de gráficos, calendários, cronogramas e contadores passam a ter no mínimo 11 px; havia rótulos de 9 e 10 px, difíceis de ler no celular.
- Documentos em PDF (ofícios, extratos, RPA, avisos de férias, ordens de compra, relatórios e os demais) passam a usar a mesma gama de cinzas e cores, em vez de uma diferente em cada documento.
- Tabelas largas no celular: a borda do lado que ainda tem colunas esmaece, mostrando que dá para arrastar a tabela para o lado.
- Confirmações que ainda usavam a caixa cinza do navegador (apagar atalho de filtro, arquivar envio do RH, finalizar ofício, enviar avisos da votação, encerrar oposições e outras) passam a usar a janela do sistema, com o verbo da ação no botão.
- Motivo obrigatório que faltou (devolver uma ordem, recusar um pedido, não reconhecer uma despesa, negar um agendamento de veículo) aparece em vermelho junto do campo, em vez de uma caixa do navegador.
- Botões só com ícone (editar, limpar, subir, apagar…) mostram o nome logo ao passar o mouse e também ao chegar neles pelo teclado.
- Enquanto uma ficha, uma lista ou um formulário carrega, aparece o desenho daquela tela, e não mais o da página inicial do módulo (Pessoal, Financeiro, Institucional, Representação, Gestão e Cessão de espaços).
- Listas vazias ("Nenhum…", "Sem…") passam a aparecer do mesmo jeito na maior parte das telas, e as abas e alternadores (Extrato/Lista nas Ordens, período em Aquisição, áreas da Diretoria, anos nas fichas do Pessoal) ganham um desenho só.
- Avisos de "salvo", "enviado" e de atenção passam a ter a mesma cor de fundo em todas as telas, de acordo com o tipo (verde para concluído, amarelo para atenção, azul para informação).
- Tabelas e botões que ainda tinham desenho próprio (plano de saúde, acertos e uso fora do expediente do ponto, auditoria, temas de acordos, congressos, envio de contribuições, entre outras) passam a seguir o padrão: o mesmo tamanho de letra, o realce ao passar o mouse e o foco pelo teclado.
- Listas no celular: filiados, funcionários, ordens (visão lista), solicitações de viagem e agendamentos de veículo passam a aparecer em cartões — o nome ou código em cima e cada dado com o nome da coluna ao lado —, sem precisar arrastar a tabela para o lado.
- Números de destaque das páginas de Financeiro, Hospedagem, Veículos, Cessão de espaços, Jurídico, Saúde e Aquisição passam a ter o mesmo desenho e a mesma grade, que se ajusta à quantidade de números na linha.
- Os números de destaque das telas internas (votações, eventos, contratos, projetos, demandas, ofícios, ajudas, custeios, diárias, CIPA, painel de saúde, e-mails e IA da Gestão, ficha do veículo e do condutor) passam a ter o mesmo desenho dos números das páginas de cada módulo.
- Site confluir.online: página inicial nova, que mostra o sistema por dentro — a fila de pendências do dia, o que cada público encontra (diretoria, filiados e hotéis) e os 16 módulos.

### Meu perfil

- Meu caixa: o extrato ganhou a entrada Devolução de compra — o dinheiro de uma compra em dinheiro cancelada pelo vendedor, que volta ao caixa.

### Filiados

- Prontuário: as CATs (comunicações de acidente de trabalho) ligadas ao filiado aparecem na linha do tempo, na data do acidente, com o número e o empregador. Diagnóstico e lesão ficam só em Saúde › CAT. As 1.911 CATs já ligadas entraram no prontuário; desligar a CAT do filiado tira a nota.
- Ficha do filiado: o e-mail que o provedor rejeitou de vez (endereço inexistente, caixa bloqueada, spam) aparece com o selo "bloqueado" e um aviso: o sistema não manda mais nada para ele, nem o código de acesso. Troque em Editar pelo e-mail atual da pessoa.
- Saúde dos cadastros: novo apontamento "E-mail bloqueado para envios", com coluna na saúde por fonte pagadora. Como os outros, o nível (pendência, apontamento ou normal) se ajusta na configuração.
- Cadastro: os e-mails da ficha, do vínculo e os outros e-mails do filiado passam a ser guardados sempre em minúsculas e sem espaço nas pontas; os que estavam com maiúscula ou espaço sobrando foram acertados.
- Prontuário: passa a registrar sozinho a filiação feita em Novo filiado; o que a equipe muda em Editar cadastro (nome, e-mails, telefones, endereço, nascimento, forma de recebimento), com o valor antes e depois; a conta bancária incluída, alterada ou excluída pelo painel (sem os números da conta); o pedido de não receber comunicados e a volta, por qualquer caminho (link do e-mail, portal ou secretaria); e o efeito suspensivo concedido ou revogado em Direitos, com a justificativa.

### Representação Sindical

- Congressos: "Levar ao …" e "Importar planilha" dizem quem não entrou e por quê (base não cadastrada no destino, CPF inválido). Antes, quando os eleitos ficavam de fora por problema, a mensagem dizia "todos já estavam lá".
- Congressos: "Levar ao …" cria no congresso da etapa seguinte as bases dos eleitos que ainda não existem lá, com o mesmo nome e tipo, e diz quais criou. Antes, o eleito de uma base que faltava ficava de fora.
- Congressos › Creche: a mesma criança (mesmo nome e data de nascimento) não é inscrita duas vezes, nem quando pai e mãe participam; a mensagem diz quem já a inscreveu.
- Congressos › Logística e custos: reabrir e fechar de novo o rateio mantém os pagamentos que as entidades já fizeram, com a observação "pago antes da reabertura do rateio". Se a parte nova for maior, aparece Pago em parte.
- Congressos › Configuração: saiu "Pergunta sobre crianças (creche)", que repetia "Creche para os filhos dos participantes". Onde estava ligada, a creche passa a estar.

### Aquisição

- Compra direta: novo botão Cancelar lançamento, para compra lançada por engano (em duplicidade, no valor errado). Cancela a compra e as ordens dela num passo só e, se foi paga em dinheiro pelo caixa, tira o débito e o saldo volta. Não vale para ordem já paga pelo banco ou pelo cartão, nem com o mês fechado ou a prestação de contas aprovada.
- Compra cancelada pelo vendedor: quando a compra foi paga em dinheiro pelo caixa e o dinheiro foi devolvido, o valor volta ao caixa que pagou (entrada Devolução de compra no extrato) e a devolução já fica recebida — antes ficava esperando um crédito no banco e o caixa seguia debitado. Desfazer o cancelamento tira a devolução do saldo.

### Pessoal

- Funcionários → Relatório: novas colunas de Plano de saúde (plano, vidas, mensalidade do mês, parte da entidade, desconto do funcionário e alertas — a mesma conta da conferência do mês), filtro por titulares, fora do plano ou com alerta, atalho pronto Plano de saúde e, no Resumo, o total do mês. As colunas se preenchem quando o contrato e as adesões estiverem cadastrados em Pessoal → Plano de saúde.

### Saúde

- CAT: a comunicação de acidente passa a se ligar sozinha ao filiado quando o CPF, ou o nome completo com a data de nascimento, aponta um único cadastro — ao cadastrar, importar, ler o PDF ou corrigir na conferência. As CATs já existentes foram ligadas pelo mesmo critério (1.986). Homônimos e casos só com o nome continuam pela tela da CAT, com confirmação.

### Jurídico

- Homologações e Processos: a homologação de filiado e a inclusão ou retirada de filiado num processo agora ficam registradas no prontuário dele.

### Ferramentas

- Ofícios: o botão de link do editor abre uma janela própria para o endereço, com o aviso de erro junto do campo, no lugar da caixa cinza do navegador.

### Institucional

- Diretoria: incluir ou remover um integrante ligado a um filiado, ou mudar o cargo ou a situação dele (licenciado, excluído), agora fica registrado no prontuário do filiado.

### Gestão

- E-mail → Endereços bloqueados: "Baixar planilha" (novo) exporta a lista com o motivo, a data e onde cada endereço aparece (ficha do filiado, vínculo, usuário, lista de votação, oposição, evento). Com uma busca feita, sai só o encontrado.
- E-mail → Endereços bloqueados: a nova coluna "Onde aparece" mostra os cadastros com o endereço, com link. "Corrigir no cadastro" troca o e-mail pelo novo ou o exclui da ficha do filiado, dos outros e-mails dele e do vínculo, sempre com confirmação; a mudança fica no prontuário. O e-mail de acesso de um usuário se troca na tela do usuário.

## 09/12/2026 — Relatório de funcionários

### Geral

- Esqueci minha senha e Primeiro acesso: tentar de novo (por exemplo, depois de corrigir o e-mail) não é mais recusado com "não foi possível confirmar que você não é um robô" — a verificação se renova a cada envio. A resposta também lembra de conferir o e-mail digitado e a caixa de spam.

### Pessoal

- Funcionários → Relatório (novo, botão no alto da lista): escolha o recorte (situação, lotação, cargo, departamento, tipo de contrato, jornada, sexo, dependentes, mês do aniversário, idade e período de admissão) e as colunas — dados pessoais, contatos, vínculo (função, jornada, tempo de casa, desligamento) e carreira (nível, salário-base, anuênio) —, e exporte em CSV ou imprima. Atalhos prontos: aniversariantes do mês, contatos, tempo de casa, carreira, dados pessoais e desligados. Só para a Gestão de Pessoal.
- Funcionários → Relatório: o Exportar CSV sai com as colunas e filtros marcados na tela, mesmo sem clicar em Aplicar; no arquivo, o salário-base vem como número (dá para somar no Excel) e a matrícula mantém o zero à esquerda. A ordem por matrícula segue a sequência natural, com quem não tem matrícula sempre no fim.
- Funcionários → Relatório → Resumo (novo, acima da tabela): total de pessoas, idade média, tempo de casa médio e soma e média do salário-base, mais a distribuição por lotação, departamento principal, cargo, faixa etária, tempo de casa, tipo de contrato e sexo — sempre do recorte filtrado. Clicar numa barra filtra o relatório por ela.
- Funcionários → Relatório → Modelos salvos (novo): depois de escolher filtros, colunas e ordem, "Salvar como modelo" guarda o recorte com um nome, só para você ou para a equipe ("Mostrar para a equipe"). Os modelos ficam ao lado dos atalhos prontos, na linha Modelos, e abrem o relatório com um clique; salvar com o mesmo nome atualiza, e o × apaga.
- Funcionários → Relatório: novas colunas de Férias (situação, saldo em dias, prazo para gozar e próximas férias — as mesmas da tela de Férias) e de Dependentes (quantos, quantos são menores de 14 e de 21 anos, e os nomes com parentesco e idade); filtros pela situação das férias e por quem tem dependentes menores de 14; ordem pelo prazo das férias; atalhos prontos Férias e Dependentes; e, no Resumo, o quadro da situação das férias.

### Gestão

- Auditoria → Exportações: o relatório de funcionários registra só as categorias de dado que o arquivo levou de fato (o CPF só aparece quando a coluna foi exportada) e passa a registrar também as impressões.

## 08/12/2026 — Oposição: gráfico dia a dia, contagem regressiva, ritmo e área dos avaliadores

### Filiados

- Saúde dos cadastros por fonte pagadora (nova): os filiados ativos agrupados pela fonte do vínculo corrente, com a saúde de cada fonte, quantos têm pendência, a parte da fonte no total de pendentes, a comparação com a média da entidade (em pontos percentuais) e o que mais falta; abaixo, um quadro com o percentual de cada pendência por fonte, com a linha de todos os ativos como referência, para ver se o problema vem de alguma delas. Cada número abre os cadastros pendentes já filtrados pela fonte. Abre pelo ícone de prédio no cartão Saúde dos cadastros ou pelo botão Saúde por fonte em Cadastros pendentes.
- Saúde dos cadastros sem contar a ficha de filiação: a saúde por fonte ganha a coluna Sem a ficha (e a ordem Pior saúde sem a ficha), que conta como completo quem só não tem a ficha, e um número geral no topo. O cartão Saúde dos cadastros também mostra esse percentual. Assim, fica visível o que falta além da ficha, que está pendente em quase todas as fontes.
- Cadastros pendentes: filtro por fonte pagadora (vindo da saúde por fonte). Com ele, os cartões do topo e a exportação contam só os cadastros daquela fonte.

### Representação Sindical

- Oposição à contribuição assistencial → Campanha: gráfico das oposições dia a dia (filiados e não filiados) e do total acumulado ao longo do prazo; contagem regressiva até o fim do prazo (dias, horas, minutos e segundos, até as 23h59 do último dia); e, nos grandes números, o Ritmo — a média de oposições por dia desde o início do prazo. Na lista de campanhas, as abertas mostram quantos dias faltam.
- Oposição à contribuição assistencial → Avaliadores (novo, na campanha): a fila por avaliar (com a mais antiga), o total avaliado, o ritmo de avaliação dos últimos 7 dias, a previsão para zerar a fila e a espera típica do registro à decisão; o gráfico de avaliações por dia; e, por avaliador, quantas avaliou (aprovadas e reprovadas), quantas hoje e nos últimos 7 dias, quantas em lote, em quantos dias avaliou, a média por dia e a última avaliação. Visível para quem configura ou avalia a oposição.

## 04/12/2026 — Congressos: pesquisa de avaliação, memória das edições e papel como reserva

### Meu perfil

- Ponto: lembrete 2 dias úteis antes de vencer o prazo de justificar; aviso quando o Pessoal atualiza o espelho depois da sua ciência; e o prazo recomeça depois de uma recusa e não corre durante licença longa.
- Ponto: os avisos do ponto pelo Telegram não trazem mais o texto da justificativa nem da observação — o detalhe fica no Meu perfil.

### Filiados

- Atendimentos: a tela agora mostra os atendimentos registrados no prontuário de todos os filiados (tipo Atendimento ou Autoatendimento), com filtro por período, atendente, tipo e busca, e ordenação por data, filiado, tipo e atendente. As solicitações do portal continuam na aba Solicitações do portal.
- Atendimentos → Por atendente (novo): quantos atendimentos cada pessoa da equipe registrou no período, quantos filiados diferentes atendeu, a média por semana, a melhor semana, o último atendimento e as respostas dadas no portal, com um quadro semana a semana (mês a mês em períodos longos). O histórico do sistema antigo também mostra quem atendeu; o autoatendimento feito pelo próprio filiado aparece numa linha à parte.

### Representação Sindical

- Congressos → Pesquisa de avaliação (nova): quem foi credenciado avalia o congresso pelo link pessoal, uma vez e sem identificação — fica guardado só quem já respondeu, separado do que respondeu. A comissão começa pelas perguntas padrão (notas de 1 a 5, escolha, sim/não e comentário) ou copia as da edição anterior, e o resultado aparece no Encerramento quando a pesquisa fecha (com pelo menos 3 respostas, para ninguém ser identificado), com a nota de cada pergunta comparada à da edição anterior. A configuração diz se a pesquisa abre no encerramento ou desde o credenciamento, e quantos dias fica aberta.
- Congressos → Memória das edições (nova): busca em tudo o que os congressos já deliberaram, em todas as edições, sem se preocupar com acentos e com "frase entre aspas", filtrando por edição e pela situação do cumprimento (ex.: o que ainda está em aberto). Sem termo exato, mostra as decisões de sentido parecido. Sem busca, lista os temas que voltam: decisões parecidas aprovadas em mais de uma edição.
- Congressos → Folhas em papel (nova): o papel continua valendo quando falta sistema. Imprima a lista de presença da sessão, colha as assinaturas e depois marque de uma vez quem assinou, na mesma ordem da folha (por base e nome) — cada presença passa pelas regras da porta, e um lote lançado errado pode ser desfeito. A foto ou o PDF da folha fica anexado como prova, assim como a folha de assinaturas da moção (que sai em branco, com o código e a versão do texto, na página da moção), o boletim de cada urna e o relatório assinado do grupo. A página avisa o que foi lançado do papel sem a folha anexada.
- Congressos → Relatoria: o relatório do grupo sai em PDF para imprimir e assinar, no painel e no link pessoal de quem coordena ou relata o grupo.
- Congressos → Verificação de poderes: reformar na plenária uma decisão que mandou credenciar tira a credencial (e o crachá deixa de valer); desfazer a decisão que tirou a credencial deixa a pessoa liberada para credenciar de novo fora do prazo; a mesa de credenciamento mostra todos os casos em análise e avisa sempre que a pessoa está liberada; quem está com o voto suspenso sai do quórum, do parecer e dos aptos da urna.
- Congressos → Eleições: na apuração individual, quem não teve voto não se elege nem fica de suplente (a vaga fica sem preencher, com aviso); a paridade por segmento aparece por segmento; a mesa da urna mostra "Apurada" e esconde Excluir e Desfazer de quem só credencia.
- Congressos → Levar à etapa seguinte: levar de novo não duplica — o que já foi não vai outra vez, e a mensagem diz quantas já estavam lá.
- Congressos → Folhas em papel: a lista de presença da sessão não traz mais quem foi credenciado a distância (a porta recusaria), e o boletim só é cobrado de urna de eleição com voto em urna.
- Congressos → Pesquisa de avaliação: a comparação é com a edição anterior (pela data do congresso) e só depois que a pesquisa dela fechou.
- Congressos → Ensaio geral: os links do roteiro abrem a tela certa; Recomeçar cria o novo ensaio antes de apagar o antigo; a inclusão manual pede só o nome; e somem do ensaio a página pública de inscrição, o cronograma e a próxima edição.
- Congressos → Logística e entidades: o PDF do rateio mostra "Pago em parte"; a taxa conta delegados, natos e suplentes tanto por pessoa quanto no rateio; desfazer pagamento e cancelar criança na creche pedem confirmação.
- Congressos → Quando a entidade só participa: o relato vale para quem está na delegação (inscrito ou confirmado), e o cartão conta "N na delegação".
- Congressos: botões que levavam a telas sem permissão (regimento, fichas do ensaio, resultado da pesquisa, memória) só aparecem para quem pode abri-las; Verificação de poderes também na aba Relatoria.
- Congressos → Logística e custos (nova): cada participante informa no link pessoal se precisa de hospedagem (datas e quarto individual ou coletivo) e de passagem (cidade de onde sai). A comissão vê tudo numa lista e a equipe de Viagens encaminha de uma vez: cada pessoa vira um pedido de viagem com as passagens e a hospedagem, ligado ao evento e ao projeto, e a situação (em atendimento, atendido, cancelado) vem da própria Viagens. Liga-se na Configuração (Inscrição e Programa → cidade do congresso).
- Congressos → Logística e custos: orçamento por categoria comparado ao que já custou (passagens e hospedagens das viagens do congresso e o resto do gasto do projeto). Quando as entidades dividem as despesas, o rateio é fechado por delegados, credenciados ou partes iguais — em centavos, com a soma igual ao total —, sai em PDF, cada entidade vê a sua parte no link dela e o pagamento é registrado por entidade. Reabrir exige o motivo.
- Congressos → Ensaio geral (novo): na Preparação, a comissão cria um ensaio do congresso — uma cópia de treino com o programa, o regimento e participantes fictícios (de 6 a 300), num dia escolhido. A mesa, a porta, a relatoria e a coordenação treinam de verdade (credenciar, presença, lista em papel, propostas, moções, fila de fala, votação, resolução) seguindo um roteiro que marca o que já foi feito, com fichas em PDF que trazem o QR do link pessoal de cada participante fictício. Nada sai do módulo (sem e-mail, ofício, Viagens ou certificado válido) e nada entra nos indicadores nem na memória das edições. Ao fim, recomeça do zero ou apaga com um clique.

### Pessoal

- Ponto → Acertos do banco: ao lançar o acerto, escolha se as horas negativas zeradas são descontadas em folha ou perdoadas (perdoadas não vão à folha).
- Ponto: o registro criado pelo AFD do relógio já começa com o saldo do banco do mês anterior; e, se não der para ler as ausências ou as regras, o recálculo para e avisa em vez de gravar atestado e férias como falta.
- Ponto → Relatório: o PDF Consolidado faz a conta com o relatório completo quando há meses negativos (positivas − devidas = líquidas).
- Ponto → AFD e Importar relatório: Desfazer a última aplicação volta os registros ao que eram (marcações, horas e saldos) e refaz o saldo dos meses seguintes; o AFD ainda não aplicado pode ser excluído, e o mesmo PDF reabre a importação que já existe.
- Ponto → AFD: o arquivo dos relógios novos (layout 671) passa a ter o período; quem está isento no mês não entra; e uma saída esquecida não vira mais horas a mais puxando a entrada do dia seguinte.
- Ponto: um ajuste nas marcações feito enquanto o AFD é aplicado (ou a IA lê o espelho) não se perde, e o ajuste à mão passa a pedir o motivo.
- Ponto → Justificativas: o número na caixa de entrada e no painel bate com a lista (conta só as dos espelhos liberados, nas remessas abertas); duas pessoas não decidem mais a mesma justificativa ao mesmo tempo; e a aprovação em lote recusa a que pede corrigir ou abonar o dia.
- Ponto → Justificativas: o coordenador não lê mais a explicação das justificativas de saúde (só o motivo); o texto fica com o Pessoal. E o coordenador recebe um aviso quando alguém da equipe envia justificativa.
- Ponto: um dia já aprovado que ganha uma ocorrência nova volta a pedir justificativa; cancelar uma hora extra autorizada depois do trabalho dá prazo novo a contar do cancelamento; e liberar de novo o espelho reinicia o prazo.
- Ponto → Ciência: contestação aceita e corrigida fora do espelho (horas pagas, ausência) ganha o botão "Corrigido: pedir nova ciência".
- Ponto → Relatório: o banco de cada mês já sai zerado pelo acerto do mês (bate com o banco no fim do período); a hora extra em grupos ganha a conciliação com as horas gravadas; e o alto avisa se alguma remessa sem mês de referência ou registro sem funcionário ficou de fora.
- Ponto: as planilhas não deixam o Excel executar texto como fórmula; o histórico das horas passa a mostrar o registro criado à mão, a transferência entre remessas e o acerto que refez o saldo; e o AFD avisa antes de enviar se passar de 3,5 MB.
- Ponto → Resenha da IA: os nomes vão à IA trocados por códigos e voltam trocados na resenha; a contagem de atestados de cada pessoa não vai mais.
- Ponto: a lista, a remessa, a Operação, o Relatório e a página de cada registro abrem mais rápido — não leem mais as marcações dia a dia de todos os meses, só as do que mostram.
- Ponto → Importar relatório: a conta passa a considerar as ausências cadastradas da pessoa (atestado, falta justificada, férias, emendas), como o recálculo pelas marcações — o mesmo mês dá o mesmo número pelos dois caminhos. Trocar o funcionário de uma linha refaz a conta.
- Ponto: o dia que o espelho do Secullum marca só como "Fer" conta como feriado (faixa 2) quando cai num feriado da pessoa; antes, a hora trabalhada nele ia para a faixa 1.
- Ponto → AFD: ligar um PIS a outra pessoa não muda mais as batidas dos meses com remessa finalizada, e as batidas do relógio não podem ser editadas nem apagadas soltas.
- Ponto → Acertos do banco: desfazer um acerto agora tem a mesma trava do lançamento — com a remessa seguinte de alguém finalizada, o sistema não desfaz e diz quem; antes, o acerto sumia e o saldo ficava refeito pela metade.

### Viagens

- Pedidos que vêm dos congressos: a comissão encaminha as necessidades da delegação em lote e a equipe recebe um só aviso para o lote, com os pedidos já ligados ao evento e ao projeto.

### Manual

- Congressos: quatro páginas novas (preparação, regimento e ensaio; entidades, creche, logística e custos; verificação de poderes e mesa diretora; eleição de direção e urnas) e as páginas do dia do evento, da relatoria e do encerramento atualizadas com as folhas em papel, a pesquisa de avaliação e a memória das edições. O botão de ajuda de cada tela nova abre a página certa.

## 03/12/2026 — Projetos: reembolsos e diárias na página do projeto

### Filiados

- Receitas: quando a relação traz o nome, a matrícula só identifica o filiado se o nome bater. Matrícula de outra pessoa não joga mais o pagamento em quem não pagou.
- Receitas: quem tem dois cadastros e aparecia ao mesmo tempo em "Ativos não pagantes" e "Pagantes não ativos" ganha o aviso "Provável a mesma pessoa" com o atalho Mesclar, e fica fora do "Marcar todos".
- Reembolsos: o lançamento ganhou o campo Centro de custo. Com projeto, vem travado no centro do projeto; sem projeto, a escolha é obrigatória, e o centro sugerido para o tipo já vem marcado. Em Configuração, cada tipo tem o seu centro sugerido, mais um sugerido geral. Vale também para o lançamento em lote.
- Prontuário: o apontamento editado mostra quem editou e quando, ao lado do autor.
- Reembolsos: reembolso ligado a um projeto gera a ordem no centro de custo do projeto, como nas compras; sem projeto, segue o centro da Configuração. Trocar o projeto de um reembolso troca também o centro da ordem.

### Representação Sindical

- Congressos → Entidades (novo): cada entidade recebe um link para indicar a sua delegação dentro das vagas, sem criar conta. Quando o regimento exige ficha assinada, o representante legal assina a indicação no próprio link (nome, CPF e cargo, com data e IP) e baixa a ficha em PDF; se a lista mudar depois, a assinatura deixa de valer até assinar de novo. A taxa por pessoa ou o rateio entre as entidades aparece calculado, com o pagamento registrado pela comissão, e a mesa de credenciamento avisa — ou bloqueia, se o regimento mandar — quando a entidade não está em dia.
- Congressos: etapas ligadas. A aba Relatoria busca as propostas aprovadas no congresso da etapa anterior, com o percentual a favor que tiveram lá e o mínimo da configuração (ex.: só as com 20%); levar as resoluções à etapa seguinte também leva o percentual, sem duplicar. E a creche: o responsável inscreve a criança pelo link pessoal (idade, cuidados e quem pode buscar), e a organização vê a lista.
- Congressos → Eleições (novo): além da delegação, o congresso elege a direção, o conselho fiscal ou outra instância — por chapa (com cargos), por candidatura individual ou por segmento, entre pares (cada segmento elege as suas vagas). A apuração pode ser proporcional com cláusula de barreira, e a paridade de gênero escolhe os eleitos pela ordem da chapa, pulando quem impediria o mínimo de cada gênero; a chapa que não tem gente bastante de um gênero é apontada na inscrição. Chapa única pode ser aclamada com a autorização da plenária registrada.
- Congressos: voto secreto em urna. Cada urna tem coordenador, local e, na eleição por segmento, o seu segmento; as chapas indicam fiscais. Na mesa da urna, o mesário busca a pessoa (nome, CPF ou QR do crachá), vê se pode votar e registra o voto antes de entregar a cédula — ninguém vota duas vezes, em nenhuma urna. Na apuração, as cédulas são conferidas com quem votou e com a soma de votos, brancos e nulos, e as ocorrências vão para a ata; o resultado soma as urnas.
- Congressos: modo "participa", para o evento externo a que a entidade só envia delegação. A aba Participação traz a ficha de indicação da delegação em PDF (para assinar e mandar ao evento), as teses que a delegação leva com o resultado de cada uma, o relato que cada delegado envia pelo link pessoal na volta e a síntese da coordenação.
- Congressos → Verificação de poderes (novo): a comissão registra impugnações de credenciais, recursos de quem ficou de fora e pedidos de exceção, julga com fundamentação e o sistema aplica o efeito (tirar a credencial e invalidar o crachá, confirmar a inscrição, liberar o credenciamento fora do prazo, trocar o papel). Da decisão cabe recurso à plenária, com a contagem. A mesa de credenciamento avisa dos casos abertos e, se o regimento manda, o voto de quem foi impugnado fica suspenso até o julgamento. O parecer sai em PDF, com os credenciados por papel e por base e linha para a assinatura da comissão; o delegado também impugna ou recorre pelo link pessoal.
- Congressos → Mesa diretora (novo): a composição da mesa (do congresso ou de cada sessão), indicada, referendada ou eleita pela plenária com a contagem ou por aclamação. Saídas e substituições ficam registradas; a mesa em vigor aparece no telão e no relatório final, junto com os casos da verificação de poderes.
- Congressos → Regimento (novo): a comissão registra a proposta (texto colado ou lido do PDF), a mesa da plenária registra e vota cada destaque e a aprovação, com a contagem e a maioria exigida. Cada versão fica guardada e comparável linha a linha; alterar o regimento já aprovado exige a deliberação. O participante lê o regimento pelo link pessoal.
- Congressos → Preparação (nova aba): o cronograma da comissão organizadora vira um projeto com tarefas (lista padrão ou a da edição anterior, com os prazos contados da abertura) e marcos com as datas do congresso, que se ajustam sozinhos quando a configuração muda. A próxima edição, criada a partir desta, leva também grupos, sessões, datas deslocadas e o regimento como proposta inicial.

### Financeiro

- Centros de custo: a ficha do centro mostra os cadastros que lançam nele (projetos, contratos, locações, contas de remessa, finalidades, custeios, tributos e configurações), com o link de cada um. Quando um cadastro ativo aponta para um centro não usável, a lista de centros avisa no topo, em vermelho, para trocar o centro — o "não usável" só tira o centro das listas de escolha, e o cadastro continuava lançando nele.
- Gerencial → Orçar outro centro: só os centros de custo usáveis aparecem para receber orçamento novo; a linha já orçada continua ajustável.

### Pessoal

- Ponto: o Histórico das horas também registra as horas pagas lidas do contracheque e a aplicação do relatório importado. A segunda remessa do mesmo mês é recusada mesmo com dois cliques ao mesmo tempo.

### Hospedagem

- Demanda garantida: o hotel fatura cada mês pela Nova fatura, com o valor calculado noite a noite. No cadastro do hotel, escolha o que a fatura cobra: todos os quartos dedicados (padrão), os quartos reservados ou os quartos usados.

### Jurídico

- Homologações e Processos: a busca, a ordem e as páginas valem para todos os registros (antes paravam nos 1.000 mais recentes), e a busca ignora acentos. A exportação traz tudo o que casa com os filtros.

### Ferramentas

- Projetos: quando o centro de custo do projeto não aceita lançamentos ou foi excluído, a página do projeto avisa em vermelho, com o botão Trocar o centro de custo — as compras, os custeios e os reembolsos do projeto iam para ele.
- Projetos → Despesas do projeto: os reembolsos a filiados e as diárias aparecem um por linha, no lugar da soma. O reembolso traz a ordem, a situação, a data e o valor; o nome do filiado e o tipo, com o link para o reembolso, só para quem tem acesso a Reembolsos. A diária traz quem recebe, o motivo, o período, a situação e o valor, com o link para a página dela.
- Projetos: a página do projeto e os formulários de Novo projeto e Editar aproveitam a largura da tela — dados e orçamento numa faixa só, com Pago, A pagar, Comprometido, Gasto e Saldo lado a lado; no formulário, os campos à esquerda e o detalhamento à direita.
- Projetos: o formulário ganhou o Departamento responsável, que filtra o centro de custo — o centro só aparece depois do departamento, e só os dele. Trocar o centro de um projeto troca também o das ordens de pagamento dele (compras, custeios, reembolsos e as lançadas direto), salvo as com rateio, de mês fechado ou em fatura de cartão, que ficam listadas num aviso. Se o projeto já tem ordem em Processando ou paga, só quem tem acesso ao Financeiro troca o departamento e o centro.
- Projetos: aviso de projeto acima do orçamento. Uma vez por dia, o projeto em andamento cujo gasto (pago, a pagar e comprometido) passou do orçamento avisa quem edita projetos e o coordenador do departamento responsável, uma vez por projeto — aumentar o orçamento e estourar de novo gera outro. Entra no sino; por e-mail, Telegram ou celular, ligue "Projeto passou do orçamento" em Meu perfil → Avisos.
- Projetos: o cartão Despesas do projeto só aparece quando o projeto tem alguma despesa, como os de Marcos e Tarefas.

### Institucional

- Diretoria: a conta com o mesmo CPF é ligada ao integrante sozinha, venha de onde vier (ficha pública, portal, importação ou CPF preenchido depois).
- Custeio institucional: o Novo custeio, a edição do custeio e as finalidades mostram só os centros de custo usáveis. O centro já gravado que deixou de ser usável continua na lista, marcado "(não usável)".

### Gestão

- Usuários: dá para unificar dois cadastros da mesma pessoa mesmo quando os dois têm login. Você escolhe qual login fica, e o outro é desligado.
- E-mail: a tela mostra os créditos que restam no Brevo e para quantos dias eles dão no ritmo atual. O sistema confere o saldo a cada 15 minutos e avisa a Gestão quando faltam poucos dias e quando os créditos acabam — sem crédito, o Brevo aceita os e-mails mas não os entrega.
- E-mail: a Gestão é avisada quando a maioria dos e-mails aceitos pelo provedor na última hora não teve confirmação de entrega — falta de crédito, conta suspensa, domínio bloqueado ou retorno parado. A conferência roda a cada 15 minutos.
- Usuários: a entidade pode exigir a verificação em duas etapas de quem administra o sistema (usuários e permissões, configurações ou Gestão do sistema). A tela lista quem já cadastrou o aplicativo autenticador; quem ainda não cadastrou só abre o painel depois de cadastrar.

## 02/12/2026 — Correções em vários módulos

### Geral

- Pergunte à IA em qualquer tela: um ícone discreto no canto inferior direito abre um painel estreito para tirar dúvidas do sistema, com link para o artigo do manual. A resposta chega mesmo se você mudar de tela. Dá para ocultar o ícone; ele volta pelo menu ?.
- Mais mensagens de erro em linguagem comum: avisos, congressos, patrimônio, perfis de acesso, ponto, plano de saúde, remessas e contas de saúde não mostram mais o texto técnico do banco.

### Meu perfil

- Avisos: novo Resumo de notícias do dia (o mesmo do painel), para receber todo dia no Telegram, no e-mail ou no celular. Fica desligado até você ligar.
- O cartão Minhas tarefas aparece também para quem só segue tarefas, e o E-mail principal avisa que não muda o e-mail de entrada.

### Filiados

- Avançar etapa tem a caixa Avisar o filiado, marcada, nos avanços que mandam aviso. Cobranças Pix: a baixa feita por engano pode ser desfeita, com motivo.
- Fichas de filiação: a entidade define o Prazo para avaliar (começa em 5 dias), e a ficha que passa dele aparece como fora do prazo, na lista e nas pendências. Em Como a ficha é assinada, dá para aceitar também a assinatura na página da ficha, com código por e-mail; começa em Só no gov.br.
- Substituir a ficha ou a carta do vínculo pede confirmação e apaga o arquivo anterior quando nenhum outro cadastro o usa.
- A troca de condição em massa pela remessa deixa nota no prontuário de cada um e não muda mais as datas de ativação já registradas; e a caixa "Aceita receber mensagens", que não fazia nada, saiu — a mala direta se decide em Consentimentos.
- Receitas: os números do ano e de Todos os anos são somados no banco e abrem bem mais rápido. Se alguma remessa não puder ser somada, a página avisa em vez de mostrar um total menor.
- Controle de envio: quando a cobrança automática se esgota (3 cobranças sem resposta) ou a empresa em atraso não tem contato da folha com e-mail, um alerta e a pendência Cobrança automática parada avisam a equipe.
- Telas de filiação e receitas: quando algo não carrega, a página diz o que faltou em vez de mostrar uma lista vazia.
- Exportar XLSX em mais telas: Cadastros pendentes, Inadimplentes, Cobranças, Controle de envio (o quadro e o mês a mês), a remessa por fonte e a relação de cada fonte, sempre com os filtros da tela.
- Lista de filiados: a planilha ganhou e-mails, telefones, fonte pagadora, matrícula na fonte, cargo, forma de recebimento e filiado desde.
- Acompanhamento: Ver todos e avançar em lote abre a etapa inteira, com filtro por fonte, para avançar várias pessoas de uma vez.
- Prontuário: o que o filiado muda no portal (contato, endereço e contato de emergência) aparece na linha do tempo, com o antes e o depois.

### Representação Sindical

- Oposição: Registrar envio à empresa vale para quem configura ou para quem avalia.
- Filiação coletiva: reverter mostra quantas pessoas são alcançadas. Se já houver filiados Ativos ou informados à empresa, é preciso conferir a contagem, e a empresa é avisada por e-mail, sem os nomes, para encerrar o desconto.
- Oposição: a campanha com o prazo vencido aparece como Prazo encerrado, e a página dela mostra a situação.
- Apuração: Encerrar só segue com todas as urnas físicas concluídas, e a tela lista as que faltam, com a situação e o apurador. Urna que não foi usada sai da conta ao desligar Urna ativa. Concluir a urna pede a contagem salva e os envelopes em separado decididos, e a urna digital não tem mais contagem à mão (o sistema já soma os votos dela).
- Votação presencial: o mesário pode cancelar uma cédula aberta (o eleitor que saiu sem votar pode voltar) e trocar o terminal; as duas ações ficam registradas como anomalia da urna. O dia que passou da meia-noite sem fechamento pede o fechamento antes de abrir outro, o tipo da urna já usada não muda mais, e a lista avisa quando há mais de 50 nomes.
- Votações: a rodada não pode mais ter o período encurtado deixando assembleias já cadastradas de fora. Filiação coletiva: a faixa da reversão diz em que condição as pessoas ficaram.

### Financeiro

- Dados bancários a confirmar: os pedidos dos filiados, feitos no portal, entram na mesma fila dos funcionários e diretores.
- Multas: a baixa errada pode ser desfeita, com motivo, por quem tem Ordens de pagamento. Cartões: o botão Todas as faturas lista as faturas de todos os cartões, com filtro por cartão e situação.
- Caixa: na prestação de contas, o dinheiro em mãos é obrigatório. Se ele não bate com o saldo, o responsável explica ao enviar e o Financeiro explica ao aprovar; quanto falta ou sobra fica escrito no acerto e no histórico de prestações.
- Centros de custo: o departamento pode ser editado. O painel ganhou o cartão Cobranças de multas.

### Aquisição

- Contratos: não dá mais para excluir contrato (nem ajuda) com ordem em aberto.

### Pessoal

- Ponto → Relatório: o botão Consolidado gera um PDF curto com as horas extras por mês e por faixa e quem realizou.
- Ponto: o registro novo nasce bloqueado. Para o funcionário ver e ser avisado, marque Liberado para o funcionário.
- O tipo de despesa marcado "Exige comprovante" passa a exigir o arquivo; não dá para criar duas remessas de ponto do mesmo mês.

### Veículos

- Agendamentos: a lista traz todos os carros ativos, com a situação ao lado do nome, e o sistema só recusa quando o período choca.
- Desautorizar um condutor cancela as reservas em aberto dele, com aviso. A avaliação da infração não vem mais marcada: é preciso escolher.
- A busca de abastecimentos acha pela placa; a recepção informa o motivo ao cancelar; e "Solicitar veículo" e "Programar preventiva" levam a telas que a pessoa pode abrir.

### Viagens

- Solicitações: o CSV ganhou a coluna Quarto, com o tipo e todos os ocupantes (Quarto duplo: Ana, Bia), mesmo os de viagens fora do filtro.
- Nova fatura: o quarto dividido aparece como um bloco e entra inteiro numa fatura só. O valor total é digitado uma vez e se divide igual, por noites ou à mão; a parte de cada pessoa vai para a conta dela. Ler com IA preenche o total do quarto, mesmo que a fatura traga só um dos hóspedes. Se o lançamento não se completa, o valor de cada item volta ao da reserva.
- Faturas: depois que uma fatura com a ordem cancelada é desfeita, a ordem antiga não pode mais ser reaberta, para a agência não ser paga duas vezes. O manual explica como refazer a fatura.
- Atendimento: quando nenhum e-mail sai ao concluir, a mensagem diz os motivos possíveis (sem e-mail cadastrado, e-mail de viagens não ligado ou falha no envio), em vez de culpar o cadastro.

### Hospedagem

- Fatura com a ordem cancelada libera as reservas para uma fatura nova. Depois disso, a ordem antiga não pode ser reaberta.
- Reserva já faturada não muda mais; cancelar um cupom reservado tira o cupom da reserva; e a página da reserva mostra o relatório enviado pelo hotel.

### Jurídico

- Reembolsos: quando a ordem de pagamento é cancelada, a despesa aparece como Ordem cancelada e pode ser aprovada de novo, com uma ordem nova. A ordem antiga não pode mais ser reaberta, para não pagar duas vezes.
- Homologação e despesa não duplicam mais quando o envio do arquivo falha; número de processo repetido é recusado.

### Patrimônio

- Item emprestado (em cautela) não pode ser inativado antes da devolução.

### Cessão de espaços

- O pedido pelo link público precisa caber nas faixas do espaço, no mesmo dia. A visita técnica pode ser remarcada, com e-mail ao solicitante.
- Termo: depois de uma recusa ou de cancelar o envio, dá para enviar de novo, e a rodada anterior fica guardada. O termo só conclui com as duas partes assinadas.
- Gerar de novo some quando o termo já está assinado pelas duas partes.

### Eventos

- Inscrições: a equipe pode escolher Cancelar (a pedido), sem e-mail de recusa e sem chamar a lista de espera.
- Confirmar à mão respeita as vagas; evento encerrado e adiado explicam por que as inscrições estão fechadas; e, sem o termo de inscrição cadastrado, a página diz por que o botão está desligado.

### Comunicação

- Mala direta: o envio interrompido pode ser duplicado como rascunho, com o mesmo texto e recorte.
- Resumo por IA do painel: o botão Copiar leva o título e o texto, prontos para colar no WhatsApp.
- Notícias: dá para tirar só a imagem, e mudar a manchete atualiza o aviso do sino.

### Institucional

- Ajudas: Finalizar ajuda encerra a que acabou (e exclui as ordens futuras ainda não autorizadas, se quiser); dá para reabrir.
- Diretoria: o integrante licenciado ou excluído sai do formulário de diária; a conta criada pela Gestão se liga ao integrante pelo CPF; e a lixeira explica quando o integrante tem custeio.

### Gestão

- Usuários: a coluna Permissões, o selo de administrador e o alerta de duas etapas passam a contar o que vem dos perfis de acesso.

### Portal do associado

- Meu cadastro: o filiado inclui, altera e exclui a própria conta bancária ou Pix. Vale depois que o Financeiro confirma.
- A tela de entrada tem o link Dúvidas? Veja como entrar, que abre o passo a passo sem login.
- Contribuição: se as cobranças Pix não carregarem, a página avisa em vez de dizer que não há cobrança.

### Manual

- Viagens: artigos e imagens atualizados com Montar quarto, o quarto na fatura, Editar pedido, Pedir alteração ou cancelamento e Pôr na agenda.

## 01/12/2026 — Ofícios: enviar para assinatura depois de salvar

### Geral

- Erros do banco não aparecem mais em inglês ou em linguagem técnica: "duplicate key value violates unique constraint" vira "Já existe um registro com esses dados.", sessão vencida pede para entrar de novo, falha de conexão pede para conferir a internet, e o que não tem tradução mostra um aviso para tentar de novo ou falar com o suporte.
- Avisos de parte do sistema ainda não ativada não falam mais em arquivos .sql, migrações, SQL Editor ou chaves de configuração: dizem o que não está disponível e pedem para avisar o suporte do Confluir.
- O que há de novo: as mudanças vêm separadas por módulo, e os botões no alto filtram um módulo para ver só o que mudou nele, entrega por entrega.
- Ações que apagam ou não têm volta agora perguntam antes, dizendo o que se perde: remover documento do filiado, revogar efeito suspensivo, encerrar a apuração, excluir ata, registro do MTE e e-mail institucional, interromper a mala direta, excluir rascunho, mensagem de aniversário, link e canal, remover convidado e documento do empregador, excluir comparação de acordos, reunião da CIPA, agendamento da saúde, despesa da diária, programação de preventiva e item do checklist, enviar e concluir manutenção, excluir faixa, bloqueio e regra do espaço, item do modelo, remanejar hóspede, liberar punição da hospedagem e aprovar reembolso do Jurídico.

### Filiados

- Fichas de filiação: ficha aprovada não volta mais à avaliação (a filiação se desfaz pela desfiliação no cadastro), e duas pessoas avaliando ao mesmo tempo não criam duas filiações. Ficha sem assinatura digital válida só é aprovada com a confirmação de que foi conferida por outro meio.
- Ficha de filiação online: o PDF sem assinatura digital, com assinatura inválida ou assinado com outro CPF volta na hora, com o que fazer. O aceite das autorizações fica registrado com a versão que a pessoa leu, e sem termo publicado a ficha não conclui.
- Termos legais: trocar a versão vigente acontece de uma vez (nunca fica sem termo vigente nem com dois), e a vigente não pode ser excluída.
- Controle de envio: depósito abaixo do total da relação, com o prazo vencido, vira Depósito a menor e entra na cobrança (lote, automática e avulsa), com o total, o depositado e quanto falta no e-mail.
- Receitas: remessa fechada trava a relação (lançar, excluir, mudar valor, trocar de remessa); Pix e depósitos continuam entrando. Trocar de remessa não soma mais com os lançamentos que o destino já tinha da fonte.
- Receitas, página da fonte: o quadro Valores para conferir lista estornos (negativos) e valores muito acima ou abaixo do que a pessoa costuma pagar. A leitura por IA passa a trazer os valores zerados e negativos, como a planilha.
- O número de ativos é o mesmo em todas as telas — painel, Saúde dos cadastros, Acompanhamento e as bases de votação e cobrança contam só cadastros vivos (sem excluídos, unidos a outro ou anonimizados). Cadastro novo já nasce com a data da condição, e não vai mais para o fim do Acompanhamento como sem data.
- Relatórios: cadastros com CPF inválido (como "0") não se misturam mais, e o mesmo CPF com e sem máscara conta como uma pessoa só. Excluir um vínculo só apaga a ficha e a carta anexadas depois de o vínculo sair.
- Controle de envio: no aviso de quem continua sendo descontado depois da exclusão, cada pessoa mostra quanto foi descontado depois e em quais meses, com o link Gerar reembolso, que abre o reembolso já preenchido.
- Todos os filiados: a coluna Lotação (também na exportação e na API) vem do vínculo atual, e não mais de um campo antigo que ficava vazio para os cadastros novos.
- Corrigir CPF, unir cadastros, mexer em vínculos ou na condição atualiza na hora as outras telas (duplicidades, pendentes, lista por fonte, relatórios), sem esperar até 10 minutos.
- Pedidos do portal: a desfiliação pedida pelo filiado (com o motivo) e a mudança de emprego informada por ele chegam numa lista e no cartão da ficha. Iniciar a desfiliação muda a condição e leva o motivo para os vínculos; a mudança de emprego abre o vínculo novo já preenchido.
- Pendências: processos de filiação e desfiliação parados há mais de 30 dias na mesma etapa do Acompanhamento (e os antigos sem data) e os pedidos do portal aparecem na caixa de entrada e no lembrete diário.
- Ficha de filiação online: quem parou no meio recebe sozinho um lembrete por e-mail aos 3 e aos 7 dias, com o link para continuar ou assinar.

### Financeiro

- Aprovar ordens (painel Aprovar, caixa de entrada, Telegram e avisos de ordem na alçada) passa a exigir a permissão Avaliação de ordens (alçada), como a tela Avaliações. Só Ordens de pagamento, mesmo com alçada, não aprova mais.

### Aquisição

- RPA → Tabelas de retenção: as alíquotas do INSS, do IRRF, do ISS e o INSS patronal só se alteram com Contratos — editar ou Tributos; para quem só emite RPA pela compra, os campos aparecem travados. O Comprador continua ajustando o limite de RPAs por mês.

### Pessoal

- Controle de ponto → AFD: o arquivo do ponto por aplicativo ou navegador (REP-P, como o Secullum Ponto Web) passa a ser lido — antes as batidas dele eram ignoradas e quem bate pelo celular aparecia com falta. Suba-o na mesma remessa, junto com o AFD do relógio: as batidas se juntam por pessoa e dia, e a pessoa é reconhecida pelo CPF do cadastro.
- Controle de ponto → AFD: novo item Ativos sem nenhuma batida no mês — quem não aparece em nenhum arquivo (no Secullum, marcação incluída a pedido, "Solicitado pelo funcionário", não vai ao AFD). Criar o espelho monta o mês com feriados, férias e ausências cadastradas e os dias de trabalho em branco; a pessoa justifica cada dia informando os horários, com aprovação.
- Controle de ponto → Emendas de feriado (novo): o período de compensação (em geral o ano) com as emendas — o dia útil entre um feriado ou abono e o fim de semana —, sugeridas pelos feriados escolhidos, e os abonos que a gestão aponta — dias concedidos sem ser feriado nem compensação, como 24/12 e 31/12 (o sistema sugere véspera de Natal, de Ano-Novo e a Quarta-feira de Cinzas). Cada período escolhe como calcular — linear por carga horária (todos da mesma jornada compensam os mesmos minutos) ou por funcionário (jornada, sede, vínculo e férias proporcionais de cada um) — e quais feriados entram (nacionais, estaduais, municipais), e mostra os dias úteis que sobram, descontadas férias, emendas e dias não úteis, e os minutos a mais por dia. No ponto, o dia de emenda entra como Compensado e o de abono como Abono: não vira falta.
- Novo visual das abas das áreas (Ponto, Férias, Reembolsos, Faltas, ASO…) e das áreas do funcionário — a aba atual em destaque e o total em selo; em Ponto, Justificativas, Horas extras autorizadas e Relatório ficam como atalhos ao lado. Formulários só abrem pelo botão: Regras de hora extra e Registrar falta no topo da área, Acerto recorrente, Novo ASO, Novo atestado, Nova ausência e Novo treinamento. Nas páginas do funcionário, quadro sem nada dá lugar a uma linha com o botão de lançar.
- Controle de ponto → remessa → Recalcular pelas marcações (novo): refaz as horas realizadas de todos os espelhos do mês de uma vez, pelas regras atuais (por exemplo, a de onde saem as horas a menos), com prévia por funcionário — realizadas e saldo de hoje ao lado dos novos. Só grava os marcados; o antes e o depois ficam no histórico das horas e o saldo dos meses seguintes é refeito.
- Controle de ponto → Regras: as ocorrências que abonam o dia passam a valer também abreviadas, como saem cortadas no espelho do Secullum ("ATESTAD", "COMPE", "Fer"). Antes, esses dias contavam como falta no recálculo pelas marcações.
- Controle de ponto → Regras: nova opção para as horas negativas, que descontam da faixa 1 até zerá-la, depois das horas da faixa 2 até zerá-la, e o que ainda sobrar fica negativo na faixa 1. Com ela, a faixa 2 (fim de semana e dia não útil) nunca fica negativa. As duas opções anteriores continuam disponíveis.

### Veículos

- Abastecimentos: o relatório lido pela IA, a planilha CSV e o Telegram avisam (sem barrar) o hodômetro abaixo do último km registrado do carro até a hora do abastecimento, de qualquer origem. Nas listas de abastecimentos, esse km aparece com ⚠ — passe o mouse para ver qual leitura ele contraria.
- O abastecimento lançado à mão e a manutenção conferem o km com o último registrado do carro até a data (e hora) do lançamento — de qualquer origem, não só do abastecimento anterior. Km menor só passa marcando a conferência que aparece abaixo do campo. A página de abastecimentos de cada carro ganha a coluna Uso, com o ícone de trajeto, e mostra quem abasteceu.
- Cruzamento do uso com os abastecimentos, pelo condutor e pelo horário — o relatório do posto às vezes traz o carro errado. No Histórico de uso, a saída em que o condutor abasteceu ganha o ícone de abastecimento (passe o mouse para ver posto, litros, valor e km, com aviso se foi lançado em outro carro ou se o km não cabe no trajeto). Na lista de Abastecimentos, a nova coluna Uso mostra o ícone de trajeto com o carro, a saída e a volta do condutor naquela hora; clique para abrir o histórico de uso na linha.
- O hodômetro atual de cada carro passa a ser o último km registrado, venha de onde vier (saída, devolução, abastecimento, checklist ou manutenção). É ele que serve de referência para a saída, o checklist, as manutenções e as preventivas por km, e a lista de veículos ganha a coluna Último hodômetro, com a data e de onde veio.
- Histórico de uso: anomalias marcadas em cada movimentação — km da volta menor que o da saída, volta antes da saída e saída com km diferente da volta anterior —, com aviso no topo e o filtro Só com anomalia. A gestão também exclui o lançamento direto pela lixeira da linha.
- Depois de corrigir ou excluir um lançamento (histórico de uso, abastecimentos, manutenções, checklists), a lista volta com os mesmos filtros, na mesma página e na linha em que você clicou.

### Viagens

- Faturas → Nova fatura: escolha o PDF da fatura da agência e clique em Ler com IA. A IA preenche a agência, o número, a emissão, o vencimento, a forma de pagamento e a taxa de serviço, e marca os bilhetes e hospedagens reservados que conferem com a fatura (pela pessoa e pela data ou pelo localizador), já com o valor de cada um. Hospedagem de quarto coletivo é dividida entre os hóspedes. O que está na fatura sem item reservado, o que foi reservado com outro fornecedor e a soma que não bate com o total aparecem como aviso. Confira antes de lançar.
- Faturas: valor digitado com ponto de milhar ("1.500") vale mil e quinhentos; antes virava R$ 1,50 e ia assim para a ordem. Vale também para o valor da reserva no atendimento.
- Faturas: quando a auditoria das ordens aponta algo, a tela mostra o que foi apontado e deixa ajustar ou registrar mesmo assim, com a justificativa (antes aparecia só "Não foi possível gerar a compra"). A descrição da compra passa a dizer quantas passagens e hospedagens e para que viagem, como a auditoria pede.
- Faturas: uma fatura cuja ordem o financeiro cancelou pode ser desfeita; a ordem cancelada fica no histórico e os itens voltam para "a faturar". Antes eles ficavam presos. Item reservado com outra agência não entra mais na fatura desta, e falha no meio do lançamento desfaz tudo, sem deixar ordem pela metade.
- Ler com IA: nomes parecidos (homônimos, só o sobrenome, ida e volta sem data na linha) não são mais marcados no palpite: viram aviso para marcar à mão. Crédito ou estorno na fatura aparece como aviso, a ida e volta cobrada numa linha só é avisada, a fatura já lançada é apontada antes, e o rodapé mostra quanto falta ou sobra para o total da fatura. Trocar o PDF limpa o que a leitura anterior preencheu, e escolher a agência à mão mantém as marcas da IA.
- Atendimento: viagem com reserva registrada não pode mais ser recusada (use Cancelar), para o custo continuar na fila de faturas. A exportação em planilha não deixa texto digitado virar fórmula no Excel.
- Atendimento: a reserva ganhou os campos Sai às, Chega às (com chegada em outro dia, para viagem noturna) e, na hospedagem, Hotel e endereço. O bilhete ou voucher pode ser PDF ou foto. Com outros itens ainda sem reserva, dá para usar a mesma agência e o mesmo localizador neles de uma vez (ida e volta no mesmo bilhete). Ao gravar, o formulário fecha e o aviso fica no item. Mudou a reserva de uma viagem já atendida? Quem viaja recebe o aviso da alteração.
- Atendimento: Editar pedido corrige datas, trechos, departamento e evento enquanto a viagem está aberta, e acrescenta ou tira itens. Item com reserva pode ser corrigido, mas não sai; item faturado não muda. O departamento escolhido é conferido.
- Solicitações: a busca acha pelo nome, nº, motivo, evento, cidade, trecho ou localizador; a lista ordena pela viagem mais próxima, tem os atalhos Aguardando atendimento e Pedidos de quem viaja, mostra a data da viagem e vai de 50 em 50. Ao voltar de uma viagem, a lista reabre com o filtro de antes.
- Minhas viagens: o cartão Próximas viagens mostra as viagens reservadas que ainda vão acontecer, com data, horário, hotel e localizador, e o botão Pôr na agenda baixa a viagem para o Google, o Outlook ou o celular (o arquivo também vai anexo no e-mail da reserva). Na véspera, quem viaja recebe um lembrete com os dados da reserva.
- Minhas viagens: enquanto a equipe não começou a atender, dá para editar o pedido. Depois, o botão Pedir alteração ou cancelamento manda o pedido para a equipe de viagens, que responde pela própria viagem; o aviso chega no sino e no Telegram, e a resposta fica na viagem (e vai por e-mail, se você quiser).
- Atendimento: o botão Montar quarto junta hospedagens de viagens diferentes num quarto duplo, triplo ou maior. O sistema sugere quem tem noite em comum (primeiro a mesma cidade, quem foi citado em Prefere dividir com e quem pediu coletivo), e a equipe decide: junta, move e separa até a hospedagem entrar numa fatura. A reserva é registrada uma vez e vai para todos; o valor total se divide igual, por noites ou à mão. Quem viaja vê com quem divide o quarto, na viagem e no e-mail.

### Ferramentas

- Ofícios: depois de salvar, o assinante escolhido continua na tela. Antes, ao escolher o assinante e salvar, o campo voltava a "(selecione)", o aviso de alterações não salvas barrava o Enviar para assinatura e salvar de novo deixava o ofício sem assinante. Quem tiver um rascunho assim, confira o assinante antes de enviar.

### Gestão

- Permissões que não abriam o que prometiam: Comprador passa a abrir Compras e operar os processos; Caixa — administração entra no Financeiro; Condutores e Contratos de aluguel abrem as suas telas em Veículos; Infrações vê e registra as infrações da frota; quem só autoriza cessão de espaço abre a fila e o pedido; e o módulo Ferramentas abre para quem tem só Agenda — editar ou E-mails. Cartões que levavam a "sem acesso" (Atas, Registro MTE e E-mails no Institucional, Ficha da diretoria e Movimento da folha) só aparecem para quem pode abrir.

### Portal do associado

- Minha filiação: o pedido de desfiliação tem formulário próprio, com o motivo, e mostra que foi recebido. O filiado é avisado quando a entidade informa a empresa.
- Meu cadastro: o e-mail de acesso pode ser trocado pelo próprio filiado, confirmado por um código enviado ao e-mail novo. E o cartão Mudou de emprego ou de lotação? manda os dados novos para a entidade atualizar o vínculo.

### Manual

- Pergunte à IA: a resposta agora usa os trechos do manual ligados à pergunta, de qualquer área, e cita o artigo para você ler o resto. Antes a IA só enxergava o começo do manual e respondia mal sobre Pessoal, Veículos, Votações e outras áreas.
- Os artigos de todas as áreas foram aprofundados para quem nunca usou o sistema — onde fica cada tarefa, o passo a passo com os nomes dos botões, o que significa cada campo e cada situação, o que acontece depois (quem é avisado, o que nasce em outra área), as mensagens de bloqueio com o que fazer e os erros comuns. Novo artigo Admissões e desligamentos, no Pessoal. Em Meu perfil, o ? de cada página (ponto, férias, faltas, reembolsos, diárias, caixa, dados bancários, veículos) abre a explicação para o funcionário.

## 30/11/2026 — Pessoal: roteiro de admissão e de desligamento

### Geral

- Telegram: o bot passa a atender cada pessoa na entidade dela — aprovar e devolver ordens, comprovantes por foto, diárias, checklist, viagens e pendências funcionam para qualquer entidade que use o Confluir, sem o aviso para usar o endereço da entidade.

### Meu perfil

- Ponto: o espelho que vem do relógio (AFD) ganha o PDF na lista Espelhos de ponto — gerado na hora, com as batidas originais, os ajustes, as justificativas e a ciência, sempre igual ao espelho depois de cada correção. Só a própria pessoa baixa; fica registrado.

### Filiados

- Receitas: reenviar a relação de uma fonte que já tem lançamentos na remessa agora pergunta antes de gravar: substituir a relação anterior ou somar a ela. Antes, reenviar o arquivo dobrava a receita. Linhas repetidas no próprio arquivo entram uma vez só, e a gravação é inteira ou nada.
- Receitas: a fonte pode ter mais de um depósito na remessa, quando paga em duas transferências, e o recebimento é a soma. Cada depósito tem Corrigir e Excluir. Os conciliados com o extrato só mudam desfazendo a conciliação. Na Conciliação, a segunda transferência entra como mais um depósito e a sugestão casa pelo valor que falta.
- Inadimplentes: três situações deixaram de contar como falta do filiado, com a mesma regra no relatório e na área do associado. São elas: o mês sem nenhum lançamento (a remessa criada vazia no dia 1), os meses até o início da filiação e o mês em que a empresa do vínculo não mandou a relação. A lista ganhou a coluna e o filtro de Empresa e mostra os meses sem relação da empresa. O novo quadro Empresas que não mandaram a relação abre cada uma no Controle de envio. A apuração também ficou mais rápida.
- Inadimplentes: novo quadro Na relação sem desconto, com quem a empresa lista com valor zero nos meses mais recentes. Não conta como falta, mas pede acompanhamento: em Registrar acompanhamento você escolhe o motivo (afastamento pelo INSS, licença, desconto suspenso pela empresa, outro) e quando rever. O registro vai para o prontuário e, vencido o prazo, o caso volta para A acompanhar se a pessoa continuar sem desconto. A apuração também é refeita na hora quando uma relação é lançada.
- Receitas: novo botão Histórico, na lista de remessas e em cada remessa. Ele mostra quem lançou, alterou, apagou ou moveu lançamentos e depósitos, e quem criou, fechou ou excluiu remessas, com a quantidade e o total; com até 50 linhas, dá para ver nome, CPF e valor de cada uma.
- Ficha do filiado: trocar a condição em Editar cadastro agora pede o motivo, registra a mudança no prontuário com a data e pode avisar o filiado por e-mail. Criar, alterar ou excluir um vínculo e anexar ou remover a ficha ou a carta também ficam no prontuário, com o que mudou.
- Prontuário: os registros automáticos do sistema (e o histórico vindo do sistema antigo) não se editam nem se apagam mais; para corrigir, escreva um apontamento novo. Alterar ou apagar um apontamento manual fica na auditoria.
- Fichas de filiação: a ficha aprovada com empresa agora entra em Filiação não informada à fonte e segue as etapas com a empresa até ficar Ativa, quando sai o e-mail de boas-vindas. O e-mail da aprovação foi refeito: sai em nome da entidade, diz o que vem a seguir e leva ao portal; se não sair, a tela avisa.
- Filiação coletiva: ao aplicar o processo, cada pessoa recebe por e-mail o prazo e o link para desistir, e a tela do processo mostra para quantos saiu, com o botão Enviar aos que faltam. Quem desiste recebe o comprovante com protocolo, e a equipe de filiação é avisada no sino.
- Nova filiação em massa: a planilha agora acha o CPF já cadastrado em qualquer grafia, não pendura vínculo em cadastro excluído (o unido a outro leva o vínculo ao que ficou) e segura como possível duplicado o CPF novo com o nome e o nascimento de outro cadastro, com o link para conferir. Para criar mesmo assim, marque a opção na tela.
- Ficha do filiado: quem está Ativo com desconto em folha e todos os vínculos encerrados ganha o cartão Ativo sem nenhum vínculo em aberto, com três saídas: concluir a desfiliação, iniciar a desfiliação para avisar a empresa ou registrar que continua filiado pagando por Pix ou boleto. O cartão aparece logo depois de fechar o último vínculo.
- Ficha de filiação online: o passo Seu trabalho agora pede também a data de admissão na empresa (opcional). Ela aparece no resumo da ficha, no PDF e em Fichas de filiação, e a aprovação a leva para o vínculo. Na refiliação, vem preenchida do último vínculo.

### Financeiro

- Possível duplicidade de pagamento: agora a conferência é exigida também ao pagar pelo caixa (Meu caixa → Vincular ordem) e a remessa bancária deixa de fora a ordem parecida com outra até o par ser conferido. A Ajuda foi atualizada (ordens, aprovação por alçada, caixa e remessas).
- Ordens: possível segundo pagamento. Quando a outra ordem de um par de possível duplicidade já está paga ou em Processando, a ordem mostra um alerta vermelho com o que fazer, o par vem primeiro e em vermelho em Possíveis duplicadas, e quem paga vê o item na caixa de entrada. Marcar como Processando passa a pedir a conferência (Conferi: não é a mesma cobrança), como o registro do pagamento — e o Processando em lote deixa essas ordens de fora, para conferir uma a uma.
- Conciliação: Desfazer também desfaz o que a conciliação criou. O depósito da fonte criado a partir do crédito é apagado, e a contribuição Pix que ele pagou volta a aberta, sem o recebimento. Antes o mesmo dinheiro podia ser conciliado e contado de novo. A baixa da contribuição Pix também passou a ser feita de uma vez: dois cliques não geram mais dois recebimentos.

### Aquisição

- Avaliações: novo quadro Aprovadores e avisos, para a Gestão — quem tem alçada e por onde recebe o aviso de ordem na alçada e de ordem vencida; quem não recebe por nenhum canal tem o botão Pedir para ligar, que manda o pedido ao sino da pessoa. E quem aprova sem o aviso ligado vê, em Avaliações e em Aprovar, o atalho para ligá-lo em Meu perfil → Avisos.

### Pessoal

- Ponto: as ausências cadastradas valem nos dias do espelho, mesmo lançadas depois do AFD — atestado (afastamento médico), falta justificada autorizada, férias, licença, trabalho externo. O dia coberto não pede justificativa e não conta como horas a menos (antes, afastamento médico e falta justificada descontavam das horas extras); atestado de meio período vale no dia com batidas.
- Ponto → Justificativas: o prazo não corre nos dias de férias, atestado, licença ou falta justificada da pessoa — quem estava fora quando o espelho foi liberado tem o prazo inteiro ao voltar.
- Ponto → registro do funcionário: Histórico das horas — cada recálculo, saldo refeito em cascata, horas digitadas, AFD aplicado ou justificativa aprovada guarda as horas de antes e de depois, de onde veio e quem fez.
- Ponto → remessa → Correções para o Secullum (novo): enquanto o espelho oficial continua no Secullum, a lista dos dias que o Confluir mudou (horários corrigidos, dia incluído ou retirado, abono), com o que o relógio trouxe e como ficou, para o Pessoal lançar lá e marcar "Lancei no Secullum"; dia que muda depois de lançado volta a pedir lançamento.
- Ponto → Justificativas em lote: em Meu perfil → Ponto, o funcionário marca vários dias e manda uma justificativa só (o mesmo motivo, a mesma explicação e, se for o caso, um comprovante para todos — um atestado de vários dias). Em Ponto → Justificativas, o coordenador ou o Pessoal marca várias e aprova ou recusa de uma vez; a pessoa recebe um aviso só, com os dias. As que trazem horários propostos ou pedem abono continuam decididas uma a uma, com o tratamento do dia.
- Controle de ponto → AFD do relógio: o arquivo que cobre vários meses é importado uma vez só e já aparece na remessa de cada mês que ele cobre, cada uma com as batidas do seu mês. Enviar o mesmo arquivo de novo noutra remessa desses meses avisa que as batidas já estão lá (antes, dava erro de arquivo repetido). O turno que vira o último dia do mês fecha com a batida do dia seguinte, quando o arquivo a tem.
- Férias: autorizar um gozo com abono (venda de 1/3) confere se os outros gozos do período ainda cabem no descanso; mudar os dias de direito ou o abono do período também; e desfazer a autorização devolve o abono quando só aquele gozo o pedia. Anuênios: a data de 29/02 passa a 28/02 no ano seguinte (antes o lançamento falhava).
- Férias vencidas: a gestão lança o gozo depois do fim do período concessivo marcando "Fora do período concessivo" — os dias depois do prazo ficam marcados em dobro (CLT art. 137), aparecem na lista de gozos e vão assim no movimento da folha. Antes, o sistema recusava o lançamento.
- Níveis salariais → Reajuste: só "Gerar nova tabela" (guarda a atual). O "Ajustar a tabela atual" saiu — repetido ou interrompido, reajustava em dobro e não guardava os valores anteriores.
- Plano de saúde: na troca de produto no mesmo mês, a pessoa conta uma vez só, pelo produto em vigor no fim do mês (antes, o mês saía cobrado duas vezes). A regra de custeio com faixa de idade passa a valer também para a coparticipação, e a coparticipação de quem já saiu do plano é lançada para o titular.
- Desligamento com data futura (aviso prévio trabalhado): a pessoa continua ativa até o último dia do contrato, e a ficha e a lista mostram "desliga em…".
- Movimento da folha: o CID não vai mais no arquivo para o escritório de contabilidade — fica no atestado, com o Pessoal.
- Ponto: dia com atestado ou abono e horas trabalhadas não vira hora extra inteira (só o que passa da jornada; folga trabalhada continua inteira); o turno que passa da meia-noite fica no dia em que começou; o prazo da justificativa pula os feriados nacionais e os da sede; e a ciência só vale para o espelho que o funcionário viu — se o Pessoal mudar o espelho com a página aberta, ele confere de novo.
- Reembolsos do ACT → Tipos: o teto pode valer por pedido (como era), por mês ou por ano — no mês ou ano, para a soma dos pedidos aprovados do funcionário naquele tipo. A avaliação mostra quanto do teto já foi usado e quanto resta.
- Ponto: o coordenador de departamento abre as Justificativas e a Autorização de hora extra da equipe pelo aviso da caixa de entrada — antes, sem chave do Pessoal, caía em "sem acesso".
- Ninguém decide o próprio pedido — reembolso, diária, férias, falta justificada e autorização de hora extra recusam quem é o dono, como já faziam o Telegram e o coordenador, e o próprio pedido deixa de contar na caixa de entrada. Também não se ajusta o próprio ponto, nem o de um mês com a remessa finalizada (reabra-a com o motivo).
- Contracheques, informes de rendimentos e conta bancária na ficha: quem foi desligado nos últimos 18 meses aparece na lista, marcado "(desligado em …)", para a rescisão, o 13º proporcional e o informe do ano-base. O contracheque só aceita quem é ou foi funcionário da entidade.
- Valores em reais nos reembolsos e no plano de saúde: "1.250" é mil duzentos e cinquenta e "350.50" é trezentos e cinquenta reais e cinquenta centavos (antes, 1,25 e 35.050).
- Painel do Pessoal: os avisos de ASO, férias, anuênios e níveis contam só quem está ativo, e férias e faltas a decidir batem com a caixa de entrada. Comprovante de saúde de uma justificativa do ponto continua fechado ao coordenador mesmo se o motivo for trocado depois.
- Movimento da folha para a contabilidade: a linha do desligamento passa a trazer o motivo e o aviso prévio informados ao desligar (ex.: "motivo: Pedido de demissão — aviso prévio: trabalhado").
- Admissões e desligamentos (novo): Admitir funcionário grava o vínculo (cargo, lotação, matrícula, admissão e o contrato de experiência) e abre o roteiro da admissão. O sistema confere sozinho o que está nos dados — cadastro, conta para o salário, departamento, sede, função, jornada, ASO admissional, treinamentos, relógio de ponto, plano de saúde e acesso ao Meu perfil — e você marca o resto (documentos, contrato assinado, escritório de contabilidade, crachá), ou dispensa com o motivo.
- Funcionário → Desligar: data, motivo e aviso prévio, e o roteiro do desligamento mostra o que ainda prende a pessoa à entidade — ASO demissional, banco de horas, férias em aberto, plano de saúde, reservas e autorização de veículo, patrimônio, diárias, reembolsos e caixa, departamento que coordena, contas de função e e-mail. Cortar o acesso tira as permissões, encerra as sessões e desliga o Telegram num clique; o cadastro e o histórico ficam.
- Contrato de experiência: 10 dias antes do fim de cada período, o aviso aparece no painel do Pessoal, na caixa de entrada e em Admissões e desligamentos, com Prorrogar, Efetivar ou Desligar. Cada entidade pode acrescentar os seus itens aos roteiros.
- Feriados: a sede de cada funcionário agora vem da lotação do vínculo quando ela é o nome de uma sede (ex.: Macaé, Campos dos Goytacazes) — não é preciso defini-la de novo. A tela de feriados mostra "(pela lotação)"; definir à mão continua valendo e vence a lotação.

### Portal do associado

- Quem está com a filiação, a filiação coletiva ou a desfiliação em andamento agora entra com o CPF e vê uma página de acompanhamento, com a etapa em que está, o que falta e um espaço para falar com a entidade (chega no Atendimento). O portal completo abre quando a filiação fica ativa.

## 29/11/2026 — Ponto: hora extra autorizada antes e justificativa do funcionário

### Geral

- Caixa de entrada: as ordens a autorizar contam só as que você pode aprovar — as de contrato ficam de fora para quem não tem a permissão Contratos — autorizar (salvo contrato de apoio institucional), como na tela de Avaliações, onde aparecem em Fora do seu alcance.
- Caixa de entrada: novo item Ordens vencidas esperando sua autorização, para quem aprova — o vencimento já passou e a ordem ainda espera aprovação. A contagem das ordens a autorizar deixa de fora as de custeio para quem não autoriza custeio, como na tela de Avaliações.
- Telegram: o /aprovar, a devolução, a consulta de frota e de filiados e o envio de arquivos passam a considerar as permissões dos perfis de acesso, como no painel — antes o bot recusava quem tinha a alçada ou a permissão por um perfil.

### Filiados

- Filiados, ficha do filiado: novo botão Declaração de filiação. Emite o mesmo PDF da Carteirinha da área do associado, com os mesmos dados e o QR de verificação, dizendo que foi emitido pela entidade. Não depende de a área do associado estar habilitada, e cada emissão fica no prontuário.

### Financeiro

- Ordens de pagamento: a ordem que chega ao vencimento ainda em autorização lembra quem pode aprová-la — no dia do vencimento, 3 dias depois e a cada 7 dias enquanto continuar parada, com os botões Aprovar e Devolver no Telegram. Chega pelo canal marcado em Meu perfil → Avisos para Ordem de pagamento entrou na sua alçada. E esse aviso, assim como o de entrada na alçada, vai só a quem pode aprovar a ordem: as de custeio e de contrato pedem a permissão própria.
- Ordens devolvidas e Cobranças de multas: busca e filtros na lista. Nas devolvidas, voltar de uma ordem reabre a lista com o filtro de antes.
- Ordens: a conferência "não é a mesma cobrança" aparece na página da ordem, com o motivo, quem conferiu e o link para a outra ordem. Marcada por engano, Desfazer conferência (com o motivo) devolve o par ao quadro de possíveis duplicadas e ao aviso nas duas ordens.
- Contas de caixa, Remessas e Tributos: busca e filtros na lista, e voltar de um registro reabre a lista com o filtro de antes.
- Ordens → Possíveis duplicadas: cada par tem agora Conferi: não é a mesma cobrança. Com o motivo, o par sai do quadro, da fila e do aviso dentro da ordem, e a conferência fica no histórico das duas ordens.

### Pessoal

- Ponto → Justificativas (novo): quando o espelho é liberado, cada dia com hora extra sem autorização, intervalo ou descanso abaixo do mínimo, marcação faltando, jornada a menos ou ausência pede a justificativa do funcionário em Meu perfil → Ponto — motivo, explicação e, se for o caso, o comprovante —, no prazo da entidade. O coordenador do departamento ou o Pessoal aprova ou recusa (a recusa volta com a observação). A hora extra autorizada antes não pede justificativa. Avisos no sino, no Telegram e na caixa de entrada; a lista de motivos é da entidade.
- Ponto → Justificativas: o funcionário pode informar os horários certos do dia (a batida que esqueceu), e quem decide, ao aprovar, corrige as marcações ou abona o dia sem batidas (atestado). A correção entra como ajuste — a marcação original fica no histórico, e o funcionário vê o antes e o depois — e as horas do mês são recalculadas. Recusar não tira hora trabalhada.
- Ponto → Acertos do banco: trocar o mês em Novo acerto não leva mais as marcações do mês anterior (o que fazia o lançamento recusar com "Não dá para incluir"). E um ajuste num mês até o acerto não mexe mais nos meses depois dele, que começam do zero; o valor zerado fica como foi registrado e a página do acerto mostra o saldo de hoje quando ele mudou.
- Ponto: gestão contínua. Justificativas → Prévia do mês mostra ao Pessoal e ao coordenador as ocorrências dos espelhos ainda não liberados (o AFD do meio do mês), para agir antes do fechamento. Controle de ponto → Operação (novo): a hora extra autorizada antes, depois (justificativa aprovada) ou não autorizada, por mês e departamento, ajustes à mão e motivos das justificativas — os três grupos também no Relatório do ponto. E o Dossiê para fiscalização (PDF), na Ciência dos espelhos: espelho com as batidas originais, ajustes, justificativas e ciência.
- Ponto → Ciência do espelho (novo): o funcionário confere o mês no Meu perfil → Ponto e responde — de acordo, ou contesta com o motivo; se o espelho for corrigido, a ciência é pedida de novo. O Pessoal responde às contestações (caixa de entrada e remessa → Ciência dos espelhos), vê quem falta e, ao finalizar a remessa, o que ainda está pendente; reabrir pede o motivo e fica registrado.
- Controle de ponto → Feriados (novo): cadastro dos feriados estaduais e municipais, por sede, e a sede de cada funcionário. No AFD do relógio o dia vira feriado (e não falta), o uso fora do expediente conta o dia como livre e as férias não começam nos 2 dias antes dele.
- Controle de ponto → remessa → Importar AFD do relógio (novo): o arquivo do relógio de ponto (Portaria 1510 ou 671, como o Secullum exporta) vira as marcações do mês sem IA, com a batida original guardada. Um arquivo por relógio; a mesma batida em dois relógios conta uma vez; na primeira vez, liga-se cada PIS ao funcionário. Nos dias sem batida entram as férias e ausências cadastradas e os feriados nacionais; dia de trabalho sem nada vira falta para justificar.
- Controle de ponto → Horas extras autorizadas (novo): a gestão do Pessoal ou o coordenador do departamento autoriza antes a hora extra de uma pessoa ou de um grupo, num dia ou período, até um limite por dia e com o motivo. A pessoa é avisada no sino e no Telegram e vê a autorização em Meu perfil → Ponto; o coordenador também autoriza pela aba Coordenação. A hora extra coberta não vai pedir justificativa ao funcionário — salvo as condições inaceitáveis (intervalo ou descanso abaixo do mínimo, mais horas que o limite do dia), cujos limites a entidade configura.

### Veículos

- Contrato de locação: a multa que chega cobrada pela locadora vira infração. Ao gerar a cobrança com a categoria Infração, marque Registrar também a infração — o condutor vem sozinho (quem estava com o carro naquele dia, pelo histórico de uso, ou o condutor dedicado), é avisado para justificar, e a infração já nasce ligada à ordem da cobrança, com o prazo de indicação, sem gerar uma segunda ordem para a mesma multa.
- Contrato de locação: a franquia de km por mês de cada carro agora se informa ao vincular (ou na linha do veículo), e a linha mostra o km do mês até hoje e a projeção para o mês inteiro — em amarelo quando vai passar, em vermelho quando já passou. O aviso também aparece nos alertas do painel de Veículos, para dar tempo de trocar o carro de uso antes de pagar km extra.
- Abastecimentos: a coluna Km/l mostra o consumo de cada abastecimento, e o que foge do padrão do carro ganha um selo — consumo alto (rodou muito menos que o normal para os litros: erro de digitação, tanque de outro carro, uso do cartão fora do carro ou problema mecânico) ou rendeu demais. Os de consumo alto do último mês aparecem nos alertas do painel de Veículos. Completas a poucos km e hodômetro digitado errado não geram alerta falso.
- O carro que não voltou na previsão de retorno agora gera aviso — no 1º, 3º e 7º dia de atraso e depois toda semana, até a devolução ser registrada. O condutor recebe no sino (e no Telegram ou e-mail, se quiser) para avisar a recepção ou combinar uma nova data; a recepção e a gestão da frota recebem a pendência com quem está com o carro e o atalho para registrar a devolução.
- Custos da frota (novo): o custo por km de cada carro em 3, 6 ou 12 meses — combustível, manutenção e, no carro de locação, a parte dele na mensalidade, divididos pelo km rodado. No alto, o custo por km da frota toda, dos carros próprios e dos de locação, para comparar e decidir entre manter o carro próprio e alugar. O km vem das leituras do hodômetro; leitura digitada errada fica de fora.
- O botão Registrar do aviso de preventiva, na página do carro, já abre a manutenção com a programação escolhida e a descrição preenchida — antes era preciso escolher o plano, e quem esquecia não zerava o contador. Com mais de uma preventiva no aviso, cada uma tem o seu botão.
- O cadastro do veículo ganhou o prazo do licenciamento (CRLV) e o vencimento do IPVA, como já existia para o seguro. Nos 30 dias antes, e depois de vencidos, aparecem no painel de Veículos, na página do carro e no resumo diário de vencimentos — com o lembrete de que o licenciamento vencido deixa o carro ser retido na fiscalização e o IPVA atrasado trava o licenciamento. Pago, informe a data do ano seguinte. Carro de locação fica de fora: quem paga é a locadora.
- Infrações: o prazo para indicar ao órgão o condutor que dirigia. Ao registrar a infração, informe a data limite impressa na notificação de autuação (ou marque que não se aplica). O painel de Veículos avisa nos 7 dias antes, o resumo diário de vencimentos nos 10 dias antes, e a página da infração mostra quanto falta; o condutor é avisado de que vão pedir a assinatura dele no formulário de identificação. Feita a indicação, registre na infração (data e, se quiser, o protocolo) — fica no histórico. Perdido o prazo, a multa fica com a entidade e pode vir a multa por não indicação.
- Contrato de locação: o formulário Gerar cobrança já abre com a próxima cobrança sugerida — o período começa no dia seguinte à última cobrança e vai por um mês (parando no término da vigência), com a mensalidade como valor (proporcional aos dias, quando o período sai mais curto) e o vencimento à mesma distância do fim do período que o da última. A fatura lida pela IA substitui o que foi sugerido, e trocar para TAG, infração ou taxas limpa os campos.
- Agenda da frota (novo): a semana de cada carro, de segunda a domingo — quem está com ele (uso registrado na saída), quem reservou (tracejado) e quem está na rua com o retorno atrasado (em vermelho). Dois compromissos no mesmo carro e no mesmo dia ficam marcados. Embaixo, os pedidos da semana que ainda esperam um carro, com quantos estão livres nos dias de cada um. Para a recepção e a gestão da frota; também pelo botão Agenda da semana, em Agendamentos.
- Veículos, pente fino (3º lote): a manutenção ganhou o botão Editar, na página dela (gestão da frota), para corrigir km, valor, data, plano ou compra. Dois cliques em Gerar cobrança da locação — ou duas pessoas ao mesmo tempo — geram uma cobrança só. O boleto anexado junto com a fatura entra no histórico da ordem e não fica trocado se a fatura for recusada. No checklist pelo Telegram, tocar rápido em vários itens não perde mais nenhuma marcação, e o pedido do checklist ao condutor do carro dedicado não sai em dobro.
- Veículos, pente fino (2º lote): manutenção e checklist lançados errado agora têm o botão Excluir, na página de cada um (só a gestão da frota). Várias manutenções ligadas à mesma compra não somam mais que ela — em branco, a parte é o que sobrou. A preventiva cumprida de um plano por km pede o hodômetro, e o plano sem ponto de partida começa de hoje e do km atual do carro (sem como calcular, o selo diz sem referência, não em dia). O checklist pela tela recusa km menor que o último registrado, e o km informado pelo condutor do carro dedicado no Telegram passa a valer mesmo que o carro tenha uma saída antiga. O mesmo carro não pode ser reservado para duas pessoas nos mesmos dias; a saída ligada a uma solicitação tem de ser do condutor dela; o carro dedicado só sai com o seu condutor; e a saída com km menor que o da última devolução pede a conferência. O lançamento manual de abastecimento confere o km e não aceita o mesmo abastecimento duas vezes. Contratos antigos sem a marca de finalizado aparecem como vigentes, editar a descrição de uma cobrança não apaga mais o período, e finalizar um contrato já vencido fecha os carros na data do término.
- Veículos, pente fino: a cobrança da locação não aceita mais um período que encosta noutro já cobrado (o mesmo dia não é pago duas vezes), e só o mês cheio pelo valor da mensalidade dispensa a autorização. Valor digitado como 2.450 no contrato, na cobrança e na infração passa a ser R$ 2.450 (antes virava R$ 2,45). Desmarcar Ativa numa preventiva ou num item do checklist agora desliga de verdade; a preventiva vence no próprio dia, não na véspera. Pedidos de veículo que passaram da data sem retirada expiram sozinhos, e Encerradas recentes mostra as mais novas. Carro na rua não pode ser inativado antes da devolução. A média km/l desconta o primeiro tanque, e o ranking de condutores ignora km digitado errado. Importar o mesmo arquivo de abastecimentos de novo não duplica os lançamentos; placa com hífen e hora como 9:30:00 são aceitas. A CNH em foto WEBP pode ser salva, e a tela de unificar condutores mostra só parte do CPF.

### Eventos

- Certificado de participação (novo): marque Emitir certificado de participação em Editar e, depois que o evento termina, quem teve presença registrada baixa o seu na página da inscrição. A gestão emite e baixa os de todos em Certificados, no quadro Presença por dia. O PDF traz o nome, o evento, a data, o local e, em evento de vários dias, em quantos a pessoa esteve, com um código e um QR que qualquer pessoa confere em /verificar. Revogar pede o motivo e não apaga.
- O lembrete da véspera passa a ir a todos os confirmados — filiados, convidados e quem se inscreveu pelo link —, na manhã do dia anterior, com data, horário, local e o botão do código de entrada. Uma vez por pessoa (sai de novo se o evento mudar de data); quem disse no RSVP que não vem fica de fora. Cada evento pode desligar o lembrete em Editar, e a página do evento mostra quando ele sai e a quantos chegou.
- Baixar relação: nova opção Agrupar por quem convidou. No PDF (e na lista P/ assinatura), uma folha para os convidados de cada pessoa — com o nome de quem convidou, a contagem e a numeração recomeçando —, para cada diretor levar a sua à porta; os convidados sem indicação e os inscritos pelo link ou portal saem em folhas próprias. No Excel, os de cada um ficam juntos.

### Gestão

- Revisão de acessos: a revisão periódica pode abrir sozinha a cada trimestre (marque Abrir sozinha a cada trimestre, com o prazo em dias). Com uma revisão aberta, o coordenador que ainda não respondeu é lembrado a cada 7 dias, dois dias antes do prazo e no dia do prazo; no dia seguinte, a Gestão recebe o que ficou sem resposta.
- Inteligência Artificial: os preços oficiais da OpenAI já vêm preenchidos para os modelos que o sistema usa (gpt-5.5, gpt-5.4-mini e gpt-5.4-nano). O custo, o teto, as cotas, o inventário e a sugestão de modelo mais barato funcionam sem copiar a tabela; quem paga outro valor preenche o próprio, que sempre vence.
- Linha do tempo (novo): numa lista só, o que mudou na Gestão, de quem foi e quando — permissões dadas e tiradas, perfis, revisão de acessos, chave e configuração da IA, controles e conta do e-mail, chaves de API — e os avisos que o sistema mandou sozinho. Filtra por área e período; cada linha abre a tela da mudança.
- IA e E-mail: a projeção do mês — no ritmo atual, quanto o mês deve fechar e, se passar do teto, o dia em que chega lá. A Saúde do sistema avisa quando a IA ou os e-mails vão chegar ao teto antes do dia 1º.

## 27/11/2026 — Código de acesso: todos os e-mails do cadastro

### Filiados

- E-mails do cadastro com erro óbvio de digitação ("hotmail..com", "petrobras.com. br", ponto no fim) são corrigidos sozinhos — no envio do código e na ficha, com registro no prontuário. Os 21 que existiam já foram corrigidos. O que não tem conserto (telefone no campo, falta o @) aparece na Saúde dos cadastros como E-mail inválido; o filiado ativo só com e-mail assim entra na Oposição como sem e-mail e informa um novo.

### Representação Sindical

- Oposição: a tela diz para quais e-mails do cadastro o código saiu e, se algum não recebeu, o porquê (acabou de receber um, muitos pedidos, falha no envio). Antes, dizia "o código foi para os e-mails do seu cadastro" mesmo quando um deles não recebia nada.

### Pessoal

- Controle de ponto → Acertos do banco (novo): registre os meses em que o banco de horas é zerado, de uma pessoa, de um departamento, de algumas ou de todas, com o motivo (pago em folha, compensado em folga, vencido, rescisão, acordo coletivo). A tela mostra o saldo de cada um antes de zerar; a remessa seguinte começa do zero e as já lançadas são recalculadas. O quanto foi zerado fica registrado, aparece na página do funcionário e no Meu perfil → Ponto, e vai ao movimento da folha: horas pagas a pagar, horas negativas a descontar. Se o acordo coletivo fixa os meses de zeramento, marque-os em Acerto recorrente e a caixa de entrada lembra.
- Controle de ponto → Relatório (novo): o ponto e as horas extras de um período, de todos, de um departamento ou de uma pessoa — horas realizadas e pagas nas duas faixas, o valor pago e o custo médio da hora, o banco no fim do período, os acertos e as divergências a conferir (saldo que não fecha, cadeia quebrada entre remessas, hora paga sem saldo, valor da hora fora do padrão). Em PDF e em planilha. O PDF de cada funcionário ganhou as horas pagas por faixa, o valor pago e os acertos do banco.
- Controle de ponto → remessa → Horas pagas pelo contracheque (novo): escolha a remessa de contracheques em que as horas extras do mês foram pagas, confira a prévia e grave — as horas pagas e o valor pago (R$) de cada pessoa vêm do contracheque, com o saldo refeito. O PDF é lido no próprio sistema, pelo texto; a IA só entra se você pedir, e recebe só a linha da hora extra, sem nome nem CPF. Antes, informe as rubricas em Contracheques → Configuração (o botão Procurar acha as do seu contracheque).
- O painel do departamento passa a mostrar, em Precisa de atenção, os avisos do plano de saúde — reajuste anual sem a tabela nova, beneficiários com alerta no mês e quem muda de faixa etária no mês que vem —, e o cartão Plano de saúde conta os avisos da conferência do mês.
- Plano de saúde: a mesma pessoa não entra duas vezes no mesmo contrato — nem pela página do contrato, nem pela inclusão a partir da fatura, que agora só oferece quem ainda não está no plano. O aviso de reajuste anual sem a tabela nova aparece também no alto da página do contrato.
- Plano de saúde: a caixa de entrada e a conferência do mês avisam o reajuste anual sem a tabela nova, o funcionário desligado que continua no plano como ativo e o dependente desativado no Pessoal que continua no plano; o movimento da folha leva o mesmo aviso. Na fatura da operadora, quem foi cobrado sem estar no plano pode ser incluído dali mesmo, um a um ou todos os sugeridos pelo nome de uma vez (a carga inicial do plano).

### Veículos

- O carro de locação de uso dedicado, que não passa pela recepção, tem o checklist feito pelo próprio condutor no Telegram. Quando chega o prazo do checklist, o condutor recebe o pedido com o botão Fazer o checklist agora (e um lembrete a cada 3 dias), ou manda /checklist quando quiser: o bot pede o km do painel, pergunta se cada problema apontado continua ou foi resolvido, mostra os itens para marcar (em ordem, com problema ou não se aplica) e pede a descrição de cada problema. O checklist entra no histórico como qualquer outro, e o km passa a ser o do carro. O resumo diário de vencimentos avisa a gestão do carro dedicado com o checklist vencido, a quem foi pedido — ou que o condutor não tem o Telegram vinculado.

### Eventos

- Lançar presenças (novo), no quadro Presença por dia da página do evento: para registrar depois quem veio — a partir da lista de assinatura em papel, por exemplo — ou retirar uma presença marcada por engano. Escolha o dia, marque e desmarque numa lista com busca e salve de uma vez; funciona também com o evento encerrado. A presença lançada aqui aparece como lançada depois, com quem lançou e quando, e cada lançamento ou retirada fica registrado.

### Gestão

- E-mail: avisos à Gestão (sino, e-mail e Telegram) quando os e-mails chegam a 80% e a 100% do teto mensal ou da cota de um departamento (a cota avisa também o coordenador), quando a rejeição dos últimos 7 dias passa de 5%, quando o provedor recusa a chave da conta própria ou o remetente sai dos domínios verificados, e quando os últimos e-mails falham todos. Cada aviso sai uma vez por período; ligue ou desligue em Meu perfil → Avisos.

### Portal do associado

- O código vai para todos os e-mails do cadastro (o pessoal e o da empresa), como na Oposição, e vale o de qualquer um. Antes ia só para o primeiro, e quem olhava só o outro não recebia.

## 26/11/2026 — Ordens: filtro por projeto com as ordens das compras

### Geral

- Arquivos enviados ficam menores: em qualquer campo de arquivo, a foto grande (de celular, por exemplo) é reduzida antes de sair do navegador — sem diferença visível — e o envio espera ela ficar pronta; foto acima de 4 MB deixa de dar erro. No servidor, fotos e PDFs sem assinatura são compactados antes de guardar. Documentos com assinatura digital (gov.br, ICP-Brasil) e os PDFs assinados pelo sistema são guardados exatamente como vieram.
- Correções: o aviso de ordem devolvida não corta mais o "s" final do motivo; o NIT/PIS com pontos é aceito no RPA avulso.

### Filiados

- O aviso Possível divergência de cadastro, no sino, agora abre a nova fila Divergências das votações (em Cadastros pendentes), já no caso. Cada voto liberado com o cadastro em desacordo mostra o que veio da votação e as fichas do CPF, com o que difere em vermelho. A ficha só muda com a fonte escolhida — lista da empresa, contato pelo telefone ou e-mail que já estavam no cadastro, atendimento presencial, relação de desconto da empresa ou só a declaração do eleitor —, sem pedir documento; o prontuário guarda o antes, o depois, a fonte e quem mudou. Quando duas fontes concordam, a correção já vem sugerida. O aviso também passou a dizer o que difere (o nome ou o nascimento).

### Financeiro

- Cartões: a lista ganhou busca (apelido, bandeira, final ou titular) e filtros de tipo, uso e situação. Ao abrir um cartão e voltar, a lista reabre com o filtro que estava.
- Ordens, possíveis duplicadas a pagar: a lista abre com os pares — a ordem X parece duplicada da ordem Y —, com as duas lado a lado (código, situação, descrição, vencimento e, se já paga, a data do pagamento), o favorecido e o valor. Antes, as ordens apareciam soltas, sem dizer qual repetia qual.
- Centros de custo: ao abrir uma conta e voltar, a lista reabre com a busca, o tipo, a situação e a página que estavam. A busca pelo nome da conta ignora acento.
- Auditoria das ordens: o alerta Vencimento já passado ganhou tolerância de 3 dias (a compra lançada logo depois de vencer não alerta mais) e não avalia a ordem já paga — a regularização lançada depois do pagamento. O vencimento de meses ou anos atrás continua alertando.
- A ordem em Processando com o vencimento já passado aparece como Processando (vencida), em vermelho, na lista, no extrato, na ordem, na compra, no contrato e no fornecedor — o débito saiu e falta registrar o pagamento. Até o vencimento, segue Processando (o boleto ou a transferência agendada). O filtro de situação tem as duas opções, e as filas do Financeiro também: Processando (vencida), urgente, e Processando (agendadas até o vencimento), informativa; a pagar vencidas conta só as A pagar.
- Ordens devolvidas de qualquer origem: quem lançou um reembolso, uma diária ou um custeio devolvido agora é avisado e lembrado toda semana, como já era nas compras. Na caixa de entrada, o item Ordens devolvidas para você abre Minhas ordens devolvidas, com o motivo e o botão Abrir a origem, onde se corrige.
- Centros de custo voltou para os atalhos principais do painel (estava recolhido em Mais ferramentas).
- Ordens (Extrato): a seção Lançamentos futuros abre recolhida, para o dia de hoje, as vencidas e as pagas aparecerem logo. Ela abre ao clicar nos cartões Próximos 7 dias ou Próximos 30 dias, em mostrar todos, ou no próprio título.
- Ordens devolvidas (novo): todas as ordens devolvidas esperando correção, da mais antiga para a mais nova, com há quantos dias estão paradas, o motivo, quem devolveu e quem lançou. Paradas há mais de 30 dias ficam em destaque; cada uma se corrige (abre a compra ou a ordem) ou se cancela com motivo. Em Minhas solicitações, a devolvida parada há mais de 30 dias ganha o aviso.
- Ordens: o filtro Projeto passa a achar também as ordens que vieram de uma compra do projeto (antes, só as lançadas com o projeto). A ordem de uma compra herda o projeto dela, e quando a compra muda de projeto — na edição da compra ou na transferência de despesa — as ordens vão junto.

### Aquisição

- A nova compra ganhou o campo Finalidade (para quê), obrigatório — ele entra na descrição da ordem e era o que a auditoria mais cobrava. Na compra vinculada a um projeto, a finalidade é opcional: o projeto já diz para quê, e a auditoria não a cobra.
- Contratos: as ordens do sistema anterior com o valor que o contrato repete passaram a ser parcelas e entram na numeração (Parcela 1, 2, 3…); as demais seguem em Do sistema anterior.
- Contratos sem valor: quando as parcelas repetem o mesmo valor, o sistema sugere — na página do contrato (Usar R$ …) e na Saúde dos contratos (Preencher todos, com a lista). Com o valor, a parcela nesse valor nasce autorizada pelo contrato, sem passar pela alçada.
- Contratos: no filtro Vencidos, um quadro separa os contratos vencidos que ainda têm pagamento em aberto (Ver só esses — a linha mostra quantos) dos que só acabaram, que podem ser finalizados em lote: escolha há quanto tempo venceram (30, 90, 180 dias ou 1 ano), veja quantos são e finalize. Cada um pode ser reaberto.
- Contratos: novo botão Finalizar contrato — para o contrato cumprido, rescindido ou substituído. Ele fica como Finalizado (com a data, quem finalizou e o motivo), sai de vigentes e vencidos e dos alertas, e entra no filtro Finalizados. As parcelas ainda não autorizadas que vencem depois podem ser excluídas junto; dá para reabrir se foi engano.
- Quem tem alçada aprova o pagamento na própria página da compra — a ordem Em autorização traz Aprovar e Devolver; acima da alçada, a linha diz até quanto você aprova.
- Avaliações de ordens: a ordem de custeio (e a de contrato que pede a autorização de contratos) só aparece em Na sua alçada para quem pode aprová-la — alçada e a permissão de autorizar. Para os demais, fica no quadro Fora do seu alcance com o aviso da permissão que falta; antes, aparecia como aprovável e só dava erro ao clicar em Aprovar. Vale também para a tela Aprovar do painel e o /aprovar do Telegram.
- Contratos: os pagamentos do contrato ficam em dois quadros — Parcelas (os pagamentos previstos, numerados no contrato: Parcela 1 de 12, Parcela 2 de 12…) e Pagamentos avulsos (extraordinário, sob demanda, RPA). Dois botões: Gerar parcelas, com a prévia dos números que serão criados, e Pagamento avulso, que pede o que está sendo pago. Mensalidade lançada como avulso é apontada e se corrige na linha com É parcela.

### Veículos

- Condutores: ao escolher o arquivo da CNH (PDF da CNH Digital, foto ou digitalização), a IA lê a carteira e preenche o número de registro, a categoria, a validade e as observações (EAR, lentes); no cadastro novo, já escolhe o usuário dono do CPF. Aparecem o que foi lido e os avisos — CNH vencida, campo ilegível, CPF diferente do cadastro da pessoa. Confira antes de salvar.

### Eventos

- Eventos e Projetos: o evento ganhou o campo Projeto (se houver). As viagens pedidas para o evento entram sozinhas no projeto e no gasto dele — inclusive pelo Telegram —, e no pedido de viagem, ao escolher o evento, o projeto já vem preenchido. A página do projeto mostra os Eventos do projeto, com a data, a situação e as inscrições confirmadas; a do evento mostra o projeto.
- O botão Fechar inscrições, na página do evento publicado, encerra as inscrições antes do prazo — a caixa de confirmação avisa que ninguém mais consegue se inscrever, nem pelo link público nem pelo portal. Quem já se inscreveu continua inscrito, e a equipe ainda pode lançar convidados. Enquanto o prazo de inscrição configurado não terminar, aparece Reabrir inscrições.
- Ao fechar as inscrições, dá para deixar um recado (até 300 caracteres), que aparece para quem tentar se inscrever, depois de "As inscrições foram encerradas." — por exemplo, "Vagas esgotadas. Haverá nova turma em março". E, depois que a recepção registra a primeira presença, o botão Baixar relação… ganha a opção Presença: só quem veio ou só quem faltou, de qualquer dia ou de um dia escolhido. No Excel há uma coluna de presença por dia; no PDF, em quantos dias a pessoa esteve.
- Cada fechamento e cada reabertura das inscrições fica registrado — quem fez, quando e o recado. A página do evento mostra o Histórico das inscrições, com o vaivém que antes se perdia (o evento guardava só o último fechamento).

### Ferramentas

- Projetos: os cartões de Marcos e de Tarefas só aparecem quando o projeto tem algum. Sem nenhum, quem edita usa Novo marco e Nova tarefa, no topo da página, que abrem o cartão já com o formulário.
- Projetos, viagens e diárias: no Financeiro, o filtro Projeto das ordens acha também a ordem da fatura de viagens e a da remessa de diárias do projeto. A diária entra no gasto do projeto líquida das infrações abatidas, como na remessa. O /diaria do Telegram pergunta o projeto depois do motivo, e a diária já lançada ganha, troca ou perde o projeto na página dela (Pessoal ou Diretoria → Diárias).
- Projetos: viagens e diárias entram no gasto do projeto. O pedido de viagem e a diária (no Meu perfil e na Diretoria) ganharam o campo Projeto (se houver); a viagem já pedida se liga a um projeto na página dela, em Vincular. Em Despesas do projeto aparecem as viagens (número, passagens e hospedagens, evento — sem o nome de quem viaja), com o valor que a fatura cobrou, e as diárias somadas; a viagem também se transfere para outro projeto, com as passagens e hospedagens.
- Tarefas: embaixo do título de cada tarefa, em letra menor, aparece de onde ela vem — o projeto ou a demanda —, em Meu perfil → Minhas tarefas e na lista de Tarefas (a coluna Vínculo saiu). Quem executa a tarefa vê o nome mesmo sem a permissão de Projetos ou Demandas; o link para a página fica com quem tem a permissão. No calendário de prazos, a origem aparece junto com o responsável.
- Projetos: as despesas ficam num cartão só, Despesas do projeto: cada compra e cada custeio com as suas ordens de pagamento embaixo, as ordens lançadas direto no projeto e os reembolsos somados. Transferir uma compra (ou um custeio) para outro projeto leva todas as ordens dela.

### Institucional

- Custeio institucional: o custeio pode ser de um projeto. Escolha o Projeto no cadastro ou, no custeio já autorizado, use Vincular a um projeto na página dele: as ordens do custeio entram no gasto do projeto e no filtro Projeto do Financeiro.

### Gestão

- E-mail → Conta de envio (novo): a entidade pode mandar os e-mails pela própria conta no Brevo ou no Resend, com o remetente do domínio dela (ex.: comunicacao@sindicato.org.br), o nome que aparece e o endereço de resposta. A chave fica cifrada, é testada antes de salvar e todo dia de manhã, e se for recusada num envio o e-mail sai pela conta da plataforma, sem se perder. No Brevo, um webhook com token próprio traz a entrega e a rejeição.
- E-mail: controles do envio — desligar o e-mail de um módulo, teto mensal de e-mails e cotas por departamento, parando ou só avisando no limite. Acesso, códigos, votação e assinatura nunca são barrados. E o endereço que o provedor rejeita de vez (inexistente, bloqueado, spam) para de receber e vai para Endereços bloqueados, onde a Gestão libera ou bloqueia à mão.
- E-mail (novo): os e-mails que o sistema envia, por processo, módulo, pessoa e departamento, com quantos foram entregues, rejeitados ou não saíram. O histórico busca pelo destinatário — para responder "o e-mail chegou para fulano?" — e mostra o motivo da rejeição. Sai também em planilha, e a Saúde do sistema avisa quando a rejeição passa de 5%.
- Inteligência Artificial → Inventário (novo): todas as operações que o sistema faz com IA, por módulo, com quantas vezes rodaram, o custo médio de cada uma, quanto tempo uma pessoa levaria para fazê-la à mão e o tempo de trabalho poupado — no período ou acumulado desde o início. O tempo de cada operação vem estimado e a Gestão pode ajustá-lo ao jeito da entidade. Sai também em planilha.

### Portal do associado

- Portal do associado, votação e oposição: o filiado com dois e-mails no cadastro (o pessoal e o da empresa) recebe o código nos dois e agora entra por qualquer um deles. Antes, depois de entrar por um, o outro dava "Este CPF já está vinculado a outra conta de acesso".

### Manual

- Congressos ganhou um artigo para cada fase do evento — o dia do evento (credenciamento, crachás, troca de suplente, presença e quórum), propostas e grupos, plenária e moções, e encerramento, resoluções e eleição. O artigo da inscrição explica tudo o que o participante faz pelo link pessoal. As páginas de Congressos e de Inscrição em congresso no manual voltaram a abrir.
- O botão Ajuda desta tela (o ? no topo) agora abre o artigo da tela em que você está em quase cem telas que antes caíam no índice da área — a ficha do filiado, do funcionário e do veículo, as páginas do Meu perfil, Compras, Eventos, Ferramentas e Votações. Os artigos também ganharam avisos nas ações que não se desfazem, como concluir a apuração da urna, registrar presença no mesário, remover documento do vínculo e unificar cadastros.

## 25/11/2026 — Ordens: escolher a conta do favorecido na correção

### Filiados

- Cadastros repetidos da mesma pessoa (vindos do Bubble): a página do usuário (Gestão → Usuários) e a ficha do diretor avisam quando a pessoa tem outro cadastro, com o mesmo CPF ou o mesmo nome, e oferecem o botão Unificar: fica o cadastro com login, e a diretoria, as permissões e os pedidos do outro passam para ele. Com dois cadastros, a pessoa podia ficar sem conseguir pedir viagem ou diária. Ao incluir um diretor, o sistema passa a escolher o cadastro com login. Em Nova pessoa, um nome que já existe sem aquele CPF pergunta antes se é a mesma pessoa.

### Financeiro

- Ordens: filtrando um Favorecido, o extrato já abre com todo o período dele (antes mostrava só os últimos 30 dias e parecia que não havia ordens). Com qualquer filtro, o extrato avisa quantas ordens pagas ficaram antes do período e oferece Ver todo o período ou Abrir na Lista. E a busca por nome (entidades apoiadas, contratos, ajudas e o seletor de empresa) ignora acento e espaço repetido e aceita as palavras em qualquer ordem; em Nova entidade, um CPF/CNPJ que já tem cadastro abre o cadastro existente em vez de recusar.
- Ordens: no Corrigir ordem, ao escolher Pix ou TED aparece a lista com as contas cadastradas do favorecido (a favorita já marcada), e dá para trocar só a conta. A conta do filiado favorecido de um custeio ou de um reembolso passa a ser encontrada — antes a correção para TED dizia que ele não tinha conta registrada.

### Aquisição

- Compra direta acima do limite agora pede a cotação — os orçamentos de outros fornecedores (fornecedor, valor e o PDF), que ficam como propostas do processo e fazem a auditoria considerar a compra cotada, ou o motivo da dispensa (fornecedor exclusivo, emergência…), que vai no alerta para quem autoriza e aparece no processo.
- O mesmo fornecedor pode mandar mais de uma proposta na cotação (versões, marcas ou condições diferentes) — a cotação rápida não recusa mais. Para a regra da proposta única, cada fornecedor conta uma vez: duas propostas da mesma empresa acima do limite ainda pedem a justificativa.

### Pessoal

- Plano de saúde → Fatura da operadora (novo): envie a fatura do mês (PDF, planilha, CSV ou foto) e a IA lê o valor de cada beneficiário; o sistema compara com a conferência do mês e mostra quem foi cobrado sem estar no plano, quem está no plano sem cobrança e as mensalidades diferentes da tabela. A linha que não casou se casa à mão, a coparticipação da fatura pode ser lançada no mês com um clique, e a fatura é marcada como conferida. O arquivo não é guardado e, da coparticipação, só entra o valor.
- Plano de saúde: a caixa de entrada avisa os beneficiários com alerta no mês (dependente que perdeu o direito pela idade, comprovante de estudante vencido, dado faltando) e quem muda de faixa etária no mês que vem; o movimento da folha ganhou a seção Plano de saúde, com o desconto do mês de cada funcionário e o que mudou; e quem está no plano vê Meu plano de saúde no Meu perfil, com a mensalidade de cada um, o desconto no contracheque e o que muda no mês que vem.
- Plano de saúde (novo): o contrato com a operadora, a tabela de preço de cada produto nas 10 faixas etárias da ANS (cada reajuste é uma tabela nova, com o percentual aplicado sobre a atual), as regras de custeio (percentual ou valor fixo, por tipo de beneficiário, condição, produto, cargo, departamento, pessoa ou idade), quem pode ser dependente e até que idade, e quem está no plano — inclusive aposentados e demitidos que o mantiveram. A Conferência do mês mostra cada beneficiário com a faixa, a mensalidade, a parte da entidade e o desconto do funcionário, o que mudou desde o mês anterior e os alertas (faixa, idade-limite, estudante).

### Veículos

- No contrato de locação, o centro de custo agora vem depois do departamento e mostra só os centros dele — como já era no contrato de Aquisição. Contrato antigo sem departamento abre no departamento do centro já escolhido.

### Viagens

- A ficha do diretor e a página do funcionário ganharam o cartão Viagens e hospedagens, com o que a entidade adquiriu para a pessoa, ano a ano: viagens, passagens (aéreas e rodoviárias), noites de hotel e valor, e a lista das viagens atendidas. Os valores aparecem para quem atende as viagens, para quem vê as diárias da diretoria e para a gestão de Pessoal. Em Meu perfil → Minhas viagens, cada um vê o próprio quadro por ano, sem valores.

### Ferramentas

- Projetos: a despesa lançada no projeto errado pode ser transferida para outro projeto em andamento, no botão de setas da compra (vai com as ordens dela) ou da ordem lançada direto no projeto. O motivo é obrigatório, o gasto muda nos dois projetos na hora e o cartão Transferências de despesa mostra o que foi, para onde, o valor, o motivo e quem transferiu. O centro de custo da ordem não muda.
- Projetos: o gasto do projeto passa a ser o que foi de fato pago ou está a pagar — as ordens de pagamento do projeto, inclusive as que vieram das compras e dos reembolsos —, mais o comprometido (compra ainda sem ordem). Antes contava só o solicitado em Aquisição, até compra cancelada. A página do projeto mostra Pago, A pagar, Comprometido e Saldo, e a lista das ordens de pagamento; a lista de projetos mostra o Gasto em andamento.
- Agenda: na coluna do dia do painel, cada compromisso abre ao clicar (na Agenda da semana da aba Gestão também). E os eventos publicados passam a aparecer na agenda do portal do filiado, com o atalho para a inscrição.

## 24/11/2026 — Contratos: parcela no lugar de uma cancelada

### Financeiro

- Corrigir ordem: o valor de uma ordem já autorizada é comparado com o que foi aprovado. Para menos (ou até o aprovado), a autorização continua valendo e a ordem segue para pagamento — o caso do valor digitado errado; para mais, ela volta para autorização. O histórico diz qual dos dois aconteceu. Na ordem de uma compra, o valor da compra acompanha a correção, e os indicadores de Aquisição também. Ordem de RPA não tem o valor corrigido por ali, porque é o líquido do recibo: com o recibo errado, exclua o RPA e emita de novo.
- Caixa: aprovar e reconhecer andam juntos. Quem é o responsável pelo caixa e aprova a ordem de uma compra debitada nele já reconhece a despesa, sem passar pelo Para reconhecer. E, ao reconhecer no Meu caixa (ou pelo Telegram) a compra que outra pessoa lançou, a ordem em autorização é aprovada junto, se o valor está dentro da sua alçada.

### Aquisição

- Fornecedores → Cadastros duplicados: busca por nome, razão social ou CPF/CNPJ, nas duas abas. Ao abrir a ficha de um fornecedor e voltar, o botão Duplicados reabre a mesma aba com a busca que estava (antes, a ficha só voltava para a Lista).
- Notas a receber: busca por código, produto, fornecedor, vendedor ou comprador e filtros de departamento e Há 7 dias ou mais, nas compras em marketplace aguardando a nota e nas compras sem nota fiscal. Ao abrir uma compra e voltar, a lista reabre com o filtro que estava.
- Recebimentos: busca por código, produto ou fornecedor e filtros de departamento e Só atrasados. Ao abrir uma compra e voltar, ou ao registrar uma chegada, a lista reabre com o filtro que estava.
- Área do comprador: a fila ganhou busca por código ou produto e filtros de etapa, departamento e Prazo vencido. Ao abrir um processo e voltar, a fila reabre com o filtro que estava.
- Minhas solicitações: busca por código ou produto e filtro pela etapa (solicitada, em cotação, comprada…). Ao abrir uma compra e voltar, a lista reabre com o filtro que estava — o botão de voltar da compra leva à lista de onde você veio, Minhas solicitações ou Processos de compra.
- Na página do contrato, as parcelas se geram só pelo botão Nova ordem de pagamento, no cartão Ordens de pagamento; saiu o cartão repetido Gerar ordens de pagamento do meio da página.
- Na página do contrato, Redigir minuta e Adicionar aditivo ficam no topo, ao lado de Excluir; os cartões Minuta e Aditivos só aparecem quando já há minuta ou aditivo. E a lista de ordens ganhou a coluna Nota: Anexar nota recebe a nota fiscal que falta, inclusive da ordem já paga, sem mudar a situação dela.

### Ferramentas

- Ofícios parados em assinatura: quando vários chegam juntos ao dia do lembrete, quem enviou recebe um aviso só, com a lista dos ofícios e o atalho para os que aguardam assinatura (antes, era um aviso por ofício). E o PDF de um ofício emitido à mão aceita até 4 MB, como diz a mensagem.

### Institucional

- Contratos e ajudas: ao gerar ordens, a parcela de uma ordem cancelada pode ser gerada de novo; antes, o vencimento ficava ocupado e a parcela era pulada. O Primeiro vencimento agora sugere a parcela seguinte à última lançada (nunca uma data passada), mostra qual foi a última e avisa quando a data escolhida está no passado ou antes dela.
- Ajudas institucionais: a lista de ordens também ganhou a coluna Nota, com Anexar nota para a nota fiscal que falta, inclusive da ordem já paga.

## 23/11/2026 — Aquisição: valor de compra fora da escala

### Representação Sindical

- Oposição: com a campanha já recebendo oposições, as decisões Vídeo da campanha, Assinaturas aceitas na carta e Prova exigida do não filiado podem mudar, para exigir mais ou menos. Ao salvar, a tela mostra o que passa a valer e pergunta se deseja prosseguir. A nova regra vale para quem registrar dali em diante: quem já se opôs continua com as regras de quando se opôs (inclusive na avaliação e na carta), e a mudança fica na trilha da campanha.
- Oposição: na oposição registrada sem a matrícula, quem avalia vê Completar matrícula, nos dados do opositor: informa o número obtido com o trabalhador ou com o RH da empresa e de onde ele veio. A matrícula passa a constar da oposição e das relações às empresas, e o registro fica na trilha com o seu nome.

### Financeiro

- Auditoria das ordens: a regra Cobrança em duplicidade, na compra, compara também pela data da compra. A compra lançada dias depois (que ganha vencimento novo) passa a ser comparada com a de mesmo fornecedor e valor feita no mesmo período, e a tela de confirmação mostra as duas lado a lado.

### Aquisição

- Compras: quando a análise da IA diz o que falta na descrição (a finalidade, a quantidade, a especificação), a tela de confirmação abre um campo para cada item, com o botão Completar e reanalisar: a resposta entra na descrição e a ordem vai completa para quem autoriza. E a justificativa do Registrar mesmo assim precisa explicar o motivo: a descrição colada ou só um e-mail ou número não são aceitos, e cada alerta traz um exemplo do que escrever.
- Compras com o valor digitado com a vírgula no lugar errado (R$ 72.500.000,00 em vez de R$ 72.500,00) não distorcem mais os indicadores sem aviso. O painel de Aquisição lista as compras do período cujo valor está fora da escala das ordens de pagamento, e a compra mostra o botão Usar o valor das ordens, que corrige o valor (fica no histórico da ordem). Sete compras migradas do Bubble com esse erro já foram corrigidas: o total dos últimos 12 meses caiu de R$ 84,5 milhões para R$ 8,3 milhões, o valor real.

### Ferramentas

- Ofícios parados em assinatura agora lembram quem enviou: aos 3, 7 e 14 dias de espera e depois a cada 14, com o atalho para reenviar o convite ou finalizar com o PDF assinado (ligue "Ofício que você enviou continua esperando assinatura" em Meu perfil → Avisos). A caixa de entrada mostra Seus ofícios esperando assinatura. E os documentos da entidade (alvarás, certidões) passam a entrar no resumo diário de vencimentos, 60 dias antes do fim da vigência.
- Ofícios: o ofício enviado para assinatura eletrônica que foi assinado fora do link — à mão ou pelo gov.br — agora pode ser finalizado. No cartão Assinado à mão ou pelo gov.br, anexe o PDF assinado e clique em Finalizar ofício: ele passa a Emitido com o mesmo número, o PDF abre pelo botão PDF assinado e o link deixa de valer. As assinaturas digitais do PDF são conferidas e registradas na trilha.

## 22/11/2026 — Oposição: texto do desconto com parágrafos

### Representação Sindical

- Oposição: a entrada começa pelo CPF — não é mais preciso escolher entre "Sou filiado" e "Não sou filiado". O sistema confere o cadastro e mostra o caminho: filiado com e-mail recebe o código nos e-mails do cadastro; filiado sem e-mail informa nome, data de nascimento e um e-mail seu, conferidos com a ficha (o e-mail entra no cadastro, com registro no prontuário); quem não é filiado informa nome e e-mail. Em Decisões jurídicas, a nova decisão "Filiado sem e-mail no cadastro" define o que fazer quando a ficha não tem nascimento — procurar o sindicato ou entrar só pelo nome, com aviso no checklist da avaliação —, no padrão da entidade e por campanha.
- Oposição: o detalhe do desconto da campanha aparece com os parágrafos e a lista como foram escritos — na página da oposição, na lista de campanhas do trabalhador e no comprovante. Antes, as quebras de linha sumiam e tudo virava uma linha só.
- Congressos → Encerramento (novo): ao encerrar, o que a plenária aprovou vira resolução numerada, com o texto votado congelado. Cada resolução ganha destino, responsável, prazo e situação (a encaminhar, em andamento, cumprida…), com o acompanhamento registrado; a marcada como reservada (estratégia de luta, por exemplo) fica fora do caderno público. A resolução pode ser levada à negociação do acordo coletivo, onde entra na linha do tempo, e a moção aprovada vira rascunho de ofício ao destinatário.
- Congressos: eleição da delegação para a etapa seguinte — inscrição de chapas com a hora registrada e conferência do tamanho e de quem pode compor, homologação ou impugnação, lançamento dos votos e eleitos por maioria (a mais votada leva todas) ou proporcionais. Os eleitos e as resoluções marcadas vão direto para o congresso da etapa seguinte.
- Congressos: certificados com a condição de participação e a frequência, emitidos em lote ou baixados por cada pessoa no próprio link pessoal, e conferidos em /verificar pelo código. Saem também o caderno de resoluções e o relatório final em PDF, com os números do evento, e a página pública das resoluções. No assistente, "Já decidido antes?" mostra as propostas parecidas com resoluções de congressos anteriores ou com cláusulas do acordo vigente.
- Congressos → Mesa ao vivo (novo): fila de fala com cronômetro — a pessoa pede a palavra pelo link pessoal ou a mesa inscreve; questão de ordem, esclarecimento e encaminhamento passam à frente; as inscrições encerram no número de oradores do regimento; a mesa chama o próximo, pausa ou dá mais 30 segundos. O telão mostra quem fala, o tempo, quem vem a seguir e a votação em curso.
- Congressos: votação eletrônica na plenária, quando a configuração prevê. A mesa abre a votação de uma proposta, de um bloco ou de uma moção, secreta ou aberta (nominal), ou uma priorização (cada delegado escolhe até N itens); o delegado vota pelo link pessoal, e quem não tem celular vota na estação da mesa com o crachá. Uma pessoa, um voto, por qualquer canal; no voto secreto, quem votou fica separado do voto. Ao encerrar, o resultado sai pela maioria do regimento e vai direto para a pauta.

### Pessoal

- Uso fora do expediente: o mês sai em planilha (Excel), por funcionário ou dia a dia, com as horas em HH:MM e em decimal, os horários fora da jornada e o motivo informado.
- Controle de ponto: o relatório em PDF do funcionário termina com o uso do sistema fora do expediente dos últimos 12 meses, mês a mês e dia a dia, com o motivo informado. E a resenha da IA passa a considerar esse uso nos riscos, em quem acompanhar e nas recomendações, comparando-o com as horas extras lançadas.
- A caixa de entrada avisa quem, no mês, passou de 4 h de uso do sistema fora do expediente ou usou o sistema por mais de 10 minutos num dia de férias ou afastamento. No relatório Uso fora do expediente, o nome dessas pessoas ganha uma marca. O registro do uso e os motivos ficam guardados 5 anos (regra RT37 do motor de retenção, em Institucional → LGPD).
- O painel (em Precisa de atenção) e a caixa de entrada avisam quantos funcionários ativos estão sem jornada vinculada, com o atalho para vincular. Sem jornada, o uso fora do expediente não é registrado.

### Ferramentas

- Painéis, seguidores e atalhos. Em Painéis, o trabalho de cada departamento: tarefas abertas e atrasadas, concluídas na semana, tempo médio até concluir, criadas e concluídas por semana, abertas por pessoa, demandas e projetos — ou a entidade inteira, com os departamentos lado a lado. Siga uma tarefa (na conversa) ou uma demanda (no alto da página) para receber os avisos dela; escreva @ na conversa da tarefa para mencionar alguém, que é avisado e passa a ver a conversa. Em Tarefas e Demandas, os Atalhos: Minhas da semana, Atrasadas e os filtros que você salvar, só para você ou para a equipe, com os filtros novos por departamento.
- Automações, modelos e pedidos. Em Automações, regras do tipo "quando uma tarefa atrasar, mudar a prioridade para Alta" ou "quando todas as tarefas forem concluídas, passar a demanda para Feito". Em Modelos e pedidos, modelos de demanda e de projeto com as tarefas e marcos prontos (os prazos contam a partir de uma data), e formulários de pedido: qualquer pessoa pede ao setor em Pedidos, o pedido vira demanda e quem pediu é avisado quando fica pronto.
- Tarefas: checklist e etiquetas. O ícone de lista na tarefa (e no cartão do quadro) abre os passos marcáveis, com o progresso à vista (2/5). Etiquetas, no alto de Tarefas, cria rótulos coloridos como Jurídico ou Urgente; marque-os no lápis da tarefa e filtre por etiqueta em qualquer visão. A tarefa que se repete leva o checklist e as etiquetas para a próxima.
- Tarefas: linha do tempo (Gantt). Cada tarefa vira uma barra do início ao prazo, e as setas mostram quem espera por quem: no lápis da tarefa, marque em Depende de as que precisam terminar antes. A barra fica tracejada enquanto aguarda as anteriores, e o responsável é avisado quando a última delas é concluída. Está na aba Linha do tempo de Tarefas e na página do projeto, com os marcos.
- Tarefas e Demandas: novas visões em abas. Em Tarefas, o Quadro (A fazer, Em andamento e Feito — arraste o cartão ou use Mover para), o Calendário com os prazos das tarefas, os marcos dos projetos e os prazos das demandas, e a Carga por pessoa (abertas, atrasadas e o que vence nesta semana e na próxima). Em Demandas, o Quadro com A fazer, Fazendo e Feito.

### Gestão

- Inteligência Artificial: com a cotação do dólar informada na Configuração, o custo, o teto e as cotas aparecem também em reais (na tela, nos avisos e na planilha). O histórico de chamadas passa de página em página (Mais antigas / Mais recentes). Quem está em mais de um departamento ganha um departamento principal, escolhido pela Gestão, que vale para a cota de IA e para a revisão de acessos. E a chave de IA guardada com uma chave de cifra antiga pode ser regravada com a atual (Recifrar), sem cadastrar de novo.
- Usuários: revogar o acesso agora também tira os perfis da pessoa e a desconecta em todos os aparelhos, e a ficha ganhou o botão Encerrar sessões (celular perdido, computador compartilhado). E a chave de IA da entidade é testada todo dia de manhã: se a OpenAI recusar (chave revogada, sem créditos), a Gestão é avisada antes de alguém tentar usar a IA.
- Inteligência Artificial: o novo cartão Onde um modelo menor economizaria refaz o custo dos últimos 30 dias dos processos simples (textos curtos, conversa com o bot, Pergunte à ajuda) com os preços de um modelo mais barato e mostra a economia estimada por mês; o botão Usar troca o modelo daquele processo. Para comparar, basta informar o preço do modelo menor, sem trocar nada.

## 19/11/2026 — Eventos: relação de confirmados em Excel e PDF

### Meu perfil

- Ponto: quem tem jornada vinculada vê o próprio uso do sistema fora do expediente, mês a mês e dia a dia (quanto ficou fora e onde), e informa ou troca o motivo de dias anteriores, até 60 dias atrás. A faixa amarela ganhou o atalho Ver o meu uso e os dias anteriores.

### Filiados

- Saúde dos cadastros: nova verificação "Data de nascimento suspeita" — data no futuro (século trocado na importação: 1949 gravado como 2049), idade abaixo de 14 ou acima de 110 anos, igual à data de filiação ou admissão, ou depois da filiação. Vem como apontamento (não derruba a saúde) e pode virar pendência na configuração. Importa na votação: quem digita o CPF no primeiro acesso tem o nascimento conferido com a ficha, e a data errada barra o voto.

### Representação Sindical

- Votações, primeiro acesso: quem digita o CPF não é mais barrado por ficha de filiado INATIVA com dado antigo (nome de solteira, nascimento errado) — o voto é liberado pela lista da empresa e o apto fica com "Conferir cadastro" para a secretaria acertar a ficha. Na ficha ativa, vale o nome da ficha ou o da lista (nome de casada), e nascimento impossível na ficha (no futuro, ano 2025) não conta. Quem estava travado é só tentar de novo.
- Congressos → Dia do evento (novo): mesa de credenciamento que busca por nome, CPF ou o QR do crachá ou do link pessoal, confere o documento e imprime o crachá (A6, com a cor do papel e QR) na hora — ou gera antes, em lote, quatro por folha. Segunda via invalida a anterior, e a troca de titular por suplente segue as regras da configuração e registra quem autorizou.
- Congressos: presença em cada sessão pela porta (lendo crachás em sequência, buscando o nome ou marcando na lista; sem internet, guarda no aparelho e envia depois) ou pelo código da sala — um QR no telão que muda a cada poucos segundos, lido pelo participante no link pessoal. O painel do dia mostra credenciados, quem tem direito a voto agora, presentes, quórum, a tabela por base e as trocas, e a lista de contingência em PDF serve se o sistema cair.
- Permissão nova Congressos: credenciamento, para quem opera a mesa e a porta sem poder mudar a configuração do congresso.
- Congressos → Relatoria (novo): quem recebe a coordenação ou a relatoria de um grupo opera o grupo pelo próprio link pessoal, no celular — registra apontamentos (acréscimo, supressão, alteração, dissenso) nas propostas, propostas novas do grupo (dentro da regra do regimento), a votação no grupo quando há, e entrega o relatório, que trava o grupo. O caderno de teses entra colado, uma proposta por parágrafo.
- Congressos: consolidação das propostas — fundir textos parecidos, mudar de eixo ou abrangência, classificar consenso ou debate e enviar à plenária, com alerta da cota de saída. Nenhum texto se perde: cada mudança vira versão, e a página da proposta mostra de onde ela veio (fusão, apontamentos, votação nos grupos e na plenária).
- Congressos: mesa da plenária — o bloco de consenso, o destaque (com quem pediu, se o regimento manda) e o resultado em um toque: sem oposição, crachá por contraste ou contagem, calculada pela maioria da configuração. Permissão nova Congressos: relatoria, para a comissão de relatoria e a mesa.
- Congressos → Moções (novo): quem tem direito de propor apresenta a moção pelo próprio link pessoal e recebe um QR; quem lê o QR assina em poucos toques, sabendo antes onde a assinatura vale e quem verá os nomes. Sem celular, a pessoa assina na estação da mesa com o crachá, ou a mesa lança a folha de papel. Quando o regimento exige estar no local, a assinatura pede o código da sala exibido no telão.
- Congressos: o mínimo de assinaturas da moção segue a configuração — número, percentual do congresso ou da base de origem, combinados com "ou" ou "e" (ex.: 90% da base ou 20 delegados) —, com o progresso ao vivo e o cálculo gravado no protocolo. Mudar o texto depois de assinado cria versão nova. A moção habilitada vai à mesa da plenária, sai em PDF com a lista de quem assinou e pode ser conferida em /verificar pelo código.
- Congressos → Assistente da IA (novo): na consolidação, a IA procura propostas parecidas e sugere um texto único (você escolhe quais origens entram e ajusta o texto), aponta eixo e abrangência mais adequados, o que parece fora da competência do congresso e temas iguais ou contraditórios entre grupos — a contradição aceita vira dissenso registrado para a plenária. Também lê o caderno de teses em PDF e separa as propostas por eixo, para conferir antes de gravar.
- Congressos: em cada proposta, Sugerir redação mostra a versão mais clara lado a lado com a atual e avisa quando a mudança pode ter alterado o sentido (negação, número, força do pedido). A relatoria do grupo pede a síntese do grupo (resumo e minuta do relatório) e revisa antes de guardar; a moção ganha a triagem (tipo, destinatário e alerta de conteúdo ofensivo, sem nunca inabilitar); e a configuração pode ser preenchida lendo o regimento, cada ajuste com o artigo de origem. Nada muda sem o seu aceite, os textos vão sem nomes, e o assistente mostra quantas sugestões foram aceitas ou recusadas. A configuração escolhe se a IA vale para a comissão e a relatoria, só para a comissão, ou fica desligada.

### Pessoal

- Controle de ponto → Uso fora do expediente (novo): quanto tempo cada funcionário com jornada vinculada usou o Confluir fora do horário — antes da entrada, depois da saída, no intervalo, em fim de semana, feriado, férias ou afastamento —, com o total a considerar (dias de trabalho com até 10 minutos fora não entram) e o dia a dia de cada um numa linha de 24 horas. Conta só o tempo com a aba à vista e em uso, sem guardar o que foi feito, a partir de agora. A faixa amarela de quem usa o sistema fora do horário passa a dizer que o tempo fica registrado.
- Uso fora do expediente: o funcionário informa o motivo na própria faixa amarela (urgência, combinado com a chefia, plantão ou sobreaviso, compensação de horas ou outro), e o relatório mostra o motivo ao lado de cada dia. Na remessa do ponto, a fila Dias para conferir ganhou o alerta Uso do sistema fora do horário sem marcação: uso fora da jornada num horário que as batidas do espelho não cobrem (depois da saída, no intervalo, no sábado sem batida), com quanto tempo, os horários e o motivo — indício de hora extra ou intervalo não registrado.

### Eventos

- Página do evento: no quadro Inscrições, "Baixar confirmados" entrega a relação de quem está confirmado em Excel (nome, CPF, e-mail, telefone, filiado, convidado e quem convidou, RSVP, presenças e as respostas dos campos extras) ou em PDF, para levar a sistemas que não conversam com o Confluir — portaria, hotel, buffet, credenciamento. O botão "Baixar confirmados…" abre um painel para escolher quem entra (todos, só filiados, só convidados ou só não filiados), incluir a lista de espera, sair com o CPF parcial (***.456.789-**) ou sem e-mail e telefone — o bastante para mandar a lista a terceiro só com o necessário —, e o formato: Excel, PDF ou PDF para assinatura na porta.

### Ferramentas

- Projetos: a lista virou a carteira de projetos. Cada projeto em andamento tem uma situação calculada — Atrasado (marco vencido ou término previsto passado), Atenção (tarefas atrasadas, marco vencendo em até 7 dias ou orçamento estourado) ou No prazo — com o motivo, e os atrasados aparecem primeiro. O projeto ganhou marcos: as etapas com data prevista, que você dá por cumpridas. No topo, os estratégicos, os atrasados e os que precisam de atenção; em cada linha, o andamento das tarefas, o próximo marco e o orçamento com o solicitado.
- Tarefas: conversa na tarefa. O balão na linha abre as mensagens, com anexo (PDF, imagem, Word, Excel, até 3 MB), e avisa o responsável e quem pediu. E a tarefa pode apontar o procedimento — um documento de Ferramentas → Documentos com o roteiro de como fazer —, que quem executa abre pelo ícone de livro.
- Anomalias: sugestões do sistema. Todo dia o sistema procura km fora do normal na devolução de veículos, ordens devolvidas 3 vezes ou mais, ponto incompleto recorrente, fornecedor com compras canceladas e condutor com infrações repetidas, e põe na fila Sugestões do sistema: quem cuida de Anomalias abre a anomalia já preenchida ou descarta.
- Tarefas que se repetem: em Repetir, escolha Toda semana, Todo mês, A cada 3 meses, A cada 6 meses ou Todo ano (é preciso o prazo). Ao concluir, a próxima nasce igual, com o prazo avançado — bom para rotinas como conferir o extintor ou renovar um alvará. O ícone de repetição na lista mostra quais se repetem; para parar, edite a tarefa e escolha Não repete.
- Tarefas: avisos de prazo. Na véspera, o responsável recebe "Tarefa sua vence amanhã"; depois do prazo sem conclusão, ele recebe o aviso de atraso e quem pediu a tarefa é avisado no sino (ligue o e-mail, o Telegram ou o celular em Meu perfil → Avisos). A caixa de entrada mostra Suas tarefas atrasadas e as que vencem hoje ou amanhã, e quem não tem a permissão de Tarefas acompanha e conclui as suas em Meu perfil → Minhas tarefas. Em Tarefas, o quadro Atrasadas por responsável e o filtro por pessoa.

### Gestão

- A área tem permissão própria, "Gestão do sistema" (IA, integrações e revisão de acessos), separada de Organização — quem tinha Organização recebeu a nova; tire de quem só cuida da sede. Nova Revisão de acessos (Gestão → Usuários e permissões): desligados no Pessoal, diretores fora do mandato, quem não entra há mais de 90 dias e logins nunca usados que ainda têm acesso, com o botão Revogar. E os administradores são avisados quando a IA passa de 80% e de 100% do teto do mês e quando a OpenAI recusa a chave da entidade (sino; e-mail, Telegram ou celular em Meu perfil → Avisos).
- Inteligência Artificial: Modelo por processo — um modelo mais barato nos processos simples (redigir textos curtos, resumos) e o mais forte só onde a leitura pesa (PDF, CAT, contracheque), com o uso de cada processo nos últimos 30 dias para escolher onde vale trocar; cada modelo novo é testado com a chave da entidade antes de salvar. E a Planilha do uso: este mês, mês passado, 90 dias, este ano ou ano passado, com o uso por mês e departamento (para a prestação de contas e o rateio do custo), os resumos por pessoa, processo, módulo e modelo e todas as chamadas.
- Revisão de acessos: Revisão periódica. A Gestão abre a revisão com um prazo e cada coordenador confirma, na aba Coordenação do painel, se cada pessoa da equipe ainda precisa do acesso — Ainda precisa, Precisa ajustar ou Pode retirar. O que vier para retirar ou ajustar vai para a Gestão resolver; ninguém confirma o próprio acesso. Encerrada, a revisão fica como registro de quem confirmou o quê. E na Inteligência Artificial, Cotas por departamento: um limite mensal para cada departamento além do teto geral, com aviso à Gestão e ao coordenador a 80% e a 100%.
- Novo módulo Gestão, para os administradores da entidade: Usuários e permissões, Perfis de acesso, Quadro da entidade, Auditoria, API e webhooks e Controle de acesso saíram do Institucional e ficam aqui (os endereços antigos continuam funcionando). No alto, a Saúde do sistema aponta o que pede atenção: administradores sem verificação em duas etapas, chaves de API paradas há 90 dias, webhooks com falha, catracas sem contato e o uso da IA no mês.
- Inteligência Artificial: a entidade pode usar a própria chave da OpenAI — testada antes de salvar, guardada cifrada e nunca mostrada de novo (só os 4 últimos caracteres). O uso da IA passa a ser registrado e aparece por pessoa, por processo, por departamento e por módulo, com o histórico das chamadas (sem o texto enviado). Dá para escolher o modelo, informar os preços para estimar o custo, pôr um teto mensal (só alerta ou parar a IA) e desligar a IA da entidade inteira ou de um módulo.

## 17/11/2026 — Meu perfil: Meus veículos

### Geral

- Telegram: novo comando /diaria. Funcionários e diretores pedem diária pelo bot, em perguntas — tipo, período (vale data passada), quantidade e motivo —, e escolhem salvar na remessa ou já enviá-la para avaliação. As regras são as do Meu perfil → Diárias.

### Meu perfil

- Meus veículos: quem usa os veículos da entidade vê a própria CNH e o seu histórico — usos, km, reservas, abastecimentos e infrações com a situação da cobrança —, com filtros e ordenação, e pede um veículo dali mesmo.
- Ponto: quando o departamento de pessoal ajusta marcações de um mês já liberado, o funcionário recebe um aviso (sino e, se ligado "Espelho de ponto liberado" em Meu perfil → Avisos, e-mail, Telegram ou celular), sem horários na mensagem; vários ajustes no mesmo dia viram um aviso só.

### Filiados

- Área do associado: o quadro Situação das partes subiu para o topo, e cada cartão com mudança por salvar mostra "Alterações não salvas" — o navegador também pergunta antes de fechar ou recarregar a página. Os cartões avisam o que está em uso antes de você decidir: vagas da lista de espera oferecidas (que vencem sem poder ser confirmadas se a Hospedagem ou o portal pararem) e, no Portal inteiro, também a votação online aberta e as cobranças Pix.
- Área do associado: o cartão do Primeiro acesso diz o que vale hoje (por exemplo, o termo, um e-mail e um telefone), avisa o dado marcado que não é exigido porque o associado não teria como cumpri-lo, e ligar "Exigir" pede confirmação. O cartão do Atendimento avisa quantas solicitações estão em aberto antes de desabilitar, e a página da solicitação no painel avisa quando, com o Atendimento desabilitado, a resposta não chega ao associado.
- Termos legais: com o primeiro acesso exigindo o termo, publicar ou tornar vigente uma versão do termo de LGPD pede confirmação, e o novo campo "O que mudou nesta versão" aparece em destaque para quem aceita de novo no portal.
- A matrícula sindical nova é a menor que estiver vaga, e a mesclagem fica sempre com o menor número do par, para a numeração seguir sem buracos.
- A busca acha o filiado também pela matrícula sindical antiga — a de carteirinha impressa ou planilha de antes de uma troca — e mostra "antiga 100084" ao lado do nome. A ficha exibe os números anteriores ao lado da matrícula atual. Toda troca de matrícula passa a ficar registrada sozinha, e as trocas do arranjo da numeração de 17/11 já estão lá.
- Saúde dos cadastros: o cartão passou a mostrar a numeração sindical. Com algo a resolver, um aviso abre a nova página Numeração sindical, que lista números repetidos, cadastros unidos que ficaram com o número maior (o botão Ficar com o menor libera o maior), cadastros sem matrícula (Dar a matrícula usa a menor livre), matrículas fora do padrão e números vagos. Com tudo certo, mostra só "em ordem: 1 a 19.851".

### Representação Sindical

- Votações → rodada → Aptos: "Ler lista com IA" recebe a lista de aptos como a empresa mandou — planilha, CSV, PDF ou foto, fora do modelo. A IA lê nome, CPF, matrícula, e-mail e telefone, a tela mostra a prévia com os descartados e o motivo, e só "Incluir" grava. E a importação de listas grandes não para mais no meio com o erro "JWT expired".
- Oposição: o modo de formalização da campanha que pede a carta passou a se chamar "Confirmação + carta assinada" (antes, "Confirmação + assinatura gov.br + upload"), porque a carta também pode ser assinada no próprio Confluir.

### Financeiro

- O O que fazer hoje separa as ordens em Aguardando informações há 15 dias ou mais (contados da última devolução) numa fila em destaque, que abre a lista só com elas; as mais recentes seguem na fila comum.
- Ordens de pagamento: vencimento com o ano digitado errado (2024 ou 2025 no lugar de 2026) não passa mais. A Auditoria das ordens ganhou a regra Vencimento com o ano errado — mais de 180 dias atrás —, que bloqueia a criação por padrão (configurável por origem), e o Corrigir ordem recusa a data pedindo para conferir o ano.
- Ordens de pagamento: ordem sem forma de pagamento não é mais paga — o formulário de pagamento avisa e o registro (pela ordem, em lote, pela Distribuição de comprovantes ou pelo extrato) pede para informar a forma em Corrigir ordem antes. Afeta só ordens antigas: desde 23/10 todas nascem com a forma.
- Tipo da chave Pix com a mesma lista em todo o sistema (CNPJ / CPF, Telefone, E-mail, Chave aleatória): a ficha do diretor e o convidado de custeio — que era texto livre — passam a usá-la, e o custeio grava o tipo já no padrão. O campo é o mesmo em todos os cadastros de conta (fornecedor, filiado, funcionário, Meu perfil, diretor, convidado e chave nova no pagamento): "Tipo da chave Pix", antes da chave, já escolhido pelo formato quando o cadastro antigo não tinha o tipo. O Portal do hotel também passa a pedir o tipo da chave Pix nas contas de recebimento.
- Auditoria das ordens: registrar uma ordem "mesmo assim", com alerta, agora pede o motivo de cada alerta — e quem autoriza vê a justificativa junto do alerta (fila de avaliação, página da ordem e extrato). A exigência é ligada por regra em Financeiro → Auditoria das ordens. E a Cobrança em duplicidade mostra as ordens parecidas, com link, para comparar antes de confirmar.
- Auditoria das ordens: o alerta de Fornecedor recém-cadastrado passa a valer a partir de R$ 1.000 (ajustável por origem; zero volta a alertar em qualquer valor). Era a compra pequena no fornecedor cadastrado na hora — 74% dos alertas desta regra desde outubro.

### Aquisição

- A compra pode ser marcada como feita no âmbito de um contrato (ao registrar ou editar, escolhe-se o contrato). O contrato e o projeto da compra passam a aparecer na ordem de pagamento dela e nos extratos simplificado e completo — antes, o projeto escolhido na compra não aparecia na ordem quando não tinha sido copiado para ela.
- Aquisição, página da compra: na área do Pagamento, cada ordem tem os links Ver boleto (quando a forma é boleto) e Ver nota — a nota do pagamento ou, sem ela, a da compra.
- Aquisição, nova compra: ao sair do campo Produto ou serviço, o sistema confere a descrição com os mesmos critérios da auditoria das ordens e avisa o que ela apontaria (falta a quantidade, a finalidade…), antes de gravar. O Melhorar com IA passa a redigir com os critérios que a entidade configurou.
- Contratos: novo cartão Recorrentes sem contrato — fornecedores com 3 compras avulsas ou mais nos últimos meses que, somadas, chegam ao limite da aquisição direta e não têm contrato em uso. Mostra onde vale firmar contrato ou tabela de preços; marketplaces ficam de fora.
- Aquisição, nova compra: Quantidade e Unidade viraram campos obrigatórios (2 caixas, 2,5 kg, 1 serviço) e entram sozinhas na descrição da ordem de pagamento — a falta da quantidade era o motivo mais comum de ordem devolvida. No semiautomático, vêm da nota.
- Repetir compra. Na página do processo (e em Minhas solicitações), abre uma compra nova já com a descrição, a quantidade, o departamento, o centro de custo e, na aquisição direta, o fornecedor e a forma de pagamento; valor, data e nota são sempre novos.
- Fornecedores e compras: chave Pix do tipo CPF/CNPJ que não é do fornecedor só é cadastrada com o nome do titular (caso do MEI que recebe no CPF do dono). E a ordem paga por Pix mostra em Pago com "Confira no banco se o titular é…", para quem paga comparar com o nome que o app do banco exibe — vale também para chave de telefone, e-mail ou aleatória.

### Pessoal

- Controle de ponto: ao marcar a remessa como finalizada com dias ainda por conferir nas marcações, a tela avisa quantos são (e quantos têm marcação incompleta) e pergunta antes — depois de finalizada, as horas só mudam reabrindo a remessa.

### Ferramentas

- Projetos: a página do projeto ficou em duas colunas no topo — à esquerda tipo, período, centro de custo, departamentos e detalhamento; à direita o orçamento, com uma barra de quanto já foi solicitado em Aquisição, e o saldo. Nas tarefas, o formulário só abre ao clicar em Nova tarefa ou Vincular avulsa.
- Demandas e Anomalias: as páginas seguem o mesmo arranjo do projeto — no topo, à esquerda a descrição; à direita um resumo (responsável, prazo e uma barra das tarefas concluídas na demanda; apuração, ocorrência e as etapas investigada, tratada e eficácia verificada na anomalia). O formulário de tarefa ou providência só abre ao clicar no botão.

### Portal do associado

- Portal do associado, primeiro acesso: no Ver como filiado, a gestão passa a ver as páginas normalmente, com uma faixa dizendo o que falta ao associado — antes, só via o convite. Dado preenchido mas inutilizável também conta como pendência: telefone sem DDD, e-mail inválido ou CEP incompleto. E, se a conferência falhar, a gestão lê "Não foi possível conferir agora" em vez de "Nada pendente".
- A página de uma parte desabilitada ganhou o botão "Falar com o sindicato". Quem já estava com o portal aberto quando o primeiro acesso passou a valer vê o portão ao entrar na próxima seção, e a recusa diz o que falta. Avisos que são consequência de algo que a pessoa já fez, como a falta numa reserva, continuam no sino mesmo com a parte desabilitada.

## 16/11/2026 — Ponto: comparação entre anos, relatório por funcionário e ajuste das marcações

### Meu perfil

- Ponto: o funcionário vê os ajustes que o departamento de pessoal fez nas marcações dos meses já liberados — como estava, como ficou, o motivo, quem e quando. A marcação original continua guardada.

### Filiados

- Área do associado: se outra pessoa salvou a mesma parte depois que a sua página abriu, Salvar avisa quem mudou e quando, em vez de desfazer em silêncio a mudança dela.

### Financeiro

- Auditoria das ordens: nova regra "Compras fracionadas". Alerta quando as aquisições diretas do mesmo fornecedor para o mesmo departamento, somadas em 30 dias, passam do limite da aquisição direta, mesmo que nenhuma passe sozinha. Marketplaces ficam de fora; ajuste em Financeiro → Auditoria das ordens.

### Aquisição

- Ordem de compra devolvida pelo avaliador não fica mais esquecida. Quem lançou é avisado com o motivo, a ordem aparece em "Compras devolvidas para você" (caixa de entrada e Minhas solicitações) e a página da compra mostra o motivo, com Editar compra ou Responder e reenviar. Lembrete semanal enquanto continuar devolvida.
- Entrega atrasada não passa mais despercebida. Recebimentos mostra a data esperada de cada compra (a previsão, o prazo da solicitação ou 15 dias da compra), com os atrasados primeiro, e quem comprou, quem pediu e quem recebe são avisados uma vez por semana enquanto o recebimento não for registrado.
- Prazo para iniciar a cotação (padrão de 3 dias úteis, ajustável na Área do comprador). Passado o prazo, a solicitação fica "fora do prazo" e os compradores e o coordenador do departamento solicitante são avisados. E quem pede uma compra acompanha tudo em Aquisição → Minhas solicitações, com aviso quando a compra é feita e quando o item chega.
- Cotação rápida. Quem já consultou os fornecedores registra as propostas, marca a escolhida e efetiva a compra de uma vez, no próprio processo. Com uma só proposta acima do limite da auditoria, a compra pede "Por que só uma proposta?", e a justificativa aparece no alerta da ordem para quem autoriza.

### Pessoal

- Controle de ponto → Indicadores: com mais de um ano de remessas, o quadro Comparação entre anos põe cada ano lado a lado — horas extras, média por mês, banco de horas, atestados, faltas, ocorrências e funcionários em atenção —, com a variação sobre o ano anterior pela média mensal, o mesmo período do ano anterior e o gráfico mês a mês de cada ano. Vale também para o departamento e para a página do funcionário no Ponto.
- Controle de ponto: as marcações dia a dia lidas do espelho pela IA podem ser corrigidas — horário errado, dia que faltou ou que não deveria estar lá —, com o motivo. O dia ganha o selo Ajustado, os alertas e indicadores passam a usar o que foi digitado, cada mudança fica no histórico com quem fez, e a seta volta ao que o espelho trazia. Dá também para incluir as marcações de um mês sem espelho ou com espelho escaneado.
- Controle de ponto: a aba Indicadores e resenha da remessa ganhou a fila Dias para conferir — os dias com alerta nas marcações que ninguém olhou, por funcionário e com filtro por alerta. Ajustar abre o dia já em edição; Está certo confirma um alerta real e tira o dia da fila (selo Conferido).
- Controle de ponto: Recalcular pelas marcações, em Horas do mês, mostra as horas realizadas que as marcações conferidas dão, ao lado das lançadas, e grava só ao Aplicar no registro — com o saldo refeito e, se quiser, o das remessas seguintes. A jornada prevista vem do quadro do espelho ou da jornada vinculada ao funcionário.
- Controle de ponto: os dias com alerta nas marcações ainda sem conferência aparecem na caixa de entrada do painel (Dias do ponto para conferir), com o link direto à fila da remessa aberta.
- Controle de ponto: na página do funcionário, Relatório do ponto (PDF) reúne a ficha, a comparação entre anos, os alertas de cada ano, o mês a mês e as isenções de registro, para arquivar ou levar a uma conversa.

### Portal do associado

- Quem ainda não concluiu o primeiro acesso já consegue cancelar uma reserva de hospedagem ou uma inscrição em evento — antes, precisava aceitar o termo e completar os dados só para cancelar, e a reserva podia virar falta. Pedir, confirmar vaga e se inscrever continuam esperando o primeiro acesso, com o botão para concluí-lo no topo da página. Nesse meio-tempo, O sindicato também abre, e a Ajuda e a página do primeiro acesso levam aos canais da entidade. E a Votação deixa de esperar o primeiro acesso: quem tem pendência vota normalmente pelo portal.
- Com o Atendimento suspenso, Minha filiação explica a pausa e mostra o contato da entidade, em vez de um botão de pedir a desfiliação que não funcionaria. Com a Votação suspensa, a página de votações online indica o link pessoal do e-mail em vez de mandar ao portal. E quem entra por código e escolhe criar a senha volta direto ao que o aviso tinha aberto.

## 15/11/2026 — Oposição: a carta registrada à vista

### Filiados

- Controle de envio das relações: os depósitos das empresas são achados no extrato bancário importado na Conciliação (pelo CNPJ ou nome da empresa e pelo valor da relação) e confirmados com um clique, já conciliados.
- Link do RH: cada empresa ganha um endereço próprio, sem login, para mandar a relação de descontos do mês (ou informar que não houve desconto) e confirmar as inclusões e exclusões, que podem ficar só no link, sem nomes no e-mail.
- Controle de envio: Cobrar atrasadas manda um e-mail por empresa com todas as pendências dela, e Contatos da folha mostra quem ainda não tem contato, sugerindo os contatos que a empresa já tem cadastrados.
- Receitas: com o controle de envio ativado, a remessa de cada mês dos tipos controlados é criada sozinha (opção em Prazos e tipos).
- Controle de envio: conferência do conteúdo da relação (filiados ativos que não vieram, descontados que não são filiados ou não estão como Ativo), alerta de relação bem menor que nos meses anteriores e aviso de exclusões de desconto que a empresa não cumpriu.
- Controle de envio: cobrança automática (opcional) — todo dia às 7h, lembrete antes do prazo da relação e cobrança depois dele, um e-mail por empresa, registrado na trilha; a remessa do mês também nasce nesse horário.

### Representação Sindical

- Oposição: a carta de oposição ganhou título editável (com as referências, como [CAMPANHA]) e um histórico de versões. Em Carta de oposição → Versões e comparação ficam todos os textos salvos, com quem salvou e quando; escolha duas para ver o que entrou (em verde) e o que saiu (riscado) e, se preciso, abra uma versão antiga no editor para voltar a ela.
- Oposição: quem assina a carta pelo Confluir recebe, no e-mail de confirmação, a carta assinada em PDF anexa, com a página do certificado — a prova fica com a pessoa sem precisar entrar no sistema.
- Oposição: o Funil da campanha mostra de onde as pessoas vieram — QR code, WhatsApp, boletim, e-mail, link copiado ou o aviso na área do associado — com quantos leram as instruções e quantos registraram por canal. Os links da divulgação já saem com a marca de cada canal.
- Oposição: na Divulgação da campanha, "Preparar a mensagem aos filiados" abre na Mala direta um rascunho pronto, com o texto do boletim, o do WhatsApp e os filiados ativos das fontes da campanha. É só revisar e liberar.
- Oposição: a ficha de cada oposição mostra a carta como ficou no registro, com o texto que valia para aquela pessoa, e avisa quando o texto atual da campanha é outro. "Ver como o trabalhador" também mostra a carta, com dados de exemplo e o texto que vale hoje.
- Oposição: ao alterar o texto da carta, antes de salvar, a tela diz quem a mudança alcança — quantas pessoas já registraram na campanha e mantêm o texto anterior, ou quais campanhas seguem o texto da entidade.

### Financeiro

- Financeiro gerencial: o fluxo projetado passa a contar as parcelas de contrato que aguardam a nota fiscal — compromisso de caixa que ficava de fora —, e o cartão de cada mês diz quanto delas há no valor. O que vence depois do quarto mês sai da última coluna do gráfico (que antes somava todo o resto) e aparece num total logo abaixo.
- Exportação contábil: a planilha ganhou a aba Créditos e devoluções, com o que a entidade tinha a receber de fornecedores no último dia do período por compras canceladas pelo vendedor — créditos ainda não usados e devoluções ainda não recebidas, com o saldo de cada um na data. Na página, um cartão mostra os totais e avisa os créditos já vencidos.
- Conciliação: devolução de compra cancelada que voltou menos ou em partes — cada recebimento fica registrado e a devolução segue com o que falta; o crédito do extrato um pouco menor (taxa descontada) também vem sugerido, e o que não vai voltar se dá como perda, com o motivo, que aparece na exportação contábil. Devolução parada há mais de 30 dias ganha o selo "cobrar o fornecedor" e uma fila em destaque no O que fazer hoje; Registrar cobrança anota a data e o protocolo e recomeça a contagem. O fechamento do mês passa a listar as devoluções a receber e os créditos com fornecedor vencidos no mês.
- Conciliação: em cada crédito do extrato, a sugestão da empresa e do mês de que ele é o depósito da relação de desconto, com um botão que registra e concilia.

### Aquisição

- Aquisição e Financeiro: crédito de compra cancelada com validade — a lista avisa os que vencem em 30 dias, vencido deixa de ser abatido e pode ser dado como perdido. Devolução do dinheiro vira "devolução a receber": a conciliação sugere o crédito do extrato de mesmo valor (ou marque como recebida, para estorno no cartão), e as pendentes aparecem no "O que fazer hoje". Cancelamento registrado por engano pode ser desfeito na compra. O processo com todas as compras canceladas pelo vendedor ganha a situação "Cancelada pelo vendedor" (com filtro na lista) e sai dos Recebimentos. Em Notas a receber, nova seção com as compras comuns registradas sem nota fiscal. Na ficha do fornecedor, o card Créditos e devoluções mostra o crédito em aberto, a validade e onde ele foi abatido. E dá para registrar o cancelamento só de parte da compra: a compra segue ativa e o valor sai da ordem ainda não paga (ou vira crédito/devolução, se já foi paga). Na exportação contábil, as despesas trazem o crédito abatido em cada compra e marcam o pagamento de compra depois cancelada.

## 14/11/2026 — Ordens de pagamento: busca por quem recebe

### Representação Sindical

- Oposição: o texto da carta de oposição agora pode ser alterado, com a recomendação do jurídico, em Oposição → Carta de oposição (padrão da entidade) ou na campanha → Carta. O texto usa referências como [NOME_COMPLETO] e [CPF], que viram os dados de cada pessoa, e mostra a prévia com dados de exemplo e um PDF de exemplo. Quem já se opôs mantém a carta que registrou. O documento-modelo em PDF da campanha deixou de existir: a carta gerada já sai preenchida.
- Oposição: duas divulgações. A da campanha (página da campanha → Divulgação) traz o link que abre direto aquela campanha, depois do código por e-mail. A geral (Oposição → Divulgação geral) traz um link fixo que leva cada trabalhador às suas oposições, com o resultado e o comprovante, e às campanhas em curso ou com prazo futuro — campanha passada em que ele não se opôs não aparece mais na lista dele.

### Financeiro

- Ordens de pagamento: a busca agora acha a ordem pelo nome ou CPF/CNPJ de quem recebe — funcionário, diretor, filiado, empresa ou convidado —, com as palavras em qualquer ordem e sem acento. O filtro Favorecido também passa a listar quem não tem cadastro (marcado como "Sem cadastro").

### Aquisição

- Quem registrou a solicitação de compra, o comprador ou quem opera Aquisição pode cancelá-la, explicando o motivo. O processo cancelado mostra quando, por quem e por quê, e o solicitante e os compradores recebem o aviso "Solicitação de compra cancelada", com o motivo.
- Compra cancelada pelo vendedor depois de feita. Na compra, "Compra cancelada pelo vendedor" registra se o dinheiro virou crédito para compras futuras ou foi devolvido, com valor, data e comprovante: a compra sai de Notas a receber e dos avisos de nota, ordens não pagas são canceladas e, nas pagas, o comprovante vira o documento da despesa. Os créditos ficam em "Créditos com fornecedores" (em Notas a receber) e são abatidos na compra nova com o mesmo fornecedor: a ordem sai com o valor descontado (se o crédito cobrir tudo, já sai paga), o que sobra fica em aberto e o valor volta ao saldo se a ordem for cancelada.

### Pessoal

- Férias: o funcionário cancela as próprias férias em Meu perfil → Férias até o dia em que elas começam; depois do início, só o departamento de pessoal cancela, pelo botão Cancelar na linha do gozo (a qualquer momento). Os dias do gozo cancelado voltam ao saldo do período para outra solicitação — um período finalizado é reaberto —, a ausência e o aviso pendente caem junto, e quem não cancelou é avisado. O gozo cancelado fica no histórico do período, com quando e por quem foi cancelado.
- Faltas justificadas: enquanto aguarda autorização, o funcionário cancela o próprio pedido em Meu perfil → Faltas justificadas, mesmo depois do dia da falta (antes era só até a véspera). Depois de autorizada, a falta só é cancelada no Pessoal, por quem tem a permissão Gestão de Pessoal — na lista Faltas do ano ou na página da falta, em qualquer data; a ausência sai e o funcionário é avisado.
- Reembolsos do ACT: o pedido passa a exigir a data da despesa (no Meu perfil e pelo Telegram, onde ela vem do comprovante). A gestão de Pessoal define em Reembolsos → Tipos do ACT → Prazo para pedir reembolso até quantos dias depois da despesa o pedido é aceito; em branco, sem limite. A data aparece na avaliação e nas listas.
- Faltas justificadas canceladas ficam no histórico (Meu perfil e página do funcionário), com quando e por quem — não somem mais. E o movimento da folha avisa a contabilidade quando férias ou uma falta abonada que ela já recebeu são canceladas: a competência aberta ganha a linha "Férias CANCELADAS" ou "Falta justificada CANCELADA", como retroativo, dizendo em que competência tinham ido.
- Férias: ao cancelar o gozo com que a venda de 1/3 (abono pecuniário) foi confirmada, a gestão escolhe se o abono cai junto ou continua. O funcionário é avisado, e a linha de férias canceladas no movimento da folha informa a escolha à contabilidade.
- Movimento da folha: férias, atestados e ausências já enviados à contabilidade que depois mudam de datas ou são excluídos voltam na competência aberta como correção retroativa — "ALTERADO: era …, agora …" ou "EXCLUÍDO" —, dizendo em que competência tinham ido.

### Comunicação

- Aniversariantes → Do mês: os aniversariantes do mês inteiro numa lista só, por dia — filiados ativos e o quadro da entidade (diretores, funcionários, prestadores, aprendizes e estagiários). Quem é das duas coisas aparece uma vez, com os dois rótulos; dá para filtrar, buscar por nome e passar de mês.

### Ferramentas

- Projetos com tarefas: na página do projeto, crie tarefas ou vincule tarefas avulsas. Na primeira, o projeto cria a demanda dele, e as tarefas seguem a rotina das demandas. Na demanda e no projeto, uma tarefa pode ser desvinculada (continua existindo, avulsa). Finalizar a demanda ou o projeto finaliza as tarefas abertas, com aviso antes.
- Tarefas: o responsável é avisado de que a tarefa é dele, no sino e, se quiser, por e-mail, Telegram ou celular (ligue "Tarefa atribuída a você" em Meu perfil → Avisos). Em Tarefas, o filtro Minhas mostra só as suas.
- Tarefas: editar o título, o responsável e o prazo (o lápis na linha) e excluir a tarefa (a lixeira, com confirmação), na lista de Tarefas e nas páginas da demanda, do projeto e da anomalia. Trocar o responsável avisa a pessoa nova.
- Tarefas: prioridade Alta, Média ou Baixa, escolhida ao criar ou editar (as que já existiam ficaram em Média). Acima de cada lista, Ordenar por troca entre Prazo e Prioridade; a escolha fica lembrada no navegador.
- Tarefas: filtrar por prioridade. Acima de cada lista, os botões Todas, Alta, Média e Baixa (com quantas há em cada) mostram só as daquele nível.

### Gestão

- Quadro da entidade: novo filtro Sem data de nascimento, com o campo para preencher a data no próprio cartão — quem está sem fica fora dos aniversariantes. A data gravada pela ficha do Pessoal agora também entra nos aniversariantes do dia, e o movimento da folha aponta funcionário sem data de nascimento nas pendências do cadastro.

## 10/11/2026 — Congressos: inscrição pelo link e importação de listas

### Geral

- Acesso: o link de criar ou redefinir senha não se perde mais quando é enviado pelo WhatsApp — ele só é usado quando a pessoa salva a senha. E acabou o "não foi possível confirmar que você não é um robô" ao ir da tela de entrada para "Esqueci minha senha".

### Representação Sindical

- Congressos e conferências: página pública de inscrição. A pessoa escolhe como vai participar e a base, a regra de vagas é aplicada na hora (confirmada ou lista de espera) e ela recebe um link pessoal para acompanhar a situação e o programa, sem criar conta.
- Congressos: link pessoal também para quem a comissão incluiu, com cópia ou envio por e-mail. Gerar um novo invalida o anterior.
- Congressos: importar participantes de uma planilha (Nome, CPF, Base, Condição…) ou de uma ata em PDF ou foto, lida pela IA. Tudo passa por conferência antes de gravar: novos, já no congresso e linhas com problema.

### Aquisição

- O comprador fica sabendo de cada solicitação nova. Aviso "Nova aquisição a cotar" (e-mail, Telegram ou celular, ligado em Meu perfil → Avisos), a fila na caixa de entrada do painel e no lembrete diário, o quadro "A cotar" na página de Aquisição e, na Área do comprador, há quantos dias cada solicitação espera.
- Fornecedores: a chave Pix da conta agora vai com o tipo (CNPJ / CPF, Telefone, E-mail ou Chave aleatória) e é conferida pelo tipo ao salvar. Em conta antiga, o tipo provável já vem escolhido na edição.
- Fornecedores: arquivar uma conta bancária que não se usa mais. Ela sai das escolhas de pagamento, as ordens antigas continuam com ela, e dá para desarquivar.
- Fornecedores: excluir uma conta duplicada (mesma chave Pix ou mesma agência e conta de outra conta do fornecedor) passa as ordens dela para a outra conta. Conta usada em ordens e sem duplicada não é excluída, e a tela diz em quais ordens ela está.
- Ao gerar a ordem de pagamento de uma compra, inclua uma observação (ex.: "50% do valor total, referente à antecipação do serviço"). Ela vai na descrição da ordem e aparece na lista, na autorização e no extrato.

### Pessoal

- Jornadas de trabalho: segundo turno em cada dia, para o intervalo intrajornada (ex.: 08:00 às 12:00 e 13:00 às 17:00). A carga soma só os turnos, e o alerta de acesso fora do horário vale só antes da primeira entrada e depois da última saída. Cada jornada tem página própria, com o horário, quem a segue (incluir e mover) e a edição, que fecha ao salvar.

### Viagens

- A hospedagem diz se o quarto é Individual ou Coletivo e, no coletivo, com quem a pessoa prefere dividir — também no /viagem do Telegram. É uma indicação para a equipe de viagens, que monta os quartos; o pedido aparece na viagem e na exportação.

## 09/11/2026 — Remessas do Pessoal mais fáceis de arrumar

### Geral

- Criar senha pelo link do e-mail: se a senha escolhida não for aceita, a tela diz o motivo e dá para tentar outra com o mesmo link, sem precisar pedir um novo.
- Senhas: um olho ao lado de todo campo de senha mostra o que foi digitado. Ao criar ou trocar a senha, a tela mostra o que ela precisa ter e marca cada item enquanto você digita.

### Filiados

- Recebimentos: descrição longa em até duas linhas, valor e Registrar chegada sempre à direita, e selo de atraso quando a previsão de entrega passou.
- Filiação → Controle de envio: registrar que uma empresa não tem valores a repassar (por exemplo, todos se desfiliaram), para o controle parar de cobrar a relação até o desconto voltar.

### Representação Sindical

- Votações → rodada → aba Aptos: baixar a relação dos aptos a votar em planilha ou PDF, com os filtros da tela (todos, já votou, não votou, busca e situação do link pessoal). A planilha traz contatos, se votou, quando, por qual canal e a situação do link.
- Oposição: o tempo mínimo do vídeo da campanha só conta com o vídeo tocando e é conferido na confirmação; a oposição registra quanto foi assistido. No cadastro da campanha, o tempo vai em minutos e segundos (3:20), com Usar a duração do vídeo.
- Congressos e conferências (novo): crie o congresso copiando a edição anterior ou a partir de um modelo, ajuste as regras do regimento na configuração (cada mudança vira uma versão, com o artigo de origem), defina papéis e direitos, bases com limite de delegados, eixos, grupos e sessões, e monte a lista de participantes. A diretoria entra como nata com um clique, e a ordem de inscrição confirma quem cabe em cada base e põe o restante na lista de espera.

### Aquisição

- A proposta da cotação e o arquivo do contrato aceitam PDF de até 3,8 MB, e o arquivo maior é recusado na hora, com a explicação. Antes, um PDF grande derrubava a tela com "Algo deu errado".

### Pessoal

- Editar, salvar, cancelar, transferir ou abrir um registro e voltar não leva mais à página 1 nem ao topo. A lista continua na mesma página, com a mesma quantidade por página e os mesmos filtros, e a tela volta na linha da pessoa, destacada. Vale para ponto, contracheques, ASO, atestados e ausências, treinamentos, férias, níveis, anuênios, faltas, informes, diárias e reembolsos (no ponto, a edição abre logo abaixo da linha). Nas remessas de diárias, do Pessoal e da Diretoria, a diária aberta pela remessa volta para a remessa, na própria diária.
- Jornadas de trabalho: configure as jornadas da entidade uma vez e vincule os funcionários a elas, vários de uma vez. Mudou o horário? Altere a jornada e vale para todos os vinculados (Pessoal → Atribuições e SST → Jornadas de trabalho).
- Contracheques e ponto: transferir um contracheque ou um registro de ponto para outra remessa aberta, pelo botão Transferir na linha.
- Remessa vazia de contracheques ou de ponto pode ser excluída pelo botão no alto da remessa, mesmo finalizada.

### Viagens

- Dá para pedir só hospedagem. No alto do formulário, em O que precisa, escolha Passagem, Passagem e hospedagem ou Só hospedagem; qualquer item também pode ser removido.

## 08/11/2026 — Financeiro em dia, oposição pronta e contratos saudáveis

### Geral

- Formulários de "novo" passam a abrir por botão em mais de 20 telas, e os seletores de pessoa não perdem mais o valor gravado.
- Login: fim do falso "senha incorreta" quando o botão era clicado duas vezes.

### Filiados

- Filiação → Controle de envio das relações de desconto: quadro por empresa e mês mostra quem mandou a relação, quem falta cobrar e as inclusões e exclusões a enviar ao RH.
- Ficha de filiação online começa pelo CPF, reconhece quem quer se refiliar e avisa quem parou no meio. O link da ficha fica no topo de Filiados.
- Mesclar dois cadastros lado a lado, escolhendo campo a campo e unindo contatos e vínculos.

### Representação Sindical

- Oposição: carta assinada pelo próprio Confluir, passo a passo do Assinador gov.br com conferência antes do envio, atendimento por CPF ou e-mail, funil da campanha, lembretes em três marcos e "ver como o trabalhador".

### Financeiro

- "O que fazer hoje" no topo da área, e, no mesmo quadro, o fechamento do mês só com o que as filas não mostram, sem contar nada duas vezes; clicar num número abre a lista filtrada com exatamente aquelas ordens.
- Ordens de pagamento: distribuir vários comprovantes de uma vez (a IA lê e sugere a ordem de cada um), pagar pela própria conciliação do extrato, marcar Processando em lote, aviso de possível duplicidade na hora de pagar e alerta de vencimento distante demais (ano digitado errado). O comprovante só é cobrado de Pix, Pix QR Code e TED.

### Aquisição

- Contratos → Saúde dos contratos: um medidor como o dos cadastros da filiação, apontando o que falta em cada contrato.

### Pessoal

- Contracheques: corrigir o líquido lido do PDF, aplicar linha a linha e marcar todos na conferência da folha.
- Tabelas salariais guardadas com vigência, e o nível editado direto da Carreira e da aba Funcionários.
- Férias: o pagamento segue as Regras de férias da entidade, sem regra de lei fixa no aviso.

### Viagens

- Permissão separada para pedir para si e para outras pessoas; quem viaja é avisado quando alguém pede por ele.

### Ferramentas

- Ofícios: mais de um assinante, todos assinando ao mesmo tempo; saudação e fecho editáveis e prévia em PDF.
- Agenda em calendário (mês, semana e dia): clique para criar e arraste para mudar o dia ou o horário.

### Institucional

- Atas e deliberações: numeração anual automática, sigilo também no título e nos presentes, e exportação em planilha dentro do seu nível de sigilo.

### Gestão

- Controle de acesso: o agente da recepção é pareado por código, com verificação da conexão.

## 02/11/2026 — RPA em ondas, Meu perfil e Telegram que resolve

### Geral

- Telegram: resolver pendências pela conversa, /pendencias, menu de comandos, pedir passagem e hospedagem com /viagem e mandar comprovante por foto ou PDF.
- Abas e ordenação de colunas não levam mais ao topo da página.

### Meu perfil

- Layout mais compacto, contatos e ramais à vista, tempo de casa, aviso de contracheque lido e os próprios dados bancários, confirmados pelo Financeiro.

### Filiados

- Atualizar cadastros por uma lista de trabalhadores lida pela IA, com desfazer; motivo da desfiliação em lote e por vínculo.

### Financeiro

- Ordens de pagamento: extrato como o do banco, com resumo por prazo no topo e marcar e pagar (remessa ou pagamento em lote).

### Aquisição

- RPA: aviso antes de enviar, limite de RPAs por prestador no mês, link de assinatura na emissão com lembretes, comprovante enviado sozinho ao fornecedor, IRRF e teto do INSS pelo mês do pagamento, relatório mensal à contabilidade e retenções nas guias de Tributos.
- Processo de compra: comprovante de pagamento na ordem e envio ao fornecedor.

### Pessoal

- Contracheques: importar a folha em PDF, separada por funcionário e com o líquido lido; conferência que alerta competência, variação e quem ficou de fora; liberar ou bloquear em massa e liberação automática numa data.
- Ponto: importar o relatório do relógio e apurar as horas pelas batidas; mudar uma remessa antiga pergunta se recalcula as seguintes.
- Atestado gera a ausência (Afastamento médico) e a mantém em dia; CATs sem conferência entram numa fila.

### Veículos

- Cobrança da locação por período com fatura e boleto (a IA lê a fatura da locadora), editar e prorrogar contrato, apontamentos do checklist e alertas no painel e no resumo diário.

### Cessão de espaços

- A equipe registra o pedido pelo painel, e faixas de horário livre não se sobrepõem.

### Institucional

- Atas de reunião: deliberações como itens próprios, com responsável, prazo, lembrete, aviso de vencida na caixa de entrada, histórico e nível de sigilo por usuário.

## 28/10/2026 — Contas bancárias, oposição e reembolsos

### Geral

- Avatar (foto ou iniciais) de quem tem acesso ao sistema nas listas e telas onde a pessoa aparece.
- Formulários: uma recusa do servidor não apaga mais o que foi digitado.

### Filiados

- Ficha do filiado: cartão Dados bancários (contas e Pix, com a principal).
- Reembolsos a filiados: sem teto mensal, por tipo, lançamento em lote, totais por tipo e exportação XLSX; o comprovante vira a nota fiscal da ordem.

### Representação Sindical

- Oposição: integridade antes do processo grande, acesso sem link, avaliação em lote, relação ao empregador, dossiê, assinatura gov.br, decisões jurídicas por campanha e FAQ com aviso de privacidade.
- Votação: link pessoal pelo canal escolhido (e-mail pessoal ou Telegram), pré-cadastro no link geral, kit de divulgação, teste de entrega antecipado e alerta de link pessoal não usado.

### Financeiro

- Contas bancárias: saúde das contas com juntar repetidas, corrigir, marcar como conferida, prioridade pelo dinheiro em jogo e as ordens que esperam conta. Uma conta por pessoa, compartilhada pelos papéis do mesmo CPF.
- Pedir dados bancários ao favorecido por um link de uso único. Ordem Pix ou TED só sai com a conta registrada, e a conta cadastrada completa as ordens abertas.
- Ordem: reclassificar centro de custo, departamento e rateio até o fechamento do mês; mês fechado trava o pagamento.
- Tributos: guias previstas, lançamento da guia lido pela IA, guias a vencer na caixa de entrada e conferência nas ordens.
- Cartões de crédito de uso corporativo ou com responsável, e Meu cartão para quem tem um.

### Pessoal

- Ponto: horas em HH:MM, saldos automáticos, percentual de hora extra por entidade e isenção de registro com histórico.
- Aviso de férias assinado eletronicamente pelo funcionário.

### Institucional

- Custeio: cancelamento com motivo (com reflexo no Financeiro), situação Concluído, editar e excluir ordem e gerar novas ordens como no contrato.

## 19/10/2026 — Privacidade e integridade das votações

### Representação Sindical

- Votações: no encerramento, o resultado é congelado, ganha um código de conferência (SHA-256) publicado na apuração, no relatório e no portal, e a votação é conferida automaticamente. Reabrir a apuração exige motivo e fica no livro da apuração. Os contatos que os eleitores deixam para receber o link são apagados 90 dias após a apuração (prazo ajustável na rodada), e o voto em separado é desligado da pessoa ao encerrar.

### Saúde

- Pedidos de saúde feitos no portal chegam só à equipe de saúde, com aviso genérico, sem nome nem CPF.

### Institucional

- Política de privacidade da entidade em /privacidade, com o encarregado (DPO) e o contato preenchidos em Institucional → Organização. As telas de acesso, a ficha de filiação, a votação, as inscrições e a oposição passam a mostrar o link para ela.
- Auditoria ganhou as abas Exportações e API: quem baixou listas com dados pessoais (planilhas, PDFs, CNAB), quando e quantas linhas, e cada consulta feita pela API pública. A chave da API agora tem escopos por tipo de dado e não é aceita no endereço (?chave=).
- LGPD: prazos de guarda dos dados. Todo mês o sistema simula o que sairia em cada regra (fotos de inscrição em eventos, registros de tentativas de acesso, fichas de filiação não concluídas); só apaga de verdade a regra que a entidade ligar. Pessoas em processo podem ser bloqueadas contra qualquer descarte.

## 18/10/2026 — Área do associado

### Filiados

- Área do associado: habilite, suspenda ou desabilite cada parte do portal do associado — carteirinha, contribuição, hospedagem, convênios, saúde, votação, eventos, agenda, notícias, atendimento, O sindicato —, com uma mensagem ao associado e, se quiser, a data em que a parte volta sozinha. Suspensa, a parte fica para consulta e nada é enviado por ela; desabilitada, sai do menu, do Início, da ajuda e dos avisos.

### Portal do associado

- O portal inteiro também: em modo de consulta (o associado entra e vê tudo, mas nada é gravado) ou fora do ar (a entrada mostra a mensagem e os canais da entidade). A contribuição assistencial, a desistência da filiação coletiva, o link pessoal de voto e a verificação da carteirinha nunca param.
- Configure cada parte: o que o associado pode alterar em Meu cadastro, a declaração e o extrato em PDF, o prazo do Pix, os assuntos, os anexos e o prazo para reabrir do Atendimento, o resultado no histórico da Votação, o cancelamento de inscrição em eventos, a diretoria em O sindicato, o aviso da tela de entrada e os atalhos da barra do celular, entre outras. Tudo começa no comportamento de antes.
- Primeiro acesso: antes de usar o portal, o associado aceita o termo de privacidade em vigor e completa os dados que a entidade exige (e-mail, telefone, endereço, contato de emergência). Vale também para quem já usa o portal, no próximo acesso, e de novo quando um termo novo é publicado.
- Conferir como o associado vê: abre o portal de um filiado em somente leitura, com cada parte do jeito que ele a vê.

## 06/10/2026 — Conciliação bancária

### Filiados

- Assinatura gov.br verificada: ao receber a ficha de filiação, a carta de oposição ou a minuta assinada em PDF, o sistema confere integridade, assinatura, cadeia ICP-Brasil, validade e o CPF do signatário contra o cadastro, e mostra o selo na avaliação.
- Cobranças Pix: quem paga a contribuição por Pix recebe, todo mês, um QR Code e um código copia e cola no portal (Contribuição), com aviso; a baixa vem do extrato (identificador no histórico) ou da tela, e vira recebimento na remessa da competência.

### Financeiro

- Remessas bancárias: cadastre a conta da entidade e gere o arquivo CNAB 240 (Pix por chave, crédito em conta, TED e boleto) com as ordens a pagar; o retorno do banco marca cada ordem paga ou rejeitada com o motivo.
- Conciliação bancária: importe o extrato em OFX ou CSV e cada lançamento é casado com a ordem paga ou com o depósito da fonte pagadora — sozinho quando há um único candidato, com um clique quando há mais. Crédito sem depósito vira o depósito da fonte na hora; tarifas e transferências internas podem ser ignoradas com o motivo.

### Gestão

- API e webhooks (Institucional): chaves de leitura para o contador, o Power BI e o site (filiados, arrecadação, despesas, agenda, eventos) e webhooks assinados que avisam outros sistemas quando uma ordem é paga, uma filiação é aprovada, um cupom é reservado ou uma contribuição Pix entra — com reenvio automático e log de entregas.

## 05/10/2026 — Portal do associado no celular

### Geral

- Confluir no celular: instale como app (Adicionar à tela inicial), ligue "Receber no celular" em Meu perfil → Avisos e os avisos do sino chegam como notificação. Tela Aprovar com ordens, documentos e diárias em cards de um toque.
- Telegram com botões: a ordem que aguarda a sua autorização chega com Aprovar e Devolver na própria conversa, e /aprovar lista as ordens na sua alçada.
- Churn e retenção (Indicadores): saídas e entradas por mês, taxa por fonte pagadora, tempo médio de filiação e motivos de desfiliação em lista fechada, com registro do motivo na ficha.
- Custos consolidados (Indicadores): frota por veículo e por km, hospedagem por hotel, viagens e diárias por pessoa e por departamento.
- Home do diretor: o que espera a sua decisão, a agenda da semana, votações, negociações, os números da entidade e os seus pedidos de viagem e diária, em uma tela só.

### Filiados

- Carteirinha digital com QR Code verificável por qualquer portaria ou convênio, e declaração de filiação em PDF na hora.

### Financeiro

- Exportação contábil (Financeiro): despesas pagas e receitas do período em XLSX, com centro de custo, departamento, favorecido e CNPJ/CPF.

### Portal do associado

- Minha contribuição: os descontos repassados mês a mês, a última contribuição e a situação da pessoa pela regra da entidade.
- Portal feito para o celular: barra de navegação inferior, página atual marcada e as tabelas viram cards em telas pequenas.
- Avisos no portal: sino do filiado e e-mail por preferência quando o hotel reserva o cupom, abre vaga na lista de espera, a inscrição é avaliada, o evento muda ou uma votação abre.
- Atendimento pelo portal: o filiado abre solicitação (jurídico, saúde, cadastro, reembolso, reclamação, outro) com anexo e acompanha a resposta; no painel ela vira Demanda com prazo, e a equipe responde pela Demanda ou por Filiados → Atendimentos, com indicadores de tempo de resposta.

## 04/10/2026 — O painel passa a vir até você

### Geral

- Caixa de entrada na home: tudo que espera a sua decisão, com contagem e atalho para cada fila. O contador ao lado do sino se atualiza sozinho.
- Avisos a quem precisa agir: pedido de férias, diária, reembolso, falta, ficha de filiação, espaço, viagem, ordem na sua alçada e fornecimento a receber chegam na hora, pelo sino, por e-mail e pelo Telegram. Lembrete diário do que ficou parado.
- Resumo diário de vencimentos: contratos, acordos, CNH, seguro, ASO, férias, treinamentos, faturas, ordens, mandatos e convênios vencendo nas áreas que você cuida.
- Busca global com Ctrl+K: filiados, fornecedores, usuários, ordens, contratos, veículos e qualquer página do menu.
- Confirmações com contexto no lugar da caixa cinza do navegador; erros de formulário apontam o campo.
- "Minha área" no topo do menu lateral; menu de ajuda (?) no cabeçalho com o artigo desta tela, as novidades e um canal para relatar problemas ou sugerir.

### Meu perfil

- Avisos: escolha, tipo a tipo, o que recebe por e-mail e por Telegram.

## 03/10/2026 — Conta mais protegida

### Geral

- Verificação em duas etapas com aplicativo autenticador, em Meu perfil → Segurança da conta.
- Confirmação "não sou um robô" no login e nos acessos públicos, e bloqueio temporário após tentativas erradas de senha.
- Arquivos enviados são conferidos pelo conteúdo, não só pelo nome.

### Gestão

- Trilha de auditoria: quem alterou o quê e quando, nas tabelas sensíveis (Institucional → Auditoria).
- LGPD: o filiado baixa os próprios dados no portal; a gestão atende pedidos de exclusão com anonimização.

---

Entregas anteriores a 05/10/2026 não têm nota de versão; ver o histórico do git e as fichas de módulo no manual (`src/conteudo/ajuda/`).
