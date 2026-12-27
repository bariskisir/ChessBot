import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./Card";
import panel from "../theme/shell.scss";
import board from "../theme/markers.scss";

function stylesheet(css: string) {
  const node = document.createElement("style");
  node.textContent = css;
  return node;
}

const host = document.createElement("div");
const shadow = host.attachShadow({ mode: "open" });
const container = document.createElement("div");
shadow.append(stylesheet(panel), container);
document.head.append(stylesheet(board));
document.body.append(host);
createRoot(container).render(createElement(App));
