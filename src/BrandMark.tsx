import { useEffect, useRef, useState } from 'react';
import { AppIcon } from './AppIcon';

export function RibbonOrbit({ emblemOnly = false }: { emblemOnly?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;
    let frame = 0, alive = true;
    const image = new Image();
    image.onload = () => {
      if (!alive) return;
      try {
        const size = 800, count = size * size;
        const base = document.createElement('canvas'), ribbon = document.createElement('canvas');
        base.width = ribbon.width = size; base.height = ribbon.height = size;
        const output = canvas.current?.getContext('2d');
        const composite = document.createElement('canvas');
        composite.width = composite.height = size;
        const context = emblemOnly ? composite.getContext('2d') : output;
        const baseContext = base.getContext('2d', { willReadFrequently: true }), ribbonContext = ribbon.getContext('2d');
        if (!output || !context || !baseContext || !ribbonContext) return;
        baseContext.drawImage(image, 0, 0, size, size);
        const pixels = baseContext.getImageData(0, 0, size, size), gold = ribbonContext.createImageData(size, size);
        const mask = new Uint8Array(count), queued = new Uint8Array(count), queue = new Int32Array(count);
        let tail = 0;
        // Extract only the large emblem's original gold pixels, never the wordmark.
        for (let y = 88; y < 416; y++) for (let x = 192; x < 608; x++) {
          const index = y * size + x, at = index * 4;
          const r = pixels.data[at], g = pixels.data[at + 1], b = pixels.data[at + 2];
          if (r > 100 && g > 65 && r > g * 1.02 && r > b * 1.3 && g > b * 1.2) {
            mask[index] = 1;
            gold.data[at] = r; gold.data[at + 1] = g; gold.data[at + 2] = b; gold.data[at + 3] = 255;
          }
        }
        const neighbors = [-1, 1, -size, size];
        for (let index = 0; index < count; index++) if (mask[index] && neighbors.some(delta => !mask[index + delta])) { queue[tail++] = index; queued[index] = 1; }
        // Fill the temporarily uncovered ribbon area from adjacent original pixels.
        for (let head = 0; head < tail; head++) {
          const index = queue[head], rgb = [0, 0, 0]; let samples = 0;
          for (const delta of neighbors) if (!mask[index + delta]) {
            samples++;
            for (let channel = 0; channel < 3; channel++) rgb[channel] += pixels.data[(index + delta) * 4 + channel];
          }
          if (!samples) continue;
          for (let channel = 0; channel < 3; channel++) pixels.data[index * 4 + channel] = rgb[channel] / samples;
          mask[index] = 0;
          for (const delta of neighbors) if (mask[index + delta] && !queued[index + delta]) { queued[index + delta] = 1; queue[tail++] = index + delta; }
        }
        baseContext.putImageData(pixels, 0, 0); ribbonContext.putImageData(gold, 0, 0);
        const flowing = document.createElement('canvas');
        flowing.width = flowing.height = size;
        const flow = flowing.getContext('2d');
        if (!flow) return;
        const plus = new Path2D('M517 183H537V203H557V223H537V243H517V223H497V203H517Z');
        const began = performance.now();
        let lastPaint = -Infinity;
        setVisible(true);
        const draw = (time: number) => {
          if (!alive) return;
          frame = requestAnimationFrame(draw);
          // Keep the motion light in compact toolbars and pause painting off-tab.
          if (document.hidden || time - lastPaint < 1000 / 30) return;
          lastPaint = time;
          const progress = ((time - began) % 3000) / 3000;
          // Hold the exact original artwork at each loop boundary. A smooth
          // envelope keeps the ribbon and cross settled before the next orbit.
          const travel = Math.max(0, Math.min(1, (progress - .1) / .8));
          const envelope = Math.sin(Math.PI * travel) ** 2;
          context.clearRect(0, 0, size, size);
          if (envelope < .0001) {
            context.drawImage(image, 0, 0, size, size);
          } else {
            context.drawImage(base, 0, 0);
            flow.clearRect(0, 0, size, size);
            // Advect the original gold texture along its diagonal, folded
            // silhouette. Traveling bends create a snake-like wrap around the
            // stationary O; the ribbon itself never rotates as a rigid object.
            for (let x = 192; x < 608; x += 2) {
              const u = (x - 192) / 416;
              const taper = Math.sin(Math.PI * u);
              const wave = 2 * Math.PI * (u * 1.5 - travel);
              const dx = 3 * envelope * taper * Math.cos(wave);
              const dy = 13 * envelope * taper * Math.sin(wave);
              flow.drawImage(ribbon, x, 88, 2, 328, x + dx, 88 + dy, 2.75, 328);
            }
            // A soft traveling highlight follows the gold, never the O or text.
            flow.save();
            flow.globalCompositeOperation = 'source-atop';
            const center = 180 + travel * 440;
            const shine = flow.createLinearGradient(center - 55, 0, center + 55, 0);
            shine.addColorStop(0, 'rgba(255,238,177,0)');
            shine.addColorStop(.5, `rgba(255,238,177,${.24 * envelope})`);
            shine.addColorStop(1, 'rgba(255,238,177,0)');
            flow.fillStyle = shine; flow.fillRect(192, 88, 416, 328);
            flow.restore();
            context.drawImage(flowing, 0, 0);
            // The white medical cross gently grows 12%, glows, then retracts.
            context.save();
            context.translate(527, 213);
            context.scale(1 + .12 * envelope, 1 + .12 * envelope);
            context.translate(-527, -213);
            context.shadowColor = `rgba(255,221,128,${.8 * envelope})`;
            context.shadowBlur = 14 * envelope;
            context.fillStyle = '#ffffff'; context.fill(plus);
            context.restore();
          }
          if (canvas.current) {
            canvas.current.dataset.loopProgress = progress.toFixed(3);
            canvas.current.dataset.resting = String(envelope < .0001);
          }
          if (emblemOnly) {
            output.clearRect(0, 0, 400, 340);
            output.drawImage(composite, 200, 80, 400, 340, 0, 0, 400, 340);
          }
        };
        frame = requestAnimationFrame(draw);
      } catch { if (alive) setVisible(false); /* The original logo remains the fallback. */ }
    };
    const motionChanged = () => {
      if (motion.matches) { cancelAnimationFrame(frame); setVisible(false); }
    };
    motion.addEventListener('change', motionChanged);
    image.src = '/images/orellis-original-logo.jpeg';
    return () => { alive = false; cancelAnimationFrame(frame); image.onload = null; motion.removeEventListener('change', motionChanged); };
  }, [emblemOnly]);
  return <canvas ref={canvas} width={emblemOnly ? 400 : 800} height={emblemOnly ? 340 : 800} aria-hidden="true" data-logo-motion="ribbon-orbit" data-loop-duration="3000" className={`pointer-events-none absolute inset-0 h-full w-full motion-reduce:hidden ${visible ? 'block' : 'hidden'}`} />;
}
export function AnimatedBrandMark({ size = 44 }: { size?: number }) {
  const [failed, setFailed] = useState(false);
  return <span role="img" aria-label="Orellis Care Partners emblem" data-brand-mark="animated" style={{width:size,height:size}} className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
    {failed ? <AppIcon name="heart" className="!h-7 !w-7 text-navy" /> : <span aria-hidden="true" className="relative block aspect-[400/340] w-full overflow-hidden">
      <picture className="block h-full w-full">
        <source type="image/webp" srcSet="/images/orellis-emblem.webp"/>
        <img src="/images/orellis-emblem.png" alt="" width={800} height={680} className="block h-full w-full" onError={() => setFailed(true)}/>
      </picture>
      <RibbonOrbit emblemOnly />
    </span>}
  </span>;
}
