import type { z } from "zod";

/**
 * Erro com mensagem para gente, não para máquina. `detalhes` lista cada problema
 * separadamente, para o HUD ou a IA anfitriã mostrarem um por linha.
 */
export class ErroHub extends Error {
  name = "ErroHub";
  readonly detalhes: readonly string[];

  constructor(mensagem: string, detalhes: readonly string[] = []) {
    super(detalhes.length ? `${mensagem}\n${detalhes.map((d) => `  - ${d}`).join("\n")}` : mensagem);
    this.detalhes = detalhes;
  }

  static deZod(mensagem: string, erro: z.ZodError): ErroHub {
    return new ErroHub(
      mensagem,
      erro.issues.map((i) => `${i.path.length ? i.path.join(".") : "(raiz)"}: ${i.message}`),
    );
  }
}
