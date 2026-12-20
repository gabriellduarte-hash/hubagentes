import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./estilos.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { usarTema, useLoja } from "./loja";

const raiz = document.getElementById("raiz");
if (!raiz) throw new Error("Elemento #raiz não encontrado no index.html");

usarTema(useLoja.getState().tema);
createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
