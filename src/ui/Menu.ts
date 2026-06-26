import './styles.css';

/**
 * Full-screen menu overlay: a main menu shown at launch and a pause menu shown
 * on Esc. Pure DOM, layered above the WebGL canvas and HUD. Callbacks are wired
 * by the entry point ({@link main.ts}).
 */
export class Menu {
  private readonly root: HTMLElement;
  private readonly panel: HTMLElement;

  constructor(parent: HTMLElement = document.body) {
    this.root = document.createElement('div');
    this.root.className = 'menu-overlay';
    this.panel = document.createElement('div');
    this.panel.className = 'menu-panel';
    this.root.appendChild(this.panel);
    parent.appendChild(this.root);
    this.root.style.display = 'none';
  }

  get visible(): boolean {
    return this.root.style.display !== 'none';
  }

  /** Launch screen with a single "start" action. */
  showMain(onStart: () => void): void {
    this.panel.innerHTML = '';
    this.addTitle('Симулятор вождения', 'Автошкола · учебный автодром');
    this.addButton('Начать игру', 'primary', onStart);
    this.addHint('Управление: W/S — газ/тормоз · A/D — руль · колесо мыши — зум · ЛКМ — осмотр');
    this.show();
  }

  /** Pause screen with continue / restart. */
  showPause(onResume: () => void, onRestart: () => void): void {
    this.panel.innerHTML = '';
    this.addTitle('Пауза', '');
    this.addButton('Продолжить', 'primary', onResume);
    this.addButton('Начать заново', 'ghost', onRestart);
    this.addHint('Esc — продолжить');
    this.show();
  }

  show(): void {
    this.root.style.display = 'flex';
  }

  hide(): void {
    this.root.style.display = 'none';
  }

  private addTitle(title: string, subtitle: string): void {
    const h = document.createElement('h1');
    h.className = 'menu-title';
    h.textContent = title;
    this.panel.appendChild(h);
    if (subtitle) {
      const s = document.createElement('p');
      s.className = 'menu-subtitle';
      s.textContent = subtitle;
      this.panel.appendChild(s);
    }
  }

  private addButton(label: string, variant: 'primary' | 'ghost', onClick: () => void): void {
    const b = document.createElement('button');
    b.className = `menu-btn ${variant}`;
    b.textContent = label;
    b.addEventListener('click', onClick);
    this.panel.appendChild(b);
  }

  private addHint(text: string): void {
    const p = document.createElement('p');
    p.className = 'menu-hint';
    p.textContent = text;
    this.panel.appendChild(p);
  }
}
