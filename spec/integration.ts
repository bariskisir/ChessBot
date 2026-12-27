import { chromium, expect, type Page } from "@playwright/test";
import { compile } from "sass";
import { resolve } from "node:path";
import { Chess } from "chess.js";
import { engines } from "../extension/search/catalog";
import { DEFAULT_SETTINGS } from "../extension/preferences/schema";
import { html } from "./demo";

const dist = resolve("dist");
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  args: ["--disable-extensions-except=" + dist, "--load-extension=" + dist],
  viewport: { width: 1000, height: 720 },
});
const failures: string[] = [];
const css = compile("spec/board.scss").css;
const chess = "https://www.chess.com/play/computer";
const lichess = "https://lichess.org/abcd1234/white";
const promote = chess + "?test=promotion";
const flip = lichess + "?test=flipped";
const race = chess + "?test=arena";
const timeout = "https://www.chess.com/game/live/1";
const result = chess + "?test=end";
const puzzle = "https://lichess.org/training/fixture";
const later = chess + "?test=double";
const named = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const settings = (page: Page) => named(page, "Advanced settings").click();
const ui = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const play = async (page: Page) => named(page, "Start").click();
const stop = async (page: Page) => named(page, "Stop").click();

const evaluation = (page: Page) =>
  page.locator(".score").evaluate((bar) => ({
    text: bar.textContent,
    white: (bar as HTMLElement).style.getPropertyValue("--bot-white"),
  }));

async function open(url: string) {
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  await page.goto(url);
  await expect(named(page, "Start")).toBeEnabled();
  return page;
}

