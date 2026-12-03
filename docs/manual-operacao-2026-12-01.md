# Manual: aprofundamento da operação (01/12/2026)

## O pedido

Usuários relataram que o manual não dava informação suficiente para operar o sistema.

## O que foi feito

Sete redatores, um por área, leram as telas no código: páginas, componentes, ações e regras. Com isso, reescreveram os artigos do manual para quem nunca usou o sistema. Cada artigo passou a ter:
- onde fica cada tarefa;
- o passo a passo com os rótulos exatos;
- a tabela de campos;
- as situações e como se passa de uma para outra;
- o que acontece depois de cada ação (quem é avisado, o que nasce em outra área);
- as mensagens de bloqueio copiadas do código;
- avisos nas ações sem volta;
- uma seção de erros comuns.

## Resultado

- **Artigos:** cerca de 150 artigos alterados (painel, portal do associado e portal do hotel), +14,7 mil linhas, e um artigo novo: `pessoal/roteiros` (Admissões e desligamentos).
- **Revisão independente:** 78 dos 237 avisos de atenção ou de perigo foram conferidos no código. Seis estavam imprecisos e foram corrigidos (solicitações, informes, diretoria, custeios, reembolsos a filiado, acompanhamento).
- **Ajuda desta tela:** as subpáginas de Meu perfil agora abrem a seção do funcionário no artigo Meu perfil (ponto, férias, faltas, reembolsos, diárias, caixa, dados bancários, veículos), e não o artigo da equipe. Também entraram `pessoal/roteiros` e a retirada do artigo fantasma `institucional/auditoria` do índice.
- **Escopo:** a documentação segue o código commitado; o trabalho não commitado de outras sessões ficou de fora.
- **Sem mudança:**
  - `noticias/resumo-ia.mdx` e `gestao/email.mdx` estavam em edição em outra sessão.
  - Em `veiculos/index.mdx`, a busca "Placa, modelo ou código" e o botão Checklist não foram revistos.

## Possíveis defeitos vistos pelos redatores (a decidir)

Lidos no código, sem teste na tela. Caminhos relativos a `src/`.

### Ações que apagam ou não têm volta, sem confirmação
**Corrigido em 01/12:** todas as ações abaixo pedem confirmação no diálogo padrão (`components/ui/confirmacao.tsx`). A pergunta diz o que se perde e se dá para desfazer. Também entraram **Liberar** punição (hospedagem) e **Aprovar e gerar ordem** (Jurídico). Para formulário em página de servidor, foi criado o `components/botao-confirmar.tsx`. **Liberar** não existia no Mapa de hóspedes: ele fica em Não comparecimentos.

- Filiados:
  - **Remover** documento do vínculo apaga o arquivo: `app/painel/filiados/[id]/vinculos/documentos.tsx:87-101`.
  - **Revogar** efeito suspensivo: `app/painel/filiados/direitos/formularios.tsx:344-365`.
- Votações: **Encerrar apuração**: `app/painel/representacao/votacoes/apuracao/[id]/apuracao-form.tsx:110-116`.
- Institucional:
  - Excluir ata, que leva o PDF e as deliberações: `app/painel/institucional/atas/ata-form.tsx:322-350`.
  - Lixeira do e-mail institucional: `emails-forms.tsx:155-185`.
  - Excluir do Registro MTE: `registro-form.tsx:170-195`.
  - Despesa extra da diária: `components/diaria-despesas-form.tsx:85-97`.
- Comunicação:
  - Interromper envio e excluir rascunho da mala direta: `comunicacao/mensagens/[id]/page.tsx:101-107,166-173`.
  - Excluir mensagem de aniversário.
  - X do link, que apaga os cliques: `links-forms.tsx:228-236`.
  - Excluir canal.
- Eventos e representação:
  - Remover convidado.
  - Remover documento do empregador.
  - Excluir comparação de acordos.
- Saúde: excluir reunião da CIPA e excluir agendamento: `saude/cipa/cipa-forms.tsx:387-400`, `saude/agenda/agenda-forms.tsx:125-140`.
- Veículos:
  - Excluir programação: `manutencao-forms.tsx:630-641`.
  - Excluir item do checklist: `checklist-forms.tsx:557-568`.
  - Enviar/Concluir manutenção: `[id]/veiculo-acoes.tsx:22-36`.
