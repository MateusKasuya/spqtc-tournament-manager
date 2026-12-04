import { describe, it, expect } from "vitest";
import {
  buildSeasonRetrospective,
  type RetrospectiveEntry,
  type RetrospectiveInput,
  type RetrospectiveKnockout,
  type RetrospectiveTournament,
} from "@/lib/season-retrospective";

// Retrospectiva da temporada (#179): só torneios Encerrados chegam aqui (o loader
// filtra). Valores em centavos; pontos já gravados (com o Multiplicador).

const PLAYERS = ["Ana", "Bia", "Caio", "Duda", "Edu", "Fabi", "Gil", "Hugo"].map((name, i) => ({
  id: i + 1,
  name,
  nickname: null,
}));

function tournament(id: number, overrides: Partial<RetrospectiveTournament> = {}): RetrospectiveTournament {
  return {
    id,
    name: `Etapa ${id}`,
    date: new Date(Date.UTC(2026, id, 1, 22)),
    tournamentType: "normal",
    buyInAmount: 10000,
    rebuyAmount: 5000,
    addonAmount: 5000,
    rankingFeeAmount: 1000,
    bountyPercentage: 50,
    pointsMultiplierHundredths: 100,
    prizeStructure: [
      { position: 1, percentage: 50 },
      { position: 2, percentage: 30 },
      { position: 3, percentage: 20 },
    ],
    startedAt: null,
    ...overrides,
  };
}

// Entrada de um jogador numa etapa: posição dá os pontos 1x (12/10/8/6/4/2/1).
const POINTS = [0, 12, 10, 8, 6, 4, 2];
function entry(
  tournamentId: number,
  playerId: number,
  finishPosition: number,
  overrides: Partial<RetrospectiveEntry> = {}
): RetrospectiveEntry {
  return {
    participantId: tournamentId * 100 + playerId,
    tournamentId,
    playerId,
    buyInPaid: true,
    rebuyCount: 0,
    addonCount: 0,
    finishPosition,
    pointsEarned: POINTS[finishPosition] ?? 1,
    prizeAmount: 0,
    currentBounty: 0,
    bountiesCollected: 0,
    eliminatedAt: null,
    ...overrides,
  };
}

function input(
  tournaments: RetrospectiveTournament[],
  entries: RetrospectiveEntry[],
  knockouts: RetrospectiveKnockout[] = []
): RetrospectiveInput {
  return { seasonName: "Temporada 2026", players: PLAYERS, tournaments, entries, knockouts };
}

function statsOf(retro: ReturnType<typeof buildSeasonRetrospective>, playerId: number) {
  const s = retro.players.find((p) => p.playerId === playerId);
  if (!s) throw new Error(`sem stats do jogador ${playerId}`);
  return s;
}

describe("buildSeasonRetrospective: dinheiro por jogador", () => {
  it("lucro = Prêmios + Bounty coletado − total pago (buy-in, Rebuys e add-ons de cada etapa)", () => {
    const retro = buildSeasonRetrospective(
      input(
        [tournament(1), tournament(2, { buyInAmount: 20000, rebuyAmount: 10000, addonAmount: 0 })],
        [
          entry(1, 1, 1, { rebuyCount: 2, addonCount: 1, prizeAmount: 40000, bountiesCollected: 3000 }),
          entry(2, 1, 4, { rebuyCount: 1 }),
          entry(1, 2, 2),
        ]
      )
    );

    const ana = statsOf(retro, 1);
    // pago: etapa 1 = 10000 + 2×5000 + 5000 = 25000; etapa 2 = 20000 + 10000 = 30000
    expect(ana.totalPaid).toBe(55000);
    expect(ana.prizes).toBe(40000);
    expect(ana.bountyCollected).toBe(3000);
    expect(ana.profit).toBe(-12000);
    expect(ana.tournamentsPlayed).toBe(2);
  });
});

