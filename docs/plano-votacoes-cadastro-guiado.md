# Plano — Reunião de trabalhadores e cadastro guiado de votações (19/12/2026)

Pedido de 19/12/2026, em três partes:

1. trocar "Reunião de colaboradores" por **"Reunião de trabalhadores"** (feito; ver Onda 0);
2. na Reunião de trabalhadores, não há onde **lançar as votações** nem **editar as datas** da rodada e da assembleia;
3. criar o **registro guiado** de campanha, rodada e assembleia (uma pergunta por vez), com **alertas do que falta**.

---

## O que acontece hoje (diagnóstico)

### Caso real: "1 Rodada Assembleias" (criada em 18/12, período de 15 a 20/12)

As reuniões foram cadastradas **depois** de acontecerem, por exemplo Praia Campista em 15/12 e 16/12, e Parque de Tubos em 16/12, todas com ata anexada. Os problemas:

- **Data da assembleia:** a regra "assembleia que começou não se edita" (`situacaoAssembleiaPorId(id) !== "antes"` em `salvarAssembleia`) trava a reunião **no mesmo instante do cadastro**, porque a data já passou.
  - A regra protege quem está votando online ou na urna.
  - Na reunião não há cédula no sistema, então a trava não protege nada; só impede corrigir.
  - Sobra o Prorrogar, que só mexe no término e exige data futura.
- **Data da rodada:** o formulário existe, mas está escondido na aba **Divulgação**, com o título "Dados da rodada — Descrição e materiais de divulgação". Ninguém procura a data ali.
- **Resultado da reunião:** **não há tela para lançar os votos.**
  - A aba Apuração só mostra contagem de voto individual (online ou urna).
  - O manual admite: "a aba Apuração não tem campo para digitar os números: o resultado fica na ata".
  - Encerrar a apuração congela um resultado **vazio** (achado já registrado em `docs/manual-auditoria-2026-11.md`, item 1).
  - A tabela `voto_votacao_respostas` citada no código é legado do Bubble e não serve para isso.
- **Perguntas:** travam quando a primeira assembleia da rodada "começa". Numa rodada só de reuniões cadastradas depois do fato, a trava vale desde o primeiro cadastro.

---

## Onda 0 — destravar a Reunião de trabalhadores (urgente: a rodada vai até 20/12)

### 0.1 Nome (feito em 19/12)

- `ROTULOS_MODALIDADE.reuniao` = "Reunião de trabalhadores".
- Ajustados também a descrição da modalidade, o manual (`votacoes.mdx`) e a base da ajuda.
- O rótulo não entra no hash do resultado, que é calculado sobre os números. Comprovantes e relatórios passam a mostrar o nome novo.
- Os compromissos de agenda já criados guardam o texto antigo ("Modalidade: Reunião de colaboradores.") até a assembleia ser salva de novo. Há a opção de corrigir esses registros de uma vez.

### 0.2 Reunião se edita até a apuração ser encerrada

- **Regra nova:** na modalidade **reunião**, nome, local, data, hora, modalidade e sala se editam enquanto a **apuração não estiver encerrada**, mesmo com a data no passado. Depois de encerrada, só reabrindo.
- A validação "o período precisa caber no da rodada" continua. Se não couber, a tela oferece **estender o período da rodada** (como o Prorrogar já faz).
- **Perguntas:** numa rodada em que **todas** as assembleias são reuniões, perguntas e opções se editam até o **primeiro resultado lançado**. Se houver alguma online ou com urna, a regra atual continua.
- O servidor (`salvarAssembleia`, `validarEdicaoPerguntas`) e a tela usam a mesma função, como hoje.

### 0.3 Lançar o resultado da reunião

Na aba **Apuração** da assembleia de reunião entra o formulário **Resultado da reunião**:

- **Presentes:** número de trabalhadores na reunião.
- **Por pergunta:** votos em cada opção, mais **abstenções** se a pergunta não tiver essa opção.
- **Conferência na hora:**
  - a soma dos votos de cada pergunta não pode passar dos presentes;
  - se a soma ficar abaixo, aparece um aviso: "faltam N votos — abstenções?".
- **Ata obrigatória para encerrar.** Se faltar, o botão Encerrar apuração diz o que falta.
- **Encerrar** congela os números e entra no **hash** e no livro da apuração, como nas outras modalidades. Reabrir fica registrado.
- **Resultado da rodada:** soma reuniões, urnas e online por opção, mostrando a origem de cada parcela.
- **Banco:** tabela nova `voto_reuniao_resultados` (assembleia, pergunta, opção, votos, quem lançou, quando) e coluna `presentes` em `voto_assembleias`.
  - Feito por `npm run db:nova`, com `comment on`.
  - Precisa da **autorização para `db:aplicar`** antes do commit.