- Ferramentas: Excluir do modelo: `modelos-forms.tsx:143-157`.
- Espaços: exclusões de faixa, bloqueio e regra: `[id]/agenda.tsx`, `[id]/exigencias.tsx`.
- Hospedagem: Liberar e Remanejar no mapa: `mapa/formularios.tsx:30`.

### Permissões que não abrem o que prometem
**Corrigido em 01/12**, sem mudança no banco:
- **Comprador (operar processos)** abre Compras, os processos, os PDFs e os botões de operar. Não ganha Nova compra nem alçada.
- **Caixa — administração** entra no Financeiro.
- **Condutores** e **Contratos de aluguel** abrem as suas telas, com Gestão de veículos como alternativa.
- **Infrações** vê todas as infrações e registra infração nova. Avaliar e cobrar continuam com Gestão.
- O **autorizador de espaços** abre a fila e o pedido, só para ler e autorizar.
- O hub de **Ferramentas** abre para quem o menu leva até lá (Agenda — editar e E-mails).
- Ficaram **escondidos**, porque a permissão não promete a tela:
  - os cartões Atas, Registro MTE e E-mails do Institucional, para quem tem só Organização;
  - o botão Ficha da diretoria;
  - o cartão Movimento da folha, para quem tem só Gestão de pessoal.

**Decisões tomadas e corrigidas em 01/12**, abaixo: o Aprovar exige Avaliação de ordens (alçada); as tabelas do RPA só se alteram com Tributos ou Contratos — editar (o Comprador segue com o limite de RPAs por mês). Levantamento original:
- **Aprovar:** aceita "Ordens de pagamento" com alçada sem "Avaliação de ordens (alçada)". Não parece intencional, porque o par veio copiado da caixa de pendências em 562304c4. A correção seria tirar `financeiro_pagamento` de `aprovar/actions.ts:25`, `diretor-home.ts:107`, `pendencias.ts`, `avisos.ts:460`, `aprovadores-avisos.ts:31`, `ordens-vencidas-lembrete.ts:64` e `caixa-reconhecimento.ts:324`. Antes, conferir quem aprova hoje só com essa permissão.
- **Tabelas de retenção do RPA:** quatro permissões de Aquisição editam as alíquotas de todos os RPAs (`compras/rpa/actions.ts:63-67,751`). Sugestão: dar a configuração só a "Tributos" ou a "Contratos — editar".

- **Comprador (operar processos)** sozinha não abre Compras: `lib/permissoes.ts:341-349`, `compras/page.tsx:57-64`, `compras/[id]/page.tsx:241-245`.
- **Caixa — administração** sozinha não entra no Financeiro: `financeiro/page.tsx:36-42`.
- A tela **Aprovar** aceita quem tem "Ordens de pagamento" com alçada, mesmo sem "Avaliação de ordens (alçada)": `app/painel/aprovar/actions.ts:25`, `lib/db/diretor-home.ts:107`.
- Institucional: Atas, Registro MTE e E-mails levam a "sem acesso" para quem tem só Organização: `institucional/page.tsx:57,73,81`.
- Veículos:
  - "Condutores" não abre a tela de condutores: `condutores/page.tsx:39`.
  - "Contratos de aluguel" não é usada.
  - "Registrar infração" aparece, mas o formulário exige Gestão.
- Ferramentas: o menu mostra o módulo a quem tem só Agenda-editar ou E-mails, e a página recusa: `lib/permissoes.ts:819-829`.
- Espaços: quem só autoriza fica sem acesso: `espacos/pedidos/[id]/page.tsx:45`.
- Pessoal: o cartão Movimento da folha aparece para quem tem só Gestão de pessoal, e a tela dá sem acesso: `pessoal/page.tsx:455`.
- Tabelas de retenção do RPA: quem só registra aquisição direta altera as alíquotas de todos: `compras/rpa/actions.ts:63-67,751-755`.

