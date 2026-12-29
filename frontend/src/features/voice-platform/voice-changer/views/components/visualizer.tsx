import * as React from "react";
import { cn } from "@wavenexa/ui";
import { useReducedMotion } from "framer-motion";

/** Reads a CSS custom property as a color the canvas understands. */
function themeColor(el: Element, name: string, fallback: string) {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}

/**
 * Live spectrum (bars) and waveform (line) of an AnalyserNode on a <canvas>. Redraws every frame;
 * with reduced motion it updates a few times a second. Sizes itself to its container (DPR aware).
 */
export function AudioVisualizer({ analyser, active, className, label }: { analyser: AnalyserNode | null; active: boolean; className?: string; label: string }) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = canvas.getContext("2d");
    if (!g) return;
    let raf = 0;
    let timer = 0;
    let width = 0;
    let height = 0;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const primary = themeColor(canvas, "--color-primary", "#2563eb");
    const info = themeColor(canvas, "--color-info", "#0ea5e9");
    const muted = themeColor(canvas, "--color-border", "#e5e7eb");
    const freq = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const wave = analyser ? new Uint8Array(analyser.fftSize) : null;

    const draw = () => {
      g.clearRect(0, 0, width, height);
      // Baseline.
      g.strokeStyle = muted;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, height / 2);
      g.lineTo(width, height / 2);
      g.stroke();
      if (!analyser || !freq || !wave || !active) return;

      // Spectrum: speech lives below ~8 kHz, so show the lower third of the bins.
      analyser.getByteFrequencyData(freq);
      const bins = Math.floor(freq.length / 3);
      const bars = Math.max(16, Math.min(96, Math.floor(width / 7)));
      const step = bins / bars;
      const bw = width / bars;
      const grad = g.createLinearGradient(0, height, 0, 0);
      grad.addColorStop(0, primary);
      grad.addColorStop(1, info);
      g.fillStyle = grad;
      g.globalAlpha = 0.35;
      for (let i = 0; i < bars; i++) {
        let peak = 0;
        for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) peak = Math.max(peak, freq[j] ?? 0);
        const h = (peak / 255) * height * 0.95;
        g.fillRect(i * bw + 1, height - h, Math.max(1, bw - 2), h);
      }
      g.globalAlpha = 1;

      // Waveform.
      analyser.getByteTimeDomainData(wave);
      g.strokeStyle = primary;
      g.lineWidth = 2;
      g.lineJoin = "round";
      g.beginPath();
      const sliceW = width / wave.length;
      for (let i = 0; i < wave.length; i++) {
        const y = ((wave[i] ?? 128) / 255) * height;
        if (i === 0) g.moveTo(0, y);
        else g.lineTo(i * sliceW, y);
      }
      g.stroke();
    };

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      resize();
      draw();
    }) : null;
    ro?.observe(canvas);
    if (!active || !analyser) {
      draw();
      return () => ro?.disconnect();
    }
    if (reduce) {
      draw();
      timer = window.setInterval(draw, 250);
    } else {
      const loop = () => {
        draw();
        raf = requestAnimationFrame(loop);
      };
      loop();
    }
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(timer);
      ro?.disconnect();
    };
  }, [analyser, active, reduce]);

  return <canvas ref={canvasRef} role="img" aria-label={label} className={cn("block h-40 w-full rounded-xl bg-muted/40", className)} />;
}
