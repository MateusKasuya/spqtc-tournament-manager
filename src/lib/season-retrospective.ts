// Retrospectiva da temporada (#179): os números do PDF de fim de temporada,
// calculados das linhas que o loader (src/db/season-retrospective.ts) lê do banco.
// Só entram torneios Encerrados e entradas com buy-in confirmado. Dinheiro em
// centavos; pontos são os Pontos da etapa gravados (já com o Multiplicador).

import { totalPaid } from "@/lib/tournament-entries";
import { formatPointsMultiplier } from "@/lib/format";
import { moneyBoundary } from "@/lib/mesa-panels/money-line";
import type { TournamentType } from "@/lib/knockout-ledger";
import { computePrizePool } from "@/lib/prize-pool";

export interface RetrospectivePlayer {
  id: number;
  name: string;
  nickname: string | null;
}

export interface RetrospectiveTournament {
  id: number;
  name: string;
  date: Date;
  tournamentType: TournamentType;
  buyInAmount: number;
  rebuyAmount: number;
  addonAmount: number;
  rankingFeeAmount: number;
  bountyPercentage: number;
  pointsMultiplierHundredths: number;
  prizeStructure: { position: number; percentage: number }[];
  // Primeiro buy-in confirmado: o banco não guarda o início real da etapa.
  startedAt: Date | null;
}

export interface RetrospectiveEntry {
  participantId: number;
  tournamentId: number;
  playerId: number;
  buyInPaid: boolean;
  rebuyCount: number;
  addonCount: number;
  finishPosition: number | null;
  pointsEarned: number;
  prizeAmount: number;
  currentBounty: number;
  bountiesCollected: number;
  eliminatedAt: Date | null;
}

// Um Knockout de um Eliminador (transação bounty_earned): quem derrubou e o
// participante que caiu.
export interface RetrospectiveKnockout {
  tournamentId: number;
  eliminatorPlayerId: number;
  victimParticipantId: number;
}

export interface RetrospectiveInput {
  seasonName: string;
  players: RetrospectivePlayer[];
  tournaments: RetrospectiveTournament[];
  entries: RetrospectiveEntry[];
  knockouts: RetrospectiveKnockout[];
}

export interface PlayerSeasonStats {
  playerId: number;
  name: string;
  tournamentsPlayed: number;
  totalPaid: number;
  prizes: number;
  bountyCollected: number;
  profit: number;
  // Lucro ÷ total pago; null sem nada pago.
  roi: number | null;
  wins: number;
  // Posição final até 6 (as posições que pontuam acima de 1).
  finalTables: number;
  // Etapas com Prêmio (participants.prizeAmount, a cópia da distribuição em vigor).
  prizedStages: number;
  prizedStageRate: number;
  // Média das Posições finais; null sem nenhuma.
  averagePosition: number | null;
  // Knockouts como Eliminador (só Bounty Builder registra o Eliminador).
  knockouts: number;
  rebuys: number;
  // Etapas em que caiu na Bolha (logo depois da Fronteira do dinheiro).
  bubbles: number;
  // Etapas em que foi o primeiro a cair (a última Posição final).
  firstOut: number;
  // Minutos do início aproximado da etapa até a Eliminação (ou até o fim dela,
  // para quem não caiu), em média; null sem etapa com horário.
  averageSurvivalMinutes: number | null;
}

export interface Nemesis {
  victim: string;
  // Quem mais derrubou a Vítima; empate lista todos.
  eliminators: string[];
  knockouts: number;
}

export interface Duel {
  eliminator: string;
  victim: string;
}

// Líder de um número da temporada; empate lista todos, em ordem alfabética.
export interface Highlight {
  value: number;
  names: string[];
}

export interface StageSummary {
  tournamentId: number;
  name: string;
  date: Date;
  multiplierLabel: string | null;
  // Participantes com buy-in confirmado.
  participants: number;
  champion: string | null;
  championPlayerId: number | null;
  // Do primeiro buy-in confirmado à última Eliminação; null sem esses horários.
  durationMinutes: number | null;
}

