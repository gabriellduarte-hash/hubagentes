import { analisarPlanta, type Planta } from "@hubagentes/nucleo";
import bruto from "../../../nucleo/exemplos/papelaria.json";

export const plantaExemplo: Planta = analisarPlanta(bruto, "papelaria.json");
