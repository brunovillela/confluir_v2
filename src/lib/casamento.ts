/**
 * Chaves para achar o cadastro de uma linha de lista externa (relação de
 * pagamentos das Receitas, lista de trabalhadores): os dois lados — o que veio
 * no arquivo e o que está no banco — passam pela mesma função, para casarem
 * do mesmo jeito em toda tela. Seguro para o client.
 */

/** Nome sem acento, em maiúsculas, espaços colapsados: "José  da Silva" → "JOSE DA SILVA". */
export function chaveNome(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim()
}

/** Matrícula na fonte: só letras e números, sem zeros à esquerda ("0012.345-6" → "123456"). */
export function chaveMatricula(v: string | null | undefined): string {
  return String(v ?? "")
    .replace(/[^0-9a-z]/gi, "")
    .replace(/^0+/, "")
    .toUpperCase()
}

const PARTICULAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"])

/** Palavra do nome numa grafia "fonética" leve: Sousa = Souza, Vitória = Victória, Luiz = Luis. */
function palavraFonetica(p: string): string {
  return p
    .replace(/PH/g, "F")
    .replace(/TH/g, "T")
    .replace(/CT/g, "T")
    .replace(/Y/g, "I")
    .replace(/W/g, "V")
    .replace(/Z/g, "S")
    .replace(/(.)\1+/g, "$1")
}

function palavrasDoNome(s: string | null | undefined): string[] {
  return chaveNome(s)
    .replace(/[^A-Z ]/g, " ")
    .split(" ")
    .filter((p) => p.length > 1 && !PARTICULAS.has(p))
    .map(palavraFonetica)
}

/**
 * Os dois nomes podem ser da mesma pessoa? Exige o mesmo primeiro nome e mais
 * um sobrenome em comum, tolerando grafia (Sousa/Souza) e "de" a mais ou a
 * menos. Serve de trava: a matrícula da relação casou com um cadastro cujo
 * nome não tem nada a ver com o da linha → a matrícula não decide. Nome vazio
 * em qualquer lado não trava (true).
 */
export function nomesCompativeis(a: string | null | undefined, b: string | null | undefined): boolean {
  const pa = palavrasDoNome(a)
  const pb = palavrasDoNome(b)
  if (pa.length === 0 || pb.length === 0) return true
  if (pa[0] !== pb[0]) return false
  if (pa.length === 1 || pb.length === 1) return true
  const resto = new Set(pb.slice(1))
  return pa.slice(1).some((p) => resto.has(p))
}