async function listen(page: Page) {
  await page.evaluate(() => {
    const board = document.querySelector("wc-chess-board,cg-board")!;
    board.setAttribute("data-drops", "0");
    board.setAttribute("data-moves", "0");
    board.addEventListener("mousemove", () => {
      board.setAttribute("data-moves", String(Number(board.getAttribute("data-moves")) + 1));
    });
    board.addEventListener("mouseup", (event) => {
      board.setAttribute("data-trusted", String(event.isTrusted));
      board.setAttribute("data-drops", String(Number(board.getAttribute("data-drops")) + 1));
    });
  });
  return page.locator("wc-chess-board,cg-board");
}

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await context.route(/^https?:\/\//, (route) => {
    const url = route.request().url();
    if (url === promote)
      return route.fulfill({
        contentType: "text/html",
        body: html(false, css, "7k/P7/6K1/8/8/8/8/8 w - - 0 1"),
      });
    if (url === flip)
      return route.fulfill({ contentType: "text/html", body: html(true, css, undefined, true) });
    if (url === later) return route.fulfill({ contentType: "text/html", body: html(false, css) });
    if (url === timeout)
      return route.fulfill({
        contentType: "text/html",
        body:
          html(false, css, "6k1/5ppp/8/8/8/8/4QPPP/6K1 w - - 0 1")
            .replace("<wc-chess-board>", '<wc-chess-board class="board flipped board-disabled">')
            .replace(
              "</body>",
              '<wc-simple-move-list><div class="main-line-row result-row"><span class="game-result">0-1</span></div></wc-simple-move-list>' +
                '<div class="board-modal-container-container" style=""><div class="board-modal-component"><div class="game-over-modal-shell-container">' +
                '<div class="game-over-arena-button-component">' +
                '<button class="game-over-arena-button-button" data-disabled="false" data-loading="false" type="button" style=""><span>Next Arena Game</span></button>' +
                '<button class="game-over-arena-button-button game-over-arena-button-finding" data-disabled="false" data-loading="false" type="button" style="display: none;"><span>Finding Next Game...</span></button>' +
                "</div></div></div></div>" +
                '<div class="new-game-buttons-component"><div class="new-game-buttons-buttons">' +
                '<button data-disabled="false" data-loading="false" type="button" aria-label="Next Arena Game"><svg data-glyph="game-type-arena"></svg><span>Next Arena Game</span></button>' +
                "</div></div></body>",
            ),
      });
    if (url === race || url === result)
      return route.fulfill({
        contentType: "text/html",
        body:
          html(false, css) +
          (url === race
            ? '<div class="game-over-arena-button-component"><button data-cy="next-arena-game-button">Next Arena Game</button></div>'
            : '<button data-cy="game-over-modal-new-game-button">New Game</button><button data-control="rematch">Rematch</button>'),
      });
    if (url === puzzle)
      return route.fulfill({
        contentType: "text/html",
        body: '<div class="puzzle__feedback fail"><div class="view_solution show"><button>Solution</button></div></div>',
      });
    if (url === chess || url === lichess)
      return route.fulfill({ contentType: "text/html", body: html(url === lichess, css) });
    return route.abort();
  });
  await worker.evaluate(async () =>
    chrome.storage.local.set({ botSettings: { autoPlay: false, depth: 1, humanize: false } }),
  );
  const page = await open(chess);
  const panel = page.getByRole("region", { name: "ChessBot" });
  const compact = await panel.boundingBox();
  await expect(panel).toBeVisible();
  const arrow = named(page, "Advanced settings");
  const toggleBox = await arrow.boundingBox();
  expect(compact!.width).toBe(242);
  expect(compact!.height).toBe(128);
  expect(toggleBox!.width).toBe(26);
  expect(toggleBox!.height).toBe(24);
  expect(compact!.x + compact!.width - toggleBox!.x - toggleBox!.width).toBe(11);
  expect(compact!.y + compact!.height - toggleBox!.y - toggleBox!.height).toBe(11);
  expect(await panel.innerText()).not.toMatch(/Auto Play|Analysis|Lozza|Stockfish/);
  await expect(ui(page, "Engine")).toBeHidden();
  await settings(page);
  await expect(arrow.locator("svg")).toHaveCSS("transform", "matrix(-1, 0, 0, -1, 0, 0)");
  await expect.poll(async () => (await panel.boundingBox())!.height).toBeGreaterThan(420);
  const expanded = await panel.boundingBox();
  expect(expanded!.width).toBe(compact!.width);
  expect(expanded!.height).toBeLessThanOrEqual(560);
  expect(
    await page.locator("#options").evaluate(
      (node) =>
        node.scrollHeight <= node.clientHeight &&
        Array.from(node.querySelectorAll(".pair, .trio, label")).every((el) => el.scrollWidth <= el.clientWidth),
    ),
  ).toBe(true);
  const autoPlayBox = await ui(page, "Auto Play").boundingBox();
  const autoNewMatchBox = await ui(page, "Auto New Match").boundingBox();
  const autoRematchBox = await ui(page, "Auto Rematch").boundingBox();
  const averageMoveBox = await ui(page, "Average Move").boundingBox();
  const mistakeBox = await ui(page, "Mistake").boundingBox();
  const humanizeBox = await ui(page, "Humanize").boundingBox();
  const randomSpeedBox = await ui(page, "Random Speed").boundingBox();
  const speedBox = await ui(page, "Animation Speed").boundingBox();
  const dynamicDelayBox = await ui(page, "Dynamic Delay").boundingBox();
  const randomDelayBox = await ui(page, "Random Delay").boundingBox();
  expect(autoPlayBox!.y).toBe(autoNewMatchBox!.y);
  expect(autoNewMatchBox!.y).toBe(autoRematchBox!.y);
  expect(autoPlayBox!.x).toBeLessThan(autoNewMatchBox!.x);
  expect(autoNewMatchBox!.x).toBeLessThan(autoRematchBox!.x);
  expect(autoNewMatchBox!.y).toBeLessThan(averageMoveBox!.y);
  expect(averageMoveBox!.y).toBeLessThan(mistakeBox!.y);
  expect(mistakeBox!.y).toBeLessThan(humanizeBox!.y);
  expect(humanizeBox!.y).toBe(randomSpeedBox!.y);
  expect(humanizeBox!.x).toBeLessThan(randomSpeedBox!.x);
  expect(randomSpeedBox!.y).toBeLessThan(speedBox!.y);
  expect(speedBox!.y).toBeLessThan(dynamicDelayBox!.y);
  expect(dynamicDelayBox!.x).toBeLessThan(randomDelayBox!.x);
  await expect(ui(page, "Random Speed")).not.toBeChecked();
  await expect(ui(page, "Animation Speed")).toBeEnabled();
  await ui(page, "Random Speed").check();
  await expect(ui(page, "Animation Speed")).toBeDisabled();
  await ui(page, "Random Speed").uncheck();
  await expect(ui(page, "Animation Speed")).toBeEnabled();
  await expect(ui(page, "Animation Speed")).toHaveValue("3");
  await ui(page, "Animation Speed").press("End");
  await expect(ui(page, "Animation Speed")).toHaveValue("10");
  expect(
    await page.locator("#options").evaluate(
      (node) =>
        node.scrollWidth <= node.clientWidth &&
        Array.from(node.querySelectorAll(".pair, label")).every(
          (el) => el.scrollWidth <= el.clientWidth,
        ),
    ),
  ).toBe(true);
  await ui(page, "Animation Speed").press("Home");
  await expect(ui(page, "Animation Speed")).toHaveValue("1");
  await ui(page, "Animation Speed").press("ArrowRight");
  await ui(page, "Animation Speed").press("ArrowRight");
  await expect(ui(page, "Animation Speed")).toHaveValue("3");
  expect((await ui(page, "Engine").boundingBox())!.width).toBe(expanded!.width - 22);
  await arrow.focus();
  await page.keyboard.press("Tab");
  const engine = ui(page, "Engine");
  await expect(engine).toBeFocused();
  await expect(engine).toHaveCSS("outline-style", "solid");
  await expect(engine).toHaveCSS("outline-offset", "-2px");
  await engine.click();
  await expect(engine).toBeFocused();
  await expect(engine).toHaveCSS("outline-offset", "-2px");
  await page.keyboard.press("Escape");
  await expect(page.locator(".score .white")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.locator(".score .black")).toHaveCSS("background-color", "rgb(0, 0, 0)");
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toMatch(/chessbot/i);
  expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toMatch(/chessbot/i);
  await expect(ui(page, "Humanize")).toBeChecked();
  await ui(page, "Mistake").press("Home");
  await expect(ui(page, "Keep Eval")).toBeDisabled();
  await ui(page, "Mistake").press("ArrowRight");
  await expect(ui(page, "Keep Eval")).toBeEnabled();
  await ui(page, "Mistake").press("Home");
  await expect(page.locator(".brand small")).toHaveText(
    "v" + (await worker.evaluate(() => chrome.runtime.getManifest().version)),
  );
  await expect(ui(page, "Depth")).toHaveValue("7");
  await expect(ui(page, "Engine")).toHaveValue("lozza-2");
  await ui(page, "Engine").selectOption("stockfish-19");
  const fits = await ui(page, "Engine").evaluate((element: HTMLSelectElement) => {
    const context = document.createElement("canvas").getContext("2d")!;
    const css = getComputedStyle(element);
    context.font = css.font;
    const available = element.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 20;
    return Array.from(element.options).every((option) => context.measureText(option.text).width <= available);
  });
  expect(fits).toBe(true);
  await ui(page, "Engine").selectOption("lozza-2");
  await expect(ui(page, "Auto New Match")).toBeChecked();
  await ui(page, "Humanize").uncheck();
  await expect(ui(page, "Random Speed")).toBeDisabled();
  await expect(ui(page, "Animation Speed")).toBeDisabled();
  await ui(page, "Auto Play").uncheck();
  await ui(page, "Average Move").uncheck();
  await page.reload();
  await expect(named(page, "Start")).toBeEnabled();
  await settings(page);
  await expect(ui(page, "Humanize")).not.toBeChecked();
  await expect(ui(page, "Random Speed")).toBeDisabled();
  await expect(ui(page, "Animation Speed")).toBeDisabled();
  await expect(ui(page, "Auto Play")).not.toBeChecked();
  for (const name of [
    "Dynamic Delay",
    "Humanize",
    "Random Speed",
    "Animation Speed",
    "Random Delay",
    "Auto New Match",
    "Auto Rematch",
    "Variations",
  ])
    await expect(ui(page, name)).toBeDisabled();
  await ui(page, "Auto Play").check();
  await expect(ui(page, "Dynamic Delay")).toBeChecked();
  await expect(ui(page, "Random Delay")).toBeDisabled();
  await ui(page, "Dynamic Delay").uncheck();
  await expect(ui(page, "Random Delay")).toBeEnabled();
  await expect(ui(page, "Random Delay")).toHaveValue("2");
  await ui(page, "Random Delay").press("End");
  await expect(ui(page, "Random Delay")).toHaveValue("7");
  await expect(ui(page, "Random Delay").locator("xpath=..").locator("b")).toHaveText("2 min");
  expect(
    await page.locator("#options").evaluate(
      (node) =>
        node.scrollWidth <= node.clientWidth &&
        Array.from(node.querySelectorAll(".pair, label")).every(
          (el) => el.scrollWidth <= el.clientWidth,
        ),
    ),
  ).toBe(true);
  await ui(page, "Random Delay").press("Home");
  await expect(ui(page, "Random Delay")).toHaveValue("0");
  await expect(ui(page, "Random Delay").locator("xpath=..").locator("b")).toHaveText("0s");
  await ui(page, "Random Delay").press("ArrowRight");
  await expect(ui(page, "Random Delay")).toHaveValue("1");
  await expect(ui(page, "Random Delay").locator("xpath=..").locator("b")).toHaveText("1s");
  await ui(page, "Random Delay").press("ArrowRight");
  await expect(ui(page, "Random Delay")).toHaveValue("2");
  await expect(ui(page, "Random Delay").locator("xpath=..").locator("b")).toHaveText("2.5s");
  await ui(page, "Humanize").check();
  await expect(ui(page, "Random Speed")).toBeEnabled();
  await expect(ui(page, "Animation Speed")).toBeEnabled();
  await expect(ui(page, "Animation Speed")).toHaveValue("3");
  await ui(page, "Random Speed").check();
  await expect(ui(page, "Animation Speed")).toBeDisabled();
  await ui(page, "Random Speed").uncheck();
  await expect(ui(page, "Animation Speed")).toBeEnabled();
  await ui(page, "Humanize").uncheck();
  await expect(ui(page, "Random Speed")).toBeDisabled();
  await expect(ui(page, "Animation Speed")).toBeDisabled();
  await ui(page, "Dynamic Delay").check();
  await ui(page, "Auto Play").uncheck();
  await page.keyboard.press("Escape");
  await expect(arrow).toHaveAttribute("aria-expanded", "false");
  await expect(ui(page, "Engine")).toBeHidden();
  await expect(arrow).toBeFocused();
  console.log("Passed preferences, first run and keyboard controls");
  await worker.evaluate(async () => {
    if (!(await chrome.offscreen.hasDocument()))
      await chrome.offscreen.createDocument({
        url: "offscreen.html",
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification: "Test local engine queue",
      });
  });
  const initial = new Chess();
  const black = new Chess();
  black.move("e4");
  for (const engine of Object.keys(engines)) {
    for (const fen of [initial.fen(), black.fen()]) {
      const reply = await worker.evaluate(async (data) => chrome.runtime.sendMessage(data), {
        target: "engine",
        owner: "fixture",
        action: "analyze",
        fen,
        settings: { ...DEFAULT_SETTINGS, engine, depth: 4, lines: 3 },
      });
      expect(reply.error, engine).toBeUndefined();
      expect(reply.result.variations.length, engine).toEqual(3);
      const legal = new Chess(fen).moves({ verbose: true }).map((m) => m.lan);
      expect(legal).toContain(reply.result.bestMove);
      const roots = reply.result.variations.map((v: { moves: string[] }) => v.moves[0]);
      expect(new Set(roots).size).toEqual(3);
      for (const move of roots) expect(legal).toContain(move);
    }
    console.log("Passed real engine", engine);
  }
  await context.setOffline(true);
  await play(page);
  await expect(page.locator("[data-overlay-mark]")).toHaveCount(2, { timeout: 20000 });
  await expect(page.locator(".score b")).not.toHaveText("—");
  const san = await page.locator(".move").innerText();
  expect(initial.moves()).toContain(san);
  const suggestions = [san];
  const game = new Chess();
  for (const reply of ["e4 e5", "Nf3 Nc6", "Bb5 a6", "Ba4 Nf6"]) {
    const last = await evaluation(page);
    await page.locator("wc-chess-board").evaluate((board) => board.classList.add("dragging"));
    await expect(page.getByRole("status")).toHaveText("Waiting…");
    await expect(page.locator(".move strong")).toHaveText(suggestions.at(-1)!);
    await expect(page.locator(".moves .mode")).toHaveText("Best Move");
    await expect(page.locator(".history span")).toHaveText(suggestions.slice(-3, -1));
    expect(await evaluation(page)).toEqual(last);
    for (const step of reply.split(" ")) game.move(step);
    await page.evaluate(
      ({ newBoard, moves }) => {
        document.querySelector("wc-chess-board")!.classList.remove("dragging");
        const parsed = new DOMParser().parseFromString(newBoard, "text/html");
        document.querySelector("wc-chess-board")!.innerHTML =
          parsed.querySelector("wc-chess-board")!.innerHTML;
        document.querySelector("wc-simple-move-list")?.remove();
        const list = document.createElement("wc-simple-move-list");
        for (const san of moves) {
          const item = document.createElement("span");
          item.className = "node";
          item.textContent = san;
          list.append(item);
        }
        document.body.append(list);
      },
      { newBoard: html(false, css, game.fen()), moves: game.history() },
    );
    await expect(page.locator(".history span")).toHaveText(suggestions.slice(-2));
    await expect(page.locator("[data-overlay-mark]")).toHaveCount(2, { timeout: 20000 });
    const next = await page.locator(".move").innerText();
    expect(game.moves()).toContain(next);
    suggestions.push(next);
    await expect(page.locator(".moves strong")).toHaveCount(1);
  }
  await expect(page.locator(".history span")).toHaveCount(2);
  await stop(page);
  await settings(page);
  await ui(page, "Average Move").check();
  await expect(page.locator(".moves .mode")).toHaveText("Average Move");
  await expect(page.locator(".history span")).toHaveText(suggestions.slice(-3, -1));
  await ui(page, "Average Move").uncheck();
  await settings(page);
  await expect(page.locator(".score b")).toHaveText("—");
  await expect(page.locator("[data-overlay-mark]")).toHaveCount(0);
  await context.setOffline(false);
  console.log("Passed persistent move mode, two previous suggestions and continuous evaluation");
  console.log("Passed offline evaluation and highlights");
  for (const url of [chess, lichess]) {
    const tab = await open(url);
    const board = await listen(tab);
    await settings(tab);
    await ui(tab, "Auto Play").check();
    await ui(tab, "Humanize").setChecked(url === lichess);
    await play(tab);
    await expect(board).toHaveAttribute("data-drops", "1", { timeout: 20000 });
    await expect(board).toHaveAttribute("data-trusted", "true");
    if (url === lichess)
      expect(Number(await board.getAttribute("data-moves"))).toBeGreaterThan(5);
    const attached = () =>
      worker.evaluate(
        async (prefix) =>
          (await chrome.debugger.getTargets()).some(
            (target) => target.attached && target.url.startsWith(prefix),
          ),
        url,
      );
    expect(await attached()).toBe(true);
    await stop(tab);
    await tab.waitForTimeout(1900);
    await expect(board).toHaveAttribute("data-drops", "1");
    expect(await attached()).toBe(true);
    await tab.close();
    console.log("Passed input and cancellation", url);
  }
  const deep = await open(later);
  await settings(deep);
  await ui(deep, "Auto Play").uncheck();
  await ui(deep, "Depth").press("End");
  await play(deep);
  await expect(deep.locator(".dots i")).toHaveCount(3);
  await stop(deep);
  await expect(deep.locator(".dots")).toHaveCount(0);
  await ui(deep, "Depth").press("Home");
  await ui(deep, "Auto Play").check();
  await deep.close();
  const promotion = await open(promote);
  await promotion.evaluate(() => {
    const board = document.querySelector("wc-chess-board")!;
    board.addEventListener(
      "mouseup",
      () => {
        const dialog = document.createElement("div");
        dialog.className = "promotion-window";
        for (const piece of ["q", "r", "b", "n"]) {
          const button = document.createElement("button");
          button.className = "promotion-piece w" + piece;
          button.textContent = piece;
          button.onclick = () => {
            board.setAttribute("data-picked", piece);
            dialog.remove();
            board.querySelector(".wp")!.className = "piece w" + piece + " square-18";
            document.querySelector(".clock-player-turn")?.remove();
            document.body.insertAdjacentHTML(
              "beforeend",
              '<div id="board-layout-player-top"><div class="clock-player-turn"></div></div>',
            );
          };
          dialog.append(button);
        }
        board.append(dialog);
      },
      { once: true },
    );
  });
  await play(promotion);
  await expect(promotion.locator("wc-chess-board")).toHaveAttribute("data-picked", /^[qrnb]$/, {
    timeout: 20000,
  });
  await stop(promotion);
  await promotion.close();
  console.log("Passed promotion dialog");
  const mirrored = await open(flip);
  await settings(mirrored);
  await ui(mirrored, "Auto Play").uncheck();
  await settings(mirrored);
  await play(mirrored);
  await expect(mirrored.locator("[data-origin]")).toHaveCount(1, { timeout: 15000 });
  const notation = await mirrored.locator(".move").textContent();
  const lastScore = await evaluation(mirrored);
  expect(lastScore.text).not.toBe("—");
  const played = new Chess().move(notation!);
  await expect(mirrored.locator("[data-origin]")).toHaveAttribute(
    "data-col",
    String(104 - played.from.charCodeAt(0)),
  );
  await mirrored.evaluate(() => {
    document.querySelector("i5d app")!.innerHTML = "<z7yx>e4</z7yx>";
  });
  await expect(mirrored.getByRole("status")).toHaveText("Waiting…");
  expect(await evaluation(mirrored)).toEqual(lastScore);
  await expect(mirrored.locator("[data-overlay-mark]")).toHaveCount(0);
  await mirrored.evaluate(() => {
    const pawn = Array.from(document.querySelectorAll<HTMLElement>("piece.white.pawn")).find((el) =>
      el.style.transform.includes("180px, 60px"),
    );
    if (!pawn) throw Error("Missing pawn");
    pawn.style.transform = "translate(180px,180px)";
  });
  await expect(mirrored.getByRole("status")).toHaveText("Opponent's turn");
  expect(await evaluation(mirrored)).toEqual(lastScore);
  await expect(mirrored.locator(".move")).toHaveText(notation!);
  await expect(mirrored.locator(".history span")).toHaveCount(0);
  await settings(mirrored);
  await ui(mirrored, "Depth").press("End");
  await expect(mirrored.getByRole("status")).toHaveText("Opponent's turn");
  await mirrored.evaluate(() => {
    const pawn = Array.from(document.querySelectorAll<HTMLElement>("piece.black.pawn")).find((el) =>
      el.style.transform.includes("180px, 360px"),
    );
    if (!pawn) throw Error("Missing reply pawn");
    pawn.style.transform = "translate(180px,240px)";
    document.querySelector("i5d app")!.insertAdjacentHTML("beforeend", "<z7yx>e5</z7yx>");
  });
  await expect(mirrored.getByRole("status")).toHaveText("Thinking…");
  await expect(mirrored.locator(".moves .mode")).toHaveText("Best Move");
  await expect(mirrored.locator(".dots i")).toHaveCount(3);
  await expect(mirrored.locator(".history span")).toHaveText([notation!]);
  await stop(mirrored);
  await ui(mirrored, "Depth").press("Home");
  await mirrored.close();
  console.log("Passed mirrored board, partial history and opponent turn");
  const other = await open(later);
  await Promise.all([play(page), play(other)]);
  await stop(page);
  await expect(other.locator("[data-overlay-mark]")).toHaveCount(2, { timeout: 20000 });
  await expect(page.locator("[data-overlay-mark]")).toHaveCount(0);
  await stop(other);
  await other.close();
  console.log("Passed independent tab cancellation");
  const post = await open(result);
  await settings(post);
  await ui(post, "Auto Play").check();
  await ui(post, "Auto Rematch").check();
  await post.evaluate(() => {
    document.querySelectorAll("button").forEach(
      (el) =>
        (el.onclick = (event) => {
          document.body.dataset.clicked = el.innerText;
          document.body.dataset.clickTrusted = String(event.isTrusted);
        }),
    );
  });
  await play(post);
  await expect(post.getByRole("status")).toHaveText("Waiting…");
  await stop(post);
  await post.waitForTimeout(2700);
  expect(await post.locator("body").getAttribute("data-clicked")).toBeNull();
  await play(post);
  await expect(post.locator("body")).toHaveAttribute("data-clicked", "New Game");
  await expect(post.locator("body")).toHaveAttribute("data-click-trusted", "true");
  await stop(post);
  await post.close();
  const arena = await open(race);
  await arena.evaluate(() => {
    const button = document.querySelector("button")!;
    let attempts = 0;
    const started = Date.now();
    button.onclick = (event) => {
      document.body.dataset.attempts = String(++attempts);
      document.body.dataset.arenaTrusted = String(event.isTrusted);
      if (attempts === 2) {
        document.body.dataset.elapsed = String(Date.now() - started);
        document.body.insertAdjacentHTML(
          "beforeend",
          '<div class="game-over-arena-button-finding">Finding</div>',
        );
      }
    };
  });
  await play(arena);
  await expect(arena.locator("body")).toHaveAttribute("data-attempts", "2", { timeout: 6500 });
  await expect(arena.locator("body")).toHaveAttribute("data-arena-trusted", "true");
  expect(Number(await arena.locator("body").getAttribute("data-elapsed"))).toBeGreaterThanOrEqual(3000);
  await expect(arena.getByRole("status")).toHaveText("Queued");
  await arena.waitForTimeout(3100);
  await expect(arena.locator("body")).toHaveAttribute("data-attempts", "2");
  await stop(arena);
  await arena.close();
  const droppedQueue = await open(timeout);
  await droppedQueue.evaluate((freshBoard) => {
    const board = document.querySelector("wc-chess-board")!;
    const piece = board.querySelector(".piece")!;
    piece.classList.add("animating");
    setTimeout(() => piece.classList.remove("animating"), 150);
    const modal = document.querySelector<HTMLElement>(".board-modal-container-container")!;
    const button = document.querySelector<HTMLButtonElement>(
      ".game-over-arena-button-button:not(.game-over-arena-button-finding)",
    )!;
    const finding = document.querySelector<HTMLButtonElement>(".game-over-arena-button-finding")!;
    const sidebar = document.querySelector<HTMLElement>(".new-game-buttons-component")!;
    const moveList = document.querySelector<HTMLElement>("wc-simple-move-list")!;
    let clicks = 0;
    button.onclick = () => {
      document.body.dataset.clicks = String(++clicks);
      button.style.display = "none";
      finding.style.display = "";
      if (clicks === 1) {
        setTimeout(() => {
          finding.style.display = "none";
          button.style.display = "";
        }, 300);
      } else if (clicks === 2) {
        setTimeout(() => {
          modal.style.display = "none";
          sidebar.style.display = "none";
          moveList.innerHTML = "";
          board.className = "board";
          const parsed = new DOMParser().parseFromString(freshBoard, "text/html");
          board.innerHTML = parsed.querySelector("wc-chess-board")!.innerHTML;
          document.querySelector("#board-layout-player-bottom .clock-player-turn")?.remove();
          document.body.insertAdjacentHTML(
            "beforeend",
            '<div id="board-layout-player-top"><div class="clock-player-turn"></div></div>',
          );
          setTimeout(() => {
            board.className = "board board-disabled";
            finding.style.display = "none";
            button.style.display = "";
            modal.style.display = "";
            sidebar.style.display = "";
            const cover = document.createElement("div");
            cover.style.cssText = "position:fixed;inset:0;z-index:99999;background:transparent;";
            cover.onclick = () => {
              document.body.dataset.coverClicked = "true";
            };
            document.body.append(cover);
          }, 500);
        }, 250);
      }
    };
  }, html(false, css, "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"));
  await play(droppedQueue);
  await expect(droppedQueue.locator("body")).toHaveAttribute("data-clicks", "3", { timeout: 10000 });
  await expect(droppedQueue.getByRole("status")).toHaveText("Queued");
  expect(await droppedQueue.locator("body").getAttribute("data-cover-clicked")).toBeNull();
  await stop(droppedQueue);
  await droppedQueue.close();
  console.log("Passed game priority, stop, arena retries and queue guard");
  const training = await open(puzzle);
  await settings(training);
  await ui(training, "Auto Play").check();
  await training.evaluate(() => {
    const feedback = document.querySelector(".puzzle__feedback")!;
    document.querySelector("button")!.onclick = () => {
      feedback.className = "puzzle__feedback after";
      feedback.innerHTML = '<button class="continue">Continue</button>';
      feedback.querySelector("button")!.onclick = () => feedback.remove();
    };
  });
  await play(training);
  await expect(training.locator(".puzzle__feedback")).toHaveCount(0);
  await stop(training);
  await training.close();
  console.log("Passed failed training recovery");
  const handle = page.locator("header");
  const original = await handle.boundingBox();
  await page.mouse.move(original!.x + 30, original!.y + 12);
  await page.mouse.down();
  await page.mouse.move(original!.x - 120, original!.y + 55, { steps: 4 });
  await page.mouse.up();
  const dropped = await handle.boundingBox();
  expect(dropped!.x).toBeLessThan(original!.x - 100);
  await page.reload();
  await expect(named(page, "Start")).toBeEnabled();
  const restored = await handle.boundingBox();
  expect(restored!.x).toBeCloseTo(dropped!.x, 0);
  expect(restored!.y).toBeCloseTo(dropped!.y, 0);
  console.log("Passed drag and restore");
  await page.setViewportSize({ width: 345, height: 340 });
  await settings(page);
  await expect(page.locator(".dock")).toHaveCSS("height", "340px");
  const bounds = await page.locator(".dock").boundingBox();
  expect(
    bounds && bounds.x >= 0 && bounds.x + bounds.width <= 345 && bounds.height + bounds.y <= 340,
  ).toBeTruthy();
  await page.setViewportSize({ width: 224, height: 340 });
  await ui(page, "Humanize").scrollIntoViewIfNeeded();
  await expect(ui(page, "Humanize")).toBeInViewport();
  expect(await page.locator("#options").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(failures).toEqual([]);
  console.log("Passed compact layout");
} finally {
  await context.close();
}
