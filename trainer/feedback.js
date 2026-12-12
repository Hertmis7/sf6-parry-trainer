(() => {
  'use strict';
  const root = document.getElementById('parryGlow');
  const wash = document.createElement('div');
  root.append(wash);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const bursts = new Set();
  const turn = 2 * Math.PI;
  let pulse;

  function burst(perfect, x, y) {
    // Keep each drawing surface local to the tap, even on large monitors.
    const canvas = document.createElement('canvas');
    canvas.style.left = Number.isFinite(x) ? x + 'px' : '50%';
    canvas.style.top = Number.isFinite(y) ? y + 'px' : '50%';
    canvas.width = canvas.height = Math.round(380 * Math.min(devicePixelRatio || 1, 2));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const half = canvas.width / 2;
    ctx.setTransform(half / 190, 0, 0, half / 190, half, half);
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';

    const colors = perfect ? ['#fffbd2', '#ffb133', '#fff37b'] : ['#a2f9ff', '#398aff', '#5bc4ff'];
    const count = perfect ? 44 : 21;
    const sparks = Array.from({length: count}, (_, i) => {
      const angle = turn * (i + Math.random()) / count;
      const distance = (perfect ? 155 : 98) * (.44 + Math.random() * .56);
      return {
        x: Math.cos(angle) * distance, y: Math.sin(angle) * distance,
        life: .62 + Math.random() * .38, width: .9 + Math.random() * 2.2,
        color: colors[i % 3], star: perfect && i % 4 === 0
      };
    });
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 72);
    halo.addColorStop(0, '#ffffff');
    halo.addColorStop(.25, colors[1] + 'a0');
    halo.addColorStop(1, colors[1] + '00');

    let frame;
    function stop() {
      cancelAnimationFrame(frame);
      canvas.remove();
      bursts.delete(stop);
    }
    function ring(radius, color, width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, turn);
      ctx.stroke();
    }
    const start = performance.now(), duration = perfect ? 590 : 365;
    function paint(now) {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1 || reduced.matches) return stop();
      ctx.clearRect(-190, -190, 380, 380);
      ctx.globalAlpha = Math.max(0, 1 - 3 * t);
      ctx.fillStyle = halo;
      ctx.fillRect(-72, -72, 144, 144);
      ctx.globalAlpha = Math.max(0, 1 - 1.75 * t);
      const radius = 8 + (perfect ? 113 : 72) * (1 - (1 - t) ** 4);
      ring(radius, colors[0], 2.2);
      if (perfect) ring(radius * .78, colors[1], 4);

      for (const spark of sparks) {
        const u = t / spark.life;
        if (u >= 1) continue;
        // Decelerating sparks with a short trail and a downward arc.
        const head = 1 - (1 - u) ** 3;
        const tail = 1 - (1 - Math.max(0, u - .085)) ** 3;
        const px = spark.x * head, py = spark.y * head + 26 * u * u;
        ctx.globalAlpha = 1 - u * u;
        ctx.strokeStyle = spark.color;
        ctx.lineWidth = spark.width * (1 - .5 * u);
        ctx.beginPath();
        ctx.moveTo(spark.x * tail, spark.y * tail + 26 * (u - .085) ** 2);
        ctx.lineTo(px, py);
        ctx.stroke();
        if (spark.star) {
          const r = 5 * Math.sin(u * Math.PI);
          ctx.fillStyle = colors[0];
          ctx.beginPath();
          ctx.moveTo(px, py - r * 1.5);
          ctx.lineTo(px + r, py);
          ctx.lineTo(px, py + r * 1.5);
          ctx.lineTo(px - r, py);
          ctx.fill();
        }
      }
      frame = requestAnimationFrame(paint);
    }
    if (bursts.size >= 4) bursts.values().next().value();
    bursts.add(stop);
    root.append(canvas);
    frame = requestAnimationFrame(paint);
  }

  function play(success, clientX, clientY) {
    pulse?.cancel();
    wash.className = success ? 'wash perfect' : 'wash';
    wash.dataset.label = success ? '精防' : '蓝防';
    pulse = wash.animate(reduced.matches ? [{opacity: 1}, {opacity: 1}] :
      [{opacity: 1}, {opacity: .92, offset: .32}, {opacity: 0}],
      {duration: success ? 510 : 320});
    if (!reduced.matches) burst(success, clientX, clientY);
  }
  function reset() {
    pulse?.cancel();
    for (const stop of bursts) stop();
  }
  window.parryFeedback = {play, reset};
})();
