/**
 * Demonstração do núcleo, sem IA: roda o exemplo da papelaria do começo ao fim,
 * fazendo o papel das IAs com entregas simuladas.
 *
 *   npm run demo                 instruções completas só da primeira tarefa
 *   npm run demo -- --completo   instruções completas de todas as tarefas
 *
 * Cada camada aparece com uma cor e uma etiqueta, para mostrar de onde veio cada parte.
 */
import { join } from "node:path";
import { styleText } from "node:util";
import {
  type Camada,
  decidir,
  entregar,
  type Execucao,
  iniciarExecucao,
  proximaEtapa,
  type Etapa,
  type TextoMontado,
  validarPlanta,
} from "../src/index";
import { carregarCatalogo, carregarEntradas, carregarPlanta, PASTA_EXEMPLOS } from "../src/node";

const completo = process.argv.includes("--completo");

type Cor = "cyan" | "yellow" | "magenta" | "red" | "green";
const COR: Record<Camada, Cor> = {
  receita: "cyan",
  empresa: "yellow",
  preferencias: "magenta",
  limites: "red",
  tarefa: "green",
};

const negrito = (t: string) => styleText("bold", t);
const apagado = (t: string) => styleText("dim", t);

function titulo(texto: string) {
  console.log(`\n${negrito(`━━ ${texto} ${"━".repeat(Math.max(4, 72 - texto.length))}`)}`);
}

function mostrar(montado: TextoMontado) {
  for (const secao of montado.secoes) {
    const barra = styleText(COR[secao.camada], "┃");
    const etiqueta = styleText([COR[secao.camada], "bold"], secao.camada.toUpperCase().padEnd(8));
    console.log(`${barra} ${etiqueta} ${negrito(secao.titulo)}`);
    for (const linha of secao.linhas) {
      for (const parte of linha.split("\n")) console.log(`${barra}          ${parte}`);
    }
  }
}

function simularEntrega(tarefa: Etapa): string {
  return (
    `[entrega simulada de "${tarefa.parte.titulo}", tentativa ${tarefa.tentativa}] ` +
    "Aqui a IA da parte escreveria o trabalho pedido."
  );
}

const catalogo = await carregarCatalogo();
const planta = await carregarPlanta(join(PASTA_EXEMPLOS, "papelaria.json"));
const entradas = await carregarEntradas(join(PASTA_EXEMPLOS, "papelaria.entradas.json"));

titulo(`Planta: ${planta.nome}`);
console.log(
  `${planta.fluxo.nos.filter((n) => n.tipo === "parte").length} partes · ${planta.fluxo.nos.length} blocos · ` +
    `${planta.fluxo.ligacoes.length} ligações · ${catalogo.size} receitas`,
);
const validacao = validarPlanta(planta, catalogo);
for (const p of validacao.problemas) console.log(`${p.nivel === "erro" ? "✖" : "⚠"} ${p.mensagem}`);
if (!validacao.plano) process.exit(1);
console.log(`${styleText("green", "✔")} Planta válida. Ordem: ${apagado(validacao.plano.ordem.join(" → "))}`);
console.log(
  `Camadas: ${(Object.keys(COR) as Camada[]).map((c) => styleText([COR[c], "bold"], c.toUpperCase())).join("  ")}`,
);

let ex: Execucao = iniciarExecucao(planta, entradas, catalogo, { id: "demo" });
let primeira = true;
let jaPediuAjuste = false;
let numero = 0;

for (let volta = 0; volta < 50; volta++) {
  const { execucao, resposta } = proximaEtapa(ex, catalogo);
  ex = execucao;

  if (resposta.tipo === "etapa") {
    const { etapa: tarefa } = resposta;
    numero++;
    titulo(`Etapa ${numero}: ${tarefa.parte.titulo} (receita ${tarefa.parte.nome}), tentativa ${tarefa.tentativa}`);
    if (primeira || completo) {
      console.log(apagado("Instruções (o que a IA da parte recebe como \"como trabalhar\"):"));
      mostrar(tarefa.instrucoes);
      console.log();
    } else {
      const linhas = tarefa.instrucoes.texto.split("\n").length;
      console.log(apagado(`Instruções: ${linhas} linhas (rode com --completo para ver todas).`));
    }
    console.log(apagado("Pedido desta tarefa:"));
    mostrar(tarefa.pedido);
    ex = entregar(ex, tarefa.no_id, simularEntrega(tarefa));
    console.log(`${styleText("green", "✔")} "${tarefa.parte.titulo}" entregue.`);
    primeira = false;
    continue;
  }

  if (resposta.tipo === "aguardando_aprovacao") {
    for (const pedido of resposta.aprovacoes) {
      titulo(`Aprovação: ${pedido.rotulo}`);
      console.log(`Entregue por ${pedido.de}:\n${apagado(pedido.conteudo)}`);
      if (!jaPediuAjuste) {
        const comentario = "Cite o prazo de entrega de 2 dias úteis em cada resposta.";
        ex = decidir(ex, pedido.no_id, "ajustar", comentario);
        console.log(`${styleText("yellow", "↺")} Usuário pediu ajuste: "${comentario}"`);
        jaPediuAjuste = true;
      } else {
        ex = decidir(ex, pedido.no_id, "aprovar");
        console.log(`${styleText("green", "✔")} Usuário aprovou.`);
      }
    }
    continue;
  }

  titulo("Execução concluída");
  for (const saida of resposta.saidas) {
    console.log(`${negrito(`▸ ${saida.rotulo}`)} ${apagado(`(${saida.formato})`)}\n  ${saida.conteudo}`);
  }
  break;
}
