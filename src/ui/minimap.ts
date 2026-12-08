import { getSurfaceAt, PIN_POS } from '../course/heightmap';
import { SurfaceType } from '../types';

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private terrainCache: ImageData | null = null;

  constructor(canvasId: string) {
    const el = document.getElementById(canvasId);
    if (!(el instanceof HTMLCanvasElement)) {
      throw new Error(`Minimap canvas #${canvasId} not found`);
    }
    this.canvas = el;
    const ctx = el.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for minimap');
    this.ctx = ctx;
    this.bakeTerrain();
  }

  private worldToMap(wx: number, wz: number): { mx: number; my: number } {
    const mx = ((wx + 75) / 150) * this.canvas.width;
    const my = ((wz + 145) / 290) * this.canvas.height;
    return { mx, my };
  }

  private mapToWorld(mx: number, my: number): { wx: number; wz: number } {
    const wx = (mx / this.canvas.width) * 150 - 75;
    const wz = (my / this.canvas.height) * 290 - 145;
    return { wx, wz };
  }

  private colorForSurface(s: SurfaceType): [number, number, number] {
    switch (s) {
      case 'tee':
        return [96, 165, 250];
      case 'fairway':
        return [147, 197, 253];
      case 'green':
        return [125, 211, 252];
      case 'rough':
        return [226, 232, 240];
      case 'bunker':
        return [203, 213, 225];
      case 'water':
      case 'ob':
        return [30, 58, 138];
    }
  }

  private bakeTerrain(): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const img = this.ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const { wx, wz } = this.mapToWorld(x, y);
        const surf = getSurfaceAt(wx, wz);
        const [r, g, b] = this.colorForSurface(surf);
        const idx = (y * w + x) * 4;
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 255;
      }
    }
    this.terrainCache = img;
  }

  public render(ballX: number, ballZ: number, aimAngleRad: number, aimYards: number): void {
    if (this.terrainCache) {
      this.ctx.putImageData(this.terrainCache, 0, 0);
    }

    const b = this.worldToMap(ballX, ballZ);
    const aimMeters = aimYards * 0.9144;
    const tx = ballX + Math.sin(aimAngleRad) * aimMeters;
    const tz = ballZ - Math.cos(aimAngleRad) * aimMeters;
    const t = this.worldToMap(tx, tz);

    this.ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    this.ctx.lineWidth = 1.5;
    this.ctx.setLineDash([3, 3]);
    this.ctx.beginPath();
    this.ctx.moveTo(b.mx, b.my);
    this.ctx.lineTo(t.mx, t.my);
    this.ctx.stroke();
    this.ctx.setLineDash([]);

    const p = this.worldToMap(PIN_POS.x, PIN_POS.z);
    this.ctx.fillStyle = '#ef4444';
    this.ctx.beginPath();
    this.ctx.arc(p.mx, p.my, 4, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.lineWidth = 1.2;
    this.ctx.stroke();

    this.ctx.fillStyle = '#ffffff';
    this.ctx.beginPath();
    this.ctx.arc(b.mx, b.my, 3.8, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.strokeStyle = '#0f172a';
    this.ctx.lineWidth = 1.2;
    this.ctx.stroke();
  }
}
