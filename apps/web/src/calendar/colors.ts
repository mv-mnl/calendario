export const CALENDAR_COLORS = [
  { value: '#3b82f6', name: 'Azul' },
  { value: '#0f766e', name: 'Verde azulado' },
  { value: '#4d7c0f', name: 'Verde oliva' },
  { value: '#f59e0b', name: 'Ámbar' },
  { value: '#ea580c', name: 'Naranja' },
  { value: '#e11d48', name: 'Carmín' },
  { value: '#9333ea', name: 'Violeta' },
  { value: '#64748b', name: 'Gris' },
];

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Texto blanco o casi negro, el que más contraste según WCAG. */
export function textColorOn(background: string): string {
  const value = luminance(background);
  return 1.05 / (value + 0.05) >= (value + 0.05) / (luminance('#111827') + 0.05) ? '#ffffff' : '#111827';
}
