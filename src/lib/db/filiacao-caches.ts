import "server-only"

import { invalidarCacheChurn } from "@/lib/db/churn"
import { invalidarCacheAtivos } from "@/lib/db/filiacao-ativos"
import { invalidarCacheCadastrosPendentes } from "@/lib/db/filiacao-cadastros-pendentes"
import { invalidarCacheDuplicidades } from "@/lib/db/filiacao-duplicidades"
import { invalidarCacheInadimplencia } from "@/lib/db/filiacao-inadimplencia"
import { invalidarCacheRelatorios } from "@/lib/db/filiacao-relatorios"
import { invalidarCacheFontes } from "@/lib/db/fontes"

/**
 * Limpa TODOS os caches derivados dos cadastros e vínculos da Filiação (revisão
 * da Filiação, item 22). Cada tela limpava um pedaço — e Duplicidades e
 * Relatórios nunca eram limpos —, então corrigir um CPF, unir cadastros ou
 * mexer num vínculo deixava as outras telas erradas por até 10 minutos. Toda
 * ação que muda cadastro, condição ou vínculo chama esta função. São caches em
 * memória: limpar é barato; a próxima leitura refaz.
 */
export function invalidarCachesDaFiliacao(): void {
  invalidarCacheAtivos()
  invalidarCacheCadastrosPendentes()
  invalidarCacheFontes()
  invalidarCacheChurn()
  invalidarCacheDuplicidades()
  invalidarCacheRelatorios()
  invalidarCacheInadimplencia()
}