describe("buildSeasonRetrospective: ranking final e virada da etapa final", () => {
  it("ordena por pontos, depois vitórias, melhor posição e nome, como a tela /ranking", () => {
    const retro = buildSeasonRetrospective(
      input(
        [tournament(1), tournament(2)],
        [
          entry(1, 1, 1), entry(1, 2, 2), entry(1, 3, 3),
          entry(2, 2, 1), entry(2, 1, 2), entry(2, 4, 3),
        ]
      )
    );
    // Ana 22 (1 vitória, melhor 1º), Bia 22 (1 vitória, melhor 1º) → nome; Caio 8 e Duda 8 → nome
    expect(retro.ranking.map((r) => [r.position, r.name, r.points])).toEqual([
      [1, "Ana", 22],
      [2, "Bia", 22],
      [3, "Caio", 8],
      [4, "Duda", 8],
    ]);
  });

  it("a etapa final (a última por data) aparece com o fator e mostra a posição antes e depois dela", () => {
    const final = tournament(3, { pointsMultiplierHundredths: 200 });
    const retro = buildSeasonRetrospective(
      input(
        [final, tournament(1), tournament(2)],
        [
          entry(1, 1, 1), entry(1, 2, 2), entry(1, 3, 3),
          entry(2, 1, 1), entry(2, 2, 2), entry(2, 3, 3),
          // final 2x: Caio vence (24), Bia 2º (20), Duda 3º (16), Ana 5º (8)
          entry(3, 3, 1, { pointsEarned: 24 }),
          entry(3, 2, 2, { pointsEarned: 20 }),
          entry(3, 4, 3, { pointsEarned: 16 }),
          entry(3, 1, 5, { pointsEarned: 8 }),
        ]
      )
    );

    expect(retro.finalStage).toEqual({ tournamentId: 3, name: "Etapa 3", multiplierLabel: "2x" });
    expect(retro.ranking.map((r) => [r.name, r.points, r.positionBeforeFinal, r.position])).toEqual([
      // Caio e Bia empatam em 40: Caio tem a vitória
      ["Caio", 40, 3, 1],
      ["Bia", 40, 2, 2],
      ["Ana", 32, 1, 3],
      ["Duda", 16, null, 4],
    ]);
  });
});

describe("buildSeasonRetrospective: campeões de etapa e consistência", () => {
  it("lista o Campeão de cada etapa em ordem de data, quem mais venceu e quantos campeões diferentes", () => {
    const retro = buildSeasonRetrospective(
      input(
        [tournament(2), tournament(1), tournament(3)],
        [
          entry(1, 1, 1), entry(1, 2, 2),
          entry(2, 2, 1), entry(2, 1, 2),
          entry(3, 1, 1), entry(3, 2, 2), entry(3, 3, 3),
        ]
      )
    );
    expect(retro.stages.map((s) => [s.name, s.champion, s.participants])).toEqual([
      ["Etapa 1", "Ana", 2],
      ["Etapa 2", "Bia", 2],
      ["Etapa 3", "Ana", 3],
    ]);
    expect(retro.highlights.mostWins).toEqual({ value: 2, names: ["Ana"] });
    expect(retro.distinctChampions).toBe(2);
  });

  it("mesa final é Posição final até 6; etapa com Prêmio conta para Prêmios; empate lista todos", () => {
    const retro = buildSeasonRetrospective(
      input(
        [tournament(1), tournament(2)],
        [
          entry(1, 1, 6), entry(1, 2, 7), entry(1, 3, 1, { prizeAmount: 100 }),
          entry(2, 1, 2, { prizeAmount: 50 }), entry(2, 2, 6), entry(2, 3, 9),
        ]
      )
    );
    expect(statsOf(retro, 1)).toMatchObject({ finalTables: 2, prizedStages: 1, averagePosition: 4 });
    expect(statsOf(retro, 2)).toMatchObject({ finalTables: 1, prizedStages: 0, averagePosition: 6.5 });
    expect(retro.highlights.mostFinalTables).toEqual({ value: 2, names: ["Ana"] });
    expect(retro.highlights.mostPrizedStages).toEqual({ value: 1, names: ["Ana", "Caio"] });
    expect(retro.highlights.mostTournamentsPlayed).toEqual({ value: 2, names: ["Ana", "Bia", "Caio"] });
    expect(retro.fullAttendance).toEqual(["Ana", "Bia", "Caio"]);
  });

  it("médias e percentuais só valem para quem jogou pelo menos metade das etapas", () => {
    const retro = buildSeasonRetrospective(
      input(
        [tournament(1), tournament(2), tournament(3), tournament(4)],
        [
          // Duda jogou 1 de 4 e venceu: não lidera a melhor posição média
          entry(1, 4, 1),
          entry(1, 1, 2, { prizeAmount: 30000 }), entry(2, 1, 3, { prizeAmount: 10000 }),
          entry(2, 2, 2, { prizeAmount: 30000 }), entry(3, 2, 5), entry(4, 2, 5),
        ]
      )
    );
    expect(retro.minTournamentsForRates).toBe(2);
    expect(retro.highlights.bestAveragePosition).toEqual({ value: 2.5, names: ["Ana"] });
    // Ana: 2 de 2 no dinheiro; Bia: 1 de 3
    expect(retro.highlights.bestPrizedStageRate).toEqual({ value: 1, names: ["Ana"] });
    // ROI = lucro ÷ total pago. Ana pagou 20000 e ganhou 40000 → 1
    expect(retro.highlights.bestRoi).toEqual({ value: 1, names: ["Ana"] });
  });

  it("sem ninguém com o número (zero vitórias, etc.) o destaque fica vazio", () => {
    const retro = buildSeasonRetrospective(input([tournament(1)], [entry(1, 1, 2), entry(1, 2, 3)]));
    expect(retro.highlights.mostWins).toBeNull();
    expect(retro.highlights.mostPrizedStages).toBeNull();
  });
});

