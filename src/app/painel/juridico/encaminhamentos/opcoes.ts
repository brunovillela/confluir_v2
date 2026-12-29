import "server-only"

import { listarFornecedores } from "@/lib/db/compras"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { comPessoasAtuais } from "@/lib/db/opcoes-pessoas"
import { listarUsuariosAtivos } from "@/lib/db/veiculos"

import type { OpcoesEncaminhamento } from "./formularios"

type Atual = { responsavel_id: string | null; empregador_id: string | null; empregador: string | null }

/** Listas do formulário; quem já está escolhido continua na lista mesmo se saiu do cadastro ativo. */
export async function opcoesDoFormulario(atual?: Atual): Promise<OpcoesEncaminhamento> {
  const [fornecedores, fontes, ativos] = await Promise.all([listarFornecedores(), listarFontesPagadoras(), listarUsuariosAtivos()])
  const responsaveis = await comPessoasAtuais(ativos, [atual?.responsavel_id ?? null])
  const empregadores = fontes.map((f) => ({ id: f.id, rotulo: f.nome_fantasia ?? f.nome_razao ?? "(sem nome)" }))
  if (atual?.empregador_id && !empregadores.some((e) => e.id === atual.empregador_id)) {
    empregadores.push({ id: atual.empregador_id, rotulo: atual.empregador ?? "(sem nome)" })
  }
  return {
    escritorios: fornecedores.map((f) => ({ id: f.id, nome: f.nome, cnpj_cpf: f.cnpj_cpf, razao: f.nome_razao ?? null, bloqueado: f.bloqueado })),
    empregadores,
    responsaveis: responsaveis.map((u) => ({ id: u.id, nome: u.nome })),
  }
}
