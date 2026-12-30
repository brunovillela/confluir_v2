import type { Metadata } from "next";
import Link from "next/link";
import { ChartColumn, FileSignature, Gavel, ListChecks, Scale, Send } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { GRADE_INDICADORES, TileIndicador } from "@/components/graficos/tile";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CartaoArea, GRADE_AREAS } from "@/components/cartao-area";
import { requirePermissao } from "@/lib/auth";
import {
  contarReembolsosAguardando,
  indicadoresHomologacoes,
  indicadoresProcessos,
} from "@/lib/db/juridico";
import { resumoEncaminhamentos } from "@/lib/db/juridico-encaminhamentos";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";

export const metadata: Metadata = { title: "Jurídico — Confluir" };

export default async function JuridicoPage() {
  await requirePermissao("juridico_geral", [
    "juridico_gestao",
    "juridico_homologacoes",
  ]);

  const [ind, proc, reembolsosAguardando, enc] = await Promise.all([
    indicadoresHomologacoes(),
    indicadoresProcessos(),
    contarReembolsosAguardando(),
    resumoEncaminhamentos(),
  ]);
  const encAFazer = enc ? enc.sem_autorizacao + enc.a_enviar + enc.sem_retorno : 0;
  const maiorMotivo = Math.max(1, ...ind.porMotivo.map((m) => m.total));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CabecalhoPagina titulo="Jurídico">
          Homologações de rescisão, processos e encaminhamentos a escritórios
        </CabecalhoPagina>
        <Button asChild>
          <Link href="/painel/juridico/homologacoes">
            <FileSignature />
            Ver homologações
          </Link>
        </Button>
      </div>

      {/* Áreas do módulo */}
      <div>
        <h2 className="mb-3 text-sm font-medium">Áreas</h2>
        <div className={GRADE_AREAS}>
          <CardArea
            icone={FileSignature}
            titulo="Homologações"
            descricao="Rescisões trabalhistas homologadas pelo sindicato"
            indicador={`${ind.total.toLocaleString("pt-BR")} ${ind.total === 1 ? "registro" : "registros"}`}
            href="/painel/juridico/homologacoes"
          />
          <CardArea
            icone={Gavel}
            titulo="Processos"
            descricao="Ações judiciais acompanhadas pelo sindicato"
            indicador={
              !proc.disponivel
                ? "Configurar"
                : `${proc.total.toLocaleString("pt-BR")} ${proc.total === 1 ? "processo" : "processos"}`
            }
            href="/painel/juridico/processos"
          />
          <CardArea
            icone={Send}
            titulo="Encaminhamentos"
            descricao="Pessoas enviadas a escritórios de advocacia"
            indicador={
              !enc
                ? "Configurar"
                : encAFazer > 0
                  ? `${encAFazer} esperando a equipe`
                  : `${enc.total.toLocaleString("pt-BR")} ${enc.total === 1 ? "registro" : "registros"}`
            }
            href="/painel/juridico/encaminhamentos"
          />
          <CardArea
            icone={ChartColumn}
            titulo="Painel político"
            descricao="Rescisões, irregularidades e ações por empregador"
            indicador="Por período"
            href="/painel/juridico/politico"
          />
        </div>
      </div>

      {/* Indicadores — Homologações */}
      <div className={GRADE_INDICADORES}>
        <TileIndicador
          rotulo="Homologações"
          valor={ind.total}
          href="/painel/juridico/homologacoes"
        />
        <TileIndicador
          rotulo={`Em ${ind.ano}`}
          valor={ind.noAno}
          href={`/painel/juridico/homologacoes?ano=${ind.ano}`}
        />
        <TileIndicador
          rotulo="De não-filiados"
          valor={ind.naoFiliados}
          nota={pct(ind.naoFiliados, ind.total)}
          href="/painel/juridico/homologacoes?filiacao=nao_filiados"
        />
        <TileIndicador
          rotulo="De filiados"
          valor={ind.total - ind.naoFiliados}
          nota={pct(ind.total - ind.naoFiliados, ind.total)}
          href="/painel/juridico/homologacoes?filiacao=filiados"
        />
      </div>

      {/* Indicadores — Processos */}
      {proc.disponivel && proc.total > 0 && (
        <div className={GRADE_INDICADORES}>
          <TileIndicador
            rotulo="Processos"
            valor={proc.total}
            href="/painel/juridico/processos"
          />
          <TileIndicador
            rotulo="Em andamento"
            valor={proc.emAndamento}
            href="/painel/juridico/processos?andamento=abertos"
          />
          <TileIndicador
            rotulo="Finalizados"
            valor={proc.finalizados}
            href="/painel/juridico/processos?andamento=finalizados"
          />
          <TileIndicador
            rotulo="Coletivos"
            valor={proc.coletivos}
            href="/painel/juridico/processos?natureza=coletivo"
          />
        </div>
      )}

      {ind.total === 0 && (
        <Alert variant="warning">
          <AlertDescription>
            {/* Se a listagem também estiver vazia, pode faltar supabase/juridico.sql. */}
            Nenhuma homologação encontrada. Se a listagem também estiver vazia,
            avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      {reembolsosAguardando > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            <strong>{reembolsosAguardando.toLocaleString("pt-BR")}</strong>{" "}
            {reembolsosAguardando === 1
              ? "reembolso aguardando aprovação"
              : "reembolsos aguardando aprovação"}
            .{" "}
            <Link
              href="/painel/juridico/reembolsos"
              className="font-medium underline"
            >
              Ver a fila
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {/* Distribuição por motivo */}
      {ind.porMotivo.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardContent>
              <p className="mb-3 flex items-center gap-2 text-sm font-medium">
                <ListChecks className="text-muted-foreground size-4" />
                Homologações por motivo
              </p>
              <ul className="grid gap-2">
                {ind.porMotivo.map((m) => (
                  <li key={m.motivo} className="grid gap-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <Link
                        href={`/painel/juridico/homologacoes?motivo=${encodeURIComponent(m.motivo)}`}
                        className="line-clamp-1 hover:underline"
                      >
                        {m.motivo}
                      </Link>
                      <span className="text-muted-foreground tabular-nums">
                        {m.total.toLocaleString("pt-BR")}
                      </span>
                    </div>
                    <div
                      className="bg-muted h-1.5 overflow-hidden rounded-full"
                      role="presentation"
                    >
                      <div
                        className="bg-primary h-full rounded-full"
                        style={{ width: `${(m.total / maiorMotivo) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}

function pct(parte: number, total: number): string | undefined {
  if (!total) return undefined;
  return `${((parte / total) * 100).toFixed(1).replace(".", ",")}% do total`;
}


function CardArea({
  icone,
  titulo,
  descricao,
  indicador,
  href,
  emBreve,
}: {
  icone: typeof Scale;
  titulo: string;
  descricao: string;
  indicador: string;
  href?: string;
  emBreve?: boolean;
}) {
  return (
    <CartaoArea
      icone={icone}
      titulo={titulo}
      descricao={descricao}
      indicador={indicador}
      href={href}
      emBreve={emBreve}
    />
  );
}