- Reuniões antigas **já encerradas** com resultado vazio ficam como estão. Reabrir, lançar e encerrar de novo fica registrado no livro.

### 0.4 Datas da rodada à vista

- **Editar rodada** sobe para o topo da página da rodada (Visão geral), com nome, período e descrição.
- A aba Divulgação fica só com edital, card e vídeo.
- O manual passa a dizer onde está.

---

## Onda 1 — Cadastro guiado (uma pergunta por vez)

> **Situação (19/12):** construída e testada na demo, sem mudança de banco. Rota `/painel/representacao/votacoes/guiado` (etapa no endereço; `?rodada=<id>` sem etapa reabre na primeira pendência). Regras puras em `src/lib/votacao-guiado.ts` (testes em `tests/unidade/votacao-guiado.spec.ts`). Entradas: **Nova campanha (guiado)** / **Cadastro completo** em Votações, **Nova rodada guiada** na campanha, aviso **Cadastro incompleto** na rodada e selo na linha do tempo da campanha. Depois, no mesmo dia: a rodada pode nascer sem período (**Ainda não sei: definir pela primeira assembleia**), e a primeira assembleia gravada o define; a Onda 2 veio junto.

### Princípios

- **Uma pergunta por tela**, com **Voltar** e **Continuar**, e uma barra que mostra a etapa (Campanha › Rodada › Perguntas › Assembleias › Revisão).
- **Grava a cada etapa concluída.** Sair no meio não perde nada: o cadastro fica com o selo **"Cadastro incompleto"** e o botão **Continuar de onde parou**.
- **Respostas prontas** onde dá:
  - opções Aprovo / Rejeito / Abstenção ou Sim / Não;
  - nome da rodada sugerido ("2ª rodada");
  - período sugerido a partir da data da primeira assembleia.
- **Não substitui** as telas atuais. Na lista de campanhas entram dois botões: **Cadastro guiado** (padrão) e **Cadastro completo** (o formulário de hoje, para quem já sabe).
- As regras são as mesmas do servidor. O guiado não promete o que a action recusa.

### Roteiro de perguntas

**Campanha**
1. Qual é o tema? (ex.: "ACT 2027 — Petrobras")
2. Quais fontes pagadoras participam? (busca, várias)
3. Já quer cadastrar a primeira rodada? Se sim, segue para a rodada.

**Rodada**
4. Nome da rodada (sugestão automática).
5. Quando começa e quando termina o período? (o do edital)
6. Que tipo de assembleia vai ter? (online, presencial com urnas, híbrida, reunião de trabalhadores; pode marcar mais de um tipo). A resposta decide as perguntas seguintes.
7. Tem edital? (enviar agora ou depois; para online, a falta vira alerta)

**Perguntas da votação** (repete até "não tenho mais perguntas")
8. Qual é a pergunta? (texto exatamente como na cédula)
9. Quais são as opções? (modelos prontos ou digitar; no mínimo 2)
10. Mais uma pergunta?

**Aptos a votar** (só se a rodada tem online ou híbrida)
11. Como vai trazer a lista? (planilha, leitura por IA de PDF ou imagem, ou depois)
12. Conferência: mostra quantos entraram, quantos sem e-mail, quantos repetidos, com o atalho para resolver.

**Assembleias** (repete até "não há mais assembleias")
13. Tipo desta assembleia (pré-marcado pela resposta 6).
14. Onde? (nome ou local)
15. Data e hora de início e de término. Se cair fora do período, a tela oferece ajustar o período.
16. Por tipo:
    - **online:** só filiados? voto em separado? sala virtual (link, data, hora);
    - **urnas:** quantas urnas e quem são os mesários;
    - **reunião:** **"A reunião já aconteceu?"** Se sim, vai direto para **lançar o resultado** e **anexar a ata**.
17. Mais uma? Com o atalho **Repetir a anterior mudando local e data**, para as rodadas de 20 reuniões em bases diferentes.

**Revisão**
18. Resumo de tudo, com a lista de pendências (Onda 2). **Concluir** só some com o selo "incompleto". As pendências continuam visíveis na rodada.

---

## Onda 2 — Pendências e alertas (uma fonte só)

