<!-- GERADO por scripts/gerar-ropa.mjs (npm run lgpd:ropa). Texto: docs/lgpd/processos.mjs. Tabelas e categorias: docs/dados/dados-pessoais.csv. Não editar à mão. -->

# Registro das operações de tratamento (ROPA)

> **Rascunho técnico (Onda B1).** As bases legais, os prazos de retenção e a análise de transferência internacional são **propostas** a validar pelo jurídico e pelo encarregado de cada entidade.

## Papéis

- **Controladora:** cada entidade sindical (tenant) que usa o Confluir decide sobre o tratamento dos dados dos seus filiados, funcionários e demais titulares.
- **Operador:** o Confluir trata os dados em nome da entidade, conforme as instruções dela (art. 39). Ambos mantêm registro das operações (art. 37).
- **Suboperadores:** contratados pelo Confluir para a infraestrutura (seção ao final; detalhes em `suboperadores.md`, B2).
- **Natureza dos dados:** a base inteira é **dado pessoal sensível**, porque a filiação a sindicato está no art. 5º, II. Há também saúde (CAT, ASO, atendimentos) e dados de menores (dependentes).

## Visão geral

| # | Processo | Tabelas | Categorias de dados | Transferência internacional |
|---|---|---|---|---|
| P01 | [Filiação e cadastro do associado](#p01) | 21 | identificação, **sensível: filiação/posição sindical**, **sensível: saúde**, financeiro, trabalhista, credencial (segredo de acesso, nunca exportar) | sim |
| P02 | [Contribuições, receitas e cobranças](#p02) | 11 | identificação, **sensível: filiação/posição sindical**, financeiro, trabalhista | sim |
| P03 | [Atendimento ao filiado no portal](#p03) | 7 | identificação, **sensível: filiação/posição sindical**, credencial (segredo de acesso, nunca exportar) | sim |
| P04 | [Oposição à contribuição assistencial](#p04) | 6 | identificação, **sensível: filiação/posição sindical**, trabalhista | sim |
| P05 | [Assembleias e votações](#p05) | 15 | identificação, **sensível: filiação/posição sindical**, trabalhista, credencial (segredo de acesso, nunca exportar) | sim |
| P06 | [Representação, reuniões e agenda](#p06) | 9 | identificação, **sensível: filiação/posição sindical**, trabalhista | sim |
| P07 | [Diretoria, mandatos e ofícios](#p07) | 8 | identificação, **sensível: filiação/posição sindical**, **sensível: saúde**, financeiro, trabalhista | sim |
| P08 | [Saúde do trabalhador (CAT, atendimentos, CIPA)](#p08) | 11 | identificação, **sensível: filiação/posição sindical**, **sensível: saúde**, trabalhista | sim |
| P09 | [Jurídico](#p09) | 11 | identificação, **sensível: filiação/posição sindical**, financeiro, trabalhista | sim |
| P10 | [Pessoal: RH dos funcionários da entidade](#p10) | 65 | identificação, **sensível: saúde**, financeiro, trabalhista | sim |
| P11 | [Financeiro, compras, fornecedores e contratos](#p11) | 40 | identificação, financeiro, trabalhista, credencial (segredo de acesso, nunca exportar) | sim |
| P12 | [Institucional: custeios, viagens, linhas e patrimônio](#p12) | 11 | identificação, **sensível: filiação/posição sindical**, **sensível: saúde**, financeiro, trabalhista | sim |
| P13 | [Hospedagem conveniada e cessão de espaços](#p13) | 12 | identificação, **sensível: filiação/posição sindical**, financeiro, credencial (segredo de acesso, nunca exportar) | sim |
| P14 | [Frota: veículos e condutores](#p14) | 17 | identificação, financeiro | sim |
| P15 | [Comunicação, eventos e avisos](#p15) | 12 | identificação, **sensível: filiação/posição sindical**, financeiro, trabalhista, credencial (segredo de acesso, nunca exportar) | sim |
| P16 | [Contas de acesso, segurança, auditoria e gestão interna](#p16) | 58 | identificação, **sensível: filiação/posição sindical**, financeiro, trabalhista, credencial (segredo de acesso, nunca exportar) | sim |
| P17 | [Congressos e conferências](#p17) | 37 | identificação, **sensível: filiação/posição sindical**, **sensível: saúde** | sim |

<a id="p01"></a>
## P01. Filiação e cadastro do associado

**Finalidade.** Admitir, manter e encerrar a filiação: ficha (inclusive a pública, com assinatura gov.br), vínculos com a fonte pagadora, prontuário administrativo, contatos e dados bancários para reembolsos. Inclui a atualização cadastral por lista de trabalhadores enviada pelo empregador (lida por IA, conferida e aplicada pela gestão, com registro do valor anterior para desfazer). E a verificação de filiação por lista (presença, relação de empresa, inscritos): a IA lê o arquivo, o sistema confere cada pessoa contra os cadastros e guarda o resultado por 90 dias (apagado sozinho, RT39, ou antes pela equipe); o arquivo é apagado ao fim da leitura.

**Titulares.** Filiados, ex-filiados, interessados em se filiar; contatos de emergência (terceiros); pessoas de listas conferidas contra os cadastros (presença, relações de empresa).

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; **sensível: saúde**; financeiro; trabalhista; credencial (segredo de acesso, nunca exportar).

**Base legal (proposta).**

- Art. 11, I: consentimento específico no ato da filiação (termo LGPD com versão, data, IP e navegador em `filiacao_tl_aceites`).
- Art. 11, II, a: obrigação legal/regulatória ligada à representação sindical (CF art. 8º; CLT).
- Art. 11, II, d: exercício regular de direitos, para manter o histórico após a desfiliação.

**Compartilhamento com terceiros.** Fonte pagadora/empregador (desconto em folha, mediante autorização do filiado). Nenhum compartilhamento automático externo em uso (webhook `filiacao.aprovada` existe, mas o único destino cadastrado é de teste).

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, gov.br / ITI (ICP-Brasil), OpenAI, Bubble (sistema legado).

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; OpenAI: EUA; Bubble (sistema legado): EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Enquanto filiado. Após a desfiliação, 5 anos (prescrição de cobranças, CC art. 206 §5º, I); depois, anonimização com `anonimizar_filiacao` (já implementada). Ficha pública não concluída: 1 ano após a última interação, pelo motor de retenção (RT02). Códigos RT01–RT03 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; trilha `auditoria` em filiacoes, filiacao_vinculos e dados_bancarios; anonimização que corta o vínculo com o acervo de saúde; permissão própria `filiacao_lgpd`.

<details><summary>Tabelas (21) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [dados_bancarios](../dados/dicionario/filiacao.md#dados_bancarios) | identificacao, financeiro | `banco` (financeiro), `agencia` (financeiro), `conta` (financeiro), `tipo_conta` (financeiro), `pix` (financeiro), `favorecido` (identificacao), `banco_codigo` (financeiro), `pix_tipo` (financeiro), `pix_beneficiario` (identificacao), `titular_documento` (identificacao), `conferida_em` (nenhum), `conferida_por_usuario_id` (identificacao), `conferida_obs` (financeiro), `conferida_titular` (financeiro), `arquivada_em` (nenhum), `arquivada_por_usuario_id` (identificacao) |
| [emails](../dados/dicionario/filiacao.md#emails) | identificacao | `email` (identificacao), `pessoa_contato` (identificacao) |
| [enderecos](../dados/dicionario/filiacao.md#enderecos) | identificacao | `cep` (identificacao), `logradouro` (identificacao), `numero` (identificacao), `complemento` (identificacao), `complemento_correios` (identificacao), `bairro` (identificacao), `cidade` (identificacao), `estado` (identificacao) |
| [filiacao_atualizacoes_lote](../dados/dicionario/filiacao.md#filiacao_atualizacoes_lote) | identificacao, trabalhista | `arquivo_nome` (nenhum), `situacao` (nenhum), `descartadas` (identificacao), `nao_encontrados` (identificacao), `nao_encontrados` (trabalhista), `avisos` (nenhum), `resumo` (nenhum), `criado_por_nome` (identificacao), `arquivo_caminho` (nenhum), `erro` (nenhum), `progresso` (nenhum), `sairam` (identificacao), `sairam` (trabalhista) |
| [filiacao_atualizacoes_lote_itens](../dados/dicionario/filiacao.md#filiacao_atualizacoes_lote_itens) | identificacao, trabalhista | `acompanha` (nenhum), `via` (nenhum), `valor_anterior` (identificacao), `valor_novo` (identificacao), `marcado_padrao` (nenhum) |
| [filiacao_coletiva_itens](../dados/dicionario/filiacao.md#filiacao_coletiva_itens) | identificacao, sens. sindical, trabalhista | `cpf` (identificacao), `nome_completo` (identificacao), `matricula` (trabalhista), `email` (identificacao), `resultado` (sens. sindical), `condicao_anterior` (sens. sindical), `observacao` (sens. sindical), `desistencia_em` (sens. sindical), `aviso_desistencia_em` (nenhum) |
| [filiacao_contatos_emergencia](../dados/dicionario/filiacao.md#filiacao_contatos_emergencia) | identificacao, sens. sindical | `cpf` (identificacao), `nome` (identificacao), `telefone` (identificacao), `vinculo` (identificacao) |
| [filiacao_duplicidades_ignoradas](../dados/dicionario/filiacao.md#filiacao_duplicidades_ignoradas) | identificacao | `chave` (identificacao), `motivo` (identificacao) |
| [filiacao_matriculas_anteriores](../dados/dicionario/filiacao.md#filiacao_matriculas_anteriores) | sens. sindical | `matricula` (sens. sindical), `matricula_numero` (sens. sindical), `substituida_por` (sens. sindical), `motivo` (nenhum) |
| [filiacao_prontuario](../dados/dicionario/filiacao.md#filiacao_prontuario) | sens. sindical, sens. saude | `descricao` (sens. saude), `tipo` (sens. sindical), `atendimento_raw` (sens. saude), `origem` (nenhum), `editado_por` (identificacao), `saude_cat_id` (sens. saude) |
| [filiacao_registro](../dados/dicionario/filiacao.md#filiacao_registro) | identificacao, sens. sindical | `cpf` (identificacao), `nome` (identificacao), `nome_social` (identificacao), `sexo` (identificacao), `matricula_sindical` (sens. sindical), `matricula_sindical_n` (sens. sindical), `condicao_sindical` (sens. sindical) |
| [filiacao_solicitacao_eventos](../dados/dicionario/filiacao.md#filiacao_solicitacao_eventos) | identificacao, sens. sindical | `evento` (sens. sindical), `detalhe` (sens. sindical), `ip` (identificacao), `user_agent` (identificacao) |
| [filiacao_solicitacoes](../dados/dicionario/filiacao.md#filiacao_solicitacoes) | identificacao, sens. sindical, trabalhista, credencial | `token` (credencial), `nome_completo` (identificacao), `nome_completo_norm` (identificacao), `cpf` (identificacao), `nascimento_data` (identificacao), `sexo` (identificacao), `email` (identificacao), `telefone_1` (identificacao), `telefone_2` (identificacao), `endereco_cep` (identificacao), `endereco_logradouro` (identificacao), `endereco_numero` (identificacao), `endereco_complemento` (identificacao), `endereco_bairro` (identificacao), `endereco_cidade` (identificacao), `endereco_estado` (identificacao), `empregador_id` (trabalhista), `matricula` (trabalhista), `cargo` (trabalhista), `lotacao` (trabalhista), `aceite_lgpd_data` (sens. sindical), `aceite_desconto_data` (sens. sindical), `codigo_hash` (credencial), `situacao` (sens. sindical), `documento_assinado_url` (sens. sindical), `reprovacao_motivo` (sens. sindical), `ip` (identificacao), `user_agent` (identificacao), `nome_social` (identificacao), `assinatura_validacao` (identificacao), `caminho` (nenhum), `cadastro_existente_id` (identificacao), `mesma_fonte` (trabalhista), `passo` (nenhum), `link_expira_em` (nenhum), `admissao` (trabalhista) |
| [filiacao_solicitacoes_portal](../dados/dicionario/filiacao.md#filiacao_solicitacoes_portal) | identificacao, sens. sindical, trabalhista | `tipo` (sens. sindical), `dados` (sens. sindical), `dados` (trabalhista), `dados` (identificacao), `resolucao` (sens. sindical), `resolvido_por` (identificacao) |
| [filiacao_suspensoes](../dados/dicionario/filiacao.md#filiacao_suspensoes) | identificacao, sens. sindical, financeiro | `cpf` (identificacao), `escopo` (financeiro), `motivo` (financeiro) |
| [filiacao_tl_aceites](../dados/dicionario/filiacao.md#filiacao_tl_aceites) | identificacao, sens. sindical | `cpf` (identificacao), `tipo` (sens. sindical), `ip` (identificacao), `user_agent` (identificacao) |
| [filiacao_verificacoes_lista](../dados/dicionario/filiacao.md#filiacao_verificacoes_lista) | identificacao | `arquivo_nome` (nenhum), `arquivo_caminho` (nenhum), `situacao` (nenhum), `progresso` (nenhum), `erro` (nenhum), `linhas` (identificacao), `avisos` (nenhum), `criado_por_nome` (identificacao) |
| [filiacao_vinculos](../dados/dicionario/filiacao.md#filiacao_vinculos) | identificacao, sens. sindical, trabalhista | `cargo` (trabalhista), `lotacao` (trabalhista), `matricula` (trabalhista), `data_entrada_admissao` (trabalhista), `data_saida_demissao` (trabalhista), `data_filiacao` (sens. sindical), `data_desfiliacao` (sens. sindical), `ficha_filiacao` (sens. sindical), `ficha_filiacao_aceita` (sens. sindical), `carta_desfiliacao` (sens. sindical), `carta_desfiliacao_aceita` (sens. sindical), `filiacao_data_adesao` (sens. sindical), `filiacao_data_saida` (sens. sindical), `filiacao_desfiliacao_carta` (sens. sindical), `filiacao_desfiliacao_comprovante` (sens. sindical), `filiacao_ficha` (sens. sindical), `filiacao_coletiva` (sens. sindical), `fonte_pg_cargo` (trabalhista), `fonte_pg_matricula` (trabalhista), `fonte_pg_admissao` (trabalhista), `fonte_pg_demissao` (trabalhista), `fonte_pg_lotacao` (trabalhista), `fonte_pg_regime` (trabalhista), `regime_trabalho` (trabalhista), `lotacao_offshore` (trabalhista), `condicao_na_fonte` (trabalhista), `desfiliacao_motivo` (sens. sindical), `desfiliacao_motivo_detalhe` (sens. sindical) |
| [filiacoes](../dados/dicionario/filiacao.md#filiacoes) | identificacao, sens. sindical, financeiro, trabalhista, credencial | `cpf` (identificacao), `nome_completo` (identificacao), `nome_social` (identificacao), `foto` (identificacao), `sexo` (identificacao), `nascimento_data` (identificacao), `nascimento_dia` (identificacao), `nascimento_mes` (identificacao), `telefone_1` (identificacao), `telefone_2` (identificacao), `email_pessoal` (identificacao), `email_corporativo` (identificacao), `endereco_cep` (identificacao), `endereco_logradouro` (identificacao), `endereco_numero` (identificacao), `endereco_complemento` (identificacao), `endereco_bairro` (identificacao), `endereco_cidade` (identificacao), `endereco_estado` (identificacao), `matricula_sindical` (sens. sindical), `matricula_sindical_numero` (sens. sindical), `filiacao_excluida` (sens. sindical), `valido` (sens. sindical), `filiacao_lotacao` (trabalhista), `filiacao_fonte_pg_admissao` (trabalhista), `outra_filiacao_entidade` (sens. sindical), `outra_filiacao_desfiliar` (sens. sindical), `tl_desconto_data` (sens. sindical), `codigo_verificacao` (credencial), `outra_filiacao_desfiliada` (sens. sindical), `outra_filiacao_solicitacao` (sens. sindical), `slug` (identificacao), `votoonline2026` (sens. sindical), `filiacao_condicao` (sens. sindical), `nome_completo_norm` (identificacao), `condicao_desde` (sens. sindical), `ficha_assinada_em` (sens. sindical), `filiacao_informada_fonte_em` (sens. sindical), `ativo_em` (sens. sindical), `desfiliacao_informada_fonte_em` (sens. sindical), `inativo_em` (sens. sindical), `filiacao_coletiva_prazo` (sens. sindical), `filiacao_coletiva_em` (sens. sindical), `condicao_na_fonte` (trabalhista), `fonte_pg_offshore` (trabalhista), `forma_recebimento` (financeiro), `forma_recebimento_ordem` (financeiro), `contribuicao_valor` (financeiro) |
| [telefones](../dados/dicionario/filiacao.md#telefones) | identificacao | `numero` (identificacao) |
| [vinculos_trabalhistas](../dados/dicionario/filiacao.md#vinculos_trabalhistas) | identificacao, trabalhista | `cbo_numero` (trabalhista), `cargo` (trabalhista), `lotacao` (trabalhista), `matricula` (trabalhista), `email_corporativo` (identificacao), `regime_trabalho` (trabalhista), `regime_trabalho_os` (trabalhista), `contrato_trabalho` (trabalhista), `contrato_admissao` (trabalhista), `contrato_demissao` (trabalhista), `cipa_ou_ciplat` (trabalhista), `desligamento_motivo` (trabalhista), `desligamento_aviso` (trabalhista), `experiencia_dias_1` (trabalhista), `experiencia_dias_2` (trabalhista) |

</details>

<sub>Titulares registrados no banco para estas tabelas: diretores; eleitores; filiados; fornecedores pf; funcionários; público externo (candidatos à filiação); terceiros; terceiros indicados (familiares); usuários do sistema.</sub>

<a id="p02"></a>
## P02. Contribuições, receitas e cobranças

**Finalidade.** Conciliar as relações de desconto enviadas pelas fontes pagadoras, cobrar contribuições (Pix/boleto), controlar inadimplência e reembolsos ao filiado, cobrar das fontes pagadoras o envio das relações e comunicar a elas as inclusões e exclusões de desconto.

**Titulares.** Filiados e trabalhadores da base listados nas relações das fontes pagadoras.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; financeiro; trabalhista.

**Base legal (proposta).**

- Art. 7º, V e art. 11, II, a: relação associativa e desconto em folha autorizado (CLT arts. 545 e 582).
- Art. 7º, II: obrigações contábeis e fiscais.

**Compartilhamento com terceiros.** Fontes pagadoras (envio e retorno das relações); banco (cobrança).

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** 5 anos após o exercício (CTN arts. 173 e 174), ou enquanto houver cobrança ou discussão judicial. Códigos RT04 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; leitura da relação por IA em blocos, sem guardar o arquivo na IA (store: false).

**Observações.** A `filiacao_recebe` tem ~795 mil linhas com CPF, nome e valor: maior volume de dado sindical do sistema.

<details><summary>Tabelas (11) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [filiacao_cobrancas](../dados/dicionario/filiacao.md#filiacao_cobrancas) | identificacao, sens. sindical, financeiro | `cpf` (identificacao), `valor` (financeiro), `situacao` (financeiro), `pago_em` (financeiro), `valor_pago` (financeiro) |
| [filiacao_desconto_comunicacao_itens](../dados/dicionario/filiacao.md#filiacao_desconto_comunicacao_itens) | identificacao | `nome` (identificacao), `cpf` (identificacao), `matricula` (trabalhista), `data` (trabalhista) |
| [filiacao_desconto_comunicacoes](../dados/dicionario/filiacao.md#filiacao_desconto_comunicacoes) | identificacao | `destinatario` (identificacao), `usuario_id` (identificacao), `usuario_nome` (identificacao) |
| [filiacao_desconto_confirmacoes](../dados/dicionario/filiacao.md#filiacao_desconto_confirmacoes) | identificacao | `confirmado_por` (identificacao), `confirmado_email` (identificacao) |
| [filiacao_recebe](../dados/dicionario/filiacao.md#filiacao_recebe) | identificacao, sens. sindical, financeiro, trabalhista | `cpf` (identificacao), `valor` (financeiro), `matricula_sindical` (sens. sindical), `fonte_pg_matricula` (trabalhista), `filiado_raw` (sens. sindical), `forma_recebimento` (financeiro), `nome` (identificacao) |
| [filiacao_recebe_historico](../dados/dicionario/filiacao.md#filiacao_recebe_historico) | financeiro | `valor_antes` (financeiro), `valor_depois` (financeiro), `usuario_id` (identificacao) |
| [filiacao_reembolsos](../dados/dicionario/filiacao.md#filiacao_reembolsos) | sens. sindical, financeiro | `justificativa` (sens. sindical), `valor` (financeiro), `tipo` (sens. sindical) |
| [filiacao_repasse_envios](../dados/dicionario/filiacao.md#filiacao_repasse_envios) | identificacao | `arquivo` (trabalhista), `nome_arquivo` (nenhum), `observacao` (nenhum), `enviado_por` (identificacao), `enviado_email` (identificacao), `arquivado_por` (identificacao) |
| [filiacao_repasse_eventos](../dados/dicionario/filiacao.md#filiacao_repasse_eventos) | identificacao | `observacao` (nenhum), `usuario_id` (identificacao), `usuario_nome` (identificacao) |
| [filiacao_repasse_links](../dados/dicionario/filiacao.md#filiacao_repasse_links) | identificacao | `token` (nenhum), `criado_por` (identificacao), `revogado_por` (identificacao) |
| [filiacao_repasse_sem_valores](../dados/dicionario/filiacao.md#filiacao_repasse_sem_valores) | identificacao | `motivo` (nenhum), `registrado_por_id` (identificacao), `registrado_por` (identificacao), `encerrado_por` (identificacao) |

</details>

<sub>Titulares registrados no banco para estas tabelas: contatos das empresas; filiados; filiados (no arquivo); usuários do sistema.</sub>

<a id="p03"></a>
## P03. Atendimento ao filiado no portal

**Finalidade.** Atender solicitações do filiado pelo portal, avisá-lo (e-mail, push) conforme as preferências dele e registrar quem não é filiado e usa o portal.

**Titulares.** Filiados e não filiados que acessam o portal.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; credencial (segredo de acesso, nunca exportar).

**Base legal (proposta).**

- Art. 7º, V: execução da relação associativa.
- Art. 7º, I: consentimento para avisos opcionais (opt-in em `portal_avisos_preferencias`).

**Compartilhamento com terceiros.** Nenhum.

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Serviços de push dos navegadores (Google, Apple, Mozilla).

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Serviços de push dos navegadores (Google, Apple, Mozilla): EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Atendimentos: 5 anos após o encerramento. Assinaturas de push: até o cancelamento ou falha de entrega. Códigos RT05, RT06 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; anexos em bucket privado; preferências de aviso por categoria.

<details><summary>Tabelas (7) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [portal_atendimentos](../dados/dicionario/filiacao.md#portal_atendimentos) | identificacao, sens. sindical | `cpf` (identificacao), `nome` (identificacao), `email` (identificacao), `titulo` (identificacao) |
| [portal_atendimentos_mensagens](../dados/dicionario/filiacao.md#portal_atendimentos_mensagens) | identificacao, sens. sindical | `autor_nome` (identificacao), `texto` (identificacao), `anexo_caminho` (identificacao), `anexo_nome` (identificacao) |
| [portal_avisos](../dados/dicionario/filiacao.md#portal_avisos) | identificacao, sens. sindical | `cpf` (identificacao), `texto` (sens. sindical), `mesmo_com_parte_desabilitada` (nenhum) |
| [portal_avisos_preferencias](../dados/dicionario/filiacao.md#portal_avisos_preferencias) | identificacao | `cpf` (identificacao) |
| [portal_codigos_email](../dados/dicionario/filiacao.md#portal_codigos_email) | identificacao | `email` (identificacao), `codigo_hash` (credencial) |
| [portal_nao_filiado](../dados/dicionario/filiacao.md#portal_nao_filiado) | identificacao | `cpf` (identificacao), `nome` (identificacao), `email` (identificacao), `telefone` (identificacao), `nascimento` (identificacao) |
| [portal_push_assinaturas](../dados/dicionario/filiacao.md#portal_push_assinaturas) | identificacao, credencial | `cpf` (identificacao), `endpoint` (credencial), `p256dh` (credencial), `auth` (credencial), `user_agent` (identificacao) |

</details>

<sub>Titulares registrados no banco para estas tabelas: filiados; funcionários; público externo (trabalhadores não filiados).</sub>

<a id="p04"></a>
## P04. Oposição à contribuição assistencial

**Finalidade.** Receber e processar a oposição do trabalhador à contribuição assistencial e informar o empregador.

**Titulares.** Trabalhadores da base (filiados ou não).

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; trabalhista.

**Base legal (proposta).**

- Art. 11, II, a e d: cumprimento do direito de oposição (decisões do STF/TST e convenções coletivas) e exercício regular de direitos.

**Compartilhamento com terceiros.** Empregador da base (lista de opositores, para não descontar).

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Cloudflare Turnstile.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Cloudflare Turnstile: EUA (rede global). Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Vigência do instrumento coletivo + 5 anos. Códigos RT07 em retencao.md (proposta a validar).

**Medidas de segurança.** Confirmação por código no e-mail do cadastro; mensagens que não revelam se um CPF existe; RLS por tenant.

**Observações.** Revela posição do trabalhador sobre a contribuição: tratado como sensível sindical.

<details><summary>Tabelas (6) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [oposicao_carta_versoes](../dados/dicionario/filiacao.md#oposicao_carta_versoes) | identificacao | `campanha_id` (nenhum), `modelo` (nenhum), `por_id` (identificacao), `por_nome` (identificacao), `criado_em` (nenhum) |
| [oposicao_envios_empregador](../dados/dicionario/filiacao.md#oposicao_envios_empregador) | identificacao | `usuario_id` (identificacao), `usuario_nome` (identificacao), `opositor_ids` (identificacao) |
| [oposicao_eventos](../dados/dicionario/filiacao.md#oposicao_eventos) | identificacao, sens. sindical | `evento` (sens. sindical), `detalhe` (sens. sindical), `ip` (identificacao), `user_agent` (identificacao), `usuario_id` (identificacao) |
| [oposicao_opositor](../dados/dicionario/filiacao.md#oposicao_opositor) | identificacao, sens. sindical, trabalhista | `cpf` (identificacao), `nome_completo` (identificacao), `nome_social` (identificacao), `sexo` (identificacao), `email` (identificacao), `telefone` (identificacao), `empresa` (trabalhista), `lotacao` (trabalhista), `matricula` (trabalhista), `nascimento` (identificacao), `carta` (sens. sindical), `avaliacao` (sens. sindical), `desistente` (sens. sindical), `situacao` (sens. sindical), `documento_assinado_url` (sens. sindical), `reprovacao_motivo` (sens. sindical), `ip` (identificacao), `user_agent` (identificacao), `assinatura_validacao` (identificacao), `cpf_digitos` (identificacao), `declaracao_aceita` (sens. sindical), `documento_enviado_em` (sens. sindical), `aviso_avaliacao_pendente_em` (nenhum), `ciencia_texto` (identificacao), `ciencia_hash` (nenhum), `ciencia_em` (identificacao), `carta_modelo` (nenhum), `regras_ato` (nenhum) |
| [oposicao_regras](../dados/dicionario/filiacao.md#oposicao_regras) | identificacao | `definido_por` (identificacao), `definido_por_nome` (identificacao), `aviso_privacidade` (nenhum), `carta_modelo` (nenhum), `carta_modelo_por_nome` (identificacao), `carta_modelo_em` (nenhum), `filiado_sem_email` (nenhum) |
| [oposicao_resposta](../dados/dicionario/filiacao.md#oposicao_resposta) | sens. sindical | `resposta` (sens. sindical) |

</details>

<sub>Titulares registrados no banco para estas tabelas: opositores; trabalhadores opositores (filiados ou não); usuários do sistema.</sub>

<a id="p05"></a>
## P05. Assembleias e votações

**Finalidade.** Organizar assembleias, verificar aptidão dos eleitores, colher votos (online, link pessoal, urna, mesário, em separado), apurar e emitir comprovantes e atas. A lista de aptos enviada pela empresa pode ser lida por IA (planilha, PDF ou imagem; o arquivo é apagado depois da leitura).

**Titulares.** Eleitores (filiados e trabalhadores da base), mesários, apuradores.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; trabalhista; credencial (segredo de acesso, nunca exportar).

**Base legal (proposta).**

- Art. 11, II, a: obrigação legal e estatutária (CLT art. 612 e estatuto da entidade).
- Art. 11, II, d: exercício regular de direitos (prova da regularidade da votação).

**Compartilhamento com terceiros.** Resultado agregado é público (ata). Nenhum dado individual compartilhado.

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Telegram, Cloudflare Turnstile, OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Telegram: Exterior; Cloudflare Turnstile: EUA (rede global); OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Voto anônimo e atas: permanente (memória institucional). Participação (quem votou): 5 anos após a assembleia. Dados de contato dos aptos: apagados automaticamente 90 dias (ajustável por rodada) após a apuração de todas as assembleias da rodada (cron /api/votacao/tick, migração 20261018181729); contatos do voto em separado: no encerramento da apuração. Códigos RT08–RT11 em retencao.md (proposta a validar).

**Medidas de segurança.** **Sigilo do voto garantido no banco**: `voto_online` não guarda eleitor (CHECK `voto_online_sem_eleitor`), hora truncada; participação separada (`voto_assembleias_aptos`, `voto_participacao_legado`); reserva da participação antes do voto (uma por eleitor); comprovante sem o voto.

<details><summary>Tabelas (15) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [votacao_email_verificado](../dados/dicionario/votacao.md#votacao_email_verificado) | identificacao, credencial | `cpf` (identificacao), `email` (identificacao), `pend_email` (identificacao), `pend_codigo_hash` (credencial), `pend_codigo_token` (credencial) |
| [votacao_telegram_confirmacoes](../dados/dicionario/votacao.md#votacao_telegram_confirmacoes) | identificacao, credencial | `token` (credencial), `chat_id` (identificacao), `telefone` (identificacao), `nome_telegram` (identificacao) |
| [voto_apuracao_eventos](../dados/dicionario/votacao.md#voto_apuracao_eventos) | identificacao | `usuario_id` (identificacao) |
| [voto_apuradores](../dados/dicionario/votacao.md#voto_apuradores) | identificacao | `nome_completo` (identificacao), `cpf` (identificacao), `email` (identificacao) |
| [voto_assembleias](../dados/dicionario/votacao.md#voto_assembleias) | identificacao | `ata` (identificacao), `apuracao_por` (identificacao) |
| [voto_assembleias_aptos](../dados/dicionario/votacao.md#voto_assembleias_aptos) | identificacao, sens. sindical, trabalhista, credencial | `cpf` (identificacao), `email_corporativo` (identificacao), `hora_voto` (sens. sindical), `matricula` (trabalhista), `nome_completo` (identificacao), `nome_completo_norm` (identificacao), `presenca_em` (sens. sindical), `presenca_mesario_id` (sens. sindical), `presenca_urna_id` (sens. sindical), `nome_informado` (identificacao), `nascimento_informado` (identificacao), `cpf_conflito` (identificacao), `conflito_motivo` (identificacao), `aviso_email_para` (identificacao), `comprovante_codigo` (sens. sindical), `comprovante_hash` (sens. sindical), `comprovante_canal` (sens. sindical), `telefone` (identificacao), `telegram_chat_id` (identificacao), `email_contato` (identificacao), `cadastro_canal` (sens. sindical), `acesso_canal` (sens. sindical), `aviso_contato_em` (identificacao), `aviso_contato_canais` (identificacao), `aviso_contato_erro` (identificacao), `aviso_previo_em` (identificacao), `aviso_previo_erro` (identificacao), `recebido_em` (identificacao), `email_entregue_em` (identificacao), `email_clique_humano_em` (identificacao), `email_clique_robo_em` (identificacao), `email_rejeicao` (identificacao), `divergencia_tratada_em` (nenhum), `divergencia_tratada_por` (nenhum), `divergencia_tratamento` (identificacao) |
| [voto_aviso_acoes](../dados/dicionario/votacao.md#voto_aviso_acoes) | identificacao | `usuario_id` (identificacao), `usuario_nome` (identificacao) |
| [voto_em_separado](../dados/dicionario/votacao.md#voto_em_separado) | identificacao, sens. sindical | `nome_completo` (identificacao), `cpf` (identificacao), `data_nascimento` (identificacao), `telefone` (identificacao), `email` (identificacao), `status` (sens. sindical), `votou_em` (sens. sindical), `observacao` (sens. sindical) |
| [voto_mesarios](../dados/dicionario/votacao.md#voto_mesarios) | identificacao | `nome_completo` (identificacao), `cpf` (identificacao), `email` (identificacao) |
| [voto_online](../dados/dicionario/votacao.md#voto_online) | sens. sindical | `ip_codigo` (identificacao), `ip_localidade` (identificacao), `resposta_id` (sens. sindical), `em_separado_id` (sens. sindical) |
| [voto_participacao_legado](../dados/dicionario/votacao.md#voto_participacao_legado) | identificacao, sens. sindical | `eleitor_id` (sens. sindical) |
| [voto_rod_assembleias](../dados/dicionario/votacao.md#voto_rod_assembleias) | identificacao | `funcionarios_raw` (identificacao) |
| [voto_urna_eventos](../dados/dicionario/votacao.md#voto_urna_eventos) | identificacao, sens. sindical | `primeiro_eleitor_nome` (sens. sindical), `descricao` (identificacao) |
| [voto_urna_terminais](../dados/dicionario/votacao.md#voto_urna_terminais) | sens. sindical, credencial | `sessao_token` (credencial), `apto_liberado_id` (sens. sindical), `em_separado_liberado_id` (sens. sindical) |
| [voto_votacao_respostas](../dados/dicionario/votacao.md#voto_votacao_respostas) | identificacao, sens. sindical | `eleitor_id` (sens. sindical), `resposta` (sens. sindical), `ip_codigo` (identificacao), `ip_localidade` (identificacao), `votou` (sens. sindical), `resposta_opcao` (sens. sindical) |

</details>

<sub>Titulares registrados no banco para estas tabelas: apuradores (filiados ou diretores); eleitores; eleitores (ids legados); mesários; mesários (filiados ou diretores); usuários do sistema.</sub>

<a id="p06"></a>
## P06. Representação, reuniões e agenda

**Finalidade.** Registrar reuniões com empregadores, atos e mobilizações, participantes, atas e a agenda dos representantes.

**Titulares.** Dirigentes, representantes, trabalhadores participantes, interlocutores dos empregadores.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; trabalhista.

**Base legal (proposta).**

- Art. 11, II, a e d: representação sindical e exercício regular de direitos.

**Compartilhamento com terceiros.** Atas podem ser compartilhadas com o empregador da reunião.

**Suboperadores.** Supabase, Vercel, Sentry, OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Atas: permanente. Listas de participantes: 5 anos. Códigos RT12 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant.

<details><summary>Tabelas (9) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [agenda](../dados/dicionario/representacao.md#agenda) | identificacao, sens. sindical | `atividade` (identificacao), `informacoes_gerais` (identificacao), `filiacao_id` (sens. sindical) |
| [agenda_representantes](../dados/dicionario/representacao.md#agenda_representantes) | identificacao | _pela existência do registro_ |
| [ato_eventos](../dados/dicionario/representacao.md#ato_eventos) | identificacao | `fotos` (identificacao) |
| [ato_eventos_participantes](../dados/dicionario/representacao.md#ato_eventos_participantes) | sens. sindical | `usuario_id` (sens. sindical) |
| [representacao_reuniao_participantes](../dados/dicionario/representacao.md#representacao_reuniao_participantes) | identificacao, sens. sindical, trabalhista | `lado` (sens. sindical), `nome` (identificacao), `cargo` (trabalhista) |
| [representacao_reunioes](../dados/dicionario/representacao.md#representacao_reunioes) | identificacao | `resumo` (identificacao), `encaminhamentos` (identificacao), `ata_caminho` (identificacao) |
| [reuniao_ata](../dados/dicionario/representacao.md#reuniao_ata) | identificacao, sens. sindical | `resumo` (identificacao), `presentes` (sens. sindical), `observacoes` (identificacao), `documento_url` (identificacao), `sigilo_documento` (nenhum) |
| [reuniao_deliberacao](../dados/dicionario/representacao.md#reuniao_deliberacao) | identificacao, sens. sindical | `ata_id` (nenhum), `ordem` (nenhum), `assunto` (identificacao), `texto` (identificacao), `votacao` (identificacao), `responsavel` (identificacao), `prazo` (nenhum), `situacao` (nenhum), `sigilo` (nenhum), `criado_por` (identificacao), `atualizado_por` (identificacao), `responsavel_id` (identificacao) |
| [reuniao_deliberacao_eventos](../dados/dicionario/representacao.md#reuniao_deliberacao_eventos) | identificacao, sens. sindical | `deliberacao_id` (nenhum), `ata_id` (nenhum), `evento` (nenhum), `origem` (nenhum), `mudancas` (identificacao), `assunto` (identificacao), `sigilo` (nenhum), `autor_id` (identificacao), `autor_nome` (identificacao) |

</details>

<sub>Titulares registrados no banco para estas tabelas: diretores; filiados; participantes; público externo (pessoas em fotos de atos); representantes citados; representantes de empresa; trabalhadores; usuários do sistema.</sub>

<a id="p07"></a>
## P07. Diretoria, mandatos e ofícios

**Finalidade.** Manter a composição da diretoria e instâncias, fichas dos diretores, liberações para o mandato e ofícios (inclusive de filiação e desfiliação enviados aos empregadores).

**Titulares.** Diretores e dirigentes; filiados citados em ofícios.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; **sensível: saúde**; financeiro; trabalhista.

**Base legal (proposta).**

- Art. 7º, II e art. 11, II, a: obrigações estatutárias e legais (registro sindical, liberação de dirigente).
- Art. 7º, V: relação com o dirigente.

**Compartilhamento com terceiros.** Empregadores (ofícios de liberação, filiação e desfiliação).

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Telegram, OpenAI, gov.br / ITI (ICP-Brasil).

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Telegram: Exterior; OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Composição e atos da diretoria: permanente. Ficha do diretor (dados bancários, saúde): fim do mandato + 5 anos. Códigos RT13, RT14 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; assinatura eletrônica de ofícios com trilha de eventos.

**Observações.** A `diretoria_ficha` guarda tipo sanguíneo e restrições físicas (dado de saúde).

<details><summary>Tabelas (8) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [dir_liberacao_historico](../dados/dicionario/diretoria.md#dir_liberacao_historico) | sens. sindical, trabalhista | `periodo_inicio` (trabalhista), `periodo_termino` (trabalhista), `filiado_id` (sens. sindical) |
| [diretoria_ficha](../dados/dicionario/diretoria.md#diretoria_ficha) | identificacao, sens. saude, financeiro, trabalhista | `data_nascimento` (identificacao), `email_particular` (identificacao), `telefone_particular` (identificacao), `tamanho_camisa` (identificacao), `tipo_sanguineo` (sens. saude), `cep` (identificacao), `logradouro` (identificacao), `numero` (identificacao), `complemento` (identificacao), `bairro` (identificacao), `cidade` (identificacao), `estado` (identificacao), `tipo_vinculo` (trabalhista), `empregador_id` (trabalhista), `matricula_empregador` (identificacao), `base_operacional` (trabalhista), `banco` (financeiro), `agencia` (financeiro), `conta_corrente` (financeiro), `pix` (financeiro), `tipo_chave_pix` (financeiro), `tem_restricao` (sens. saude), `restricao_descricao` (sens. saude), `contato_emergencia` (identificacao), `telefone_emergencia` (identificacao) |
| [diretoria_instancia_assentos](../dados/dicionario/diretoria.md#diretoria_instancia_assentos) | identificacao, sens. sindical | `cargo` (sens. sindical), `documento_url` (identificacao) |
| [diretoria_integrantes](../dados/dicionario/diretoria.md#diretoria_integrantes) | identificacao, sens. sindical | `nome` (identificacao), `cargo` (sens. sindical), `filiacao_id` (sens. sindical), `cpf` (identificacao), `email` (identificacao), `situacao` (sens. sindical), `situacao_motivo` (sens. sindical) |
| [diretoria_liberacoes](../dados/dicionario/diretoria.md#diretoria_liberacoes) | identificacao, sens. sindical, trabalhista | `empresa_id` (trabalhista), `tipo` (trabalhista), `inicio` (trabalhista), `fim` (trabalhista), `documento_url` (sens. sindical), `observacao` (trabalhista), `filiacao_id` (sens. sindical), `nome` (identificacao), `cpf` (identificacao) |
| [diretoria_mandatos](../dados/dicionario/diretoria.md#diretoria_mandatos) | identificacao | `arquivo_ata_posse` (identificacao) |
| [oficios](../dados/dicionario/diretoria.md#oficios) | identificacao, sens. sindical | `destinatario_texto` (identificacao), `corpo` (sens. sindical), `assinante_nome` (identificacao), `assinante_cargo` (sens. sindical), `aos_cuidados` (identificacao), `arquivo_assinado` (sens. sindical), `arquivos_resposta` (identificacao), `coassinantes` (identificacao) |
| [oficios_filiados](../dados/dicionario/diretoria.md#oficios_filiados) | identificacao, sens. sindical | `filiacao_id` (sens. sindical), `vinculo_id` (sens. sindical), `nome` (identificacao), `matricula` (identificacao) |

</details>

<sub>Titulares registrados no banco para estas tabelas: diretores; diretores (signatários); filiados; filiados citados.</sub>

<a id="p08"></a>
## P08. Saúde do trabalhador (CAT, atendimentos, CIPA)

**Finalidade.** Registrar e acompanhar acidentes de trabalho (CAT, inclusive a emitida pela entidade), atendimentos de saúde do trabalhador, exposição a agentes nocivos e representação na CIPA.

**Titulares.** Filiados e trabalhadores acidentados ou atendidos; profissionais de saúde; representantes da CIPA.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; **sensível: saúde**; trabalhista.

**Base legal (proposta).**

- Art. 11, II, a: obrigação legal (Lei 8.213/91, art. 22 §2º: a entidade sindical pode emitir a CAT; NR-07).
- Art. 11, II, f: tutela da saúde, nos atendimentos feitos por profissional de saúde.
- Art. 16, I: conservação do acervo após o fim do tratamento.

**Compartilhamento com terceiros.** INSS e empregador (CAT, quando a entidade a emite).

**Suboperadores.** Supabase, Vercel, Sentry, OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** 20 anos após o fim da exposição ou do vínculo (NR-07), controlado por `retencao_ate` e pela view `lgpd_retencoes_vencidas`. Parte já implementada. Códigos RT15, RT16 em retencao.md (proposta a validar).

**Medidas de segurança.** Relatório clínico cifrado (`saude_atendimentos_relatorio`); acesso registrado (`saude_atendimentos_acessos`); acervo retido separado do cadastro com identificadores cifrados; leitura de CAT por IA sem armazenamento (store: false).

**Observações.** Pendências: `saude_atendimentos.observacao_aberta` fica em claro; `saude_cat` (13,7 mil) guarda CPF, CID e diagnóstico sem cifragem; `saude_cat_import` (vazia) deve ser removida.

<details><summary>Tabelas (11) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [saude_acompanhamento](../dados/dicionario/saude.md#saude_acompanhamento) | sens. saude | `tipo_id` (sens. saude) |
| [saude_agenda_atendimentos](../dados/dicionario/saude.md#saude_agenda_atendimentos) | sens. saude | `assistido_id` (sens. saude) |
| [saude_assistidos](../dados/dicionario/saude.md#saude_assistidos) | identificacao, sens. saude, trabalhista | `nome` (identificacao), `observacoes` (sens. saude), `empresa_id` (trabalhista), `nome_retido_cifrado` (identificacao), `cpf_retido_cifrado` (identificacao), `retencao_regime` (sens. saude), `retencao_observacao` (sens. saude), `exposicao_cancerigeno_quimico` (sens. saude), `exposicao_radiacao_ionizante` (sens. saude) |
| [saude_atendimentos](../dados/dicionario/saude.md#saude_atendimentos) | sens. saude | `data_atendimento` (sens. saude), `observacao_aberta` (sens. saude), `tipo_id` (sens. saude) |
| [saude_atendimentos_acessos](../dados/dicionario/saude.md#saude_atendimentos_acessos) | sens. saude | _pela existência do registro_ |
| [saude_atendimentos_relatorio](../dados/dicionario/saude.md#saude_atendimentos_relatorio) | sens. saude | `relatorio_cifrado` (sens. saude) |
| [saude_cat](../dados/dicionario/saude.md#saude_cat) | identificacao, sens. saude, trabalhista | `empregador_inscricao` (trabalhista), `trabalhador_nome` (identificacao), `trabalhador_cpf` (identificacao), `trabalhador_nascimento` (identificacao), `trabalhador_sexo` (identificacao), `trabalhador_estado_civil` (identificacao), `trabalhador_cbo_codigo` (trabalhista), `trabalhador_cbo` (trabalhista), `filiacao_previdencia` (trabalhista), `areas` (trabalhista), `data_acidente` (sens. saude), `horas_trabalhadas_antes` (trabalhista), `tipo_acidente` (sens. saude), `houve_afastamento` (sens. saude), `ultimo_dia_trabalhado` (trabalhista), `parte_atingida_codigo` (sens. saude), `parte_atingida` (sens. saude), `agente_causador_codigo` (sens. saude), `agente_causador` (sens. saude), `lateralidade` (sens. saude), `situacao_geradora` (sens. saude), `houve_registro_policial` (sens. saude), `houve_morte` (sens. saude), `data_obito` (sens. saude), `observacoes_acidente` (sens. saude), `data_atendimento` (sens. saude), `hora_atendimento` (sens. saude), `houve_internacao` (sens. saude), `duracao_tratamento_dias` (sens. saude), `afastamento_durante_tratamento` (sens. saude), `natureza_lesao_codigo` (sens. saude), `natureza_lesao` (sens. saude), `diagnostico_provavel` (sens. saude), `cid10` (sens. saude), `cid10_descricao` (sens. saude), `local_e_data` (sens. saude), `medico_nome_crm_uf` (identificacao), `observacoes_atestado` (sens. saude), `arquivo_url` (sens. saude), `leitura_avisos` (sens. saude), `conferida_por` (identificacao), `conferencia_pendencia` (sens. saude), `pendencia_por` (identificacao) |
| [saude_cat_import](../dados/dicionario/saude.md#saude_cat_import) | identificacao, sens. saude, trabalhista | `11 - ACIDENTADO Nome` (identificacao), `12 - ACIDENTADO CPF` (identificacao), `13 - ACIDENTADO Data de Nascimento` (identificacao), `14 - ACIDENTADO Sexo` (identificacao), `15 - ACIDENTADO Estado Civil` (identificacao), `16 - ACIDENTADO CBO` (trabalhista), `17 - ACIDENTADO Filiação à PS` (trabalhista), `18 - ACIDENTADO Áreas` (trabalhista), `19 - ACIDENTE Data do acidente` (sens. saude), `21 - ACIDENTE Após quantas horas de trabalho?` (trabalhista), `22 - ACIDENTE Tipo` (sens. saude), `23 - ACIDENTE Houve afastamento?` (sens. saude), `24 - ACIDENTE Último dia trabalhado` (trabalhista), `31 - ACIDENTE Parte do corpo atingida` (sens. saude), `32 - ACIDENTE Agente causador` (sens. saude), `33 - ACIDENTE Lateralidade` (sens. saude), `34 - ACIDENTE Situação geradora` (sens. saude), `35 - ACIDENTE Houve registro policial?` (sens. saude), `36 - ACIDENTE Houve morte?` (sens. saude), `37 - ACIDENTE Data do óbito` (sens. saude), `38 - ACIDENTE Observações` (sens. saude), `40 - ATENDIMENTO Data` (sens. saude), `41 - ATENDIMENTO Hora` (sens. saude), `42 - ATENDIMENTO Houve internação?` (sens. saude), `43 - ATENDIMENTO Provável Duração do tratamento (dias)` (sens. saude), `44 - ATENDIMENTO Afastar-se durante tratamento` (sens. saude), `45 - LESÃO Descrição e natureza da lesão` (sens. saude), `46 - DIAGNÓSTICO Diagnóstico provável` (sens. saude), `47 - DIAGNÓSTICO CID` (sens. saude), `48 - DIAGNÓSTICO Local e Data` (sens. saude), `49 - DIAGNÓSTICO Nome do médico, CRM e UF` (identificacao), `50 - DIAGNÓSTICO Observações` (sens. saude) |
| [saude_cipa_agenda](../dados/dicionario/saude.md#saude_cipa_agenda) | identificacao | `representantes_sind_raw` (identificacao) |
| [saude_cipa_representantes](../dados/dicionario/saude.md#saude_cipa_representantes) | identificacao, sens. sindical | `filiado_id` (sens. sindical), `nome` (identificacao) |
| [saude_profissionais](../dados/dicionario/saude.md#saude_profissionais) | identificacao, trabalhista | `profissao` (trabalhista), `conselho_classe` (trabalhista), `registro_conselho` (identificacao) |

</details>

<sub>Titulares registrados no banco para estas tabelas: assistidos; diretores; filiados; funcionários; trabalhadores acidentados; trabalhadores atendidos; usuários do sistema.</sub>

<a id="p09"></a>
## P09. Jurídico

**Finalidade.** Acompanhar processos judiciais e homologações de rescisão em favor dos representados e reembolsar custas. Inclui as publicações do Diário de Justiça Eletrônico Nacional, buscadas pelo número do processo, os andamentos, audiências e prazos anotados pela equipe e os documentos do processo. Inclui o encaminhamento de pessoas a escritórios de advocacia (`juridico_encaminhamentos`): quem, para qual escritório, o assunto, o relato, a autorização da pessoa e o resultado. Nas homologações, registra as verbas, as irregularidades, as ressalvas e as datas do pagamento e, conforme a opção da entidade, propõe ou faz o encerramento do vínculo do filiado com a empresa.

**Titulares.** Filiados, dependentes (inclusive menores) e trabalhadores da base (inclusive não filiados nas homologações e nos encaminhamentos); partes e advogados citados nas publicações.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; financeiro; trabalhista.

**Base legal (proposta).**

- Art. 7º, VI e art. 11, II, d: exercício regular de direitos em processo judicial ou administrativo.
- Art. 7º, I, art. 11, I e art. 14: consentimento específico para passar os dados ao escritório no encaminhamento; o do menor é dado pelo responsável legal, em papel.

**Compartilhamento com terceiros.** Escritório escolhido no encaminhamento, só depois da autorização e só com os dados listados nela; escritórios e advogados contratados; Poder Judiciário (a busca das publicações envia só o número do processo).

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Telegram, OpenAI, CNJ (Diário de Justiça Eletrônico Nacional).

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Telegram: Exterior; OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Fim do processo + 5 anos. Códigos RT17 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; arquivos em bucket privado, com link que expira. A explicação por IA só sai a pedido, com os nomes das partes e dos advogados trocados por códigos e sem CPF, CNPJ, OAB, e-mail e telefone; nome citado só no corpo do texto não é reconhecido. Avisos levam só o número do processo. No encaminhamento, o banco recusa o envio sem autorização; o link expira em 7 dias, pede o CPF e bloqueia depois de 5 erros; mudar o que a pessoa leu derruba a autorização; os avisos à equipe não levam nome nem assunto.

<details><summary>Tabelas (11) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [juridico_encaminhamento_eventos](../dados/dicionario/juridico.md#juridico_encaminhamento_eventos) | trabalhista | `texto` (identificacao), `registrado_por` (identificacao) |
| [juridico_encaminhamentos](../dados/dicionario/juridico.md#juridico_encaminhamentos) | identificacao, sens. sindical, trabalhista | `pessoa_tipo` (sens. sindical), `filiado_id` (sens. sindical), `pessoa_nome` (identificacao), `pessoa_cpf` (identificacao), `pessoa_email` (identificacao), `pessoa_telefone` (identificacao), `parentesco` (identificacao), `escritorio_id` (nenhum), `empregador_id` (trabalhista), `area` (nenhum), `assunto` (trabalhista), `relato` (trabalhista), `desfecho` (trabalhista), `desfecho_obs` (trabalhista), `responsavel_id` (identificacao), `registrado_por` (identificacao), `autorizacao_token` (credencial), `autorizacao_texto` (identificacao), `autorizacao_registrada_por` (identificacao) |
| [juridico_homologacao_irregularidades](../dados/dicionario/juridico.md#juridico_homologacao_irregularidades) | financeiro, trabalhista | `tipo` (trabalhista), `detalhe` (trabalhista), `valor_estimado` (financeiro), `valor_recuperado` (financeiro), `resolucao` (trabalhista), `registrada_por` (identificacao), `resolvida_por` (identificacao) |
| [juridico_homologacao_verbas](../dados/dicionario/juridico.md#juridico_homologacao_verbas) | financeiro, trabalhista | `verba` (trabalhista), `descricao` (trabalhista), `valor_termo` (financeiro), `valor_devido` (financeiro) |
| [juridico_homologacoes](../dados/dicionario/juridico.md#juridico_homologacoes) | identificacao, sens. sindical, trabalhista | `data_demissao` (trabalhista), `motivo` (trabalhista), `parecer_url` (trabalhista), `trabalhador_nao_filiado` (identificacao), `filiado_id` (sens. sindical), `trabalhador_nome` (identificacao), `trabalhador_cpf` (identificacao), `observacoes` (trabalhista), `resultado` (trabalhista), `ressalvas` (trabalhista), `data_pagamento` (trabalhista), `data_entrega_documentos` (trabalhista), `desfiliacao_situacao` (sens. sindical), `desfiliacao_modo` (nenhum), `desfiliacao_vinculo_id` (sens. sindical), `desfiliacao_data` (sens. sindical), `desfiliacao_obs` (sens. sindical), `desfiliacao_antes` (sens. sindical), `desfiliacao_decidida_em` (nenhum), `desfiliacao_decidida_por` (identificacao), `desfiliacao_desfeita_em` (nenhum) |
| [juridico_processo_documentos](../dados/dicionario/juridico.md#juridico_processo_documentos) | identificacao, trabalhista | `nome` (identificacao), `enviado_por` (identificacao) |
| [juridico_processo_eventos](../dados/dicionario/juridico.md#juridico_processo_eventos) | trabalhista | `titulo` (identificacao), `descricao` (identificacao), `local` (nenhum), `concluido_por` (identificacao), `registrado_por` (identificacao) |
| [juridico_processo_publicacoes](../dados/dicionario/juridico.md#juridico_processo_publicacoes) | identificacao, trabalhista | `texto` (identificacao), `partes` (identificacao), `advogados` (identificacao), `explicacao` (trabalhista) |
| [juridico_processos](../dados/dicionario/juridico.md#juridico_processos) | identificacao, sens. sindical | `numero_processo` (identificacao), `parte_assessorada` (identificacao), `partes_assessoradas` (identificacao), `outras_partes` (identificacao), `filiados_raw` (sens. sindical), `observacoes` (identificacao), `empregador_id` (nenhum), `objeto` (trabalhista), `valor_causa` (financeiro), `valor_obtido` (financeiro), `orgao_julgador` (nenhum), `classe` (nenhum), `acompanhar_publicacoes` (nenhum), `publicacoes_tentativa_em` (nenhum), `publicacoes_consultadas_em` (nenhum), `publicacoes_erro` (nenhum) |
| [juridico_processos_filiados](../dados/dicionario/juridico.md#juridico_processos_filiados) | sens. sindical | _pela existência do registro_ |
| [juridico_reembolsos](../dados/dicionario/juridico.md#juridico_reembolsos) | financeiro | `valor` (financeiro), `descricao_despesa` (financeiro), `comprovante_despesa` (financeiro) |

</details>

<sub>Titulares registrados no banco para estas tabelas: advogados dos processos; dependentes; filiados; partes; partes dos processos; pessoas encaminhadas a escritórios; trabalhadores com rescisão homologada; trabalhadores não filiados; usuários do sistema.</sub>

<a id="p10"></a>
## P10. Pessoal: RH dos funcionários da entidade

**Finalidade.** Gestão dos funcionários da própria entidade: cadastro, ponto, férias, folha e contracheques, diárias, benefícios, SST (ASO, atestados, treinamentos), envio do movimento à contabilidade e os marcos de acerto do banco de horas (`pessoal_ponto_acertos` e itens: quem teve o saldo zerado, quanto e por quê), o tempo de uso do painel fora do expediente (`pessoal_uso_painel`: só quem, início e fim de cada bloco de uso, sem página nem conteúdo; só de quem tem jornada vinculada) o motivo que o funcionário informa para esse uso (`pessoal_uso_justificativas`) e o visto da gestão do Pessoal (`pessoal_uso_vistos`: quem viu, quando, a observação e o retrato do mês); as batidas do relógio de ponto importadas do AFD (`pessoal_ponto_afd_arquivos`, `pessoal_ponto_batidas`: dia, hora e PIS ou CPF, como vieram, com o arquivo original; `pessoal_ponto_identificadores`: o PIS ligado ao funcionário); a autorização prévia de hora extra (`pessoal_ponto_autorizacoes_he`: quem, período, limite diário, motivo e quem autorizou); a justificativa do funcionário nos dias do ponto com ocorrência (`pessoal_ponto_justificativas`: o motivo, o que ele explicou, o comprovante — o de saúde só a gestão do Pessoal abre —, os horários que ele propôs e a decisão do coordenador ou do Pessoal, que pode corrigir as marcações ou abonar o dia); o pedido de compensação do banco de horas (`pessoal_ponto_compensacoes`: o dia, inteiro ou o intervalo, a observação, se foi informado depois do início, o último saldo conhecido e a decisão do coordenador ou do Pessoal); as horas extras pagas lidas do contracheque (linhas das rubricas de hora extra, com horas e valor em R$, guardadas no contracheque e no registro de ponto; o PDF é lido no servidor e a IA só recebe, quando o gestor pede, a linha de hora extra sem nome nem CPF — ou o contracheque inteiro, se a entidade ligar a leitura por imagem, desligada por padrão); e o plano de saúde (`pessoal_saude_*`): contrato, tabelas por faixa etária, regras de custeio, quem está no plano (titular, dependentes, agregados e ex-funcionários que o mantiveram, arts. 30 e 31 da Lei 9.656) e, se houver, a coparticipação do mês — só o valor, nunca o procedimento; e a fatura da operadora lida por IA (`pessoal_saude_faturas`: nome, carteirinha e valores de cada beneficiário, sem o arquivo e sem CPF) para conferir com o cálculo.

**Titulares.** Funcionários da entidade, dependentes (inclusive menores), prestadores autônomos.

**Categorias de dados.** identificação; **sensível: saúde**; financeiro; trabalhista.

**Base legal (proposta).**

- Art. 7º, II e V: obrigações trabalhistas, previdenciárias e fiscais; contrato de trabalho.
- Art. 11, II, a: obrigação legal para dados de saúde (NR-07: ASO; atestados).

**Compartilhamento com terceiros.** Escritório de contabilidade (movimento da folha), eSocial/órgãos públicos, plano de saúde.

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Telegram, OpenAI, Bubble (sistema legado).

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Telegram: Exterior; OpenAI: EUA; Bubble (sistema legado): EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Documentos trabalhistas: prazo legal de cada um (FGTS e ponto: 5 anos; ASO e exposição: 20 anos, NR-07; informes de rendimentos: 5 anos). Plano de saúde (adesões, regras e coparticipação): 5 anos após a exclusão do beneficiário, como o RT18. Uso do sistema fora do expediente e motivos informados: 5 anos (RT37, no motor de retenção). Códigos RT18–RT21 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; acesso por permissão do módulo Pessoal; contracheque liberado individualmente ao funcionário.

**Observações.** Comprovantes mandados ao bot do Telegram (recibo de reembolso, atestado) passam pelo Telegram e pela IA por iniciativa do próprio funcionário; o chat mostra só o período do atestado. A resenha do ponto envia à IA os indicadores de até 30 funcionários com os nomes trocados por códigos ("F01"), sem a contagem de atestados por pessoa (desde 04/12/2026). Pendências: `pessoal_folha_competencias.snapshot` guarda cópia de dados pessoais; documentos ainda no CDN do Bubble.

<details><summary>Tabelas (65) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [aso](../dados/dicionario/pessoal.md#aso) | sens. saude, trabalhista | `data` (sens. saude), `tipo` (sens. saude), `arquivo` (sens. saude), `vencimento` (sens. saude), `realizado` (sens. saude) |
| [empresa_departamentos_integrantes](../dados/dicionario/plataforma.md#empresa_departamentos_integrantes) | trabalhista | `usuario_id` (trabalhista), `principal` (nenhum) |
| [pes_atestados_medicos](../dados/dicionario/pessoal.md#pes_atestados_medicos) | identificacao, sens. saude, trabalhista | `cid10` (sens. saude), `atestado` (sens. saude), `consideracao` (sens. saude), `inicio` (sens. saude), `termino` (sens. saude), `quantidade_dias` (sens. saude), `nome_acompanhado` (sens. saude), `filho_menor_6_anos` (sens. saude), `atestado_acompanhamento` (sens. saude), `pericias_retorno` (sens. saude), `aso_retorno_raw` (sens. saude) |
| [pessoal_anuenio](../dados/dicionario/pessoal.md#pessoal_anuenio) | financeiro, trabalhista | `nivel_atual_data` (trabalhista), `proximo_nivel_data` (trabalhista), `nivel_atual_id` (financeiro) |
| [pessoal_atividades](../dados/dicionario/pessoal.md#pessoal_atividades) | trabalhista | `funcionarios_raw` (trabalhista), `executores_raw` (trabalhista) |
| [pessoal_atividades_executores](../dados/dicionario/pessoal.md#pessoal_atividades_executores) | trabalhista | `horas_execucao_semanal` (trabalhista), `tempo_min_mes` (trabalhista) |
| [pessoal_atividades_perigos](../dados/dicionario/pessoal.md#pessoal_atividades_perigos) | trabalhista | `funcionarios_raw` (trabalhista) |
| [pessoal_ausencias](../dados/dicionario/pessoal.md#pessoal_ausencias) | sens. saude, trabalhista | `inicio` (trabalhista), `termino` (trabalhista), `motivo` (sens. saude), `periodo_raw` (trabalhista), `atestado_id` (sens. saude), `observacao` (sens. saude) |
| [pessoal_contatos_emergencia](../dados/dicionario/pessoal.md#pessoal_contatos_emergencia) | identificacao | `funcionario_id` (identificacao), `nome` (identificacao), `telefone` (identificacao), `vinculo` (identificacao), `atualizado_por` (identificacao) |
| [pessoal_contracheque_importacao_itens](../dados/dicionario/pessoal.md#pessoal_contracheque_importacao_itens) | identificacao, financeiro | `nome_lido` (identificacao), `cpf_lido` (identificacao), `funcionario_id` (identificacao), `arquivo` (financeiro), `leitura` (financeiro), `aplicado_por` (identificacao) |
| [pessoal_contracheque_importacoes](../dados/dicionario/pessoal.md#pessoal_contracheque_importacoes) | identificacao, financeiro | `arquivo` (financeiro), `criado_por` (identificacao) |
| [pessoal_contracheques](../dados/dicionario/pessoal.md#pessoal_contracheques) | financeiro, trabalhista | `arquivo` (financeiro), `valor_liquido` (financeiro), `he_lidas` (financeiro) |
| [pessoal_dependentes](../dados/dicionario/pessoal.md#pessoal_dependentes) | identificacao | `cpf` (identificacao), `nascimento` (identificacao), `nome_completo` (identificacao), `grau_parentesco` (identificacao) |
| [pessoal_diarias_descontos](../dados/dicionario/pessoal.md#pessoal_diarias_descontos) | financeiro | `infracao_id` (financeiro), `valor` (financeiro) |
| [pessoal_diarias_despesas](../dados/dicionario/pessoal.md#pessoal_diarias_despesas) | financeiro | `custo` (financeiro), `comprovante` (financeiro) |
| [pessoal_diarias_lancamentos](../dados/dicionario/pessoal.md#pessoal_diarias_lancamentos) | financeiro, trabalhista | `atividade` (trabalhista), `local` (trabalhista), `valor_diaria` (financeiro), `valor_despesas` (financeiro), `valor_total` (financeiro) |
| [pessoal_diarias_remessas](../dados/dicionario/pessoal.md#pessoal_diarias_remessas) | financeiro | `valor_total` (financeiro), `avaliacao_observacao` (financeiro), `forma_pagamento` (financeiro), `devolucao_observacao` (financeiro), `historico` (financeiro) |
| [pessoal_diarias_solicitacao_despesas](../dados/dicionario/pessoal.md#pessoal_diarias_solicitacao_despesas) | financeiro | `descricao` (financeiro), `valor` (financeiro), `comprovante` (financeiro) |
| [pessoal_diarias_solicitacoes](../dados/dicionario/pessoal.md#pessoal_diarias_solicitacoes) | financeiro, trabalhista | `motivo` (trabalhista), `valor_unitario` (financeiro), `valor_total` (financeiro), `avaliacao_observacao` (financeiro), `valor_despesas` (financeiro), `valor_descontos` (financeiro), `projeto_id` (nenhum) |
| [pessoal_faltas_justificadas](../dados/dicionario/pessoal.md#pessoal_faltas_justificadas) | sens. saude, trabalhista | `data_falta` (trabalhista), `justificativa_tipo` (trabalhista), `comprovacao` (sens. saude), `motivo_recusa` (trabalhista), `observacao` (trabalhista), `cancelado_por` (identificacao) |
| [pessoal_ferias](../dados/dicionario/pessoal.md#pessoal_ferias) | trabalhista | `concessivo_inicio` (trabalhista), `concessivo_termino` (trabalhista), `aquisitivo_inicio` (trabalhista), `aquisitivo_termino` (trabalhista), `dias_disponiveis` (trabalhista), `abono_pecuniario` (trabalhista) |
| [pessoal_ferias_gozo](../dados/dicionario/pessoal.md#pessoal_ferias_gozo) | trabalhista | `dias` (trabalhista), `inicio` (trabalhista), `termino` (trabalhista), `aviso_ferias_url` (trabalhista), `autorizador_observacoes` (trabalhista), `abono_solicitado` (trabalhista), `cancelado_por` (identificacao), `dias_em_dobro` (trabalhista) |
| [pessoal_folha_competencias](../dados/dicionario/pessoal.md#pessoal_folha_competencias) | identificacao, financeiro, trabalhista | `observacao` (trabalhista), `snapshot` (financeiro) |
| [pessoal_folha_config](../dados/dicionario/pessoal.md#pessoal_folha_config) | identificacao | `marco_definido_por` (identificacao) |
| [pessoal_funcionario_funcao](../dados/dicionario/pessoal.md#pessoal_funcionario_funcao) | trabalhista | _pela existência do registro_ |
| [pessoal_funcionario_jornada](../dados/dicionario/pessoal.md#pessoal_funcionario_jornada) | trabalhista | `dia_semana` (trabalhista), `hora_inicio` (trabalhista), `hora_fim` (trabalhista) |
| [pessoal_funcionario_sede](../dados/dicionario/pessoal.md#pessoal_funcionario_sede) | trabalhista | `funcionario_id` (identificacao), `sede_id` (trabalhista), `atualizado_por` (identificacao) |
| [pessoal_ghe_membros](../dados/dicionario/pessoal.md#pessoal_ghe_membros) | trabalhista | _pela existência do registro_ |
| [pessoal_informes_rendimentos](../dados/dicionario/pessoal.md#pessoal_informes_rendimentos) | financeiro | `arquivo_url` (financeiro) |
| [pessoal_jornada_funcionarios](../dados/dicionario/pessoal.md#pessoal_jornada_funcionarios) | trabalhista | `funcionario_id` (identificacao), `jornada_id` (trabalhista) |
| [pessoal_nivel_salarial](../dados/dicionario/pessoal.md#pessoal_nivel_salarial) | financeiro, trabalhista | `proximo_nivel_texto` (trabalhista), `tipo_avanco` (trabalhista), `proximo_nivel_data` (trabalhista), `nivel_atual_data` (trabalhista), `nivel_atual_id` (financeiro) |
| [pessoal_ponto_acerto_itens](../dados/dicionario/pessoal.md#pessoal_ponto_acerto_itens) | trabalhista | `funcionario_id` (identificacao), `saldo_70` (trabalhista), `saldo_100` (trabalhista) |
| [pessoal_ponto_acertos](../dados/dicionario/pessoal.md#pessoal_ponto_acertos) | trabalhista | `criado_por` (identificacao), `negativas` (trabalhista) |
| [pessoal_ponto_afd_arquivos](../dados/dicionario/pessoal.md#pessoal_ponto_afd_arquivos) | trabalhista | `sem_identificador` (trabalhista), `arquivo` (trabalhista), `importado_por` (identificacao), `conteudo` (trabalhista) |
| [pessoal_ponto_autorizacoes_he](../dados/dicionario/pessoal.md#pessoal_ponto_autorizacoes_he) | trabalhista | `funcionario_id` (identificacao), `limite_diario_min` (trabalhista), `motivo` (trabalhista), `autorizado_por` (identificacao), `cancelada_por` (identificacao) |
| [pessoal_ponto_batidas](../dados/dicionario/pessoal.md#pessoal_ponto_batidas) | trabalhista | `identificador` (identificacao), `funcionario_id` (identificacao), `data` (trabalhista), `hora` (trabalhista) |
| [pessoal_ponto_ciencias](../dados/dicionario/pessoal.md#pessoal_ponto_ciencias) | trabalhista | `funcionario_id` (identificacao), `motivo` (trabalhista), `ip` (identificacao), `navegador` (identificacao), `resposta_gestao` (trabalhista), `decidido_por` (identificacao), `reaberta_em` (nenhum), `reaberta_por` (nenhum) |
| [pessoal_ponto_compensacoes](../dados/dicionario/pessoal.md#pessoal_ponto_compensacoes) | trabalhista | `funcionario_id` (identificacao), `data` (trabalhista), `hora_inicio` (trabalhista), `hora_fim` (trabalhista), `observacao` (trabalhista), `informada_depois` (trabalhista), `saldo_referencia` (trabalhista), `solicitado_por` (identificacao), `decidido_por` (identificacao), `decisao_obs` (trabalhista) |
| [pessoal_ponto_horas_historico](../dados/dicionario/pessoal.md#pessoal_ponto_horas_historico) | trabalhista | `funcionario_id` (identificacao), `motivo` (trabalhista), `antes` (trabalhista), `depois` (trabalhista), `feito_por` (identificacao) |
| [pessoal_ponto_identificadores](../dados/dicionario/pessoal.md#pessoal_ponto_identificadores) | identificacao | `identificador` (identificacao), `funcionario_id` (identificacao), `criado_por` (identificacao) |
| [pessoal_ponto_importacao_itens](../dados/dicionario/pessoal.md#pessoal_ponto_importacao_itens) | identificacao, trabalhista | `nome_lido` (identificacao), `cpf_lido` (identificacao), `funcionario_id` (identificacao), `arquivo` (trabalhista), `leitura` (trabalhista), `apuracao` (trabalhista), `aplicado_por` (identificacao), `lendo_desde` (nenhum) |
| [pessoal_ponto_importacoes](../dados/dicionario/pessoal.md#pessoal_ponto_importacoes) | identificacao, trabalhista | `arquivo` (trabalhista), `criado_por` (identificacao), `hash` (nenhum) |
| [pessoal_ponto_isencoes](../dados/dicionario/pessoal.md#pessoal_ponto_isencoes) | identificacao, trabalhista | `funcionario_id` (identificacao), `justificativa` (trabalhista), `registrado_por` (identificacao), `encerrado_por` (identificacao) |
| [pessoal_ponto_justificativas](../dados/dicionario/pessoal.md#pessoal_ponto_justificativas) | trabalhista | `funcionario_id` (identificacao), `ocorrencias` (trabalhista), `texto` (trabalhista), `anexo` (sens. saude), `enviada_por` (identificacao), `decidida_por` (identificacao), `decisao_obs` (trabalhista), `historico` (trabalhista), `marcacoes_propostas` (trabalhista), `tratamento` (trabalhista), `reaberta_em` (nenhum) |
| [pessoal_ponto_lancamentos_externos](../dados/dicionario/pessoal.md#pessoal_ponto_lancamentos_externos) | trabalhista | `dia` (trabalhista), `lancado_por` (identificacao) |
| [pessoal_ponto_remessa_fechamentos](../dados/dicionario/pessoal.md#pessoal_ponto_remessa_fechamentos) | identificacao | `feito_por` (identificacao) |
| [pessoal_ponto_resenhas](../dados/dicionario/pessoal.md#pessoal_ponto_resenhas) | identificacao, trabalhista | `conteudo` (trabalhista), `indicadores` (trabalhista) |
| [pessoal_reembolsos_act](../dados/dicionario/pessoal.md#pessoal_reembolsos_act) | sens. saude, financeiro | `valor_solicitado` (financeiro), `valor_aprovado` (financeiro), `descricao` (sens. saude), `comprovante_url` (sens. saude), `avaliacao_observacao` (financeiro) |
| [pessoal_registro_ponto](../dados/dicionario/pessoal.md#pessoal_registro_ponto) | financeiro, trabalhista | `horas_realizadas_70` (trabalhista), `horas_pagas_70` (financeiro), `saldo_remanescente_70` (trabalhista), `saldo_remessa_anterior_70` (trabalhista), `horas_realizadas_100` (trabalhista), `horas_pagas_100` (financeiro), `saldo_remanescente_100` (trabalhista), `saldo_remessa_anterior_100` (trabalhista), `arquivo` (trabalhista), `marcacoes` (trabalhista), `valor_pago_70` (financeiro), `valor_pago_100` (financeiro), `marcacoes_versao` (nenhum), `desfazer` (trabalhista) |
| [pessoal_roteiros](../dados/dicionario/pessoal.md#pessoal_roteiros) | trabalhista | `funcionario_id` (identificacao), `marcas` (trabalhista), `concluido_por` (identificacao), `criado_por` (identificacao) |
| [pessoal_saude_beneficiarios](../dados/dicionario/pessoal.md#pessoal_saude_beneficiarios) | identificacao, trabalhista | `titular_id` (identificacao), `dependente_id` (identificacao), `nome` (identificacao), `nascimento` (identificacao), `cpf` (identificacao), `condicao` (trabalhista), `carteirinha` (identificacao), `motivo_exclusao` (trabalhista), `estudante_ate` (identificacao), `criado_por` (identificacao) |
| [pessoal_saude_contratos](../dados/dicionario/pessoal.md#pessoal_saude_contratos) | identificacao | `criado_por` (identificacao) |
| [pessoal_saude_coparticipacoes](../dados/dicionario/pessoal.md#pessoal_saude_coparticipacoes) | sens. saude, financeiro | `titular_id` (identificacao), `valor` (financeiro), `valor` (sens. saude), `criado_por` (identificacao) |
| [pessoal_saude_faturas](../dados/dicionario/pessoal.md#pessoal_saude_faturas) | financeiro | `linhas` (identificacao), `linhas` (financeiro), `conferida_por` (identificacao), `criado_por` (identificacao) |
| [pessoal_saude_regras_custeio](../dados/dicionario/pessoal.md#pessoal_saude_regras_custeio) | identificacao | `funcionarios` (identificacao) |
| [pessoal_tabelas_salariais](../dados/dicionario/pessoal.md#pessoal_tabelas_salariais) | identificacao | `criado_por` (identificacao) |
| [pessoal_telegram_arquivos](../dados/dicionario/pessoal.md#pessoal_telegram_arquivos) | identificacao, sens. saude, financeiro | `chat_id` (identificacao), `usuario_id` (identificacao), `passo` (nenhum), `dados` (identificacao), `dados` (financeiro), `dados` (sens. saude), `atualizado_em` (nenhum), `expira_em` (nenhum) |
| [pessoal_telegram_diarias](../dados/dicionario/pessoal.md#pessoal_telegram_diarias) | identificacao | `chat_id` (identificacao), `usuario_id` (identificacao), `passo` (nenhum), `dados` (identificacao), `atualizado_em` (nenhum), `expira_em` (nenhum) |
| [pessoal_treinamentos_alunos](../dados/dicionario/pessoal.md#pessoal_treinamentos_alunos) | trabalhista | `data_inicio` (trabalhista), `data_termino` (trabalhista), `certificado_url` (trabalhista) |
| [pessoal_treinamentos_turmas](../dados/dicionario/pessoal.md#pessoal_treinamentos_turmas) | identificacao | `instrutor` (identificacao) |
| [pessoal_uso_justificativas](../dados/dicionario/pessoal.md#pessoal_uso_justificativas) | trabalhista | `usuario_id` (identificacao), `motivo` (trabalhista), `detalhe` (trabalhista) |
| [pessoal_uso_painel](../dados/dicionario/pessoal.md#pessoal_uso_painel) | identificacao | `usuario_id` (identificacao) |
| [pessoal_uso_vistos](../dados/dicionario/pessoal.md#pessoal_uso_vistos) | trabalhista | `usuario_id` (identificacao), `considerado_min` (trabalhista), `dias_afastamento` (trabalhista), `observacao` (trabalhista), `visto_por` (identificacao) |
| [prestadores_servico](../dados/dicionario/pessoal.md#prestadores_servico) | identificacao | `cpf` (identificacao), `nome_completo` (identificacao), `nome_fantasia` (identificacao) |
| [prestcont_remessa](../dados/dicionario/pessoal.md#prestcont_remessa) | financeiro | `planilha` (financeiro), `valor_total` (financeiro) |

</details>

<sub>Titulares registrados no banco para estas tabelas: dependentes; dependentes (inclusive menores); dependentes (menores!) de funcionários; diretores; ex-funcionários; familiares acompanhados (inclusive filhos menores de 6 anos); fornecedores pf; funcionarios; funcionários; terceiros indicados (familiares); usuarios; usuários do sistema.</sub>

<a id="p11"></a>
## P11. Financeiro, compras, fornecedores e contratos

**Finalidade.** Pagar e receber: ordens de pagamento, caixa, conciliação bancária e remessas CNAB, compras, fornecedores (inclusive pessoa física), contratos, RPA de autônomos e assinatura eletrônica de documentos.

**Titulares.** Fornecedores e prestadores pessoa física, beneficiários de pagamentos, funcionários e diretores (reembolsos), signatários externos.

**Categorias de dados.** identificação; financeiro; trabalhista; credencial (segredo de acesso, nunca exportar).

**Base legal (proposta).**

- Art. 7º, II: obrigações contábeis, fiscais e tributárias (RPA: INSS e IRRF).
- Art. 7º, V: contratos com o fornecedor/prestador.

**Compartilhamento com terceiros.** Bancos (remessas e retornos CNAB), contabilidade, Receita Federal.

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Telegram, OpenAI, gov.br / ITI (ICP-Brasil).

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Telegram: Exterior; OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** 10 anos para documentos contábeis (CC art. 1.194, prática de mercado) ou 5 anos após o exercício para fins tributários; o maior prevalece. Códigos RT22, RT23 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; alçadas e MFA para quem paga (com `MFA_OBRIGATORIO`); trilha `auditoria` em ordens e fornecedores; regras de auditoria das ordens.

**Observações.** Pendência: `financeiro_remessas.conteudo` guarda o arquivo CNAB inteiro (nome, CPF e conta de cada favorecido).

<details><summary>Tabelas (40) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [banco_extratos](../dados/dicionario/financeiro.md#banco_extratos) | identificacao | `importado_por` (identificacao) |
| [banco_lancamentos](../dados/dicionario/financeiro.md#banco_lancamentos) | identificacao, financeiro | `descricao` (financeiro), `observacao` (identificacao), `conciliado_por` (identificacao) |
| [caixa_contas](../dados/dicionario/financeiro.md#caixa_contas) | identificacao | `responsavel_usuario_id` (identificacao) |
| [caixa_lembretes](../dados/dicionario/financeiro.md#caixa_lembretes) | identificacao, financeiro | `usuario_id` (nenhum), `nome` (identificacao), `valor` (financeiro), `entregue_em` (nenhum), `observacao` (identificacao), `devolvido_em` (nenhum) |
| [caixa_movimentacoes](../dados/dicionario/financeiro.md#caixa_movimentacoes) | identificacao, financeiro | `descricao` (identificacao), `reconhecimento_motivo` (identificacao) |
| [caixa_ocorrencias](../dados/dicionario/financeiro.md#caixa_ocorrencias) | identificacao | `descricao` (identificacao), `resolucao` (identificacao) |
| [caixa_prestacoes](../dados/dicionario/financeiro.md#caixa_prestacoes) | identificacao | `observacao` (identificacao), `observacao_financeiro` (identificacao) |
| [compras_config](../dados/dicionario/compras.md#compras_config) | identificacao | `cotacao_prazo_dias_uteis` (nenhum), `atualizado_por_id` (identificacao), `created_at` (nenhum), `updated_at` (nenhum) |
| [compras_creditos_usos](../dados/dicionario/compras.md#compras_creditos_usos) | identificacao | `credito_fornecimento_id` (nenhum), `processo_id` (nenhum), `ordem_id` (nenhum), `valor` (financeiro), `criado_por_id` (identificacao), `desfeito_em` (nenhum), `desfeito_motivo` (nenhum) |
| [compras_departamentos_acesso](../dados/dicionario/compras.md#compras_departamentos_acesso) | identificacao | `usuario_id` (identificacao) |
| [compras_devolucoes_recebimentos](../dados/dicionario/compras.md#compras_devolucoes_recebimentos) | identificacao | `fornecimento_id` (nenhum), `valor` (financeiro), `data` (nenhum), `lancamento_id` (nenhum), `obs` (nenhum), `registrado_por_id` (identificacao) |
| [compras_fornecimentos](../dados/dicionario/compras.md#compras_fornecimentos) | identificacao | `comprador_id` (identificacao), `recebimento_recebido_por_id` (identificacao), `recebimento_observacao` (identificacao), `oc_enviada_para` (identificacao), `cancelamento_desfecho` (nenhum), `cancelamento_valor` (financeiro), `cancelamento_data` (nenhum), `cancelamento_obs` (nenhum), `cancelamento_comprovante_url` (nenhum), `cancelado_em` (nenhum), `cancelado_por_id` (identificacao), `credito_usado_em` (nenhum), `credito_usado_por_id` (identificacao), `credito_usado_obs` (nenhum), `devolucao_recebida_em` (nenhum), `devolucao_recebida_por_id` (identificacao), `devolucao_recebida_obs` (nenhum), `devolucao_lancamento_id` (nenhum), `credito_validade` (nenhum), `cancelamento_parcial` (nenhum), `cancelamento_ordem_reduzida_id` (nenhum), `devolucao_perda_valor` (financeiro), `devolucao_perda_obs` (nenhum), `devolucao_cobrada_em` (nenhum), `devolucao_cobranca_obs` (nenhum) |
| [compras_pedido](../dados/dicionario/compras.md#compras_pedido) | identificacao | `autorizador` (identificacao) |
| [compras_propostas](../dados/dicionario/compras.md#compras_propostas) | identificacao | `proposta_arquivo_url` (identificacao), `escolhida_por_id` (identificacao) |
| [compras_rpa](../dados/dicionario/compras.md#compras_rpa) | identificacao, financeiro | `fornecedor_id` (identificacao), `valor_informado` (financeiro), `valor_bruto` (financeiro), `inss` (financeiro), `irrf` (financeiro), `iss` (financeiro), `dependentes` (identificacao), `valor_liquido` (financeiro), `arquivo_assinado` (identificacao), `assinatura_validacao` (identificacao), `irrf_memoria` (financeiro) |
| [compras_solicitacoes](../dados/dicionario/compras.md#compras_solicitacoes) | identificacao | `solicitacao_observacao` (identificacao), `recebedor_id` (identificacao), `cotacao_responsavel_id` (identificacao), `avaliacao_avaliador_id` (identificacao), `avaliacao_observacao` (identificacao), `comprado_por_id` (identificacao), `recebimento_observacao` (identificacao), `solicitante_id` (identificacao), `cancelado_motivo` (nenhum), `proposta_unica_justificativa` (nenhum), `contrato_id` (nenhum) |
| [contratos](../dados/dicionario/compras.md#contratos) | identificacao, financeiro | `responsavel_id` (identificacao), `arquivo_contrato` (identificacao), `valor` (financeiro), `finalizado_em` (nenhum), `finalizado_por` (nenhum), `finalizacao_motivo` (nenhum) |
| [contratos_minutas](../dados/dicionario/compras.md#contratos_minutas) | identificacao, financeiro | `parametros` (identificacao), `texto` (identificacao), `arquivo_assinado` (identificacao), `assinatura_validacao` (identificacao) |
| [contratos_minutas_versoes](../dados/dicionario/compras.md#contratos_minutas_versoes) | identificacao | `texto` (identificacao) |
| [danfes_recibos](../dados/dicionario/financeiro.md#danfes_recibos) | identificacao | `arquivo` (identificacao) |
| [despesas](../dados/dicionario/financeiro.md#despesas) | identificacao, financeiro | `valor` (financeiro), `favorecido` (identificacao), `comprovante_pagamento_url` (financeiro) |
| [documento_assinatura_eventos](../dados/dicionario/compras.md#documento_assinatura_eventos) | identificacao | `detalhe` (identificacao), `ip` (identificacao), `user_agent` (identificacao) |
| [documento_assinaturas](../dados/dicionario/compras.md#documento_assinaturas) | identificacao, trabalhista, credencial | `nome` (identificacao), `cargo` (trabalhista), `email` (identificacao), `token` (credencial), `certificado` (identificacao), `codigo_hash` (credencial), `motivo_recusa` (identificacao), `ip` (identificacao), `user_agent` (identificacao), `telegram_chat_id` (identificacao), `telegram_telefone` (identificacao), `cpf` (identificacao), `nome_declarado` (identificacao), `rodada` (nenhum) |
| [empresa](../dados/dicionario/plataforma.md#empresa) | identificacao | `cnpj_cpf` (identificacao), `nome_fantasia` (identificacao), `nome_razao` (identificacao), `foto` (identificacao), `email_contato` (identificacao), `lgpd_encarregado_nome` (identificacao), `lgpd_encarregado_email` (identificacao), `nit_pis` (identificacao), `filiacao_repasse_desde` (nenhum), `filiacao_remessa_automatica` (nenhum), `filiacao_cobranca_automatica` (nenhum), `filiacao_lembrete_dias` (nenhum), `repasse_cobranca_automatica` (nenhum) |
| [empresa_contatos](../dados/dicionario/plataforma.md#empresa_contatos) | identificacao, trabalhista | `nome` (identificacao), `cargo` (trabalhista), `telefone` (identificacao), `email` (identificacao), `observacao` (identificacao), `contato_folha` (nenhum) |
| [financeiro_caixa](../dados/dicionario/financeiro.md#financeiro_caixa) | identificacao, financeiro | `dono_conta_id` (identificacao), `transf_aportador_id` (identificacao), `transf_recebedor_id` (identificacao) |
| [financeiro_cartao_faturas](../dados/dicionario/financeiro.md#financeiro_cartao_faturas) | identificacao | `fechada_por_usuario_id` (identificacao) |
| [financeiro_dados_bancarios_alteracoes](../dados/dicionario/financeiro.md#financeiro_dados_bancarios_alteracoes) | identificacao, financeiro | `usuario_id` (identificacao), `dados` (financeiro), `dados_anteriores` (financeiro), `decidida_por_usuario_id` (identificacao), `filiado_id` (identificacao), `filiado_id` (sens. sindical) |
| [financeiro_despesas](../dados/dicionario/financeiro.md#financeiro_despesas) | identificacao, financeiro | `favorecido` (identificacao), `comprovante_despesa` (financeiro), `comprovante_pagamento` (financeiro) |
| [financeiro_meses_fechados](../dados/dicionario/financeiro.md#financeiro_meses_fechados) | identificacao | `fechado_por_usuario_id` (identificacao), `reaberto_por_usuario_id` (identificacao), `rpa_relatorio_enviado_para` (identificacao) |
| [financeiro_pedidos_dados_bancarios](../dados/dicionario/financeiro.md#financeiro_pedidos_dados_bancarios) | identificacao, financeiro | `usuario_id` (identificacao), `filiado_id` (identificacao), `documento_esperado` (identificacao), `enviado_para` (identificacao), `criado_por_usuario_id` (identificacao) |
| [financeiro_remessa_itens](../dados/dicionario/financeiro.md#financeiro_remessa_itens) | identificacao, financeiro | `favorecido_nome` (identificacao), `favorecido_documento` (identificacao), `banco_codigo` (financeiro), `agencia` (financeiro), `conta` (financeiro), `pix_chave` (financeiro), `valor` (financeiro) |
| [financeiro_remessas](../dados/dicionario/financeiro.md#financeiro_remessas) | identificacao, financeiro | `conteudo` (financeiro), `retorno_conteudo` (financeiro) |
| [financeiro_transferencias_projeto](../dados/dicionario/financeiro.md#financeiro_transferencias_projeto) | identificacao | `origem_id` (nenhum), `destino_id` (nenhum), `tipo` (nenhum), `compra_id` (nenhum), `ordem_id` (nenhum), `descricao` (nenhum), `valor` (financeiro), `ordens` (nenhum), `motivo` (nenhum), `usuario_id` (identificacao), `custeio_id` (nenhum), `viagem_id` (nenhum) |
| [financeiro_tributos](../dados/dicionario/financeiro.md#financeiro_tributos) | identificacao | `criado_por_usuario_id` (identificacao) |
| [financeiro_tributos_lancamentos](../dados/dicionario/financeiro.md#financeiro_tributos_lancamentos) | identificacao | `criado_por_usuario_id` (identificacao) |
| [financeiro_tributos_retencoes](../dados/dicionario/financeiro.md#financeiro_tributos_retencoes) | financeiro | `base` (financeiro), `valor` (financeiro) |
| [ordens_pagamento](../dados/dicionario/financeiro.md#ordens_pagamento) | identificacao, financeiro, trabalhista | `descricao` (financeiro), `valor` (financeiro), `arquivo_nota_fiscal` (financeiro), `arquivo_orcamento` (financeiro), `arquivo_pagamento` (financeiro), `arquivo_boleto` (financeiro), `autorizacao_observacao` (identificacao), `pix_codigo` (financeiro), `reembolso_pagamento` (financeiro), `tipo` (trabalhista), `valor_pago` (financeiro), `beneficiario_usuario_id` (identificacao), `pagador_id` (identificacao), `beneficiario_nome_avulso` (identificacao), `beneficiario_doc_avulso` (identificacao), `dados_bancarios_id` (financeiro), `forma_detalhe` (financeiro), `cancelamento_motivo` (identificacao), `boleto_linha_digitavel` (financeiro), `categoria_locacao` (nenhum), `contrato_pagamento` (nenhum) |
| [ordens_pagamento_estornos](../dados/dicionario/financeiro.md#ordens_pagamento_estornos) | identificacao, financeiro | `motivo` (identificacao), `arquivo_comunicado` (financeiro), `pagamento` (financeiro), `resolucao` (identificacao), `correcao` (financeiro) |
| [ordens_pagamento_eventos](../dados/dicionario/financeiro.md#ordens_pagamento_eventos) | identificacao, financeiro | `usuario_id` (identificacao), `descricao` (identificacao), `dados` (financeiro) |

</details>

<sub>Titulares registrados no banco para estas tabelas: autônomos contratados; beneficiários das ordens; contatos de fornecedores; convidados (beneficiários); diretores; diretores (favorecidos); empregadores (público externo); favorecidos pessoa física; filiados; filiados (favorecidos); fornecedores; fornecedores pf; fornecedores pf (autônomos); funcionarios; funcionários; funcionários (contrapartes de pix; público externo (assinantes); público externo (cessionários; signatários); terceiros; transferências); usuários do sistema.</sub>

<a id="p12"></a>
## P12. Institucional: custeios, viagens, linhas e patrimônio

**Finalidade.** Custear diretores e convidados, organizar viagens, controlar linhas de celular e a responsabilidade por bens do patrimônio.

**Titulares.** Diretores, convidados, viajantes, responsáveis por bens e linhas.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; **sensível: saúde**; financeiro; trabalhista.

**Base legal (proposta).**

- Art. 7º, II e V: prestação de contas e obrigações contábeis; relação com o beneficiário.
- Art. 11, II, a: necessidades especiais do viajante (acessibilidade).

**Compartilhamento com terceiros.** Agências, companhias aéreas e hotéis (reservas).

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Como P11 (documentos contábeis). Códigos RT24 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant.

**Observações.** CPF e dados bancários do beneficiário são repetidos em cada custeio.

<details><summary>Tabelas (11) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [institucional_custeios](../dados/dicionario/institucional.md#institucional_custeios) | identificacao, sens. sindical, financeiro | `filiacao_id` (sens. sindical), `beneficiario_nome` (identificacao), `beneficiario_cpf` (identificacao), `banco` (financeiro), `agencia` (financeiro), `conta` (financeiro), `tipo_conta` (financeiro), `pix` (financeiro), `tipo_chave_pix` (financeiro), `descricao` (identificacao), `valor_parcela` (financeiro), `pix_codigo` (financeiro), `arquivo_boleto` (financeiro), `conta_favorecido` (financeiro), `projeto_id` (nenhum), `submetido_em` (nenhum) |
| [institucional_ramais](../dados/dicionario/institucional.md#institucional_ramais) | identificacao | `usuario_id` (identificacao) |
| [linhas_institucionais](../dados/dicionario/institucional.md#linhas_institucionais) | identificacao | `numero` (identificacao), `observacao` (identificacao) |
| [patrimonio_item_responsavel](../dados/dicionario/institucional.md#patrimonio_item_responsavel) | identificacao | `arquivo_cautela` (identificacao) |
| [patrimonio_recinto_responsavel](../dados/dicionario/institucional.md#patrimonio_recinto_responsavel) | trabalhista | `funcionario_id` (trabalhista) |
| [viagens_alteracoes](../dados/dicionario/institucional.md#viagens_alteracoes) | identificacao | `texto` (identificacao), `resposta` (identificacao) |
| [viagens_config](../dados/dicionario/institucional.md#viagens_config) | identificacao | `emails_aviso` (identificacao) |
| [viagens_itens](../dados/dicionario/institucional.md#viagens_itens) | identificacao, sens. saude | `origem` (identificacao), `destino` (identificacao), `data_viagem` (identificacao), `necessidades_especiais` (sens. saude), `observacoes` (identificacao), `localizador` (identificacao), `voucher` (identificacao), `dividir_com` (identificacao) |
| [viagens_quartos](../dados/dicionario/institucional.md#viagens_quartos) | identificacao | `localizador` (identificacao), `reserva_descricao` (identificacao), `voucher` (identificacao) |
| [viagens_solicitacoes](../dados/dicionario/institucional.md#viagens_solicitacoes) | identificacao | `convidado_nome` (identificacao), `convidado_cpf` (identificacao), `convidado_nascimento` (identificacao), `convidado_email` (identificacao), `convidado_telefone` (identificacao), `motivo` (identificacao), `projeto_id` (nenhum) |
| [viagens_telegram_conversas](../dados/dicionario/institucional.md#viagens_telegram_conversas) | identificacao | `chat_id` (identificacao), `usuario_id` (identificacao), `passo` (nenhum), `dados` (identificacao), `atualizado_em` (nenhum), `expira_em` (nenhum) |

</details>

<sub>Titulares registrados no banco para estas tabelas: convidados; convidados que viajam; convidados); diretores; filiados; fornecedores pf; funcionários; viajantes (diretores.</sub>

<a id="p13"></a>
## P13. Hospedagem conveniada e cessão de espaços

**Finalidade.** Conceder benefício de hospedagem em hotéis conveniados (cupons, alocação, faturamento, avaliações) e ceder espaços da entidade a filiados e ao público.

**Titulares.** Filiados e beneficiários, hóspedes, solicitantes externos, usuários dos hotéis.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; financeiro; credencial (segredo de acesso, nunca exportar).

**Base legal (proposta).**

- Art. 7º, V: execução do benefício ou da cessão solicitada.
- Art. 11, II, d: o registro revela a filiação, que é mantida pelo vínculo associativo.

**Compartilhamento com terceiros.** Hotéis conveniados (nome e período do hóspede).

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, OpenAI, Bubble (sistema legado).

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; OpenAI: EUA; Bubble (sistema legado): EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Reservas: 5 anos após a estada (faturamento). Lista de espera: até o atendimento. Códigos RT25 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; acesso do hotel restrito às suas reservas; links por token.

<details><summary>Tabelas (12) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [cessao_solicitacao_eventos](../dados/dicionario/cessao.md#cessao_solicitacao_eventos) | identificacao | `detalhe` (identificacao) |
| [cessao_solicitacoes](../dados/dicionario/cessao.md#cessao_solicitacoes) | identificacao, sens. sindical, financeiro, credencial | `solicitante_nome` (identificacao), `solicitante_cpf` (identificacao), `solicitante_email` (identificacao), `solicitante_telefone` (identificacao), `representante_nome` (identificacao), `representante_telefone` (identificacao), `identificacao` (identificacao), `filiacao_id` (sens. sindical), `observacoes` (identificacao), `token` (credencial), `codigo_hash` (credencial), `custeio_comprovante` (financeiro), `termo_texto` (identificacao), `termo_pdf` (identificacao), `visita_participante` (identificacao) |
| [fil_reemb_hospedagem](../dados/dicionario/hospedagem.md#fil_reemb_hospedagem) | sens. sindical | _pela existência do registro_ |
| [hospedagem_alocacoes](../dados/dicionario/hospedagem.md#hospedagem_alocacoes) | identificacao | `sexo` (identificacao) |
| [hospedagem_avaliacoes](../dados/dicionario/hospedagem.md#hospedagem_avaliacoes) | identificacao, sens. sindical, credencial | `filiado_id` (sens. sindical), `token` (credencial), `comentario` (identificacao) |
| [hospedagem_beneficiarios](../dados/dicionario/hospedagem.md#hospedagem_beneficiarios) | identificacao | `cpf` (identificacao), `nome` (identificacao), `observacao` (identificacao) |
| [hospedagem_cupom](../dados/dicionario/hospedagem.md#hospedagem_cupom) | identificacao, sens. sindical, financeiro, credencial | `check_in` (identificacao), `sexo` (identificacao), `tarifa_hospede` (financeiro), `filiado_id` (sens. sindical), `check_out` (identificacao), `token` (credencial), `nao_comparecimento_abono_motivo` (identificacao), `emergencial_motivo` (identificacao) |
| [hospedagem_espera](../dados/dicionario/hospedagem.md#hospedagem_espera) | identificacao, sens. sindical, credencial | `filiado_id` (sens. sindical), `cpf` (identificacao), `sexo` (identificacao), `token` (credencial) |
| [hospedagem_hotel_contas](../dados/dicionario/hospedagem.md#hospedagem_hotel_contas) | identificacao, financeiro | `titular` (identificacao), `documento` (identificacao), `banco` (financeiro), `agencia` (financeiro), `conta` (financeiro), `chave_pix` (financeiro), `chave_pix_tipo` (nenhum) |
| [hospedagem_hotel_usuarios](../dados/dicionario/hospedagem.md#hospedagem_hotel_usuarios) | identificacao | `email` (identificacao), `nome` (identificacao) |
| [hospedagem_penalidade_liberacoes](../dados/dicionario/hospedagem.md#hospedagem_penalidade_liberacoes) | identificacao | `cpf` (identificacao), `motivo` (identificacao) |
| [hospedagem_servico](../dados/dicionario/hospedagem.md#hospedagem_servico) | identificacao | `sexo` (identificacao), `relatorio` (identificacao) |

</details>

<sub>Titulares registrados no banco para estas tabelas: filiados; hóspedes (filiados); hóspedes/beneficiários; público externo); representantes; solicitantes de cessão (filiados; titulares de conta do hotel (podem ser pessoa física); usuários do sistema (funcionários do hotel).</sub>

<a id="p14"></a>
## P14. Frota: veículos e condutores

**Finalidade.** Reservar e usar veículos da entidade, controlar condutores habilitados, abastecimentos, quilometragem, manutenções e infrações (indicação de condutor), e vincular o carro alugado de uso dedicado ao seu condutor.

**Titulares.** Condutores (funcionários, diretores, terceiros autorizados).

**Categorias de dados.** identificação; financeiro.

**Base legal (proposta).**

- Art. 7º, II: obrigação legal (CTB: indicação do condutor infrator).
- Art. 7º, V: uso do veículo pelo condutor.

**Compartilhamento com terceiros.** Órgãos de trânsito (indicação de condutor); locadoras.

**Suboperadores.** Supabase, Vercel, Sentry, Telegram, OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Telegram: Exterior; OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Infrações: 5 anos. CNH: enquanto o condutor estiver habilitado no sistema. Códigos RT26, RT27 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant.

**Observações.** Pendência: cópias da CNH em jsonb de unificação de condutores.

<details><summary>Tabelas (17) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [cnh](../dados/dicionario/veiculos.md#cnh) | identificacao | `numero` (identificacao), `categoria` (identificacao), `registro` (identificacao), `vencimento` (identificacao), `arquivo` (identificacao) |
| [ferramentas_anomalias](../dados/dicionario/ferramentas.md#ferramentas_anomalias) | identificacao | `descricao_detalhada` (identificacao), `envolvidos_raw` (identificacao), `fato` (identificacao) |
| [ferramentas_anomalias_sugestoes](../dados/dicionario/ferramentas.md#ferramentas_anomalias_sugestoes) | identificacao | `origem` (nenhum), `chave` (nenhum), `fato` (identificacao), `descricao` (identificacao), `link` (nenhum), `situacao` (nenhum), `decidido_por` (identificacao) |
| [veiculo_contratos_aluguel](../dados/dicionario/veiculos.md#veiculo_contratos_aluguel) | identificacao | `uso` (nenhum), `uso_justificativa` (nenhum), `condutor_dedicado_id` (identificacao) |
| [veiculos](../dados/dicionario/veiculos.md#veiculos) | identificacao | `condutor` (identificacao), `checklist_pedido_em` (nenhum), `licenciamento_vencimento` (nenhum), `ipva_vencimento` (nenhum) |
| [veiculos_abastecimentos](../dados/dicionario/veiculos.md#veiculos_abastecimentos) | identificacao | `condutor_informado` (identificacao), `comprovante_url` (nenhum) |
| [veiculos_agendamentos](../dados/dicionario/veiculos.md#veiculos_agendamentos) | identificacao | `motivo` (identificacao), `destino` (identificacao) |
| [veiculos_checklist_apontamentos](../dados/dicionario/veiculos.md#veiculos_checklist_apontamentos) | identificacao | `emp_proprietaria_id` (nenhum), `veiculo_id` (nenhum), `item_id` (nenhum), `categoria` (nenhum), `descricao` (nenhum), `situacao` (nenhum), `aberto_em` (nenhum), `checklist_abertura_id` (nenhum), `confirmacoes` (nenhum), `ultima_confirmacao_em` (nenhum), `ultima_observacao` (nenhum), `resolvido_em` (nenhum), `checklist_resolucao_id` (nenhum), `resolvido_por` (identificacao), `manutencao_id` (nenhum), `created_at` (nenhum) |
| [veiculos_condutores](../dados/dicionario/veiculos.md#veiculos_condutores) | identificacao | `cnh_numero` (identificacao), `cnh_categoria` (identificacao), `cnh_validade` (identificacao), `cnh_arquivo_url` (identificacao), `observacao` (identificacao) |
| [veiculos_condutores_cnh](../dados/dicionario/veiculos.md#veiculos_condutores_cnh) | identificacao | `cnh_numero` (identificacao), `cnh_categoria` (identificacao), `cnh_validade` (identificacao), `cnh_arquivo_url` (identificacao) |
| [veiculos_condutores_unificacoes](../dados/dicionario/veiculos.md#veiculos_condutores_unificacoes) | identificacao | `cadastro_removido` (identificacao), `cadastro_principal_antes` (identificacao) |
| [veiculos_contratos_historico](../dados/dicionario/veiculos.md#veiculos_contratos_historico) | identificacao | `contrato_id` (nenhum), `evento` (nenhum), `usuario_id` (identificacao), `motivo` (nenhum), `antes` (nenhum), `depois` (nenhum), `arquivo_aditivo_url` (nenhum), `created_at` (nenhum), `emp_proprietaria_id` (nenhum) |
| [veiculos_disponibilidade](../dados/dicionario/veiculos.md#veiculos_disponibilidade) | identificacao | `motivo` (identificacao), `destino` (identificacao), `observacao_retorno` (identificacao) |
| [veiculos_infracoes](../dados/dicionario/veiculos.md#veiculos_infracoes) | identificacao, financeiro | `infracao_local` (identificacao), `reembolso_obs_financeiro` (financeiro), `justificativa_descricao` (identificacao), `reembolso_infrator` (financeiro), `identificacao_real_infrator` (identificacao), `formaliz_real_infrator` (identificacao), `cobranca_forma` (financeiro), `cobranca_situacao` (financeiro), `cobranca_valor` (financeiro), `baixa_observacao` (financeiro), `baixa_comprovante_url` (financeiro), `indicacao_prazo` (nenhum), `indicacao_situacao` (nenhum), `indicacao_em` (nenhum), `indicacao_por_id` (identificacao) |
| [veiculos_infracoes_config](../dados/dicionario/veiculos.md#veiculos_infracoes_config) | identificacao | `emails_copia` (identificacao) |
| [veiculos_infracoes_historico](../dados/dicionario/veiculos.md#veiculos_infracoes_historico) | identificacao | `detalhe` (identificacao) |
| [veiculos_telegram_checklists](../dados/dicionario/veiculos.md#veiculos_telegram_checklists) | identificacao | `chat_id` (identificacao), `usuario_id` (identificacao), `veiculo_id` (nenhum), `passo` (nenhum), `dados` (nenhum), `atualizado_em` (nenhum), `expira_em` (nenhum) |

</details>

<sub>Titulares registrados no banco para estas tabelas: condutores; diretores; envolvidos; funcionarios; funcionários; usuários do sistema.</sub>

<a id="p15"></a>
## P15. Comunicação, eventos e avisos

**Finalidade.** Enviar comunicados e mensagens (inclusive de aniversário), notificações internas e push, e gerenciar inscrições, presença e termos de imagem em eventos. Inclui o cadastro temporário dos confirmados nas catracas da sede (`acesso_pessoas`: só ids; nome, período e, com o termo de reconhecimento facial aceito, a foto vão ao equipamento e são apagados depois do evento).

**Titulares.** Filiados, convidados de eventos, funcionários.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; financeiro; trabalhista; credencial (segredo de acesso, nunca exportar).

**Base legal (proposta).**

- Art. 7º, IX: legítimo interesse para comunicados da entidade, com opt-out.
- Art. 7º, I: consentimento para uso de imagem em eventos (termo com foto) e avisos opcionais.

**Compartilhamento com terceiros.** Nenhum.

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Serviços de push dos navegadores (Google, Apple, Mozilla), OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Serviços de push dos navegadores (Google, Apple, Mozilla): EUA; OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Envios: 2 anos. Inscrições de evento: 1 ano após o evento, com anonimização a pedido do titular; a foto sai pelo motor de retenção (RT30) após o prazo de Eventos › Configuração. Códigos RT28–RT30 em retencao.md (proposta a validar).

**Medidas de segurança.** RLS por tenant; anonimização e expurgo de foto dos inscritos já implementados.

**Observações.** `comunicacao_envios` copia nome, CPF, e-mail e telefone a cada envio.

<details><summary>Tabelas (12) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [acesso_pessoas](../dados/dicionario/plataforma.md#acesso_pessoas) | identificacao | `inscricao_id` (identificacao), `registro` (identificacao), `acao` (nenhum), `situacao` (nenhum), `assinatura` (nenhum), `mensagem` (nenhum) |
| [comunicacao_aniversario_config](../dados/dicionario/comunicacao.md#comunicacao_aniversario_config) | identificacao | `aviso_equipe_emails` (identificacao) |
| [comunicacao_envios](../dados/dicionario/comunicacao.md#comunicacao_envios) | identificacao, sens. sindical | `cpf` (identificacao), `nome` (identificacao), `email` (identificacao), `telefone` (identificacao), `assunto` (identificacao), `corpo` (identificacao), `texto_whatsapp` (identificacao) |
| [comunicacao_textos](../dados/dicionario/comunicacao.md#comunicacao_textos) | identificacao | `fatos` (identificacao), `texto_gerado` (identificacao), `texto_final` (identificacao) |
| [eventos_certificados](../dados/dicionario/comunicacao.md#eventos_certificados) | identificacao | `codigo` (nenhum), `nome` (identificacao), `dias_presente` (nenhum), `total_dias` (nenhum), `emitido_por` (identificacao), `revogado_motivo` (nenhum) |
| [eventos_inscricao_respostas](../dados/dicionario/comunicacao.md#eventos_inscricao_respostas) | identificacao | `valor` (identificacao) |
| [eventos_inscricoes](../dados/dicionario/comunicacao.md#eventos_inscricoes) | identificacao, sens. sindical, credencial | `nome` (identificacao), `cpf` (identificacao), `email` (identificacao), `telefone` (identificacao), `filiacao_id` (sens. sindical), `foto_url` (identificacao), `consentimento_ip` (identificacao), `rsvp_token` (credencial), `acesso_observacao` (identificacao), `token` (credencial), `codigo_hash` (credencial), `convidado_por` (identificacao), `lembrete_vespera_para` (nenhum) |
| [eventos_presencas](../dados/dicionario/comunicacao.md#eventos_presencas) | identificacao | `metodo` (nenhum) |
| [eventos_presencas_ajustes](../dados/dicionario/comunicacao.md#eventos_presencas_ajustes) | identificacao | `inscricao_id` (identificacao), `acao` (nenhum), `usuario_id` (identificacao) |
| [eventos_titular_sessao](../dados/dicionario/comunicacao.md#eventos_titular_sessao) | identificacao, credencial | `email` (identificacao), `codigo_hash` (credencial), `token` (credencial) |
| [notificacoes](../dados/dicionario/comunicacao.md#notificacoes) | financeiro, trabalhista | `notificacao` (trabalhista), `registro_ponto_id` (trabalhista), `contracheque_id` (financeiro), `contracheque_id_fk` (financeiro) |
| [push_assinaturas](../dados/dicionario/comunicacao.md#push_assinaturas) | identificacao, credencial | `endpoint` (credencial), `p256dh` (credencial), `auth` (credencial), `user_agent` (identificacao) |

</details>

<sub>Titulares registrados no banco para estas tabelas: convidados; filiados; funcionários; público externo; usuários do sistema.</sub>

<a id="p16"></a>
## P16. Contas de acesso, segurança, auditoria e gestão interna

**Finalidade.** Registrar quem elaborou, aprovou e confirmou a leitura dos documentos controlados da entidade (`fa_documentos_ciencias`: pessoa, revisão, data e hora) e quem foi avisado ou cobrado para ler, com o prazo (`fa_documentos_leitura_avisos`). Autenticar usuários, controlar perfis e permissões, registrar a trilha de auditoria e as tentativas de acesso, registrar as saídas de dados (livro de exportações `lgpd_exportacoes` e log da API `api_requisicoes`), atender pedidos de titulares, aplicar os prazos de retenção (motor de retenção: regras `lgpd_regras_retencao`, livro `lgpd_retencao_execucoes` e bloqueios por litígio `lgpd_bloqueios_litigio`), integrar sistemas (API/webhooks), administrar a IA da entidade (chave de API própria cifrada `ia_config`, registro de uso por pessoa, processo e departamento `ia_uso` — sem o conteúdo — e o livro de alterações da Gestão `gestao_eventos`), registrar cada e-mail enviado pelo sistema (`email_envios`: processo, quem disparou, destinatário e o resultado da entrega informado pelo provedor — sem assunto nem corpo), controlar o envio (`email_config`: módulos desligados, teto, cotas e a conta própria da entidade no Brevo ou no Resend, com a chave cifrada) e não insistir em endereços rejeitados de vez (`email_bloqueios`), conduzir a revisão periódica de acessos pelos coordenadores (`acessos_revisao_ciclos`/`acessos_revisao_itens`: quem tem acesso, a decisão de manter, retirar ou ajustar e o que a Gestão fez) e organizar demandas internas. Inclui a Retrospectiva do ano (`retrospectiva_*`): um resumo da atividade de cada funcionário no ano, em contagens por dia (nunca o horário), sem saúde, contracheque, oposição nem autoatendimento, visto só pela própria pessoa; a Gestão vê apenas totais. Inclui a gestão dos documentos da entidade (`fa_documentos*`): quem elaborou, enviou, aprovou, assinou em nome da entidade, arquivou ou recebeu acesso a cada documento, com data, e quem ocupa os cargos que decidem e seus substitutos, para comprovar a autoria e a aprovação. A Base de informações desses documentos guarda o texto das fontes que a entidade escolheu e quem o conferiu; trechos dela vão à IA para sugerir a redação. Em Meu perfil, a pessoa pode perguntar aos documentos em vigor que ela pode abrir: a pergunta e os trechos vão à IA, e nem a pergunta nem a resposta ficam guardadas. Registra também quem conferiu que a mudança de uma fonte não altera o documento (`fa_documentos_fontes_conferidas`). No envio de vários PDFs (`fa_documentos_lotes`), o conteúdo de cada um vai à IA para sugerir título, categoria e vigência, se a pessoa não desmarcar; o que não for conferido sai em 30 dias. O descarte de arquivos com o prazo de guarda vencido deixa um termo com quem autorizou (`fa_documentos_descartes`).

**Titulares.** Usuários do sistema (funcionários, diretores, filiados no portal), administradores da plataforma.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; financeiro; trabalhista; credencial (segredo de acesso, nunca exportar).

**Base legal (proposta).**

- Art. 7º, IX e art. 46: legítimo interesse e dever de segurança.
- Art. 7º, II: guarda de registros de acesso (Marco Civil, art. 15).

**Compartilhamento com terceiros.** Destinos de webhook cadastrados pela entidade (hoje só um de teste).

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, Telegram, Cloudflare Turnstile, OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; Telegram: Exterior; Cloudflare Turnstile: EUA (rede global); OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Registros de acesso e log da API: 6 meses (Marco Civil). Auditoria e livro de exportações: 5 anos. Contas: enquanto ativas. Uso da IA (`ia_uso`): quem pediu sai depois de 2 anos (RT36, no motor de retenção; o custo fica). E-mails enviados (`email_envios`): destinatário e quem disparou saem depois de 1 ano (RT38, no motor de retenção; as estatísticas ficam). Endereços bloqueados (`email_bloqueios`): enquanto o bloqueio valer; liberar apaga a linha. Alterações da Gestão e revisões de acessos: proposta de 5 anos, como a auditoria (a definir). Confirmações de leitura dos documentos controlados e os avisos dela: enquanto o documento existir no histórico; a exclusão da conta retira a pessoa do registro (proposta a validar). Livro do motor de retenção: só contagens, sem prazo. Bloqueios por litígio: enquanto o processo durar, depois histórico. Códigos RT31–RT35 em retencao.md (proposta a validar); a RT31 já está no motor de retenção.

**Medidas de segurança.** Resumos da Retrospectiva: leitura só pela própria pessoa (RLS pela claim da sessão), gravação só pelo servidor e sem auditoria do conteúdo. Turnstile e cadência de códigos; MFA; identidade separada do metadata (`auth_identidades`); auditoria sem colunas cifradas; API com escopo por endpoint (CPF só com `filiados_cpf`) e chave só no cabeçalho; livro de exportações e log da API gravados só pelo service_role (a entidade só lê); chave de IA da entidade cifrada na aplicação (AES-256-GCM, chave de cifra fora do banco) e nunca devolvida à tela; `ia_uso` não guarda o texto enviado à IA; `email_envios` não guarda assunto nem corpo do e-mail; a chave de e-mail da entidade é cifrada como a de IA e o token do webhook dela fica só como hash.

**Observações.** Pendência: a `auditoria` copia em claro códigos e tokens com nomes fora da lista de ocultos.

<details><summary>Tabelas (58) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [acesso_agentes](../dados/dicionario/plataforma.md#acesso_agentes) | credencial | `codigo_hash` (credencial), `token_hash` (credencial), `token_prefixo` (credencial), `config` (nenhum) |
| [acessos_revisao_ciclos](../dados/dicionario/plataforma.md#acessos_revisao_ciclos) | identificacao | `titulo` (nenhum), `aberto_por` (identificacao), `prazo` (nenhum), `encerrado_por` (identificacao) |
| [acessos_revisao_itens](../dados/dicionario/plataforma.md#acessos_revisao_itens) | identificacao | `usuario_id` (identificacao), `departamento_id` (nenhum), `revisor_id` (identificacao), `acesso_resumo` (nenhum), `decisao` (nenhum), `observacao` (identificacao), `decidido_por` (identificacao), `tratado_por` (identificacao), `tratamento` (nenhum) |
| [api_chaves](../dados/dicionario/plataforma.md#api_chaves) | credencial | `prefixo` (credencial), `hash` (credencial) |
| [api_requisicoes](../dados/dicionario/plataforma.md#api_requisicoes) | identificacao | `parametros` (identificacao), `origem_ip` (identificacao) |
| [assinaturas](../dados/dicionario/ferramentas.md#assinaturas) | identificacao | _pela existência do registro_ |
| [auditoria](../dados/dicionario/plataforma.md#auditoria) | identificacao, sens. sindical, financeiro, trabalhista, credencial | `antes` (sens. sindical), `depois` (sens. sindical), `usuario_id` (identificacao) |
| [auth_codigos_envios](../dados/dicionario/plataforma.md#auth_codigos_envios) | identificacao | `email` (identificacao) |
| [auth_identidades](../dados/dicionario/plataforma.md#auth_identidades) | identificacao | `cpf` (identificacao), `nome` (identificacao) |
| [auth_senhas_portal](../dados/dicionario/plataforma.md#auth_senhas_portal) | identificacao | `cpf` (identificacao) |
| [auth_vinculos_pendentes](../dados/dicionario/plataforma.md#auth_vinculos_pendentes) | identificacao | `email` (identificacao), `cpf` (identificacao), `nome` (identificacao) |
| [demandas](../dados/dicionario/ferramentas.md#demandas) | identificacao | `descricao` (identificacao), `membros_raw` (identificacao), `projeto_id` (nenhum), `formulario_id` (nenhum) |
| [demandas_check_tarefas](../dados/dicionario/ferramentas.md#demandas_check_tarefas) | identificacao | `demandado_documentos` (identificacao), `demandante_documentos` (identificacao), `prioridade` (nenhum), `recorrencia` (nenhum), `recorrencia_proxima_id` (nenhum), `procedimento_id` (nenhum), `iniciada_em` (nenhum), `data_inicio` (nenhum) |
| [demandas_comentarios](../dados/dicionario/ferramentas.md#demandas_comentarios) | identificacao | `descricao` (identificacao) |
| [demandas_filtros_salvos](../dados/dicionario/ferramentas.md#demandas_filtros_salvos) | identificacao | `usuario_id` (identificacao), `consulta` (nenhum) |
| [demandas_formularios](../dados/dicionario/ferramentas.md#demandas_formularios) | identificacao | `responsavel_id` (identificacao) |
| [demandas_regras](../dados/dicionario/ferramentas.md#demandas_regras) | identificacao | `pessoa_id` (identificacao), `criada_por` (identificacao) |
| [demandas_seguidores](../dados/dicionario/ferramentas.md#demandas_seguidores) | identificacao | `usuario_id` (identificacao), `origem` (nenhum) |
| [demandas_tarefa_comentarios](../dados/dicionario/ferramentas.md#demandas_tarefa_comentarios) | identificacao | `autor_id` (identificacao), `texto` (identificacao), `anexo_caminho` (identificacao), `anexo_nome` (nenhum) |
| [email_bloqueios](../dados/dicionario/plataforma.md#email_bloqueios) | identificacao | `endereco` (identificacao), `motivo` (nenhum), `criado_por` (identificacao) |
| [email_config](../dados/dicionario/plataforma.md#email_config) | credencial | `atualizado_por` (identificacao), `chave_cifrada` (credencial), `chave_definida_por` (identificacao), `chave_teste_erro` (nenhum), `webhook_token_hash` (credencial) |
| [email_envios](../dados/dicionario/plataforma.md#email_envios) | identificacao | `detalhe` (nenhum), `usuario_id` (identificacao), `destinatario` (identificacao), `dominio` (nenhum), `erro` (nenhum), `rejeicao` (nenhum) |
| [emails_institucionais](../dados/dicionario/filiacao.md#emails_institucionais) | identificacao | `endereco` (identificacao) |
| [fa_documentos_acessos](../dados/dicionario/compras.md#fa_documentos_acessos) | identificacao | `usuario_id` (identificacao) |
| [fa_documentos_ajustes](../dados/dicionario/compras.md#fa_documentos_ajustes) | identificacao | `aprovador_maximo_id` (identificacao), `aprovador_alternativo_id` (identificacao) |
| [fa_documentos_aprovacoes](../dados/dicionario/compras.md#fa_documentos_aprovacoes) | identificacao | `usuario_id` (identificacao), `em_nome_de` (identificacao) |
| [fa_documentos_assinaturas](../dados/dicionario/compras.md#fa_documentos_assinaturas) | identificacao | `usuario_id` (identificacao), `em_nome_de` (identificacao) |
| [fa_documentos_autores](../dados/dicionario/compras.md#fa_documentos_autores) | identificacao | `usuario_id` (identificacao) |
| [fa_documentos_ciencias](../dados/dicionario/compras.md#fa_documentos_ciencias) | identificacao | `usuario_id` (identificacao) |
| [fa_documentos_citacoes](../dados/dicionario/compras.md#fa_documentos_citacoes) | identificacao | `incluido_por` (identificacao) |
| [fa_documentos_descartes](../dados/dicionario/compras.md#fa_documentos_descartes) | identificacao | `autorizado_por` (identificacao) |
| [fa_documentos_eventos](../dados/dicionario/compras.md#fa_documentos_eventos) | identificacao | `usuario_id` (identificacao) |
| [fa_documentos_fonte_paginas](../dados/dicionario/compras.md#fa_documentos_fonte_paginas) | identificacao | `texto` (identificacao), `conferida_por` (identificacao) |
| [fa_documentos_fontes](../dados/dicionario/compras.md#fa_documentos_fontes) | identificacao | `incluido_por` (identificacao) |
| [fa_documentos_fontes_conferidas](../dados/dicionario/compras.md#fa_documentos_fontes_conferidas) | identificacao | `usuario_id` (identificacao) |
| [fa_documentos_leitura_avisos](../dados/dicionario/compras.md#fa_documentos_leitura_avisos) | identificacao | `usuario_id` (identificacao), `enviado_por` (identificacao) |
| [fa_documentos_lotes](../dados/dicionario/compras.md#fa_documentos_lotes) | identificacao | `criado_por` (identificacao) |
| [fa_documentos_substitutos](../dados/dicionario/compras.md#fa_documentos_substitutos) | identificacao | `titular_id` (identificacao), `substituto_id` (identificacao) |
| [gestao_eventos](../dados/dicionario/plataforma.md#gestao_eventos) | identificacao | `usuario_id` (identificacao), `detalhe` (nenhum) |
| [ia_config](../dados/dicionario/plataforma.md#ia_config) | credencial | `chave_cifrada` (credencial), `chave_final` (credencial), `chave_definida_por` (identificacao), `chave_teste_erro` (nenhum), `atualizado_por` (identificacao), `modelos_processo` (nenhum), `precos_modelos` (nenhum), `cotas_departamento` (nenhum), `cotacao_usd_brl` (nenhum) |
| [ia_uso](../dados/dicionario/plataforma.md#ia_uso) | identificacao | `usuario_id` (identificacao), `erro` (nenhum) |
| [lgpd_bloqueios_litigio](../dados/dicionario/plataforma.md#lgpd_bloqueios_litigio) | identificacao | `cpf` (identificacao), `email` (identificacao), `motivo` (identificacao), `processo` (identificacao), `criado_por` (identificacao), `encerrado_por` (identificacao) |
| [lgpd_exportacoes](../dados/dicionario/plataforma.md#lgpd_exportacoes) | identificacao | `usuario_id` (identificacao), `filtros` (identificacao) |
| [lgpd_regras_retencao](../dados/dicionario/plataforma.md#lgpd_regras_retencao) | identificacao | `ativada_por` (identificacao) |
| [lgpd_retencao_execucoes](../dados/dicionario/plataforma.md#lgpd_retencao_execucoes) | identificacao | `usuario_id` (identificacao) |
| [lgpd_solicitacoes](../dados/dicionario/plataforma.md#lgpd_solicitacoes) | identificacao, sens. sindical | `filiacao_id` (sens. sindical), `observacao` (identificacao), `email_titular` (identificacao), `cpf_titular` (identificacao) |
| [login_tentativas](../dados/dicionario/plataforma.md#login_tentativas) | identificacao | `chave` (identificacao) |
| [plataforma_admins](../dados/dicionario/plataforma.md#plataforma_admins) | identificacao | `nome` (identificacao), `email` (identificacao) |
| [plataforma_filas_acompanhadas](../dados/dicionario/plataforma.md#plataforma_filas_acompanhadas) | identificacao | `usuario_id` (identificacao) |
| [plataforma_filas_responsaveis](../dados/dicionario/plataforma.md#plataforma_filas_responsaveis) | identificacao | `usuario_id` (identificacao), `criado_por` (identificacao) |
| [retrospectiva_edicoes](../dados/dicionario/plataforma.md#retrospectiva_edicoes) | identificacao | `calculada_por` (identificacao), `liberada_por` (identificacao), `aviso_por` (identificacao) |
| [retrospectiva_marcos](../dados/dicionario/plataforma.md#retrospectiva_marcos) | identificacao | `criado_por` (identificacao) |
| [retrospectiva_resumos](../dados/dicionario/plataforma.md#retrospectiva_resumos) | identificacao, trabalhista | `usuario_id` (identificacao), `filiacao_id` (identificacao), `cards` (trabalhista), `vista_em` (identificacao) |
| [usuarios](../dados/dicionario/plataforma.md#usuarios) | identificacao, sens. sindical, trabalhista, credencial | `nome_completo` (identificacao), `nome_guerra` (identificacao), `cpf` (identificacao), `cpf_arquivo` (identificacao), `foto` (identificacao), `data_nascimento` (identificacao), `nascimento_dia` (identificacao), `nascimento_mes` (identificacao), `sexo` (identificacao), `estado_civil` (identificacao), `escolaridade` (identificacao), `whatsapp` (identificacao), `email_empresa` (identificacao), `empresa_matricula` (trabalhista), `vinculo_instituicao` (trabalhista), `filiado` (sens. sindical), `email` (identificacao), `vinculo_instituicao_os` (trabalhista), `nascimento_data` (identificacao), `telegram_chat_id` (identificacao), `telegram_vinculo_codigo` (credencial), `telegram_telefone` (identificacao), `telegram_tel_pendente` (identificacao), `telegram_tel_codigo` (credencial) |
| [usuarios_ocupacoes](../dados/dicionario/plataforma.md#usuarios_ocupacoes) | trabalhista | `pessoa_id` (trabalhista), `motivo` (trabalhista), `observacao` (trabalhista) |
| [usuarios_unificacoes](../dados/dicionario/plataforma.md#usuarios_unificacoes) | identificacao, sens. sindical | `principal_antes` (sens. sindical), `secundario_antes` (sens. sindical), `contatos_removidos` (identificacao) |
| [webhooks](../dados/dicionario/plataforma.md#webhooks) | credencial | `segredo` (credencial) |
| [webhooks_entregas](../dados/dicionario/plataforma.md#webhooks_entregas) | identificacao, sens. sindical, financeiro | `payload` (sens. sindical) |

</details>

<sub>Titulares registrados no banco para estas tabelas: beneficiários de ordens; condutores; demais pessoas envolvidas em processo; diretores; diretores); eleitores; filiados; filiados previstos; fornecedores; fornecedores pf; funcionarios; funcionários; funcionários (2026); inscritos; interessados; pessoas que usam a chave de api da entidade; público externo; sistemas; trabalhadores não filiados; usuarios; usuários do painel (funcionários; usuários do painel que cadastraram; usuários do painel que operaram a edição; usuários do sistema; usuários do sistema (operadores da plataforma).</sub>

<a id="p17"></a>
## P17. Congressos e conferências

**Finalidade.** Organizar congressos, plenárias e conferências que a entidade promove ou de que participa: configuração do regimento, delegações, inscrição e lista de participantes (delegados, natos, suplentes, observadores, convidados), programa e grupos de trabalho. Inclui a inscrição pela página pública (com ciência do tratamento, IP e link pessoal guardado só como hash) e a importação de listas por planilha ou ata, que pode ser lida por IA. No dia do evento: credenciamento (com conferência de documento), crachás com código guardado só como hash, troca de titular por suplente com quem autorizou, e presença por sessão com o meio e o nível de prova de que a pessoa estava no local. Na relatoria: funções de coordenação e relatoria dos grupos, propostas com versões e apontamentos registrados com o nome de quem lançou (não de quem falou), contagem da apreciação nos grupos e resultado das votações da plenária, sem voto individual. Nas moções: proponente, assinaturas com o hash do texto lido, papel e base no instante, meio (link pessoal, estação da mesa ou papel), modalidade e nível de prova de presença, IP e navegador (prova da assinatura eletrônica); os nomes de quem assinou ficam visíveis conforme a configuração (comissão, credenciados ou público). Com a IA ligada na configuração, as sugestões (redação, fusão, eixo, contradições, síntese do grupo, triagem de moção, leitura do caderno e do regimento) ficam registradas com quem pediu e quem aceitou ou recusou; os textos vão à IA sem nomes de pessoas e com CPF, e-mail e telefone mascarados. No encerramento: resoluções com o responsável pelo encaminhamento e o acompanhamento; chapas da eleição da delegação com os candidatos, a hora da inscrição e quem foi eleito (enviados à etapa seguinte quando a comissão manda); certificados com nome, condição de participação e frequência, conferíveis pelo código. Na plenária ao vivo: fila de fala com o nome de quem fala; na votação eletrônica, quem votou e por qual canal fica separado do voto — o voto secreto não tem pessoa, hora nem registro de auditoria (ADR 0021); na votação aberta (nominal), o voto leva o nome, como no crachá erguido. Na indicação pela entidade: os dados dos indicados e o representante legal que assina (nome, CPF, cargo, IP e navegador, como prova da assinatura). Na creche: nome, nascimento e cuidados de saúde das crianças (alergia, medicação), informados pelo responsável — dado de criança tratado com o consentimento do responsável (LGPD, art. 14, §1º) e visto só por quem tem a gestão do congresso. Nas eleições com urna: candidaturas e cargos, fiscais indicados pelas chapas e quem já votou em cada eleição (nunca em quem votou: o voto é a cédula, contada por urna). No modo participa: o relato de cada delegado na volta do evento. Na verificação de poderes: impugnações, recursos e pedidos de exceção sobre a credencial de um participante, com o motivo, quem apresentou, a decisão fundamentada e o recurso à plenária; e a composição da mesa diretora; o regimento em versões (proposta, destaques com o autor e o resultado, aprovação) e o cronograma da comissão organizadora. Depois do congresso: a pesquisa de avaliação respondida pelo link pessoal, em que fica guardado só quem já respondeu, separado da resposta — a resposta não tem pessoa, hora nem registro de auditoria, e o resultado só aparece depois que a pesquisa fecha e com pelo menos 3 respostas. No papel como reserva: a foto ou o PDF da folha assinada (lista de presença da sessão, folha de assinaturas da moção com a versão do texto, boletim da urna, relatório do grupo), guardada num repositório privado com quem enviou e quando, aberta por link de curta duração e vista só por quem opera aquela parte (credenciamento ou relatoria) e pela gestão — nunca no link pessoal nem em página pública; retirar a folha exige o motivo e não apaga o registro. As presenças lançadas de uma lista em papel ficam com o meio "papel" e o lote, que pode ser desfeito. Na logística: o que cada participante precisa de hospedagem (datas, quarto individual ou coletivo, com quem prefere dividir) e de transporte (cidade de origem), informado no link pessoal ou pela comissão; a restrição alimentar, quando perguntada, pode revelar saúde ou religião e só a comissão vê. O pedido de viagem gerado vai ao módulo Viagens (processo próprio) com nome, CPF, e-mail e telefone de quem não tem conta no sistema. Quando cada entidade paga a sua delegação, a entidade vê no link dela o que cada pessoa da delegação precisa (sem a alimentação e sem as observações). O rateio das despesas guarda só valores por entidade.

**Titulares.** Delegados, observadores e convidados de congressos (filiados ou não), diretores natos.

**Categorias de dados.** identificação; **sensível: filiação/posição sindical**; **sensível: saúde**.

**Base legal (proposta).**

- Art. 11, II, a e art. 7º, V: organização da representação e da deliberação sindical previstas no estatuto (CF art. 8º).
- Art. 11, II, d: exercício regular de direitos, para comprovar quem participou e com que direito em caso de contestação.

**Compartilhamento com terceiros.** Etapa seguinte do processo congressual (ex.: lista de delegados eleitos enviada à federação), quando a configuração prevê.

**Suboperadores.** Supabase, Vercel, Sentry, Brevo / Resend, OpenAI.

**Transferência internacional.** Vercel: Funções em São Paulo (gru1); empresa e rede de borda nos EUA; Sentry: União Europeia (Alemanha); Brevo / Resend: Brevo: União Europeia (França); Resend: EUA; OpenAI: EUA. Mecanismo do art. 33: cláusulas contratuais (Resolução CD/ANPD 19/2024), a verificar na B2.

**Retenção.** Participantes e trilha: 5 anos após o encerramento do congresso (prazo de contestação de deliberações e eleições); depois, ficam só os totais. Proposta a validar em retencao.md.

**Medidas de segurança.** RLS por tenant; permissões próprias (`congressos`, `congressos_gestao`, `congressos_credenciamento`, `congressos_relatoria`); trilhas só com inserção (versões da configuração, histórico do participante e versões das propostas); a IA não recebe a autoria das propostas; acessibilidade visível só a quem organiza.

<details><summary>Tabelas (37) e colunas com dado pessoal</summary>

| Tabela | Categorias | Colunas com dado pessoal |
|---|---|---|
| [congresso_anexos](../dados/dicionario/representacao.md#congresso_anexos) | sens. sindical | `descricao` (nenhum), `caminho` (nenhum), `nome_arquivo` (nenhum), `enviado_por` (identificacao), `retirado_por` (identificacao) |
| [congresso_apontamentos](../dados/dicionario/representacao.md#congresso_apontamentos) | identificacao | `autor` (identificacao) |
| [congresso_apreciacoes](../dados/dicionario/representacao.md#congresso_apreciacoes) | identificacao | `autor` (identificacao) |
| [congresso_certificados](../dados/dicionario/representacao.md#congresso_certificados) | sens. sindical | `codigo` (nenhum), `nome` (identificacao), `emitido_por` (identificacao) |
| [congresso_chapa_membros](../dados/dicionario/representacao.md#congresso_chapa_membros) | sens. sindical | `cargo` (sens. sindical) |
| [congresso_chapas](../dados/dicionario/representacao.md#congresso_chapas) | sens. sindical | `inscrita_por` (identificacao), `eleicao_id` (nenhum) |
| [congresso_crachas](../dados/dicionario/representacao.md#congresso_crachas) | sens. sindical | `codigo_hash` (credencial), `emitido_por` (identificacao), `motivo` (nenhum) |
| [congresso_criancas](../dados/dicionario/representacao.md#congresso_criancas) | identificacao, sens. saude | `nome` (identificacao), `nascimento` (identificacao), `cuidados` (sens. saude), `autorizados` (identificacao) |
| [congresso_eleicao_votantes](../dados/dicionario/representacao.md#congresso_eleicao_votantes) | sens. sindical | `registrado_por` (identificacao) |
| [congresso_falas](../dados/dicionario/representacao.md#congresso_falas) | identificacao | `nome` (identificacao), `inscrita_por` (identificacao) |
| [congresso_fiscais](../dados/dicionario/representacao.md#congresso_fiscais) | sens. sindical | `nome` (identificacao) |
| [congresso_grupo_funcoes](../dados/dicionario/representacao.md#congresso_grupo_funcoes) | sens. sindical | _pela existência do registro_ |
| [congresso_logistica](../dados/dicionario/representacao.md#congresso_logistica) | identificacao | `nao_precisa` (nenhum), `hospedagem` (nenhum), `chegada` (nenhum), `saida` (nenhum), `quarto` (nenhum), `dividir_com` (identificacao), `transporte` (nenhum), `cidade_origem` (identificacao), `modal` (nenhum), `alimentacao` (sens. saude), `observacoes` (identificacao), `informado_por` (nenhum), `viagem_id` (nenhum), `encaminhado_por` (identificacao) |
| [congresso_mesa_membros](../dados/dicionario/representacao.md#congresso_mesa_membros) | sens. sindical | `nome` (identificacao), `cargo` (sens. sindical), `saida_motivo` (nenhum) |
| [congresso_mocao_assinaturas](../dados/dicionario/representacao.md#congresso_mocao_assinaturas) | sens. sindical | `ip` (identificacao), `navegador` (identificacao), `registrado_por` (identificacao) |
| [congresso_mocao_eventos](../dados/dicionario/representacao.md#congresso_mocao_eventos) | identificacao | `autor` (identificacao) |
| [congresso_mocoes](../dados/dicionario/representacao.md#congresso_mocoes) | sens. sindical | `codigo` (nenhum), `texto_hash` (nenhum), `proponente_id` (sens. sindical), `proponente_nome` (sens. sindical), `limiar` (nenhum), `decisao_motivo` (nenhum), `decidida_por` (identificacao) |
| [congresso_participante_historico](../dados/dicionario/representacao.md#congresso_participante_historico) | sens. sindical | `detalhe` (sens. sindical), `autor_id` (identificacao) |
| [congresso_participantes](../dados/dicionario/representacao.md#congresso_participantes) | identificacao, sens. sindical | `nome` (identificacao), `nome_social` (identificacao), `cpf` (identificacao), `email` (identificacao), `telefone` (identificacao), `genero` (identificacao), `filiacao_id` (sens. sindical), `usuario_id` (identificacao), `papel_id` (sens. sindical), `unidade_id` (sens. sindical), `titular_id` (nenhum), `situacao` (nenhum), `origem` (nenhum), `inscrito_em` (nenhum), `acessibilidade` (sens. saude), `observacao` (identificacao), `token_hash` (credencial), `token_gerado_em` (nenhum), `aceite_em` (nenhum), `inscricao_ip` (identificacao), `credenciado_em` (nenhum), `credenciado_por` (identificacao), `documento_conferido` (nenhum), `modalidade` (nenhum) |
| [congresso_pesquisa_participacoes](../dados/dicionario/representacao.md#congresso_pesquisa_participacoes) | identificacao | _pela existência do registro_ |
| [congresso_pesquisa_respostas](../dados/dicionario/representacao.md#congresso_pesquisa_respostas) | identificacao | `respostas` (identificacao) |
| [congresso_poderes_casos](../dados/dicionario/representacao.md#congresso_poderes_casos) | sens. sindical | `numero` (nenhum), `tipo` (nenhum), `pedido` (nenhum), `motivo` (sens. sindical), `autor_nome` (identificacao), `registrado_por` (identificacao), `decisao` (sens. sindical), `decidido_por` (identificacao), `efeito` (nenhum), `plenaria` (nenhum), `plenaria_obs` (nenhum) |
| [congresso_presenca_lotes](../dados/dicionario/representacao.md#congresso_presenca_lotes) | identificacao | `lancado_por` (identificacao), `desfeito_por` (identificacao) |
| [congresso_presencas](../dados/dicionario/representacao.md#congresso_presencas) | sens. sindical | `registrado_por` (identificacao), `lote_id` (nenhum) |
| [congresso_proposta_versoes](../dados/dicionario/representacao.md#congresso_proposta_versoes) | identificacao | `autor` (identificacao) |
| [congresso_rateios](../dados/dicionario/representacao.md#congresso_rateios) | identificacao | `linhas` (nenhum), `fechado_por` (identificacao), `reaberto_por` (identificacao), `motivo_reabertura` (nenhum) |
| [congresso_regimento_destaques](../dados/dicionario/representacao.md#congresso_regimento_destaques) | sens. sindical | `numero` (nenhum), `artigo` (nenhum), `texto_proposto` (nenhum), `autor` (sens. sindical), `situacao` (nenhum), `explicacao` (nenhum), `registrado_por` (identificacao) |
| [congresso_relatos](../dados/dicionario/representacao.md#congresso_relatos) | sens. sindical | `texto` (sens. sindical) |
| [congresso_resolucao_eventos](../dados/dicionario/representacao.md#congresso_resolucao_eventos) | identificacao | `autor` (identificacao) |
| [congresso_resolucoes](../dados/dicionario/representacao.md#congresso_resolucoes) | identificacao | `texto` (nenhum), `reservada` (nenhum), `responsavel` (identificacao) |
| [congresso_substituicoes](../dados/dicionario/representacao.md#congresso_substituicoes) | sens. sindical | `autorizado_por` (identificacao), `registrado_por` (identificacao), `desfeita_por` (identificacao) |
| [congresso_sugestoes_ia](../dados/dicionario/representacao.md#congresso_sugestoes_ia) | identificacao | `conteudo` (nenhum), `pedida_por` (identificacao), `decidida_por` (identificacao) |
| [congresso_urnas](../dados/dicionario/representacao.md#congresso_urnas) | identificacao | `coordenador_nome` (identificacao), `ocorrencias` (nenhum) |
| [congresso_votacoes](../dados/dicionario/representacao.md#congresso_votacoes) | identificacao | `registrado_por` (identificacao), `desfeita_por` (identificacao) |
| [congresso_votacoes_vivo](../dados/dicionario/representacao.md#congresso_votacoes_vivo) | identificacao | `aberta_por` (identificacao), `fechada_por` (identificacao), `resultado` (nenhum) |
| [congresso_voto_participacoes](../dados/dicionario/representacao.md#congresso_voto_participacoes) | sens. sindical | _pela existência do registro_ |
| [congresso_votos_vivo](../dados/dicionario/representacao.md#congresso_votos_vivo) | sens. sindical | `participante_id` (sens. sindical) |

</details>

<sub>Titulares registrados no banco para estas tabelas: autores de destaques; candidatos a delegado da etapa seguinte; comissão; comissão de congressos; convidados de congressos; crianças filhas de participantes; delegados; delegados da entidade; delegados de congressos; delegados de congressos (votação aberta); delegados que assinam moções; delegados votantes; fiscais indicados pelas chapas; membros da mesa diretora; mesa da plenária; observadores; participantes de congressos; participantes de congressos (respostas anônimas); participantes do congresso; proponentes; proponentes de moções em congressos; relatores; relatores de congressos; responsáveis; responsáveis pelas resoluções; suplentes de congressos; usuários do sistema; usuários que registram a votação.</sub>

## Fluxos transversais

### Recursos de IA

O conteúdo vai à OpenAI (EUA) com `store: false`, só no momento do uso. Isso vale para: leitura de PDF/imagem (CAT, relações de desconto, notas, acordos, abastecimentos), redação (ofícios, atas, minutas, comunicados) e resenhas (ponto, relatórios da diretoria). A base legal é a do processo de origem. É transferência internacional (art. 33): exige cláusulas contratuais (DPA) com a OpenAI, a verificar na B2. A RIPD de saúde (B3) avalia se a CAT deve ser pseudonimizada antes do envio.

### Sistema legado (Bubble)

Até o desligamento, o Bubble ainda grava hospedagem, portal e anuênio, e guarda o histórico anterior à migração, inclusive votos com o eleitor. É preciso definir a data de desligamento e a eliminação dos dados lá. Os documentos do Pessoal continuam no CDN do Bubble.

## Suboperadores

| Suboperador | Papel | Localização | Processos |
|---|---|---|---|
| Supabase | Banco de dados, autenticação e arquivos | Dados no Brasil (AWS São Paulo, sa-east-1); empresa nos EUA | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10, P11, P12, P13, P14, P15, P16, P17 |
| Vercel | Hospedagem da aplicação e execução das funções | Funções em São Paulo (gru1); empresa e rede de borda nos EUA | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10, P11, P12, P13, P14, P15, P16, P17 |
| Sentry | Registro de erros (CPF mascarado, sem corpo de requisição) | União Europeia (Alemanha) | P01, P02, P03, P04, P05, P06, P07, P08, P09, P10, P11, P12, P13, P14, P15, P16, P17 |
| OpenAI | Recursos de IA: leitura de PDF/imagem e redação (store: false) | EUA | P01, P02, P05, P06, P07, P08, P09, P10, P11, P12, P13, P14, P15, P16, P17 |
| Brevo / Resend | Envio de e-mails transacionais | Brevo: União Europeia (França); Resend: EUA | P01, P02, P03, P04, P05, P07, P09, P10, P11, P12, P13, P15, P16, P17 |
| Telegram | Bot de avisos, aprovações e votação | Exterior | P05, P07, P09, P10, P11, P14, P16 |
| Cloudflare Turnstile | Verificação anti-robô nos formulários de acesso | EUA (rede global) | P04, P05, P16 |
| Serviços de push dos navegadores (Google, Apple, Mozilla) | Entrega de notificações push | EUA | P03, P15 |
| Bubble (sistema legado) | Sistema anterior; ainda grava hospedagem/portal/anuênio até o desligamento | EUA | P01, P10, P13 |
| CNJ (Diário de Justiça Eletrônico Nacional) | Fonte pública das publicações dos processos; recebe só o número do processo | Brasil | P09 |
| gov.br / ITI (ICP-Brasil) | Assinatura e validação de documentos | Brasil | P01, P07, P11 |

---

Cobertura: 351 de 351 tabelas com dado pessoal atribuídas a 17 processos.