export interface RankingRow {
  position: number;
  playerId: number;
  name: string;
  points: number;
  wins: number;
  bestPosition: number;
  tournamentsPlayed: number;
  // Posição no ranking antes da etapa final; null para quem só jogou a final.
  positionBeforeFinal: number | null;
}

export interface FinalStage {
  tournamentId: number;
  name: string;
  // "2x"; null quando a final vale 1x.
  multiplierLabel: string | null;
}

export interface TrajectoryLine {
  playerId: number;
  name: string;
  // Posição no ranking acumulado depois de cada etapa (ordem de data); null antes
  // da primeira etapa do jogador.
  positions: (number | null)[];
}

export interface RankingMove {
  name: string;
  from: number;
  to: number;
  // Etapa depois da qual a posição mudou.
  stage: string;
}

// Recorde de uma etapa só (maior Prêmio, maior Bounty coletado): empate lista
// cada jogador com a etapa dele.
export interface StageRecord {
  value: number;
  entries: { name: string; stage: string }[];
}

export interface SeasonTotals {
  stages: number;
  // Arrecadado: buy-ins, Rebuys e add-ons.
  collected: number;
  rankingFund: number;
  bountyArmed: number;
  prizePool: number;
  prizesPaid: number;
  averageParticipants: number;
}

export interface SeasonHighlights {
  mostWins: Highlight | null;
  mostFinalTables: Highlight | null;
  mostPrizedStages: Highlight | null;
  mostTournamentsPlayed: Highlight | null;
  bestAveragePosition: Highlight | null;
  bestPrizedStageRate: Highlight | null;
  bestRoi: Highlight | null;
  mostStagesLeading: Highlight | null;
  biggestProfit: Highlight | null;
  // O "maior patrocinador": o maior prejuízo; null se ninguém teve prejuízo.
  biggestLoss: Highlight | null;
  mostPrizes: Highlight | null;
  mostKnockouts: Highlight | null;
  mostBountyCollected: Highlight | null;
  mostRebuys: Highlight | null;
  mostBubbles: Highlight | null;
  mostFirstOut: Highlight | null;
  longestAverageSurvival: Highlight | null;
}

export interface SeasonRetrospective {
  seasonName: string;
  finalStage: FinalStage | null;
  ranking: RankingRow[];
  stages: StageSummary[];
  distinctChampions: number;
  // Quem jogou todas as etapas.
  fullAttendance: string[];
  // Médias e percentuais só valem para quem jogou pelo menos metade das etapas.
  minTournamentsForRates: number;
  trajectory: TrajectoryLine[];
  biggestClimb: RankingMove | null;
  biggestFall: RankingMove | null;
  totals: SeasonTotals;
  biggestSinglePrize: StageRecord | null;
  // Etapas Bounty Builder: as únicas que entram em Caçadores e Rivalidades.
  bountyStages: number;
  biggestSingleBounty: StageRecord | null;
  longestStage: { name: string; durationMinutes: number } | null;
  shortestStage: { name: string; durationMinutes: number } | null;
  nemeses: Nemesis[];
  mostRepeatedDuel: { knockouts: number; duels: Duel[] } | null;
  highlights: SeasonHighlights;
  players: PlayerSeasonStats[];
}

const FINAL_TABLE_LAST_POSITION = 6;

const byName = (a: string, b: string) => a.localeCompare(b, "pt-BR");

