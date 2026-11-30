/**
 * Demonstração do núcleo, sem IA: roda o exemplo da papelaria do começo ao fim,
 * fazendo o papel da IA anfitriã com entregas simuladas.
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
  cargo: "cyan",
  empresa: "yellow",
  agente: "magenta",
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
    `[entrega simulada de ${tarefa.agente.nome}, tentativa ${tarefa.tentativa}] ` +
    "Aqui a IA anfitriã escreveria o trabalho pedido."
  );
}

const catalogo = await carregarCatalogo();
const planta = await carregarPlanta(join(PASTA_EXEMPLOS, "papelaria.json"));
const entradas = await carregarEntradas(join(PASTA_EXEMPLOS, "papelaria.entradas.json"));

titulo(`Planta: ${planta.nome}`);
console.log(
  `${planta.agentes.length} agentes · ${planta.fluxo.nos.length} blocos · ` +
    `${planta.fluxo.ligacoes.length} ligações · catálogo com ${catalogo.size} cargos`,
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
    titulo(`Etapa ${numero}: ${tarefa.agente.nome} (${tarefa.agente.cargo}), tentativa ${tarefa.tentativa}`);
    if (primeira || completo) {
      console.log(apagado("Instruções do agente (o que a IA anfitriã recebe como \"quem você é\"):"));
      mostrar(tarefa.instrucoes);
      console.log();
    } else {
      const linhas = tarefa.instrucoes.texto.split("\n").length;
      console.log(apagado(`Instruções do agente: ${linhas} linhas (rode com --completo para ver todas).`));
    }
    console.log(apagado("Pedido desta tarefa:"));
    mostrar(tarefa.pedido);
    ex = entregar(ex, tarefa.no_id, simularEntrega(tarefa));
    console.log(`${styleText("green", "✔")} ${tarefa.agente.nome} entregou.`);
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
