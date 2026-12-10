import type { Metadata } from "next";
import Link from "next/link";
import {
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardList,
  HeartPulse,
  MapPin,
  MessagesSquare,
  ShieldCheck,
  Siren,
  Stethoscope,
  Users,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { GRADE_INDICADORES, TileIndicador } from "@/components/graficos/tile";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CartaoArea, GRADE_AREAS } from "@/components/cartao-area";
import { requirePermissao } from "@/lib/auth";
import { contagensAtendimento } from "@/lib/db/atendimentos";
import { pedidosSaudeAguardando } from "@/lib/db/portal-atendimentos";
import { resumoSaude } from "@/lib/db/saude";
import { podeAcessar } from "@/lib/permissoes";
import { formatarData } from "@/lib/formato";
import { CabecalhoPagina } from "@/components/cabecalho-pagina";

export const metadata: Metadata = { title: "Saúde — Confluir" };

export default async function SaudePage() {
  const sessao = await requirePermissao("saude_cat", ["saude_atendimento", "saude_gestao"]);
  // Pedidos de saúde do portal (RIPD de saúde, R2): só a equipe de saúde os
  // lê, em Filiados → Atendimentos, filtrados para ela.
  const lePedidos = podeAcessar(sessao.permissoes, "saude_atendimento", ["saude_gestao"]);

  const [
    resumo,
    { atendimentos, assistidos, agendamentos, profissionais, cipa },
    pedidosPortal,
  ] = await Promise.all([
    resumoSaude(),
    contagensAtendimento(),
    lePedidos ? pedidosSaudeAguardando() : Promise.resolve(null),
  ]);
  const maiorAno = Math.max(1, ...resumo.porAno.map((a) => a.total));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CabecalhoPagina titulo="Saúde">
          Comunicações de acidente de trabalho, atendimentos e CIPA
        </CabecalhoPagina>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/painel/saude/indicadores">
              <BarChart3 />
              Painel analítico
            </Link>
          </Button>
          <Button asChild>
            <Link href="/painel/saude/cat">
              <ClipboardList />
              Ver CATs
            </Link>
          </Button>
        </div>
      </div>

      {/* Áreas do módulo */}
      <div>
        <h2 className="mb-3 text-sm font-medium">Áreas</h2>
        <div className={GRADE_AREAS}>
          <CardArea
            icone={ClipboardList}
            titulo="CAT"
            descricao="Comunicações de acidente de trabalho"
            indicador={`${resumo.total.toLocaleString("pt-BR")} registros`}
            href="/painel/saude/cat"
          />
          <CardArea
            icone={Stethoscope}
            titulo="Atendimentos"
            descricao="Registro de atendimentos e relatório clínico"
            indicador={
              atendimentos === null
                ? "Configurar"
                : `${atendimentos.toLocaleString("pt-BR")} ${atendimentos === 1 ? "registro" : "registros"}`
            }
            href="/painel/saude/atendimentos"
          />
          {lePedidos && (
            <CardArea
              icone={MessagesSquare}
              titulo="Pedidos do portal"
              descricao="Pedidos de saúde feitos pelos filiados no portal"
              indicador={
                pedidosPortal === null
                  ? "Configurar"
                  : `${pedidosPortal.toLocaleString("pt-BR")} esperando a equipe`
              }
              href="/painel/filiados/atendimentos?situacao=abertas&assunto=saude"
            />
          )}
          <CardArea
            icone={Users}
            titulo="Assistidos"
            descricao="Pessoas acompanhadas pelo serviço"
            indicador={
              assistidos === null
                ? "Configurar"
                : `${assistidos.toLocaleString("pt-BR")} ${assistidos === 1 ? "cadastro" : "cadastros"}`
            }
            href="/painel/saude/assistidos"
          />
          <CardArea
            icone={CalendarDays}
            titulo="Agenda"
            descricao="Atendimentos agendados"
            indicador={
              agendamentos === null
                ? "Configurar"
                : `${agendamentos.toLocaleString("pt-BR")} ${agendamentos === 1 ? "agendamento" : "agendamentos"}`
            }
            href="/painel/saude/agenda"
          />
          <CardArea
            icone={Stethoscope}
            titulo="Profissionais e tipos"
            descricao="Quem atende, de qual especialidade"
            indicador={
              profissionais === null
                ? "Configurar"
                : `${profissionais.toLocaleString("pt-BR")} ${profissionais === 1 ? "profissional" : "profissionais"}`
            }
            href="/painel/saude/profissionais"
          />
          <CardArea
            icone={ShieldCheck}
            titulo="CIPA"
            descricao="Reuniões nas empresas, representação e pauta"
            indicador={
              cipa === null
                ? "Configurar"
                : `${cipa.toLocaleString("pt-BR")} ${cipa === 1 ? "convite" : "convites"}`
            }
            href="/painel/saude/cipa"
          />
        </div>
      </div>

      {/* Indicadores macro */}
      <div className={GRADE_INDICADORES}>
        <TileIndicador
          rotulo="CATs registradas"
          valor={resumo.total}
          href="/painel/saude/cat"
        />
        <TileIndicador
          rotulo="Com afastamento"
          valor={resumo.comAfastamento}
          nota={pct(resumo.comAfastamento, resumo.total)}
          href="/painel/saude/cat?afastamento=sim"
        />
        <TileIndicador
          rotulo="Com internação"
          valor={resumo.comInternacao}
          nota={pct(resumo.comInternacao, resumo.total)}
          href="/painel/saude/cat?internacao=sim"
        />
        <TileIndicador
          rotulo="Óbitos"
          valor={resumo.obitos}
          tom={resumo.obitos > 0 ? "atencao" : "normal"}
          href="/painel/saude/cat?obito=sim"
        />
      </div>

      <div className={GRADE_INDICADORES}>
        <TileIndicador rotulo="Empresas envolvidas" valor={resumo.empregadores} />
        <TileIndicador
          rotulo="Acidente mais recente"
          valor={
            resumo.ultimoAcidente ? formatarData(resumo.ultimoAcidente) : "—"
          }
        />
        {resumo.porTipo.slice(0, 2).map((t) => (
          <TileIndicador
            key={t.rotulo}
            rotulo={t.rotulo}
            valor={t.total}
            nota={pct(t.total, resumo.total)}
          />
        ))}
      </div>

      {!resumo.disponivel && (
        <Alert variant="warning">
          <AlertDescription>
            {/* Falta aplicar supabase/saude-cat-schema.sql. */}
            O registro de CATs ainda não está ativado nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      {/* Distribuições */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardContent>
            <p className="mb-3 flex items-center gap-2 text-sm font-medium">
              <CalendarDays className="text-muted-foreground size-4" />
              Acidentes por ano
            </p>
            {resumo.porAno.length === 0 ? (
              <p className="text-muted-foreground text-sm">Sem dados.</p>
            ) : (
              <ul className="grid gap-2">
                {resumo.porAno.map((a) => (
                  <li key={a.ano} className="grid gap-1">
                    <div className="flex items-baseline justify-between text-sm">
                      <Link
                        href={`/painel/saude/cat?ano=${a.ano}`}
                        className="tabular-nums hover:underline"
                      >
                        {a.ano}
                      </Link>
                      <span className="text-muted-foreground tabular-nums">
                        {a.total.toLocaleString("pt-BR")}
                      </span>
                    </div>
                    <div
                      className="bg-muted h-1.5 overflow-hidden rounded-full"
                      role="presentation"
                    >
                      <div
                        className="bg-primary h-full rounded-full"
                        style={{ width: `${(a.total / maiorAno) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <ListaTop
          icone={Building2}
          titulo="Empresas com mais CATs"
          itens={resumo.topEmpregadores}
          href={(nome) => `/painel/saude/cat?busca=${encodeURIComponent(nome)}`}
        />
        <ListaTop
          icone={MapPin}
          titulo="Municípios com mais CATs"
          itens={resumo.topMunicipios}
          href={(nome) =>
            `/painel/saude/cat?municipio=${encodeURIComponent(nome)}`
          }
        />
      </div>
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
  icone: typeof HeartPulse;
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

function ListaTop({
  icone: Icone,
  titulo,
  itens,
  href,
}: {
  icone: typeof Siren;
  titulo: string;
  itens: { nome: string; total: number }[];
  href: (nome: string) => string;
}) {
  return (
    <Card>
      <CardContent>
        <p className="mb-3 flex items-center gap-2 text-sm font-medium">
          <Icone className="text-muted-foreground size-4" />
          {titulo}
        </p>
        {itens.length === 0 ? (
          <p className="text-muted-foreground text-sm">Sem dados.</p>
        ) : (
          <ul className="grid gap-1.5">
            {itens.map((i) => (
              <li
                key={i.nome}
                className="flex items-baseline justify-between gap-3 text-sm"
              >
                <Link
                  href={href(i.nome)}
                  className="line-clamp-1 hover:underline"
                >
                  {i.nome}
                </Link>
                <span className="text-muted-foreground tabular-nums">
                  {i.total.toLocaleString("pt-BR")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
