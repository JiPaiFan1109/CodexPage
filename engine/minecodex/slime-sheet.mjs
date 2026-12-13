// Reproduce the built-in companion from the MineCodex editor preview.
export function drawSlimeSheet(document) {
  const canvas = document.createElement('canvas');
  const width = 64;
  const height = 70;
  const columns = 8;
  const rows = 9;
  canvas.width = width * columns;
  canvas.height = height * rows;
  const ctx = canvas.getContext('2d');

  for (let row = 0; row < rows; row++) {
    for (let frame = 0; frame < columns; frame++) {
      const phase = frame / 6 * Math.PI * 2;
      const thinking = row === 7;
      const happy = row === 3 || row === 4;
      const failed = row === 5;
      const jump = happy ? -Math.abs(Math.sin(phase)) * 14 : 0;
      const squash = thinking ? 1 + Math.sin(phase * 2) * .05 :
        failed ? .7 + Math.sin(phase) * .02 : 1 + Math.sin(phase) * (happy ? .06 : .04);
      const rx = 23 * (2 - squash);
      const ry = 21 * squash;
      const eyeY = -ry * .8;

      ctx.save();
      ctx.translate(frame * width + width / 2, row * height + height - 8);
      ctx.fillStyle = 'rgba(60,20,40,.16)';
      ctx.beginPath();
      ctx.ellipse(0, 2, Math.max(8, 20 + jump * .4), 4, 0, 0, 6.28);
      ctx.fill();
      ctx.translate(0, jump);

      const body = ctx.createRadialGradient(-7, -ry * 1.5, 2, 0, -ry * .8, rx * 1.3);
      body.addColorStop(0, '#ffffff');
      body.addColorStop(.4, '#ffd9e8');
      body.addColorStop(1, '#f193b8');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-rx, 0);
      ctx.bezierCurveTo(-rx, -ry * 2.05, rx, -ry * 2.05, rx, 0);
      ctx.quadraticCurveTo(0, 4, -rx, 0);
      ctx.fill();
      ctx.strokeStyle = '#b85a82';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = ctx.strokeStyle = '#4a2236';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (const sign of [-1, 1]) {
        const eyeX = sign * 8;
        ctx.beginPath();
        if (happy) {
          ctx.arc(eyeX, eyeY + 2, 3.5, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
        } else if (failed || (!thinking && frame === 4)) {
          ctx.moveTo(eyeX - 3, eyeY - (failed ? 3 : 0));
          ctx.lineTo(eyeX + 3, eyeY + (failed ? 3 : 0));
          if (failed) {
            ctx.moveTo(eyeX + 3, eyeY - 3);
            ctx.lineTo(eyeX - 3, eyeY + 3);
          }
          ctx.stroke();
        } else {
          ctx.arc(eyeX + (thinking ? 2 : 0), eyeY - (thinking ? 1.5 : 0), thinking ? 2.4 : 2.6, 0, 6.28);
          ctx.fill();
        }
      }
      if (thinking) for (let dot = 0; dot < frame % 4; dot++) {
        ctx.beginPath();
        ctx.arc(10 + dot * 6, -ry * 2.05 - 6, 1.8, 0, 6.28);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(255,120,160,.45)';
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(sign * 14, eyeY + 5, 3.6, 2.2, 0, 0, 6.28);
        ctx.fill();
      }
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (failed) ctx.arc(0, eyeY + 9, 3, Math.PI * 1.15, Math.PI * 1.85);
      else ctx.arc(0, eyeY + 4, happy ? 3.4 : 2.4, Math.PI * .15, Math.PI * .85);
      ctx.stroke();
      ctx.restore();
    }
  }
  return canvas;
}