describe("buildSeasonRetrospective: trajetória", () => {
  // Etapa 1: Ana 12, Bia 10, Caio 8. Etapa 2: Caio 12 (20), Bia 10 (20), Ana 1 (13).
  // Etapa 3: Ana 12 (25), Caio 10 (30), Bia 8 (28).
  const retro = buildSeasonRetrospective(
    input(
      [tournament(1), tournament(2), tournament(3)],
      [
        entry(1, 1, 1), entry(1, 2, 2), entry(1, 3, 3),
        entry(2, 3, 1), entry(2, 2, 2), entry(2, 1, 7),
        entry(3, 1, 1), entry(3, 3, 2), entry(3, 2, 3),
      ]
    )
  );

  it("guarda a posição de cada jogador no ranking acumulado depois de cada etapa, na ordem do ranking final", () => {
    expect(retro.trajectory.map((t) => [t.name, t.positions])).toEqual([
      ["Caio", [3, 1, 1]],
      ["Bia", [2, 2, 2]],
      ["Ana", [1, 3, 3]],
    ]);
  });

  it("conta quem liderou depois de mais etapas", () => {
    expect(retro.highlights.mostStagesLeading).toEqual({ value: 2, names: ["Caio"] });
  });

  it("maior subida e maior queda entre duas etapas seguidas, com a etapa em que aconteceu", () => {
    expect(retro.biggestClimb).toEqual({ name: "Caio", from: 3, to: 1, stage: "Etapa 2" });
    expect(retro.biggestFall).toEqual({ name: "Ana", from: 1, to: 3, stage: "Etapa 2" });
  });

  it("quem ainda não jogou fica sem posição até a primeira etapa dele", () => {
    const late = buildSeasonRetrospective(
      input([tournament(1), tournament(2)], [entry(1, 1, 1), entry(2, 2, 1), entry(2, 1, 2)])
    );
    expect(late.trajectory.find((t) => t.name === "Bia")?.positions).toEqual([null, 2]);
  });
});

