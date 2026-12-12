// Partículas animadas en canvas para victorias y explosiones.

export class ParticleFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.raf = null;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = 0;
    this.height = 0;
    this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    this.width = Math.max(1, parent.clientWidth);
    this.height = Math.max(1, parent.clientHeight);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  palette() {
    const styles = getComputedStyle(document.documentElement);
    const values = ['--fx-a', '--fx-b', '--fx-c', '--fx-d']
      .map((name) => styles.getPropertyValue(name).trim())
      .filter(Boolean);
    return values.length ? values : ['#22d3ee', '#f472b6', '#facc15', '#4ade80'];
  }

  spawn(x, y, options = {}) {
    const {
      count = 30,
      speed = 4,
      spread = Math.PI * 2,
      angle = -Math.PI / 2,
      gravity = 0.12,
      life = 900,
      size = 5,
      shape = 'circle',
      upward = false,
      palette = this.palette(),
    } = options;

    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const v = speed * (0.35 + Math.random() * 0.9);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - (upward ? 2 + Math.random() * 3 : 0),
        gravity,
        life: life * (0.6 + Math.random() * 0.6),
        age: 0,
        size: size * (0.5 + Math.random()),
        color: palette[Math.floor(Math.random() * palette.length)],
        shape: shape === 'mixed' ? (Math.random() < 0.5 ? 'rect' : 'circle') : shape,
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.3,
      });
    }
    this.start();
  }

  explode(x, y) {
    if (this.reduced) return;
    this.spawn(x, y, {
      count: 46,
      speed: 6,
      gravity: 0.18,
      life: 850,
      size: 5,
      shape: 'mixed',
      palette: ['#fb7185', '#f97316', '#facc15', '#f472b6'],
    });
  }

  celebrate() {
    if (this.reduced) return;
    const palette = this.palette();
    for (let i = 0; i < 70; i++) {
      this.particles.push({
        x: Math.random() * this.width,
        y: -10 - Math.random() * 40,
        vx: (Math.random() - 0.5) * 1.6,
        vy: 1.5 + Math.random() * 3,
        gravity: 0.035,
        life: 2200 + Math.random() * 900,
        age: 0,
        size: 4 + Math.random() * 5,
        color: palette[Math.floor(Math.random() * palette.length)],
        shape: Math.random() < 0.6 ? 'rect' : 'circle',
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.25,
      });
    }
    this.start();
  }

  start() {
    if (this.raf !== null) return;
    let last = performance.now();
    const step = (now) => {
      this.raf = null;
      const dt = Math.min(3, Math.max(0.25, (now - last) / 16.667));
      last = now;
      this.update(dt);
      if (this.particles.length) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  update(dt = 1) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    const next = [];
    for (const p of this.particles) {
      p.age += 16 * dt;
      if (p.age >= p.life) continue;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;

      const alpha = Math.max(0, 1 - p.age / p.life);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      next.push(p);
    }
    this.particles = next;
  }

  clear() {
    this.particles = [];
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.ctx.clearRect(0, 0, this.width, this.height);
  }
}
