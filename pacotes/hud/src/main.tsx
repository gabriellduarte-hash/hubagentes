import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./estilos.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

const raiz = document.getElementById("raiz");
if (!raiz) throw new Error("Elemento #raiz não encontrado no index.html");

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