### Regras que a tela promete e o código não aplica (ou o contrário)
- (corrigido em 02/12) **Encerrar apuração** somava contagens de urnas físicas não concluídas, e a contagem manual de urna digital era ignorada: `lib/db/assembleias.ts:2507-2545`.
- Oposição:
  - A campanha continua Aberta depois do prazo: `lib/db/oposicao.ts:522-534`.
  - "Não quero me opor" só existe em campanha com vídeo: `portal/oposicao/[id]/oposicao-flow.tsx:306-317`.
- Filiação coletiva:
  - Reverter não tem trava de prazo e não avisa a empresa: `lib/db/filiacao-coletiva.ts:818-870`.
  - A faixa diz "excluídas": `filiacao-coletiva/[id]/page.tsx:104-111`.
- Eventos:
  - Confirmar à mão não confere vagas: `eventos/actions.ts:422-476`.
  - A tela de campos diz que as respostas ficam "na ficha", mas só saem no Excel.
  - Sem termo de inscrição, o botão de inscrever fica desligado e a tela não explica.
- Anuênios: a tela diz "O próximo nível é calculado automaticamente", mas nada avança sozinho: `pessoal/anuenios/lancamento-form.tsx:150-153`. O reajuste de níveis ainda menciona "ajustando a própria tabela".
- **Exige comprovante** do tipo de despesa da diária não é aplicado: `components/diaria-despesas-form.tsx`.
- "Aceita receber mensagens do sindicato" grava um campo que ninguém lê: `filiados/[id]/editar/editar-form.tsx:294-300`.
- Ponto:
  - O registro novo já nasce "Liberado para o funcionário", e o prazo das justificativas começa antes da conferência: `pessoal/ponto/[id]/registro-itens.tsx:232-235`.
  - Dá para criar duas remessas do mesmo mês: `pessoal/ponto/actions.ts:98-121`.
- (corrigido em 02/12) Caixa: a prestação aprovada usava o saldo calculado sem registrar a diferença em relação ao declarado: `financeiro/caixas/actions.ts:155-177`.
- Ajudas:
  - O aviso diz sempre "Em autorização", mesmo para ordem nascida A pagar: `ajudas/[id]/page.tsx:175`.
  - (corrigido em 02/12) O filtro "Finalizados" existia sem jeito de finalizar.
  - O custeio promete o boleto da parcela e não tem o campo.
- Viagens:
  - (corrigido em 02/12) "Nenhum e-mail saiu" culpava o cadastro quando o motivo podia ser a preferência desligada: `viagens/actions.ts:116`.
  - (corrigido em 01 e 02/12) A fatura não se desfazia depois de a ordem ser cancelada. Desfeita, a ordem antiga não reabre.
- Jurídico:
  - O registro é gravado antes do arquivo; se o envio falha, um novo envio duplica: `homologacoes/actions.ts:97-104`.
  - (corrigido em 02/12) O reembolso ficava preso quando a ordem era cancelada: `lib/db/juridico.ts:911-916`.
  - O número do processo não é conferido contra repetição.
- Hospedagem:
  - A fatura com ordem cancelada fica presa, e o hotel garantido não fatura: `lib/db/hospedagem.ts:1252,1273-1282`. (O hotel garantido fatura o mês desde 03/12.)
  - A reserva muda depois de faturada.
  - A saída do cupom emergencial aceita "hoje" na tela, e o servidor recusa.
- Espaços:
  - O horário do pedido não é conferido contra as faixas: `lib/db/espacos-solicitacao.ts:410-470`.
  - "Gerar de novo" continua disponível com o termo já assinado.
- Patrimônio: o item em cautela pode ser inativado: `patrimonio/actions.ts:254-267`.
- Diretoria: o integrante beneficiário de custeio não se remove e a mensagem é técnica: `lib/db/diretoria.ts:552-561`.
- Excluir vínculo do filiado apaga os arquivos antes da linha: `filiados/[id]/vinculos/actions.ts:327-344`.

