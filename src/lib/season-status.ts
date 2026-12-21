// Encerrar e Reabrir temporada (CONTEXT.md): recusas compartilhadas entre a
// action e os testes.

export const SEASON_OPEN_TOURNAMENT_ERROR =
  "Temporada tem torneio Pendente ou Rodando: encerre ou cancele o torneio antes de encerrar a temporada";

// Trava da temporada encerrada: a única recusa de toda ação que mudaria o
// ranking de uma temporada encerrada.
export const SEASON_CLOSED_ERROR =
  "Temporada encerrada: reabra a temporada antes de mexer nos torneios dela";

// Temporada em foco no ranking, no dashboard e no perfil: a ativa; sem ativa (logo
// depois de Encerrar temporada), a encerrada mais recente, para o ranking final
// continuar à vista; sem nenhuma das duas, a primeira da lista (a criada por último).
export function pickCurrentSeason<T extends { isActive: boolean; closedAt: Date | null }>(
  seasons: T[]
): T | null {
  const active = seasons.find((s) => s.isActive);
  if (active) return active;
  const lastClosed = seasons
    .filter((s) => s.closedAt !== null)
    .toSorted((a, b) => b.closedAt!.getTime() - a.closedAt!.getTime())[0];
  return lastClosed ?? seasons[0] ?? null;
}
