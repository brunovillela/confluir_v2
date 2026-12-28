import type { ResumoDaMudanca } from "@/lib/db/documentos-regras"

/** O que uma mudança das regras altera e quantos documentos ela atinge. */
export function ResumoMudanca({ resumo }: { resumo: ResumoDaMudanca }) {
  const { mudancas, atingidos, total } = resumo
  return (
    <section className="grid gap-2 rounded-md border p-4 text-sm">
      <h2 className="font-semibold">O que muda nas regras</h2>
      {mudancas.length === 0 ? (
        <p className="text-muted-foreground">Nenhuma regra muda: é só correção de texto, e os outros documentos não são atingidos.</p>
      ) : (
        <>
          <ul className="list-disc pl-5">
            {mudancas.map((m) => (
              <li key={m.texto}>{m.texto}</li>
            ))}
          </ul>
          <p>
            {total === 0
              ? "Ainda não há outros documentos controlados em vigor."
              : atingidos === 0
                ? "Nenhum documento em vigor precisa de revisão por causa desta mudança."
                : `${atingidos === 1 ? "1 documento em vigor precisará" : `${atingidos} documentos em vigor precisarão`} de revisão no prazo das regras. ${atingidos === 1 ? "Ele continua" : "Eles continuam"} valendo até lá.`}
          </p>
        </>
      )}
    </section>
  )
}