describe("buildSeasonRetrospective: dinheiro da temporada", () => {
  const bounty = tournament(2, { tournamentType: "bounty_builder", bountyPercentage: 50 });
  const retro = buildSeasonRetrospective(
    input(
      [tournament(1), bounty],
      [
        entry(1, 1, 1, { prizeAmount: 18000 }),
        entry(1, 2, 2, { rebuyCount: 1, prizeAmount: 6000 }),
        entry(1, 3, 3, { addonCount: 1 }),
        // Bounty Builder: o Bounty armado (2 × 4500 + 2500) está todo coletado (Conservação)
        entry(2, 1, 2, { rebuyCount: 1, bountiesCollected: 2500 }),
        entry(2, 2, 1, { prizeAmount: 20000, bountiesCollected: 9000 }),
        // inscrito sem buy-in confirmado não conta em nada
        entry(2, 3, 3, { buyInPaid: false, finishPosition: null }),
      ]
    )
  );

  it("totais: Arrecadado, Fundo de ranking, Bounty armado, Prize pool, etapas e média de participantes", () => {
    expect(retro.totals).toEqual({
      stages: 2,
      // etapa 1: 3 buy-ins (30000) + 1 Rebuy (5000) + 1 add-on (5000); etapa 2: 2 buy-ins + 1 Rebuy
      collected: 40000 + 25000,
      // taxa 1000 por buy-in confirmado
      rankingFund: 5000,
      // Bounty Builder 50%: (10000 − 1000) × 50% = 4500 por buy-in, 5000 × 50% = 2500 por Rebuy
      bountyArmed: 4500 * 2 + 2500,
      prizePool: 65000 - 5000 - 11500,
      prizesPaid: 44000,
      averageParticipants: 2.5,
    });
  });

  it("maior lucro, maior patrocinador, maior Prêmio numa etapa e mais Prêmios na temporada", () => {
    // Ana: 18000 + 2500 − 10000 − 15000 = −4500; Bia: 26000 + 9000 − 25000 = 10000; Caio: −15000
    expect(retro.highlights.biggestProfit).toEqual({ value: 10000, names: ["Bia"] });
    expect(retro.highlights.biggestLoss).toEqual({ value: -15000, names: ["Caio"] });
    expect(retro.biggestSinglePrize).toEqual({ value: 20000, entries: [{ name: "Bia", stage: "Etapa 2" }] });
    expect(retro.highlights.mostPrizes).toEqual({ value: 26000, names: ["Bia"] });
  });

  it("sem prejuízo ninguém é o maior patrocinador", () => {
    const allWin = buildSeasonRetrospective(input([tournament(1)], [entry(1, 1, 1, { prizeAmount: 10000 })]));
    expect(allWin.highlights.biggestLoss).toBeNull();
  });
});

describe("buildSeasonRetrospective: caçadores e rivalidades", () => {
  const bb = (id: number) => tournament(id, { tournamentType: "bounty_builder" });
  const ko = (tournamentId: number, eliminatorPlayerId: number, victimPlayerId: number): RetrospectiveKnockout => ({
    tournamentId,
    eliminatorPlayerId,
    victimParticipantId: tournamentId * 100 + victimPlayerId,
  });
  const retro = buildSeasonRetrospective(
    input(
      [bb(1), bb(2), tournament(3)],
      [
        entry(1, 1, 1, { bountiesCollected: 12000 }), entry(1, 2, 2, { bountiesCollected: 3000 }), entry(1, 3, 3),
        entry(2, 1, 2), entry(2, 2, 1, { bountiesCollected: 12000 }), entry(2, 3, 3),
        entry(3, 1, 1), entry(3, 2, 2),
      ],
      [
        // etapa 1: Ana derruba Caio duas vezes (Rebuy e Eliminação), Bia derruba Ana uma vez
        ko(1, 1, 3), ko(1, 1, 3), ko(1, 2, 1),
        // Knockout dividido: Ana e Bia derrubam Caio juntas (uma transação para cada)
        ko(2, 1, 3), ko(2, 2, 3),
        // Coroação: a Coroada coleta o próprio Bounty, não é Knockout dela sobre ela mesma
        ko(2, 2, 2),
      ]
    )
  );

  it("conta as etapas Bounty Builder, as únicas que registram o Eliminador", () => {
    expect(retro.bountyStages).toBe(2);
  });

  it("mais Knockouts como Eliminador, sem contar a Coroação; Knockout dividido conta para cada Eliminador", () => {
    expect(statsOf(retro, 1).knockouts).toBe(3);
    expect(statsOf(retro, 2).knockouts).toBe(2);
    expect(retro.highlights.mostKnockouts).toEqual({ value: 3, names: ["Ana"] });
  });

  it("mais Bounty coletado na temporada e o maior numa etapa só", () => {
    expect(retro.highlights.mostBountyCollected).toEqual({ value: 15000, names: ["Bia"] });
    expect(retro.biggestSingleBounty).toEqual({
      value: 12000,
      entries: [
        { name: "Ana", stage: "Etapa 1" },
        { name: "Bia", stage: "Etapa 2" },
      ],
    });
  });

  it("Nêmesis de cada jogador e o duelo mais repetido da temporada", () => {
    expect(retro.nemeses).toEqual([
      { victim: "Ana", eliminators: ["Bia"], knockouts: 1 },
      { victim: "Caio", eliminators: ["Ana"], knockouts: 3 },
    ]);
    expect(retro.mostRepeatedDuel).toEqual({ knockouts: 3, duels: [{ eliminator: "Ana", victim: "Caio" }] });
  });
});

