const TAU = 2 * Math.PI;
const wrap = value => value - Math.floor(value);
const velocity = { rain: .85, snow: .095, petal: .075, bubble: -.08, star: -.015, firefly: .012,
  ember: -.16, steam: -.28, confetti: .34 };

export function createParticles(canvas, props, count) {
  const width = canvas.width = 640;
  const height = canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Particle canvas is unavailable');
  let seed = 123456789;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const particles = Array.from({ length: count }, () => ({ x: random(), y: random(), phase: random() * TAU, scale: .6 + random() * .8 }));
  const { kind, size, wind, color, speed } = props;
  const dy = velocity[kind];
  let lastTime;
  return seconds => {
    const time = seconds * speed;
    if (time === lastTime) return;
    lastTime = time;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = ctx.strokeStyle = color;
    for (const p of particles) {
      const t = time * p.scale;
      const phase = t + p.phase;
      const radius = size * p.scale;
      const sway = kind === 'rain' ? 0 : .025 * Math.sin(phase);
      const xTrack = wrap(p.x + t * wind * Math.abs(dy) * .5 + sway);
      const x = (kind === 'steam' ? .32 + .36 * xTrack : xTrack) * width;
      const yTrack = wrap(p.y + t * dy);
      const y = yTrack * height;
      ctx.beginPath();
      ctx.globalAlpha = .7;
      if (kind === 'rain') {
        ctx.globalAlpha = .55;
        ctx.lineWidth = Math.max(.6, radius * .75);
        ctx.moveTo(x, y);
        ctx.lineTo(x - wind * radius * 8, y - radius * 14);
        ctx.stroke();
      } else if (kind === 'bubble') {
        ctx.globalAlpha = .45;
        ctx.lineWidth = Math.max(.6, radius * .7);
        ctx.arc(x, y, radius * 4, 0, TAU);
        ctx.stroke();
      } else if (kind === 'petal') {
        ctx.ellipse(x, y, radius * 3.4, radius * (1.1 + .6 * Math.sin(phase)), phase, 0, TAU);
        ctx.fill();
      } else if (kind === 'steam') {
        const plume = ctx.createRadialGradient(x, y, 0, x, y, radius * (18 + (1 - yTrack) * 18));
        plume.addColorStop(0, color);
        plume.addColorStop(1, 'transparent');
        ctx.globalAlpha = .2 * Math.sin(Math.PI * yTrack);
        ctx.fillStyle = plume;
        ctx.arc(x, y, radius * 36, 0, TAU);
        ctx.fill();
        ctx.fillStyle = color;
      } else if (kind === 'confetti') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(phase);
        ctx.fillRect(-radius, -2 * radius, 2 * radius, 4 * radius);
        ctx.restore();
      } else {
        if (kind === 'star' || kind === 'firefly' || kind === 'ember') ctx.globalAlpha = .3 + .65 * Math.abs(Math.sin(phase));
        ctx.arc(x, y, radius * (kind === 'snow' ? 1.8 : kind === 'firefly' || kind === 'ember' ? 2.4 : .85), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  };
}
