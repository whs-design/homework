import { globeLayers } from './globe-data.js';

const tau = Math.PI * 2;
const colors = new Map(globeLayers.map((layer) => [layer.id, layer.color]));

// Fixed sectors on a sphere keep classifications in place when books or parts are filtered.
export function featureLocations(features) {
  const positions = new Map();
  const groups = globeLayers.map((l) => features.filter((f) => f.layer === l.id));
  const weights = groups.map((members) => Math.sqrt(members.length));
  const total = weights.reduce((sum, n) => sum + n, 0) || 1;
  let start = -Math.PI / 2 - (Math.PI * weights[0]) / total;
  for (const [group, members] of groups.entries()) {
    const sweep = (tau * weights[group]) / total;
    members.forEach((f, i) => {
      const angle = start + (sweep * (i + 0.5)) / members.length;
      const z = 1.68 * (0.53 - ((i * 0.381966 + 0.04) % 1));
      const radius = Math.sqrt(1 - z * z);
      positions.set(f.id, { x: radius * Math.cos(angle), y: radius * Math.sin(angle), z });
    });
    start += sweep;
  }
  return positions;
}

export class GlobeScene {
  constructor(canvas, choose) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.choose = choose;
    this.turn = 0;
    this.tilt = 0.06;
    this.zoom = 1;
    this.targets = [];
    this.frame = 0;
    this.observer = new ResizeObserver(() => this.schedule());
    this.observer.observe(canvas);
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.drag) return;
      this.drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        turn: this.turn,
        tilt: this.tilt,
        moved: false,
      };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const drag = this.drag;
      if (!drag) {
        canvas.style.cursor = this.hit(e) ? 'pointer' : 'grab';
        return;
      }
      if (drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (drag.moved) {
        this.turn = drag.turn + dx * 0.008;
        this.tilt = drag.tilt - dy * 0.008;
        this.schedule();
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (this.drag?.id !== e.pointerId) return;
      const pick = !this.drag.moved && this.hit(e);
      this.drag = null;
      if (pick) this.choose(pick.kind, pick.id);
    });
    canvas.addEventListener('lostpointercapture', () => {
      this.drag = null;
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.scale(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    canvas.addEventListener('keydown', (e) => {
      switch (e.key) {
        case 'ArrowLeft':
          this.turn -= 0.15;
          break;
        case 'ArrowRight':
          this.turn += 0.15;
          break;
        case 'ArrowUp':
          this.tilt += 0.15;
          break;
        case 'ArrowDown':
          this.tilt -= 0.15;
          break;
        case '+':
        case '=':
          this.scale(1.12);
          break;
        case '-':
          this.scale(1 / 1.12);
          break;
        case 'Home':
          this.reset();
          break;
        default:
          return;
      }
      e.preventDefault();
      this.schedule();
    });
  }
  scale(factor) {
    this.zoom = Math.max(0.65, Math.min(1.9, this.zoom * factor));
    this.schedule();
  }
  reset() {
    this.turn = 0;
    this.tilt = 0.06;
    this.zoom = 1;
    this.schedule();
  }
  set(data) {
    this.data = data;
    this.schedule();
  }
  schedule() {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.draw();
      });
  }
  hit(event) {
    const rect = this.canvas.getBoundingClientRect(),
      x = event.clientX - rect.left,
      y = event.clientY - rect.top;
    for (let i=this.targets.length-1; i>=0; i--) {
      const t=this.targets[i];
      if (Math.hypot(x-t.x, y-t.y)<=t.r ||
          (t.box && x>=t.box.x && x<=t.box.x+t.box.w && y>=t.box.y && y<=t.box.y+t.box.h)) return t;
    }
  }
  draw() {
    if (!this.data || !this.ctx) return;
    const { canvas, ctx: c } = this,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const cx = w / 2,
      cy = h * 0.5,
      r = Math.min(w * 0.355, h * 0.405) * this.zoom;
    const ct = Math.cos(this.turn),
      st = Math.sin(this.turn),
      cp = Math.cos(this.tilt),
      sp = Math.sin(this.tilt);
    const project = (p) => {
      const x = p.x * ct + p.z * st,
        z = p.z * ct - p.x * st;
      return { x: cx + r * x, y: cy + r * (p.y * cp - z * sp), z: p.y * sp + z * cp };
    };
    function circle(x, y, radius, color, fill = false) {
      c.beginPath();
      c.arc(x, y, radius, 0, tau);
      if (fill) {
        c.fillStyle = color;
        c.fill();
      } else {
        c.strokeStyle = color;
        c.stroke();
      }
    }
    const glow = c.createRadialGradient(cx, cy, r * 0.25, cx, cy, r * 1.21);
    glow.addColorStop(0, '#66bc9e19');
    glow.addColorStop(0.81, '#62b59d12');
    glow.addColorStop(1, '#62b59d00');
    circle(cx, cy, r * 1.21, glow, true);
    const sphere = c.createRadialGradient(cx - r * 0.38, cy - r * 0.4, r * 0.06, cx, cy, r);
    sphere.addColorStop(0, '#2b5351');
    sphere.addColorStop(0.72, '#1b4140');
    sphere.addColorStop(1, '#193a38');
    circle(cx, cy, r, sphere, true);
    c.lineWidth = 0.75;
    function mesh(point) {
      c.beginPath();
      let prev = null;
      for (let t = 0; t <= 84; t++) {
        const p = project(point((t * tau) / 84));
        if (!prev || p.z < 0 || prev.z < 0) c.moveTo(p.x, p.y);
        else c.lineTo(p.x, p.y);
        prev = p;
      }
      c.strokeStyle = '#96ccaf43';
      c.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 12;
      mesh((b) => ({ x: Math.cos(b) * Math.sin(a), y: Math.sin(b), z: Math.cos(b) * Math.cos(a) }));
    }
    for (let i = -4; i <= 4; i++) {
      const a = (i * Math.PI) / 10;
      mesh((b) => ({ x: Math.cos(a) * Math.sin(b), y: Math.sin(a), z: Math.cos(a) * Math.cos(b) }));
    }
    circle(cx, cy, r, '#a5d1ba9c');
    const { features, books, locations, active, selection } = this.data;
    const points = features.map((f) => ({
      ...project(locations.get(f.id)),
      id: f.id,
      kind: 'feature',
      name: f.value,
      color: f.color || colors.get(f.layer),
      links: f.members,
    }));
    const hubs = new Map(
      books.map((b, i) => {
        const a = (i * tau) / books.length + 0.16,
          spread = books.length === 1 ? 0 : this.data.comparisonBooks ? 0.58 : books.length > 7 ? 0.46 : 0.34;
        return [
          b.id,
          {
            ...project(this.data.bookLocations?.get(b.id) ?? { x: Math.cos(a) * spread, y: Math.sin(a) * spread, z: 0.14 * Math.sin(a * 2) }),
            id: b.id,
            kind: 'book',
            name: b.title,
            color: '#eee2b8',
          },
        ];
      }),
    );
    for (const p of points)
      for (const id of p.links) {
        const hub = hubs.get(id);
        if (!hub) continue;
        const focused = p.id === active;
        const comparing = this.data.comparisonBooks?.includes(id);
        if (points.length > 70 && !focused && !selection.length) continue;
        c.lineWidth = focused || comparing ? 2 : 0.7;
        c.strokeStyle = p.color + (focused || comparing ? 'ed' : this.data.comparisonBooks ? '86' : p.z < 0 ? '23' : '55');
        if (this.data.focusEdges && active && !focused && !comparing) c.strokeStyle = p.color + '21';
        c.beginPath();
        c.moveTo(hub.x, hub.y);
        c.quadraticCurveTo(
          (p.x + hub.x) * 0.5 + (hub.y - p.y) * 0.12,
          (p.y + hub.y) * 0.5 + (p.x - hub.x) * 0.12,
          p.x,
          p.y,
        );
        c.stroke();
      }
    const ordered = [...points, ...hubs.values()].sort((a, b) => a.z - b.z);
    this.targets = [];
    for (const p of ordered) {
      const book = p.kind === 'book',
        selected = p.id === active;
      const size = book ? 5.5 : selected ? 6 : 4.1;
      c.lineWidth = selected ? 1.5 : 1;
      if (book) {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(Math.PI / 4);
        c.fillStyle = p.color;
        c.fillRect(-4, -4, 8, 8);
        if (this.data.highlightedBooks?.includes(p.id) || this.data.comparisonBooks?.includes(p.id)) {
          c.strokeStyle = '#fae9ad';
          c.lineWidth = 2;
          c.strokeRect(-6, -6, 12, 12);
        }
        c.restore();
      } else {
        circle(p.x, p.y, size, p.color + (p.z < -0.15 && !selected ? '9a' : 'ff'), true);
      }
      if (selection.length === 2 && p.links?.length === 2) circle(p.x, p.y, size + 4, p.color);
      else if (selected && selection.length < 2) circle(p.x, p.y, size + 4, p.color);
      this.targets.push({ ...p, r: Math.max(9, size + 3) });
    }
    // Reserve labels for the selected feature and books before placing other labels.
    const taken = [];
    const labelOrder = [...this.targets].sort(
      (a, b) =>
        Number(b.id === active) - Number(a.id === active) ||
        (Number(b.kind === 'book') - Number(a.kind === 'book')) * (this.data.featureLabelsFirst ? -1 : 1) ||
        b.z - a.z,
    );
    for (const p of labelOrder) {
      const selected = p.id === active,
        book = p.kind === 'book';
      if (!selected && p.z < -0.35 && !book && !this.data.featureLabelsFirst) continue;
      if (book && this.data.bookLabelIds && !this.data.bookLabelIds.has(p.id)) continue;
      const abbreviate = book || !this.data.featureLabelsFirst;
      const text = abbreviate && [...p.name].length > 10 ? [...p.name].slice(0, 9).join('') + '…' : p.name;
      c.font = (selected ? '600 ' : '') + '12px "Microsoft YaHei",system-ui,sans-serif';
      const width = c.measureText(text).width + 12,
        height = 20;
      const candidates = [
        [9, -10],
        [-width - 9, -10],
        [-width / 2, 8],
        [-width / 2, -29],
      ];
      for (const [dx, dy] of candidates) {
        const x = p.x + dx,
          y = p.y + dy;
        if (
          x < 3 ||
          x + width > w - 3 ||
          y < 2 ||
          y + height > h - 2 ||
          taken.some(
            (b) => x < b.x + b.w + 2 && x + width + 2 > b.x && y < b.y + b.h + 2 && y + height + 2 > b.y,
          )
        )
          continue;
        p.box = { x, y, w: width, h: height };
        taken.push(p.box);
        c.fillStyle = selected ? '#c5ead4' : book ? '#223632ed' : '#153331e8';
        c.beginPath();
        if (c.roundRect) c.roundRect(x, y, width, height, 4);
        else c.rect(x, y, width, height);
        c.fill();
        c.fillStyle = selected ? '#133a30' : book ? '#f1e6c3' : '#ddeee3';
        c.fillText(text, x + 6, y + 14);
        break;
      }
    }
  }
}