function average(values: number[]): number | null {
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

// Maior valor de uma entrada numa etapa; null se o maior é zero.
function stageRecord(
  entries: RetrospectiveEntry[],
  valueOf: (e: RetrospectiveEntry) => number,
  nameOf: (playerId: number) => string,
  stageName: (tournamentId: number) => string
): StageRecord | null {
  const best = Math.max(0, ...entries.map(valueOf));
  if (best === 0) return null;
  return {
    value: best,
    entries: entries
      .filter((e) => valueOf(e) === best)
      .map((e) => ({ name: nameOf(e.playerId), stage: stageName(e.tournamentId) })),
  };
}

// Quem tem o maior (ou menor) número entre os elegíveis. `skipZero`: um "mais X"
// em que o melhor é zero não tem líder (ninguém venceu, ninguém fez Knockout).
function leaders<T extends { name: string }>(
  rows: T[],
  valueOf: (row: T) => number | null,
  { lowerIsBetter = false, skipZero = false }: { lowerIsBetter?: boolean; skipZero?: boolean } = {}
): Highlight | null {
  const scored = rows
    .map((row) => ({ name: row.name, value: valueOf(row) }))
    .filter((r): r is { name: string; value: number } => r.value !== null);
  if (scored.length === 0) return null;
  const best = lowerIsBetter
    ? Math.min(...scored.map((r) => r.value))
    : Math.max(...scored.map((r) => r.value));
  if (skipZero && best === 0) return null;
  const names = scored
    .filter((r) => r.value === best)
    .map((r) => r.name)
    .sort(byName);
  return { value: best, names };
}

type RankedEntry = Pick<RetrospectiveEntry, "playerId" | "finishPosition" | "pointsEarned">;

// Ranking da temporada sobre um conjunto de entradas, com o mesmo desempate da tela
// /ranking (getSeasonRanking): pontos, vitórias, melhor posição e o nome do cadastro
// (não o apelido exibido). Só entra quem tem Posição final. Pontos somados em
// centésimos para não acumular erro de float.
function rankPlayers(
  entries: RankedEntry[],
  nameOf: (playerId: number) => string,
  registeredNameOf: (playerId: number) => string
) {
  const byPlayer = new Map<number, { hundredths: number; wins: number; bestPosition: number; played: number }>();
  for (const e of entries) {
    if (e.finishPosition === null) continue;
    const acc = byPlayer.get(e.playerId) ?? { hundredths: 0, wins: 0, bestPosition: Infinity, played: 0 };
    acc.played++;
    acc.hundredths += Math.round(e.pointsEarned * 100);
    if (e.finishPosition === 1) acc.wins++;
    acc.bestPosition = Math.min(acc.bestPosition, e.finishPosition);
    byPlayer.set(e.playerId, acc);
  }
  return [...byPlayer.entries()]
    .map(([playerId, acc]) => ({
      playerId,
      name: nameOf(playerId),
      points: acc.hundredths / 100,
      wins: acc.wins,
      bestPosition: acc.bestPosition,
      tournamentsPlayed: acc.played,
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.wins - a.wins ||
        a.bestPosition - b.bestPosition ||
        byName(registeredNameOf(a.playerId), registeredNameOf(b.playerId))
    )
    .map((row, i) => ({ ...row, position: i + 1 }));
}

export function buildSeasonRetrospective(input: RetrospectiveInput): SeasonRetrospective {
  const tournaments = [...input.tournaments].sort((a, b) => a.date.getTime() - b.date.getTime());
  const tournamentById = new Map(tournaments.map((t) => [t.id, t]));
  const entries = input.entries.filter((e) => e.buyInPaid && tournamentById.has(e.tournamentId));
  const playerById = new Map(input.players.map((p) => [p.id, p]));
  const nameOf = (playerId: number) => {
    const p = playerById.get(playerId);
    return p ? (p.nickname ?? p.name) : `#${playerId}`;
  };
  const registeredNameOf = (playerId: number) => playerById.get(playerId)?.name ?? "";

  const final = tournaments.at(-1) ?? null;
  const finalStage: FinalStage | null = final && {
    tournamentId: final.id,
    name: final.name,
    multiplierLabel: formatPointsMultiplier(final.pointsMultiplierHundredths),
  };
  const before = rankPlayers(
    entries.filter((e) => e.tournamentId !== final?.id),
    nameOf,
    registeredNameOf
  );
  const positionBefore = new Map(before.map((r) => [r.playerId, r.position]));
  const ranking: RankingRow[] = rankPlayers(entries, nameOf, registeredNameOf).map((r) => ({
    ...r,
    positionBeforeFinal: positionBefore.get(r.playerId) ?? null,
  }));

  // Knockouts dos Eliminadores. Na Coroação o Coroado coleta o próprio Bounty numa
  // transação bounty_earned dele sobre ele mesmo: não é Knockout de ninguém.
  const victimPlayerByParticipant = new Map(entries.map((e) => [e.participantId, e.playerId]));
  const knockouts = input.knockouts.flatMap((k) => {
    const victimPlayerId = victimPlayerByParticipant.get(k.victimParticipantId);
    if (victimPlayerId === undefined || victimPlayerId === k.eliminatorPlayerId) return [];
    return [{ eliminatorPlayerId: k.eliminatorPlayerId, victimPlayerId }];
  });
  const duelCounts = new Map<string, { eliminatorPlayerId: number; victimPlayerId: number; count: number }>();
  for (const k of knockouts) {
    const key = `${k.eliminatorPlayerId}>${k.victimPlayerId}`;
    const acc = duelCounts.get(key) ?? { ...k, count: 0 };
    acc.count++;
    duelCounts.set(key, acc);
  }
  const duels = [...duelCounts.values()];

  // Tempo de cada etapa: o banco não guarda o início real, então vale o primeiro
  // buy-in confirmado; o fim é a última Eliminação (a Coroação). Etapa lançada
  // depois do jogo não tem linha do tempo: as Eliminações ficam todas no mesmo
  // horário (a data da etapa) e o buy-in pode vir depois delas. Fica sem tempo.
  const MINUTE = 60_000;
  const timing = new Map(
    tournaments.map((t) => {
      const eliminations = entries
        .filter((e) => e.tournamentId === t.id && e.eliminatedAt !== null)
        .map((e) => e.eliminatedAt!.getTime());
      if (t.startedAt === null || eliminations.length === 0) return [t.id, null] as const;
      const start = t.startedAt.getTime();
      const end = Math.max(...eliminations);
      const sameInstant = eliminations.length > 1 && eliminations.every((ms) => ms === end);
      if (end <= start || sameInstant) return [t.id, null] as const;
      return [t.id, { start, end }] as const;
    })
  );
  const participantsIn = new Map(
    tournaments.map((t) => [t.id, entries.filter((e) => e.tournamentId === t.id).length])
  );
  const isBubble = (e: RetrospectiveEntry) => {
    const boundary = moneyBoundary(tournamentById.get(e.tournamentId)!.prizeStructure);
    return boundary > 0 && e.finishPosition === boundary + 1;
  };
  const isFirstOut = (e: RetrospectiveEntry) =>
    e.finishPosition !== null && e.finishPosition > 1 && e.finishPosition === participantsIn.get(e.tournamentId);
  const survivalMinutes = (e: RetrospectiveEntry) => {
    const t = timing.get(e.tournamentId);
    if (!t) return null;
    return ((e.eliminatedAt?.getTime() ?? t.end) - t.start) / MINUTE;
  };

  const players = input.players
    .map((player) => {
      const mine = entries.filter((e) => e.playerId === player.id);
      const paid = mine.reduce((acc, e) => acc + totalPaid(e, tournamentById.get(e.tournamentId)!), 0);
      const prizes = mine.reduce((acc, e) => acc + e.prizeAmount, 0);
      const bountyCollected = mine.reduce((acc, e) => acc + e.bountiesCollected, 0);
      const profit = prizes + bountyCollected - paid;
      const positions = mine.flatMap((e) => (e.finishPosition === null ? [] : [e.finishPosition]));
      const prizedStages = mine.filter((e) => e.prizeAmount > 0).length;
      return {
        playerId: player.id,
        name: nameOf(player.id),
        tournamentsPlayed: mine.length,
        totalPaid: paid,
        prizes,
        bountyCollected,
        profit,
        roi: paid > 0 ? profit / paid : null,
        wins: positions.filter((pos) => pos === 1).length,
        finalTables: positions.filter((pos) => pos <= FINAL_TABLE_LAST_POSITION).length,
        prizedStages,
        prizedStageRate: mine.length > 0 ? prizedStages / mine.length : 0,
        averagePosition: average(positions),
        knockouts: knockouts.filter((k) => k.eliminatorPlayerId === player.id).length,
        rebuys: mine.reduce((acc, e) => acc + e.rebuyCount, 0),
        bubbles: mine.filter(isBubble).length,
        firstOut: mine.filter(isFirstOut).length,
        averageSurvivalMinutes: average(mine.flatMap((e) => {
          const m = survivalMinutes(e);
          return m === null ? [] : [m];
        })),
      };
    })
    .filter((p) => p.tournamentsPlayed > 0);

  const stages: StageSummary[] = tournaments.map((t) => {
    const stageEntries = entries.filter((e) => e.tournamentId === t.id);
    const champion = stageEntries.find((e) => e.finishPosition === 1);
    return {
      tournamentId: t.id,
      name: t.name,
      date: t.date,
      multiplierLabel: formatPointsMultiplier(t.pointsMultiplierHundredths),
      participants: stageEntries.length,
      champion: champion ? nameOf(champion.playerId) : null,
      championPlayerId: champion?.playerId ?? null,
      durationMinutes: (() => {
        const time = timing.get(t.id);
        return time ? (time.end - time.start) / MINUTE : null;
      })(),
    };
  });
  const timedStages = stages
    .flatMap((s) => (s.durationMinutes === null ? [] : [{ name: s.name, durationMinutes: s.durationMinutes }]));
  const longestStage = timedStages.reduce<(typeof timedStages)[number] | null>(
    (best, s) => (!best || s.durationMinutes > best.durationMinutes ? s : best),
    null
  );
  const shortestStage = timedStages.reduce<(typeof timedStages)[number] | null>(
    (best, s) => (!best || s.durationMinutes < best.durationMinutes ? s : best),
    null
  );

  // Ranking acumulado depois de cada etapa.
  const rankingsAfter = tournaments.map((_, i) => {
    const upTo = new Set(tournaments.slice(0, i + 1).map((t) => t.id));
    return new Map(
      rankPlayers(entries.filter((e) => upTo.has(e.tournamentId)), nameOf, registeredNameOf).map((r) => [r.playerId, r.position])
    );
  });
  const trajectory: TrajectoryLine[] = ranking.map((r) => ({
    playerId: r.playerId,
    name: r.name,
    positions: rankingsAfter.map((m) => m.get(r.playerId) ?? null),
  }));
  // Empate na maior subida (ou queda) fica com a primeira, em ordem de etapa e de ranking.
  let biggestClimb: RankingMove | null = null;
  let biggestFall: RankingMove | null = null;
  for (let i = 1; i < tournaments.length; i++) {
    for (const line of trajectory) {
      const from = line.positions[i - 1];
      const to = line.positions[i];
      if (from === null || to === null || from === to) continue;
      const move = { name: line.name, from, to, stage: tournaments[i].name };
      if (to < from && (!biggestClimb || from - to > biggestClimb.from - biggestClimb.to)) biggestClimb = move;
      if (to > from && (!biggestFall || to - from > biggestFall.to - biggestFall.from)) biggestFall = move;
    }
  }
  const stagesLeading = new Map<number, number>();
  for (const m of rankingsAfter) {
    for (const [playerId, position] of m) {
      if (position === 1) stagesLeading.set(playerId, (stagesLeading.get(playerId) ?? 0) + 1);
    }
  }

  // Totais pela regra única do Prize pool (computePrizePool), etapa a etapa.
  const totals = (() => {
    const pools = tournaments.map((t) => {
      const stageEntries = entries.filter((e) => e.tournamentId === t.id);
      const sum = (f: (e: RetrospectiveEntry) => number) => stageEntries.reduce((acc, e) => acc + f(e), 0);
      return computePrizePool({
        rules: t,
        collected: {
          buy_in: stageEntries.length * t.buyInAmount,
          rebuy: sum((e) => e.rebuyCount) * t.rebuyAmount,
          addon: sum((e) => e.addonCount) * t.addonAmount,
        },
        participants: stageEntries,
      });
    });
    const total = (f: (p: (typeof pools)[number]) => number) => pools.reduce((acc, p) => acc + f(p), 0);
    return {
      stages: tournaments.length,
      collected: total((p) => p.collected),
      rankingFund: total((p) => p.rankingFund),
      bountyArmed: total((p) => p.bountyAllocated),
      prizePool: total((p) => p.prizePool),
      prizesPaid: entries.reduce((acc, e) => acc + e.prizeAmount, 0),
      averageParticipants: tournaments.length > 0 ? entries.length / tournaments.length : 0,
    };
  })();
  const stageName = (tournamentId: number) => tournamentById.get(tournamentId)!.name;

  const nemeses: Nemesis[] = [...new Set(duels.map((d) => d.victimPlayerId))]
    .map((victimPlayerId) => {
      const against = duels.filter((d) => d.victimPlayerId === victimPlayerId);
      const most = Math.max(...against.map((d) => d.count));
      return {
        victim: nameOf(victimPlayerId),
        eliminators: against
          .filter((d) => d.count === most)
          .map((d) => nameOf(d.eliminatorPlayerId))
          .sort(byName),
        knockouts: most,
      };
    })
    .sort((a, b) => byName(a.victim, b.victim));
  const mostDuelCount = Math.max(0, ...duels.map((d) => d.count));
  const mostRepeatedDuel =
    mostDuelCount === 0
      ? null
      : {
          knockouts: mostDuelCount,
          duels: duels
            .filter((d) => d.count === mostDuelCount)
            .map((d) => ({ eliminator: nameOf(d.eliminatorPlayerId), victim: nameOf(d.victimPlayerId) }))
            .sort((a, b) => byName(a.eliminator, b.eliminator) || byName(a.victim, b.victim)),
        };

  const minTournamentsForRates = Math.ceil(tournaments.length / 2);
  const rated = players.filter((p) => p.tournamentsPlayed >= minTournamentsForRates);
  const highlights: SeasonHighlights = {
    mostWins: leaders(players, (p) => p.wins, { skipZero: true }),
    mostFinalTables: leaders(players, (p) => p.finalTables, { skipZero: true }),
    mostPrizedStages: leaders(players, (p) => p.prizedStages, { skipZero: true }),
    mostTournamentsPlayed: leaders(players, (p) => p.tournamentsPlayed, { skipZero: true }),
    bestAveragePosition: leaders(rated, (p) => p.averagePosition, { lowerIsBetter: true }),
    bestPrizedStageRate: leaders(rated, (p) => p.prizedStageRate, { skipZero: true }),
    bestRoi: leaders(rated, (p) => p.roi),
    mostStagesLeading: leaders(players, (p) => stagesLeading.get(p.playerId) ?? 0, { skipZero: true }),
    biggestProfit: leaders(players, (p) => p.profit),
    biggestLoss: leaders(players, (p) => (p.profit < 0 ? p.profit : null), { lowerIsBetter: true }),
    mostPrizes: leaders(players, (p) => p.prizes, { skipZero: true }),
    mostKnockouts: leaders(players, (p) => p.knockouts, { skipZero: true }),
    mostBountyCollected: leaders(players, (p) => p.bountyCollected, { skipZero: true }),
    mostRebuys: leaders(players, (p) => p.rebuys, { skipZero: true }),
    mostBubbles: leaders(players, (p) => p.bubbles, { skipZero: true }),
    mostFirstOut: leaders(players, (p) => p.firstOut, { skipZero: true }),
    longestAverageSurvival: leaders(rated, (p) => p.averageSurvivalMinutes),
  };

  return {
    seasonName: input.seasonName,
    finalStage,
    ranking,
    stages,
    distinctChampions: new Set(stages.flatMap((s) => (s.championPlayerId === null ? [] : [s.championPlayerId]))).size,
    fullAttendance: players
      .filter((p) => p.tournamentsPlayed === tournaments.length)
      .map((p) => p.name)
      .sort(byName),
    minTournamentsForRates,
    trajectory,
    biggestClimb,
    biggestFall,
    totals,
    biggestSinglePrize: stageRecord(entries, (e) => e.prizeAmount, nameOf, stageName),
    bountyStages: tournaments.filter((t) => t.tournamentType === "bounty_builder").length,
    biggestSingleBounty: stageRecord(entries, (e) => e.bountiesCollected, nameOf, stageName),
    longestStage,
    shortestStage,
    nemeses,
    mostRepeatedDuel,
    highlights,
    players,
  };
}
