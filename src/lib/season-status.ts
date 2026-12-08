// Encerrar e Reabrir temporada (CONTEXT.md): recusas compartilhadas entre a
// action e os testes.

export const SEASON_OPEN_TOURNAMENT_ERROR =
  "Temporada tem torneio Pendente ou Rodando: encerre ou cancele o torneio antes de encerrar a temporada";

// Trava da temporada encerrada: a única recusa de toda ação que mudaria o
// ranking de uma temporada encerrada.
export const SEASON_CLOSED_ERROR =
  "Temporada encerrada: reabra a temporada antes de mexer nos torneios dela";
