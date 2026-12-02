import { AlertaForaJornada } from "@/components/layout/alerta-fora-jornada"
import { AppHeader } from "@/components/layout/app-header"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { RegistroUsoPainel } from "@/components/layout/registro-uso-painel"
import { RegistrarSw } from "@/components/pwa/registrar-sw"
import { AjudaMenu } from "@/components/layout/ajuda-menu"
import { BuscaGlobal } from "@/components/layout/busca-global"
import { ContadoresHeader, ContadoresProvider } from "@/components/layout/contadores-header"
import { PerguntaFlutuante } from "@/components/layout/pergunta-flutuante"
import { TrilhaProvider } from "@/components/layout/trilha-rotulos"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { mapaAjuda } from "@/lib/ajuda/rota"
import { areasDaConta, requireSessaoPainel } from "@/lib/auth"
import { NOVIDADES } from "@/lib/novidades"
import { usuarioTemCaixa } from "@/lib/db/caixa"
import { usuarioTemCartao } from "@/lib/db/compras-pagamento"
import { ocupantesAtuais } from "@/lib/db/contas-funcao"
import { iaLigada } from "@/lib/db/ia-config"
import { contarNaoLidas } from "@/lib/db/notificacoes"
import { pendenciasCarimbadas, SEM_PENDENCIAS } from "@/lib/db/pendencias-carimbadas"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { urlFoto } from "@/lib/db/perfil"
import { jornadaDoUsuario } from "@/lib/db/pessoal-sst"
import { MODULOS, modulosPermitidos, podeAcessarModulo } from "@/lib/permissoes"

export default async function PainelLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const sessao = await requireSessaoPainel()
  const modulos = modulosPermitidos(sessao.permissoes)
  // Busca global (Ctrl+K): toda página que a pessoa pode abrir, inclusive as
  // subáreas ocultas do menu (só título, descrição, rota e ícone).
  const paginasDaBusca = MODULOS.filter((m) => podeAcessarModulo(sessao.permissoes, m)).map((m) => ({
    titulo: m.titulo,
    href: m.href,
    descricao: m.descricao,
    icone: m.icone,
  }))
  const contaFuncao = sessao.usuario.conta_funcao === true
  // Pendências: a conta mais cara do painel, NÃO esperada — vai como
  // promessa ao ContadoresProvider e o contador aparece quando resolve.
  const pendencias = pendenciasCarimbadas(sessao).catch(() => SEM_PENDENCIAS)
  const [areas, naoLidas, temCaixa, temCartao, organizacao, jornada, fotoUrl, ocupantes, perguntaIA] = await Promise.all([
    areasDaConta(),
    contarNaoLidas(sessao.usuario.id),
    usuarioTemCaixa(sessao.usuario.id),
    usuarioTemCartao(sessao.usuario.id),
    obterOrganizacao(),
    jornadaDoUsuario(sessao.usuario.id),
    urlFoto(typeof sessao.usuario.foto === "string" ? sessao.usuario.foto : null),
    contaFuncao ? ocupantesAtuais([sessao.usuario.id]) : Promise.resolve(null),
    iaLigada("painel.ajuda_flutuante").catch(() => false),
  ])
  // Conta de função (ex.: Recepção): no lugar do e-mail, quem está no posto —
  // lembrete de registrar a troca quando o nome não é o de quem está usando.
  const ocupante = ocupantes?.get(sessao.usuario.id)
  const outrasAreas = areas.filter((a) => a.href !== "/painel")
  const tenantNome =
    organizacao?.nomeFantasia ?? organizacao?.nomeRazao ?? null

  const usuario = {
    nome: String(
      sessao.usuario.nome_completo ??
        sessao.usuario.nome_guerra ??
        sessao.user.email ??
        "Usuário"
    ),
    email: contaFuncao
      ? ocupante
        ? `No posto: ${ocupante}`
        : "Ninguém registrado no posto"
      : String(sessao.usuario.email ?? sessao.user.email ?? ""),
    fotoUrl,
  }

  return (
    // Sino, caixa de entrada do cabeçalho e da home e selos das abas leem
    // do mesmo provedor — atualizam juntos.
    <ContadoresProvider pendencias={pendencias} naoLidas={naoLidas}>
      <SidebarProvider>
        <RegistrarSw />
        <AppSidebar
          usuario={usuario}
          modulos={modulos}
          outrasAreas={outrasAreas}
          temCaixa={temCaixa}
          temCartao={temCartao}
          tenantNome={tenantNome}
        />
        <SidebarInset>
          <TrilhaProvider>
            {/* Header e alerta grudam JUNTOS, como um bloco só. Cada um sticky
                por conta própria fixava os dois em top-0 e o alerta cobria o
                cabeçalho — texto por cima de texto assim que a página rolava. */}
            <div className="bg-background sticky top-0 z-(--z-sticky)">
              <AppHeader
                acoes={
                  <>
                    <BuscaGlobal paginas={paginasDaBusca} />
                    <AjudaMenu mapa={mapaAjuda()} novidadeId={NOVIDADES[0].id} novidadeTitulo={NOVIDADES[0].titulo} perguntaIA={perguntaIA} />
                    <ContadoresHeader />
                  </>
                }
              />
              <AlertaForaJornada dias={jornada} />
              {jornada.length > 0 && <RegistroUsoPainel />}
            </div>
            {/* Folga no fim: o ícone do Pergunte à IA não cobre o último botão da página. */}
            <div className={`flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6 ${perguntaIA ? "pb-16 md:pb-16 print:pb-0" : ""}`}>
              {children}
            </div>
            {perguntaIA && <PerguntaFlutuante />}
          </TrilhaProvider>
        </SidebarInset>
      </SidebarProvider>
    </ContadoresProvider>
  )
}