describe("buildSeasonRetrospective: Rebuys e azares", () => {
  // Estrutura 50/30/20: Fronteira do dinheiro no 3º, Bolha no 4º.
  const retro = buildSeasonRetrospective(
    input(
      [tournament(1), tournament(2, { prizeStructure: [{ position: 1, percentage: 70 }, { position: 2, percentage: 30 }] })],
      [
        entry(1, 1, 1), entry(1, 2, 2), entry(1, 3, 3), entry(1, 4, 4, { rebuyCount: 3 }), entry(1, 5, 5, { rebuyCount: 1 }),
        // etapa 2 paga dois: Bolha no 3º; Duda cai primeiro (4 participantes)
        entry(2, 1, 3, { rebuyCount: 2 }), entry(2, 2, 1), entry(2, 3, 2), entry(2, 4, 4, { rebuyCount: 1 }),
      ]
    )
  );

  it("Rei do Rebuy soma os Rebuys da temporada", () => {
    expect(retro.highlights.mostRebuys).toEqual({ value: 4, names: ["Duda"] });
  });

  it("Bolha é cair logo depois da Fronteira do dinheiro da etapa", () => {
    expect(statsOf(retro, 4).bubbles).toBe(1);
    expect(statsOf(retro, 1).bubbles).toBe(1);
    expect(retro.highlights.mostBubbles).toEqual({ value: 1, names: ["Ana", "Duda"] });
  });

  it("primeiro a cair é a última Posição final entre os participantes com buy-in", () => {
    expect(statsOf(retro, 5).firstOut).toBe(1);
    expect(statsOf(retro, 4).firstOut).toBe(1);
    expect(retro.highlights.mostFirstOut).toEqual({ value: 1, names: ["Duda", "Edu"] });
  });

  it("sem Fronteira do dinheiro (1º em 0%) a etapa não tem Bolha", () => {
    const noMoney = buildSeasonRetrospective(
      input(
        [tournament(1, { prizeStructure: [{ position: 1, percentage: 0 }, { position: 2, percentage: 100 }] })],
        [entry(1, 1, 1), entry(1, 2, 2)]
      )
    );
    expect(noMoney.highlights.mostBubbles).toBeNull();
  });
});

