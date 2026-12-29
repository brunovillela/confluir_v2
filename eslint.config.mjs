import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Service role só onde não há UM tenant: plataforma, proxy, auth pré-tenant,
// os ticks do agendador e o webhook do Telegram. Em código de tenant o certo
// é createAdminClient() (lê sob o JWT do tenant, com RLS) — onda 1, S10.
const PODEM_USAR_SERVICE_ROLE = [
  "src/proxy.ts",
  "src/lib/supabase/admin.ts",
  "src/lib/plataforma.ts",
  "src/lib/db/plataforma.ts",
  "src/lib/auth-diagnostico.ts",
  "src/lib/db/comunicacao.ts",
  "src/lib/db/comunicacao-mensagens.ts",
  // Envio do resumo de notícias a quem ligou o aviso: roda no tick da Comunicação.
  "src/lib/db/comunicacao-resumo-aviso.ts",
  // Registro dos e-mails (Gestão › E-mail): grava com a entidade explícita,
  // também no agendador, onde o cliente do tenant não serve.
  "src/lib/db/email-envios.ts",
  // Controles do e-mail (teto, cotas, bloqueios): lidos a cada envio, também no agendador.
  "src/lib/db/email-controles.ts",
  // Conta própria de e-mail da entidade: lida a cada envio (também no agendador) e pelo webhook.
  "src/lib/db/email-conta.ts",
  // Avisos do e-mail à Gestão: disparados no envio, no webhook e no agendador.
  "src/lib/db/email-avisos.ts",
  // Saldo do Brevo: conferido pelo agendador em todas as entidades.
  "src/lib/db/email-saldo.ts",
  "src/lib/db/filiacao-coletiva.ts",
  "src/lib/db/veiculos-avisos.ts",
  // Checklist do carro dedicado: pedido ao condutor no tick diário de veículos.
  "src/lib/db/veiculos-dedicados.ts",
  "src/lib/db/pendencias-lembrete.ts",
  "src/lib/db/vencimentos.ts",
  // Publicações dos processos do Jurídico: roda no tick, em todas as entidades.
  "src/lib/db/juridico-publicacoes-tick.ts",
  "src/lib/db/analitica.ts",
  "src/lib/db/resumo-semanal.ts",
  "src/lib/db/hospedagem-avaliacoes.ts",
  "src/lib/db/telegram.ts",
  // Confirmação do link único pelo bot: o webhook atende todas as entidades
  // e a tabela não tem política (o token carrega a entidade).
  "src/lib/db/votacao-telegram.ts",
  "src/lib/api-publica.ts",
  // Rotas do agente do controle de acesso: quem chama não tem sessão (token ca_…).
  "src/lib/acesso-agente.ts",
  "src/lib/acesso-pessoas.ts",
  "src/lib/db/webhooks.ts",
  "src/app/api/**",
  "src/app/admin/**",
];

// Guarda do padrão visual (onda 5 de design, 10/12/2026; regras em DESIGN.md).
// Aviso, não erro: aponta no editor e no `npm run lint` o que desfaz o padrão,
// sem travar quem precisa de uma exceção legítima (comente o porquê e use
// `// eslint-disable-next-line no-restricted-syntax`).
const PALETA_CRUA =
  /\b(?:text|bg|border|ring|outline|fill|stroke|from|via|to|divide|decoration)-(?:red|rose|pink|emerald|green|lime|teal|amber|yellow|orange|sky|blue|cyan|indigo|violet|purple|slate|gray|zinc|neutral|stone)-\d{2,3}\b/;
const MIUDO = /\btext-\[(?:[0-9]|10|11)px\]/;
const avisoClasse = (re, mensagem) => [
  { selector: `JSXAttribute[name.name='className'] Literal[value=${re}]`, message: mensagem },
  { selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=${re}]`, message: mensagem },
  { selector: `CallExpression[callee.name='cn'] Literal[value=${re}]`, message: mensagem },
];
const REGRAS_DESIGN = [
  {
    selector: "JSXOpeningElement[name.name='select']",
    message: "Use SelectNativo (components/ui/select-nativo) — o mesmo campo em todo o sistema (DESIGN.md).",
  },
  {
    selector: "JSXOpeningElement[name.name='textarea']",
    message: "Use Textarea (components/ui/textarea).",
  },
  {
    selector: "JSXOpeningElement[name.name='input']:has(JSXAttribute[name.name='type'][value.value=/^(text|email|search|tel|number|date)$/])",
    message: "Use Input (components/ui/input).",
  },
  {
    selector: "JSXOpeningElement[name.name='button']",
    message:
      "Use Button (components/ui/button): foco, desabilitado e área de toque. <button> cru só onde não parece botão (célula de calendário, ponto de carrossel, opção de lista) — com o porquê no disable.",
  },
  {
    selector: "JSXOpeningElement[name.name='table']",
    message: "Use Table (components/ui/table): texto de 13 px, hover, bordas e a dica de rolagem no celular.",
  },
  ...avisoClasse(PALETA_CRUA, "Cor da paleta crua do Tailwind: use os tokens (success/warning/error/info, -fg, muted…) — DESIGN.md › Camadas de cor."),
  ...avisoClasse(MIUDO, "Texto abaixo de 11 px: use text-2xs (11 px), o piso da interface."),
  {
    selector: "CallExpression[callee.name=/^(confirm|alert)$/], CallExpression[callee.object.name='window'][callee.property.name=/^(confirm|alert)$/]",
    message: "Nada de confirm()/alert() do navegador: confirmarEnvio/confirmar (components/ui/confirmacao) e ErroNoCampo.",
  },
  {
    selector:
      "JSXOpeningElement[name.name='Badge']:has(JSXAttribute[name.name='variant'][value.value='outline']):has(JSXAttribute[name.name='className'][value.value=/(success|warning|error|info|destructive)/])",
    message: 'Situação com cor: use a variante do Badge (variant="success" | "warning" | "info" | "error").',
  },
  {
    selector:
      "JSXOpeningElement[name.name='Alert']:has(JSXAttribute[name.name='className'][value.value=/\\b(border|bg|text)-(success|info|warning|error)\\b/])",
    message: 'Cor de Alert pela variante (variant="success" | "warning" | "info" | "error"), não por className.',
  },
  {
    selector: "JSXOpeningElement[name.name='Button'] > JSXAttribute[name.name='title']",
    message: 'Em Button, use dica="…" (Tooltip no mouse e no teclado) no lugar de title.',
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/supabase/admin",
              importNames: ["createServiceClient"],
              message:
                "createServiceClient ignora o RLS: use createAdminClient() em código de tenant. Só plataforma, proxy, ticks e webhook podem usá-lo (lista em eslint.config.mjs).",
            },
          ],
        },
      ],
    },
  },
  {
    files: PODEM_USAR_SERVICE_ROLE,
    rules: { "no-restricted-imports": "off" },
  },
  {
    files: ["src/app/**/*.tsx", "src/components/**/*.tsx"],
    ignores: [
      // Os próprios componentes base e a vitrine deles.
      "src/components/ui/**",
      "src/app/style-guide/**",
      // Telas fora do CSS do sistema (sem tokens) e o texto do manual.
      "src/app/global-error.tsx",
      "src/app/links/**",
      "src/mdx-components.tsx",
    ],
    rules: { "no-restricted-syntax": ["warn", ...REGRAS_DESIGN] },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