### Mensagens técnicas na tela ("rode supabase/….sql", nomes de variáveis)
Áreas afetadas:
- Filiados: vínculos, editar, cobranças e termos.
- Financeiro: remessas, caixas e multas.
- Compras.
- Institucional: organização, LGPD, diretoria e diárias.
- Gestão: API, auditoria, perfis, usuários e `BREVO_API_KEY`.
- Comunicação: slides e canais.
- Viagens.
- Jurídico.
- Veículos: painel, condutores, checklists, infrações e manutenções.
- Ferramentas: ofícios e tarefas.
- Patrimônio.
- Espaços.
- Hospedagem e hotel.

Os caminhos estão nos relatórios dos redatores (transcrição da sessão de 01/12).

### Ajuda por IA lê só o começo do manual (anterior a este trabalho)
- `src/lib/db/ajuda-ia.ts:27-31`: a pergunta à IA recebe o manual inteiro cortado em 120 mil caracteres. A base (`base-conhecimento.ts`) tinha cerca de 1,2 milhão e agora tem 1,6 milhão. A IA só vê as primeiras áreas e responde mal sobre o resto. O caminho é escolher os artigos relevantes à pergunta (área de quem pergunta e palavras da pergunta) antes de montar o contexto.
- **Corrigido em 01/12** (`src/lib/ajuda/selecao.ts`):
  - Cada artigo é dividido em trechos de cerca de 2.500 caracteres.
  - Os trechos ganham nota pelas palavras da pergunta (sem acento, pela raiz, com mais peso para palavra rara e para o título do artigo).
  - Entram os de maior nota até 100 mil caracteres, com o começo de cada artigo escolhido. Segue junto a lista dos outros artigos.
  - Teste em `tests/unidade/ajuda-selecao.spec.ts`.

### Prints desatualizados
- `public/ajuda/financeiro/ordem-detalhe.png`: botão antigo "Extrato (PDF)".
- `public/ajuda/institucional/painel.png`: cartões que saíram do Institucional (o print foi retirado do artigo).

## Defeitos: correções de 01/12 e o que ficou para decidir

Cerca de 48 defeitos foram corrigidos no código, com o manual ajustado. Os detalhes estão no commit. Ficaram de fora, por precisarem de decisão (C) ou de mudança no banco (B). A recomendação vai entre parênteses.

**Retirados do primeiro lote e refeitos com proteção em 02/12**
- Votação presencial: cancelar a cédula aberta e trocar o terminal. A presença só é desfeita se o voto ainda não foi confirmado, o voto só é aceito se a presença ainda existe e se a cédula é a liberada naquele momento, e os dois pedidos ficam como anomalia da urna. Entraram junto o fechamento pendente, a trava do tipo da urna e o aviso dos 50 nomes.
- Cessão de espaço: reenviar depois de recusa ou cancelamento guarda a rodada que teve assinatura ou recusa, e o termo só conclui com todas as partes assinadas.
- Filiados: substituir documento pede confirmação e só apaga o arquivo enviado por aquele vínculo que nenhum outro usa.
- Hospedagem: a ordem cancelada cujas reservas já foram refaturadas não volta a valer.

**Representação e eventos**
- **Corrigido em 02/12** — Encerrar apuração recusa com urna física sem apuração concluída e lista as que faltam; urna sem uso sai da conta ao ser desativada. A urna digital não tem mais contagem à mão. Concluir a urna exige contagem salva e envelopes em separado decididos.
- **Decidido em 03/12: não travar** — Nome, janela e mesário da urna seguem editáveis durante a votação, porque trocar mesário ou estender horário é uso legítimo.
- **Corrigido em 02/12** — Campanha de oposição depois do prazo aparece como "Prazo encerrado", calculado na hora. A situação gravada não muda.
- **Decidido em 03/12: manter** — "Não quero me opor" continua sem exigir vídeo.
- **Corrigido em 02/12** — "Registrar envio" à empresa aceita Configurar ou Avaliar.
- **Corrigido em 02/12** — Reverter filiação coletiva mostra quem é alcançado. Depois do prazo, exige conferir a contagem de Ativos e avisa por e-mail os contatos da folha, sem nomes.
- **Corrigido em 02/12** — Eventos: "Cancelar (a pedido)" pela equipe, sem e-mail e sem chamar a lista de espera; não vale para evento que já aconteceu nem com presença registrada.

