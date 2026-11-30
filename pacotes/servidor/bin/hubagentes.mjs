#!/usr/bin/env node
// Lança o hub direto do TypeScript, sem passo de compilação: o tsx traduz na hora.
// É este arquivo que as IAs iniciam: node .../pacotes/servidor/bin/hubagentes.mjs mcp
import { register } from "tsx/esm/api";

register();
await import("../src/cli.ts");
