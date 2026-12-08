/**
 * Etapa 29 (wireframe v0.2, §4.3): o que o campo da conversa entende além do pedido.
 * - "@Patch faça X": o pedido vai só para o Patch (a execução roda só com ele);
 * - "mude o plano: …": a equipe propõe um roteiro novo e, confirmado, ele vira o fluxo da tarefa.
 */
import type { Agente, Roteiro } from "@hubagentes/nucleo";

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** "@Patch, faça X" → o Patch e "faça X". O nome mais longo ganha ("@Ana Júlia" antes de "@Ana"). */
export function mencaoDoTexto(texto: string, agentes: readonly Agente[]): { agente: Agente; resto: string } | undefined {
  const comeco = texto.trimStart();
  if (!comeco.startsWith("@")) return undefined;
  const depois = comeco.slice(1);
  const alvo = normalizar(depois);
  const porTamanho = [...agentes].sort((a, b) => b.nome.length - a.nome.length);
  for (const agente of porTamanho) {
    const nome = normalizar(agente.nome.trim());
    if (!nome || !alvo.startsWith(nome)) continue;
    const seguinte = alvo.charAt(nome.length);
    if (seguinte && !/[\s,:;.!?-]/.test(seguinte)) continue;
    const resto = depois.slice(agente.nome.trim().length).replace(/^[\s,:;.!?-]+/, "");
    return { agente, resto };
  }
  return undefined;
}

/**
 * Enquanto a pessoa digita "@pa", os agentes que combinam: os da tarefa primeiro, depois o resto
 * da equipe. Sem "@" no começo (ou já com espaço depois do nome), nada.
 */
export function sugestoesDeMencao(texto: string, agentes: readonly Agente[], daTarefa: readonly string[]): Agente[] {
  const achado = /^@(\S*)$/.exec(texto.trimStart());
  if (!achado) return [];
  const prefixo = normalizar(achado[1] ?? "");
  const combinam = agentes.filter((a) => normalizar(a.nome).startsWith(prefixo));
  return [...combinam.filter((a) => daTarefa.includes(a.id)), ...combinam.filter((a) => !daTarefa.includes(a.id))].slice(0, 6);
}

/** "mude o plano: Byte faz a tabela antes" → "Byte faz a tabela antes". Também "mudar o plano", "muda o plano". */
export function pedidoDeMudarPlano(texto: string): string | undefined {
  const achado = /^\s*mud(?:e|ar|a)\s+o\s+plano\s*[:,\-–—]?\s*([\s\S]*)$/i.exec(texto);
  const resto = achado?.[1]?.trim();
  return resto ? resto : undefined;
}

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Sem IA para montar o plano novo, o roteiro pelas palavras teria uma etapa só. Se o pedido cita
 * agentes da equipe ("o Byte monta a tabela e o Hex revisa"), cada um vira uma etapa, na ordem
 * em que aparece, com o trecho dele como descrição. Os envios por e-mail do roteiro ficam no fim.
 * `agentes`: a equipe e os personagens do catálogo que ainda não estão nela (o plano os chama).
 */
export function roteiroPelosNomes(roteiro: Roteiro, texto: string, agentes: readonly Pick<Agente, "nome" | "arquetipo">[]): Roteiro {
  const alvo = normalizar(texto);
  // Todas as vezes que cada nome aparece (o "Ana" de "Ana Júlia" é da Ana Júlia, não da Ana).
  const todas = agentes.flatMap((agente) => {
    const nome = normalizar(agente.nome.trim());
    if (!nome) return [];
    const busca = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapar(nome)})(?=$|[^\\p{L}\\p{N}])`, "gu");
    return [...alvo.matchAll(busca)].map((m) => ({ agente, pos: m.index + m[1]!.length, fim: m.index + m[0].length }));
  });
  const livres = todas.filter((x) => !todas.some((y) => y !== x && y.pos <= x.pos && y.fim >= x.fim && y.fim - y.pos > x.fim - x.pos));
  // Cada agente uma vez, onde aparece primeiro.
  const achados = livres
    .sort((a, b) => a.pos - b.pos)
    .filter((x, i, lista) => lista.findIndex((y) => y.agente === x.agente) === i);
  if (!achados.length) return roteiro;
  const fazer = achados.slice(0, 8).map(({ agente, pos }, i, lista) => {
    const trecho = texto
      .slice(pos, lista[i + 1]?.pos ?? texto.length)
      .replace(/[\s,;:.–—-]+(?:e\s+depois|depois|então|e)?(?:\s+(?:o|a|os|as))?\s*$/i, "")
      .trim();
    return {
      tipo: "fazer" as const,
      descricao: trecho || `${agente.nome} faz a sua parte`,
      para: [],
      anexar: [],
      cargo: agente.arquetipo,
      ...(i > 0 ? { depende_de: [i] } : {}),
    };
  });
  const envios = roteiro.etapas.filter((e) => e.tipo === "enviar_email");
  return { ...roteiro, etapas: [...fazer, ...envios].slice(0, 8) };
}
