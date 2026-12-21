import { redirect } from "next/navigation"

/**
 * O cadastro próprio de convidados deu lugar ao cadastro de fornecedores
 * (21/12/2026): o convidado externo se escolhe no Novo custeio e, se não
 * estiver lá, se cadastra em "Cadastrar convidado".
 */
export default function ConvidadosPage() {
  redirect("/painel/institucional/custeios/convidados/novo")
}
