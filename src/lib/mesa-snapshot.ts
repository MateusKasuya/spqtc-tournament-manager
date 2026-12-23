// Configuração do torneio que a mesa usa: propriedade → coluna crua. Fonte única
// da projeção `mesaTournamentColumns` (banco). O Relógio tem a própria projeção
// (`clockStateColumns`).
export const MESA_CONFIG_COLUMNS = {
  name: "name",
  status: "status",
  tournamentType: "tournament_type",
  buyInAmount: "buy_in_amount",
  rebuyAmount: "rebuy_amount",
  addonAmount: "addon_amount",
  initialChips: "initial_chips",
  rebuyChips: "rebuy_chips",
  addonChips: "addon_chips",
  bonusChipAmount: "bonus_chip_amount",
  allowAddon: "allow_addon",
  rankingFeeAmount: "ranking_fee_amount",
  maxRebuys: "max_rebuys",
} as const;

export type MesaConfigKey = keyof typeof MESA_CONFIG_COLUMNS;
