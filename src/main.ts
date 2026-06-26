import { Game } from './Game';
import { Menu } from './ui/Menu';

/**
 * Entry point (TRD §2.1 main.ts).
 *
 * Runs a quick WebGL2 compatibility check, drives the loader progress bar while
 * the scene assembles, then starts the game loop.
 */
function setProgress(pct: number, text: string): void {
  const bar = document.getElementById('loader-bar');
  const txt = document.getElementById('loader-text');
  if (bar) bar.style.width = pct + '%';
  if (txt) txt.textContent = text;
}

function hideLoader(): void {
  const loader = document.getElementById('loader');
  if (!loader) return;
  loader.style.opacity = '0';
  setTimeout(() => loader.remove(), 450);
}

function fail(message: string): void {
  setProgress(100, message);
  const bar = document.getElementById('loader-bar');
  if (bar) bar.style.background = '#ef4444';
}

function checkWebGL2(canvas: HTMLCanvasElement): boolean {
  const gl = canvas.getContext('webgl2');
  return !!gl;
}

async function boot(): Promise<void> {
  setProgress(10, 'Проверка совместимости…');
  const canvas = document.createElement('canvas');
  const hasWebGL2 = checkWebGL2(canvas);
  if (!hasWebGL2) {
    fail('WebGL2 не поддерживается. Откройте страницу в актуальном Chrome или Edge.');
    return;
  }

  setProgress(30, 'Загрузка движка…');
  // Yield to the browser so the loader paints before the heavy Three.js init.
  await new Promise((r) => setTimeout(r, 30));

  setProgress(55, 'Построение мира…');
  const app = document.getElementById('app')!;
  const gameCanvas = document.createElement('canvas');
  gameCanvas.style.display = 'block';
  gameCanvas.style.width = '100%';
  gameCanvas.style.height = '100%';
  app.appendChild(gameCanvas);

  await new Promise((r) => setTimeout(r, 10));
  let game: Game;
  try {
    game = new Game(gameCanvas);
  } catch (err) {
    console.error(err);
    fail('Ошибка инициализации. См. консоль браузера.');
    return;
  }

  setProgress(90, 'Готово');
  await new Promise((r) => setTimeout(r, 120));
  hideLoader();

  // Show the main menu; the simulation starts only once the player chooses to.
  const menu = new Menu();
  menu.showMain(() => {
    menu.hide();
    game.start();
  });

  // Esc toggles the pause menu once the game is running.
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || !game.isStarted) return;
    e.preventDefault();
    if (game.isPaused) {
      menu.hide();
      game.resume();
    } else {
      game.pause();
      menu.showPause(
        () => {
          menu.hide();
          game.resume();
        },
        () => {
          game.restart();
          menu.hide();
        },
      );
    }
  });
}

void boot();
