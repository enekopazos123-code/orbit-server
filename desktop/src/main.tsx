import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/global.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("No se encontró el elemento raíz de Orbit.");
}

createRoot(container).render(<App />);