> **Situação (19/12):** construída e testada na demo, sem mudança de banco. A fonte única é `pendenciasBasicasDaRodada` (`src/lib/votacao-guiado.ts`), alimentada por `pendenciasCarregadas` (`src/lib/db/votacao-guiado.ts`) na rodada, na assembleia e no guiado, e pelo panorama no painel (só o básico, mais uma consulta em lote das opções).
>
> - **Entraram:** campanha sem fonte; rodada sem período (quando já há assembleia; sem nenhuma, o período vem da primeira); sem pergunta; pergunta com menos de duas opções; sem assembleia; assembleia fora do período; assembleia sem data; sem aptos (online/híbrida); sem urna; sem mesário ativo (os mesários são da rodada, não da urna); e, como atenção, sem edital (online), aptos repetidos, sala virtual com link e sem data/hora, assembleia fechada e não apurada, reunião sem resultado e reunião sem ata.
> - **Gravidade mantida:** reunião sem resultado ou sem ata fica como **atenção** (o encerramento da apuração já recusa sem eles).
> - **Painel:** os antigos "sem assembleia / sem perguntas / sem aptos" (este cobrava aptos até de rodada só de reuniões) viraram um alerta "cadastro incompleto", só para rodadas vivas (por vir, em votação, ou sem assembleia com término futuro) de campanha não finalizada. Urnas e mesários ficam só nas páginas da rodada e da assembleia.
> - **Já cobertos por alertas que existiam** (não duplicados): aptos sem link a 48 h, envio automático desligado a 72 h, entrega de e-mail ruim, voto em separado sem decisão.
> - **Ficaram de fora:** aptos sem e-mail (a contagem atual só existe depois do primeiro envio), aviso aos aptos não enviado a 48 h e teste de entrega não feito como pendência da rodada, soma dos votos maior que os presentes (a tela e o servidor já recusam), selo na lista de campanhas da fonte, e "campanha sem rodada" (a página da campanha já mostra; não há campanha aberta assim em produção).

Uma função `pendenciasDaRodada(id)` (e `pendenciasDaCampanha`) devolve a lista com **gravidade** (**Bloqueia** quando impede abrir ou apurar, **Atenção** quando é recomendável) e o **link exato** para resolver.

Ela é usada:

- na **Revisão** do guiado;
- no **topo da rodada e da assembleia**, antes dos botões (regra da casa: alertas antes das áreas);
- como selo na **lista de campanhas** e no painel de Votações ("3 rodadas com pendências").

Cada regra reusa o validador que já existe: `validarEdicaoPerguntas`, `MOTIVO_ASSEMBLEIAS_BLOQUEADAS`, `validarPeriodoDaRodada`, o bloqueio do Aviso aos aptos e os alertas de link e entrega. Nada de regra duplicada.

| Pendência | Vale para | Gravidade |
|---|---|---|
| Campanha sem fonte pagadora | campanha | Bloqueia |
| Campanha sem rodada | campanha | Atenção |
| Rodada sem período | rodada | Bloqueia |
| Rodada sem pergunta | rodada | Bloqueia |
| Pergunta sem opções ou com uma só | rodada | Bloqueia |
| Rodada sem assembleia | rodada | Bloqueia |
| Assembleia fora do período da rodada | assembleia | Bloqueia |
| Assembleia sem data ou hora | assembleia | Bloqueia |
| Sem edital | rodada com online | Atenção |
| Sem aptos | online, híbrida | Bloqueia |
| Aptos sem e-mail, sem link ou repetidos | online, híbrida | Atenção |
| Aviso aos aptos não enviado (a 48 h da abertura) | online, híbrida | Atenção |
| Teste de entrega não feito | online, híbrida | Atenção |
| Sem urnas ou urna sem mesário | urna, híbrida | Bloqueia |
| Sala virtual sem link | online com sala | Atenção |
| Reunião passada sem resultado lançado | reunião | Bloqueia (apuração) |
| Reunião sem ata | reunião | Bloqueia (encerrar) |
| Soma dos votos maior que os presentes | reunião | Bloqueia |
| Assembleia encerrada e não apurada | todas | Atenção |

---

## Onda 3 — Manual e testes

- **Manual:**
  - seção nova "Cadastro guiado";
  - seção "Reunião de trabalhadores: lançar o resultado";
  - "O que trava, e quando" revisto (a regra da reunião muda);
  - prints.
- **Testes de unidade:**
  - `pendenciasDaRodada` com as quatro modalidades;
  - conferência de votos contra presentes;
  - regra de edição da reunião.
- **Novidades:** um item por onda, nos módulos Representação Sindical e Manual.

---

## Decisões a confirmar (com proposta)

1. **Resultado da reunião por opção, com o número de presentes.** Proposta: sim; abstenção entra como opção quando a pergunta não tem.
2. **Ata obrigatória para encerrar a apuração da reunião.** Proposta: sim.
3. **O guiado convive com o cadastro completo.** Proposta: sim; o guiado é o padrão.
4. **Ordem:** a Onda 0 primeiro, porque a rodada atual vai até 20/12. Proposta: 0.2 e 0.4 de imediato, sem mudança de banco; 0.3 logo depois da autorização do `db:aplicar`.