**Filiados e portal**
- **Corrigido em 02/12** — Caixa "Avisar o filiado" no Avançar etapa, marcada por padrão, só nos avanços que avisam.
- **Corrigido em 03/12** — Apontamento editado mostra "editado por X em DD/MM" (colunas editado_em e editado_por).
- **Corrigido em 02/12** — Desfazer a baixa de cobrança Pix, com motivo. A ligada ao extrato se desfaz na Conciliação.
- **Decidido em 03/12: manter** — O e-mail de entrada continua separado do e-mail de avisos e não muda pelo Meu perfil.
- **Corrigido em 02/12** — Ajuda do portal sem login, só "Como entrar" (`/portal/como-entrar`).

**Financeiro, compras e jurídico**
- **Corrigido em 02/12** — Prestação de caixa: dinheiro em mãos obrigatório; com diferença para o saldo, responsável e Financeiro precisam explicar, e a diferença fica no acerto e no histórico. O valor do acerto continua sendo o saldo calculado (lançar a diferença como movimentação própria segue como opção).
- **Corrigido em 02/12** — Desfazer a baixa de multa, com motivo, só com Ordens de pagamento. A da diária e a do sistema anterior ficam de fora.
- **Corrigido em 02/12** — Lista geral de faturas de cartão, com filtro por cartão e situação.
- **Corrigido em 02/12** — "Finalizar ajuda" e "Reabrir", reaproveitando a finalização do contrato.
- **Corrigido em 02/12** — Reembolso jurídico com a ordem cancelada: aparece como "Ordem cancelada", sai do total aprovado e pode ser aprovado de novo, com ordem nova. A ordem antiga não reabre.
- **Corrigido em 03/12** — Listas do Jurídico: busca (sem acento), ordenação, paginação e exportação no banco, por RPC. As contagens do painel também.
- **Corrigido em 02/12** — Viagens, "Nenhum e-mail saiu": a mensagem cita o cadastro, o aviso não ligado e a falha no envio.

**Pessoal, institucional e comunicação**
- **Corrigido em 02/12** — Registro de ponto novo nasce desmarcado em "Liberado para o funcionário".
- **Corrigido em 03/12** — Índice único de remessa de ponto por mês e ano; a tela traduz a recusa.
- **Corrigido em 03/12** — Histórico das horas com origem "contracheque" e "relatório".
- **Corrigido em 03/12** — Gatilho em usuarios liga o integrante da diretoria sem conta à conta pelo CPF, em qualquer caminho de criação ou quando o CPF é preenchido depois.
- **Corrigido em 02/12** — Mala direta cancelada: "Duplicar como rascunho".
- **Corrigido em 03/12** — Unificar dois cadastros com login: quem unifica escolhe qual login fica, e o outro é desligado (o banco tira o login do cadastro que sai e a conta de entrada é bloqueada, se não servir a outro cadastro ativo).

**Veículos, espaços e hospedagem**
- **Corrigido em 02/12** — Avaliação da infração vem sem marcação e exige escolha.
- **Corrigido em 02/12** — Reserva de veículo lista a frota toda e recusa só o choque de período.
- **Corrigido em 02/12** — Desautorizar condutor cancela as reservas em aberto dele, com aviso.
- **Corrigido em 03/12** (2fe5917a) — Projeto com departamento responsável (coluna e seletor), que também filtra o centro de custo.
- **Corrigido em 02/12** — Pedido público de espaço precisa caber numa faixa de cessão, no mesmo dia; a equipe registra qualquer horário.
- **Corrigido em 02/12** — "Remarcar" a visita técnica, com e-mail ao solicitante.
- **Corrigido em 03/12** — O hotel de demanda garantida fatura o mês já terminado pela Nova fatura, com o cálculo noite a noite. O que entra na conta é configurável por hotel: todos os quartos dedicados (padrão), quartos reservados ou quartos usados. Um mês só tem uma fatura valendo.
