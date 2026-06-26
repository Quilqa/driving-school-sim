import { useHud } from '../core/Store';
import './styles.css';

/**
 * HUD overlay (PRD §5.4, TRD §8).
 *
 * Vanilla-DOM overlay rendered above the WebGL canvas for text/indicators only.
 * It subscribes to the Zustand HUD store (written from the simulation at a
 * throttled rate) so the UI never runs inside the render loop. Mirror images
 * are drawn GPU-side by {@link Mirrors.renderOverlay} and are NOT handled here.
 */
export class HUD {
  private readonly root: HTMLElement;
  private speedEl!: HTMLElement;
  private rpmFillEl!: HTMLElement;
  private rpmLabelEl!: HTMLElement;
  private gearEls: Record<string, HTMLElement> = {};
  private engineEl!: HTMLElement;
  private handbrakeEl!: HTMLElement;
  private seatbeltEl!: HTMLElement;
  private leftArrowEl!: HTMLElement;
  private rightArrowEl!: HTMLElement;
  private helpEl!: HTMLElement;
  private tipEl!: HTMLElement;

  private readonly unsub: () => void;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';
    parent.appendChild(this.root);
    this.build();
    this.unsub = useHud.subscribe(this.render.bind(this));
    this.render();
  }

  private build(): void {

    // --- Indicators ---
    const ind = document.createElement('div');
    ind.className = 'hud-indicators';
    this.engineEl = this.mkIndicator(ind, 'Двигатель', 'E');
    this.handbrakeEl = this.mkIndicator(ind, 'Ручник', 'Space');
    this.seatbeltEl = this.mkIndicator(ind, 'Ремень', 'B');
    this.root.appendChild(ind);

    // --- Turn signals ---
    const sig = document.createElement('div');
    sig.className = 'hud-signals';
    this.leftArrowEl = document.createElement('div');
    this.leftArrowEl.className = 'arrow';
    this.leftArrowEl.textContent = '◀';
    this.rightArrowEl = document.createElement('div');
    this.rightArrowEl.className = 'arrow';
    this.rightArrowEl.textContent = '▶';
    sig.appendChild(this.leftArrowEl);
    sig.appendChild(this.rightArrowEl);
    this.root.appendChild(sig);

    // --- Speed + RPM cluster ---
    const cluster = document.createElement('div');
    cluster.className = 'hud-cluster';
    const speed = document.createElement('div');
    speed.className = 'hud-speed';
    const sv = document.createElement('div');
    sv.className = 'value';
    sv.textContent = '0';
    const su = document.createElement('div');
    su.className = 'unit';
    su.textContent = 'КМ/Ч';
    speed.appendChild(sv);
    speed.appendChild(su);
    this.speedEl = sv;

    const rpm = document.createElement('div');
    rpm.className = 'hud-rpm';
    const rbar = document.createElement('div');
    rbar.className = 'bar';
    const rfill = document.createElement('div');
    rfill.className = 'fill';
    rbar.appendChild(rfill);
    const rlabel = document.createElement('div');
    rlabel.className = 'label';
    rlabel.textContent = '0 ОБ/МИН';
    rpm.appendChild(rbar);
    rpm.appendChild(rlabel);
    this.rpmFillEl = rfill;
    this.rpmLabelEl = rlabel;

    cluster.appendChild(speed);
    cluster.appendChild(rpm);
    this.root.appendChild(cluster);

    // --- Gear selector ---
    const gears = document.createElement('div');
    gears.className = 'hud-gears';
    for (const g of ['P', 'R', 'N', 'D']) {
      const el = document.createElement('div');
      el.className = 'gear';
      el.textContent = g;
      gears.appendChild(el);
      this.gearEls[g] = el;
    }
    this.root.appendChild(gears);

    // --- Tip ---
    const tip = document.createElement('div');
    tip.className = 'hud-tip';
    tip.textContent = 'H — подсказка · C — камера · M — карта';
    this.root.appendChild(tip);
    this.tipEl = tip;

    // --- Help overlay ---
    this.helpEl = this.buildHelp();
    this.root.appendChild(this.helpEl);
  }

  private mkIndicator(parent: HTMLElement, label: string, key: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'hud-indicator';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const txt = document.createElement('span');
    txt.textContent = label;
    const k = document.createElement('span');
    k.className = 'key';
    k.textContent = key;
    el.appendChild(dot);
    el.appendChild(txt);
    el.appendChild(k);
    parent.appendChild(el);
    return el;
  }

  private buildHelp(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'hud-help';
    el.style.display = 'none';
    el.innerHTML = '';
    const h = document.createElement('h2');
    h.textContent = 'Управление';
    el.appendChild(h);
    const grid = document.createElement('div');
    grid.className = 'grid';
    const rows: Array<[string, string]> = [
      ['Газ', 'W / ↑'],
      ['Тормоз', 'S / ↓'],
      ['Руль', 'A D / ← →'],
      ['Передачи P / R / N / D', '1 2 3 4 (или P R N)'],
      ['Ручник', 'Space'],
      ['Ремень безопасности', 'B'],
      ['Двигатель старт/стоп', 'E'],
      ['Камера 1-е / 3-е лицо', 'C'],
      ['Вид сверху (карта)', 'M'],
      ['Осмотр влево / вправо', 'Q / X'],
      ['Посмотреть назад', 'V'],
      ['Центровка взгляда', 'Z'],
      ['Поворотники', '[ / ]'],
      ['Подсказка', 'H'],
    ];
    for (const [label, keys] of rows) {
      const row = document.createElement('div');
      row.className = 'row';
      const l = document.createElement('span');
      l.textContent = label;
      const k = document.createElement('kbd');
      k.textContent = keys;
      row.appendChild(l);
      row.appendChild(k);
      grid.appendChild(row);
    }
    el.appendChild(grid);
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Нажмите H, чтобы скрыть';
    el.appendChild(hint);
    return el;
  }

  private render(): void {
    const s = useHud.getState();
    this.speedEl.textContent = String(Math.round(s.speedKmh));
    const rpmPct = Math.min(100, (s.rpm / 6500) * 100);
    this.rpmFillEl.style.width = rpmPct + '%';
    this.rpmLabelEl.textContent = `${Math.round(s.rpm)} ОБ/МИН`;

    for (const g of ['P', 'R', 'N', 'D']) {
      this.gearEls[g].classList.toggle('active', g === s.gear);
    }

    this.engineEl.classList.toggle('on', s.engineOn);
    this.handbrakeEl.classList.toggle('on', s.handbrakeOn);
    this.seatbeltEl.classList.toggle('on', s.seatbeltOn);
    this.seatbeltEl.classList.toggle('warn', s.movingWithoutBelt);

    this.leftArrowEl.classList.toggle('on', s.leftSignal);
    this.rightArrowEl.classList.toggle('on', s.rightSignal);

    this.helpEl.style.display = s.showHelp ? 'block' : 'none';
    this.tipEl.style.opacity = s.showHelp ? '0' : '1';
  }

  dispose(): void {
    this.unsub();
    this.root.remove();
  }
}
