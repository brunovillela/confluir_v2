import { Badge } from "@/components/ui/badge"
import { hojeSP } from "@/lib/db/comum"
import { estadoDoTermino, SELO_VERSAO, type SituacaoVersao } from "@/lib/documentos-constantes"
import { formatarData } from "@/lib/formato"

export function SeloVersao({ situacao }: { situacao: SituacaoVersao }) {
  const s = SELO_VERSAO[situacao]
  return <Badge variant={s.tom}>{s.rotulo}</Badge>
}

/** Validade do arquivo vigente (alvará, certidão): vencida, a vencer ou até quando. */
export function Validade({ termino, semVigencia }: { termino: string | null; semVigencia: boolean }) {
  if (semVigencia) return <span className="text-muted-foreground">Indeterminada</span>
  if (!termino) return <span className="text-muted-foreground">Não informada</span>
  const estado = estadoDoTermino(termino, semVigencia, hojeSP())
  if (estado === "vencida") return <Badge variant="error">Venceu em {formatarData(termino)}</Badge>
  if (estado === "a_vencer") return <Badge variant="warning">Vence em {formatarData(termino)}</Badge>
  return <span>Até {formatarData(termino)}</span>
}