describe("buildSeasonRetrospective: tempo de mesa (aproximado)", () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 0, 1, h, m));
  const retro = buildSeasonRetrospective(
    input(
      [tournament(1, { startedAt: at(20) }), tournament(2, { startedAt: at(20) }), tournament(3)],
      [
        // etapa 1: do primeiro buy-in (20h) à Coroação (23h30) = 210 min
        entry(1, 1, 1), entry(1, 2, 2, { eliminatedAt: at(23, 30) }), entry(1, 3, 3, { eliminatedAt: at(21) }),
        // etapa 2: 120 min
        entry(2, 1, 3, { eliminatedAt: at(20, 30) }), entry(2, 2, 1), entry(2, 3, 2, { eliminatedAt: at(22) }),
        // etapa 3 sem horário de início: fica fora das contas de tempo
        entry(3, 1, 1), entry(3, 2, 2, { eliminatedAt: at(23) }),
      ]
    )
  );

  it("duração da etapa vai do primeiro buy-in à última Eliminação", () => {
    expect(retro.stages.map((s) => s.durationMinutes)).toEqual([210, 120, null]);
    expect(retro.longestStage).toEqual({ name: "Etapa 1", durationMinutes: 210 });
    expect(retro.shortestStage).toEqual({ name: "Etapa 2", durationMinutes: 120 });
  });

  it("sobrevivência média: até a Eliminação, ou até o fim da etapa para quem não caiu", () => {
    // Ana: 210 (campeã) e 30 → 120; Bia: 210 e 120 → 165; Caio: 60 e 120 → 90
    expect(statsOf(retro, 1).averageSurvivalMinutes).toBe(120);
    expect(statsOf(retro, 2).averageSurvivalMinutes).toBe(165);
    expect(retro.highlights.longestAverageSurvival).toEqual({ value: 165, names: ["Bia"] });
  });

  it("etapa lançada depois do jogo (buy-in depois das Eliminações, todas no mesmo horário) fica sem tempo", () => {
    const lancadaDepois = buildSeasonRetrospective(
      input(
        [tournament(1, { startedAt: at(20) }), tournament(2, { startedAt: new Date(Date.UTC(2026, 3, 5, 19)) })],
        [
          entry(1, 1, 1), entry(1, 2, 2, { eliminatedAt: at(22) }),
          // etapa 2: Eliminações gravadas com a data da etapa, buy-in só no lançamento
          entry(2, 1, 1), entry(2, 2, 2, { eliminatedAt: at(22) }), entry(2, 3, 3, { eliminatedAt: at(22) }),
        ]
      )
    );
    expect(lancadaDepois.stages.map((s) => s.durationMinutes)).toEqual([120, null]);
    expect(lancadaDepois.shortestStage).toEqual({ name: "Etapa 1", durationMinutes: 120 });
    expect(statsOf(lancadaDepois, 1).averageSurvivalMinutes).toBe(120);
  });

  it("todas as Eliminações no mesmo horário não dão linha do tempo, mesmo depois do buy-in", () => {
    const semHorario = buildSeasonRetrospective(
      input(
        [tournament(1, { startedAt: at(20) })],
        [entry(1, 1, 1), entry(1, 2, 2, { eliminatedAt: at(22) }), entry(1, 3, 3, { eliminatedAt: at(22) })]
      )
    );
    expect(semHorario.stages[0].durationMinutes).toBeNull();
  });
});

describe("buildSeasonRetrospective: desempate final igual ao da tela /ranking", () => {
  it("empate total desempata pelo nome do cadastro, não pelo apelido exibido", () => {
    const retro = buildSeasonRetrospective({
      ...input([tournament(1), tournament(2)], [entry(1, 1, 1), entry(1, 2, 2), entry(2, 2, 1), entry(2, 1, 2)]),
      players: [
        { id: 1, name: "Zuleica", nickname: "AAA" },
        { id: 2, name: "Bruno", nickname: "ZZZ" },
      ],
    });
    expect(retro.ranking.map((r) => r.name)).toEqual(["ZZZ", "AAA"]);
  });

  it("campeões diferentes conta jogadores, mesmo que dois tenham o mesmo nome exibido", () => {
    const retro = buildSeasonRetrospective({
      ...input([tournament(1), tournament(2)], [entry(1, 1, 1), entry(2, 2, 1)]),
      players: [
        { id: 1, name: "Ana", nickname: null },
        { id: 2, name: "Ana", nickname: null },
      ],
    });
    expect(retro.distinctChampions).toBe(2);
  });
});
