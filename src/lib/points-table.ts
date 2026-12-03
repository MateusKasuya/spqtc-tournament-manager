const POINTS_TABLE: Record<number, number> = {
  1: 12,
  2: 10,
  3: 8,
  4: 6,
  5: 4,
  6: 2,
};

const DEFAULT_POINTS = 1;

export function getPointsForPosition(position: number): number {
  return POINTS_TABLE[position] ?? DEFAULT_POINTS;
}

// Bônus de ranking por eliminação em torneios bounty: cada knockout coletado
// (uma transação bounty_earned) rende este valor ao eliminador.
export const ELIMINATION_BONUS_POINTS = 0.25;

// Multiplicador de pontos da etapa, em centésimos (100 = 1x): de 1x a 10x com
// até 2 casas. Multiplica só os pontos da posição, não o bônus de Knockout.
export const DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS = 100;
export const MIN_POINTS_MULTIPLIER_HUNDREDTHS = 100;
export const MAX_POINTS_MULTIPLIER_HUNDREDTHS = 1000;
export const POINTS_MULTIPLIER_ERROR = "Multiplicador de pontos deve ficar entre 1x e 10x, com ate 2 casas decimais";

// Sem Posição final (ainda em jogo ao sair de um acordo) não há pontos de ranking.
// A conta é em centésimos de ponto (inteiros) para o resultado sair exato em 2 casas.
export function rankingPoints(position: number | null, knockouts: number, multiplierHundredths: number): number {
  if (position === null) return 0;
  const hundredths =
    getPointsForPosition(position) * multiplierHundredths + knockouts * ELIMINATION_BONUS_POINTS * 100;
  return hundredths / 100;
}

// Rótulo do multiplicador ("1,5x"); null em 1x, que não se destaca.
export function formatPointsMultiplier(multiplierHundredths: number): string | null {
  if (multiplierHundredths === DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS) return null;
  return `${(multiplierHundredths / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}x`;
}
