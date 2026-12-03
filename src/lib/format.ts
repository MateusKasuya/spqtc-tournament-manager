import { DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS } from "@/lib/points-table";

export function formatCurrency(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

export function formatChips(chips: number): string {
  return new Intl.NumberFormat("pt-BR").format(chips);
}

export function formatTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

// Contagem regressiva longa: mm:ss como o Relógio e, a partir de 1 hora, h:mm:ss.
export function formatCountdown(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  if (hours === 0) return formatTime(totalSeconds);
  return `${hours}:${formatTime(totalSeconds % 3600)}`;
}

// Pontos de ranking: inteiros ficam limpos (12) e frações usam vírgula (12,25).
export function formatPoints(value: number | string | null | undefined): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(Number(value ?? 0));
}

// Rótulo do Multiplicador de pontos ("1,5x"); null em 1x, que não se destaca.
export function formatPointsMultiplier(multiplierHundredths: number): string | null {
  if (multiplierHundredths === DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS) return null;
  return `${formatPoints(multiplierHundredths / 100)}x`;
}
