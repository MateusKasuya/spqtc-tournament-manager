"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createTournament, updateTournament } from "@/actions/tournaments";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { Plus } from "lucide-react";
import { SeasonFormDialog } from "./season-form-dialog";
import { CHIP_FIELDS, type EditLocks } from "@/lib/tournament-edit";
import { DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS } from "@/lib/points-table";

interface Season {
  id: number;
  name: string;
}


interface TournamentFormProps {
  seasons: Season[];
  // Campos travados pela regra do Status do torneio (só na edição).
  locks?: EditLocks;
  initialData?: {
    id: number;
    name: string;
    date: Date;
    seasonId?: number | null;
    buyInAmount: number;
    rebuyAmount: number;
    addonAmount: number;
    initialChips: number;
    rebuyChips: number;
    addonChips: number;
    bonusChipAmount: number;
    maxRebuys: number;
    allowAddon: boolean;
    rankingFeeAmount: number;
    tournamentType?: string;
    bountyPercentage?: number;
    pointsMultiplierHundredths?: number;
  };
}

/** Centésimos em decimal para o campo (5000 → "50.00", 150 → "1.50"). */
function hundredthsToDecimal(hundredths: number): string {
  return (hundredths / 100).toFixed(2);
}

/** Valor decimal digitado ("50,00", "1.5") em centésimos (5000, 150). */
function toHundredths(value: string): number {
  return Math.round(parseFloat(value.replace(",", ".")) * 100);
}

const NO_LOCKS: EditLocks = { chips: false, entryRules: false, addonAmount: false, addonChips: false };

// Valores em R$ no formulário; vão em centavos para o servidor.
const MONEY_FIELDS = ["buyInAmount", "rebuyAmount", "addonAmount", "rankingFeeAmount"] as const;

export function TournamentForm({ seasons, initialData, locks = NO_LOCKS }: TournamentFormProps) {
  const action = initialData
    ? updateTournament.bind(null, initialData.id)
    : createTournament;

  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [allowAddon, setAllowAddon] = useState(initialData?.allowAddon ?? true);
  const [unlimited, setUnlimited] = useState(initialData ? initialData.maxRebuys === 0 : true);
  const [selectedSeason, setSelectedSeason] = useState(
    initialData?.seasonId?.toString() ?? ""
  );

  const [dateTime, setDateTime] = useState<Date | undefined>(
    initialData ? new Date(initialData.date) : (() => {
      const d = new Date();
      d.setHours(19, 0, 0, 0);
      return d;
    })()
  );

  const [tournamentType, setTournamentType] = useState<"normal" | "bounty_builder">(
    (initialData?.tournamentType as "normal" | "bounty_builder") ?? "normal"
  );
  const [bountyPercentage, setBountyPercentage] = useState(
    String(initialData?.bountyPercentage ?? 50)
  );
  const [name, setName] = useState(initialData?.name ?? "");
  const [initialChips, setInitialChips] = useState(
    String(initialData?.initialChips ?? 10000)
  );
  const [rebuyChips, setRebuyChips] = useState(
    String(initialData?.rebuyChips ?? 10000)
  );
  const [addonChips, setAddonChips] = useState(
    String(initialData?.addonChips ?? 10000)
  );
  const [bonusChipAmount, setBonusChipAmount] = useState(
    String(initialData?.bonusChipAmount ?? 10000)
  );
  const [maxRebuys, setMaxRebuys] = useState(
    String(initialData && initialData.maxRebuys > 0 ? initialData.maxRebuys : 2)
  );
  const [buyInAmount, setBuyInAmount] = useState(
    initialData ? hundredthsToDecimal(initialData.buyInAmount) : "50.00"
  );
  const [rebuyAmount, setRebuyAmount] = useState(
    initialData ? hundredthsToDecimal(initialData.rebuyAmount) : "30.00"
  );
  const [addonAmount, setAddonAmount] = useState(
    initialData ? hundredthsToDecimal(initialData.addonAmount) : "30.00"
  );
  const [rankingFeeAmount, setRankingFeeAmount] = useState(
    initialData ? hundredthsToDecimal(initialData.rankingFeeAmount) : "20.00"
  );

  const [pointsMultiplier, setPointsMultiplier] = useState(
    hundredthsToDecimal(initialData?.pointsMultiplierHundredths ?? DEFAULT_POINTS_MULTIPLIER_HUNDREDTHS)
  );

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const form = e.currentTarget;
    const raw = new FormData(form);

    // Converter data do estado para ISO UTC
    if (dateTime) {
      raw.set("date", dateTime.toISOString());
    }

    // Converter R$ para centavos
    for (const field of MONEY_FIELDS) {
      const val = raw.get(field) as string;
      if (val !== null && val !== "") {
        raw.set(field, String(toHundredths(val)));
      }
    }

    // Campo travado vai desabilitado na tela e some do FormData (ou o toggle de
    // add-on o esconde): reenvia o valor atual para o servidor ver "sem mudança".
    if (initialData) {
      for (const field of CHIP_FIELDS) {
        const locked = field === "addonChips" ? locks.addonChips : locks.chips;
        if (locked) raw.set(field, String(initialData[field]));
      }
    }
    if (initialData) {
      for (const field of MONEY_FIELDS) {
        const locked = field === "addonAmount" ? locks.addonAmount : locks.entryRules;
        if (locked) raw.set(field, String(initialData[field]));
      }
    }

    // Max rebuys: ilimitado = 0
    if (unlimited) {
      raw.set("maxRebuys", "0");
    }

    // allowAddon como booleano
    raw.set("allowAddon", allowAddon ? "true" : "false");

    // Tipo e bounty
    raw.set("tournamentType", locks.entryRules && initialData?.tournamentType ? initialData.tournamentType : tournamentType);
    raw.set(
      "bountyPercentage",
      locks.entryRules && initialData ? String(initialData.bountyPercentage ?? 50) : bountyPercentage
    );

    // Campo vazio vai como 0 para o servidor recusar com a mensagem da faixa.
    raw.delete("pointsMultiplier");
    raw.set("pointsMultiplierHundredths", String(toHundredths(pointsMultiplier) || 0));

    // Temporada selecionada
    if (selectedSeason) {
      raw.set("seasonId", selectedSeason);
    } else {
      raw.delete("seasonId");
    }

    startTransition(async () => {
      const result = await action(raw);
      if (result && "error" in result) {
        setError(result.error ?? "Erro desconhecido");
      }
      // Se sucesso, o server action faz redirect
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {error && <p className="text-sm text-destructive">{error}</p>}

      {/* Informacoes basicas */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Informacoes basicas
        </h2>

        <div className="space-y-2">
          <Label htmlFor="name">Nome do torneio</Label>
          <Input
            id="name"
            name="name"
            placeholder="Ex: Torneio de Abril"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Temporada</Label>
            <SeasonFormDialog onCreated={() => router.refresh()}>
              <button
                type="button"
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <Plus className="h-3 w-3" />
                Nova temporada
              </button>
            </SeasonFormDialog>
          </div>
          <Select value={selectedSeason} onValueChange={(v) => setSelectedSeason(v ?? "")}>
            <SelectTrigger>
              <SelectValue placeholder="Sem temporada">
                {selectedSeason
                  ? seasons.find((s) => String(s.id) === selectedSeason)?.name
                  : undefined}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">Sem temporada</SelectItem>
              {(seasons ?? []).map((s) => (
                <SelectItem key={s.id} value={String(s.id)}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label>Data e hora</Label>
          <DateTimePicker value={dateTime} onChange={setDateTime} />
        </div>

        {locks.entryRules && (
          <p className="text-xs text-muted-foreground">
            Modalidade, % Bounty e taxa de ranking so mudam com o torneio pendente e antes do primeiro buy-in confirmado.
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor="tournamentType">Modalidade</Label>
          <Select value={tournamentType} onValueChange={(v) => setTournamentType(v as "normal" | "bounty_builder")} disabled={locks.entryRules}>
            <SelectTrigger id="tournamentType">
              <SelectValue>
                {tournamentType === "bounty_builder" ? "Bounty Builder (PKO)" : "Normal"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="bounty_builder">Bounty Builder (PKO)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {tournamentType === "bounty_builder" && (
          <div className="space-y-2">
            <Label htmlFor="bountyPercentage">% Bounty do valor liquido</Label>
            <Input
              id="bountyPercentage"
              name="bountyPercentage"
              type="number"
              min="1"
              max="99"
              value={bountyPercentage}
              onChange={(e) => setBountyPercentage(e.target.value)}
              disabled={locks.entryRules}
            />
            <p className="text-xs text-muted-foreground">
              Percentual do valor liquido (apos taxa de ranking) destinado ao bounty do jogador.
            </p>
          </div>
        )}
      </section>

      {/* Fichas */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Fichas
        </h2>
        {locks.chips && (
          <p className="text-xs text-muted-foreground">
            {locks.addonChips
              ? "As fichas so podem ser alteradas com o torneio pendente."
              : "As fichas iniciais, de rebuy e de bonus so podem ser alteradas com o torneio pendente. As fichas de add-on podem ser definidas ao ligar o add-on."}
          </p>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="initialChips">Fichas iniciais</Label>
            <Input
              id="initialChips"
              name="initialChips"
              type="number"
              min="1"
              value={initialChips}
              onChange={(e) => setInitialChips(e.target.value)}
              disabled={locks.chips}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rebuyChips">Fichas de rebuy</Label>
            <Input
              id="rebuyChips"
              name="rebuyChips"
              type="number"
              min="0"
              value={rebuyChips}
              onChange={(e) => setRebuyChips(e.target.value)}
              disabled={locks.chips}
            />
          </div>
          {allowAddon && (
            <div className="space-y-2">
              <Label htmlFor="addonChips">Fichas de add-on</Label>
              <Input
                id="addonChips"
                name="addonChips"
                type="number"
                min="0"
                value={addonChips}
                onChange={(e) => setAddonChips(e.target.value)}
                disabled={locks.addonChips}
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="bonusChipAmount">Fichas de bonus time chip</Label>
            <Input
              id="bonusChipAmount"
              name="bonusChipAmount"
              type="number"
              min="0"
              value={bonusChipAmount}
              onChange={(e) => setBonusChipAmount(e.target.value)}
              disabled={locks.chips}
            />
            <p className="text-xs text-muted-foreground">
              Fichas extras concedidas individualmente. 0 = recurso desativado.
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="maxRebuys">Max rebuys</Label>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-primary"
                  checked={unlimited}
                  onChange={(e) => setUnlimited(e.target.checked)}
                />
                Ilimitado
              </label>
            </div>
            <Input
              id="maxRebuys"
              name="maxRebuys"
              type="number"
              min="1"
              value={maxRebuys}
              onChange={(e) => setMaxRebuys(e.target.value)}
              disabled={unlimited}
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Switch
            id="allowAddon"
            checked={allowAddon}
            onCheckedChange={setAllowAddon}
          />
          <Label htmlFor="allowAddon">Permitir add-on</Label>
        </div>
      </section>

      {/* Valores */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Valores
        </h2>
        {locks.entryRules && (
          <p className="text-xs text-muted-foreground">
            {locks.addonAmount
              ? "Os valores so mudam com o torneio pendente e antes do primeiro buy-in confirmado."
              : "Buy-in e Rebuy so mudam com o torneio pendente e antes do primeiro buy-in confirmado. O valor do add-on pode ser definido ao ligar o add-on."}
          </p>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="buyInAmount">Buy-in (R$)</Label>
            <Input
              id="buyInAmount"
              name="buyInAmount"
              type="number"
              min="0"
              step="0.01"
              placeholder="0,00"
              value={buyInAmount}
              onChange={(e) => setBuyInAmount(e.target.value)}
              disabled={locks.entryRules}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rebuyAmount">Rebuy (R$)</Label>
            <Input
              id="rebuyAmount"
              name="rebuyAmount"
              type="number"
              min="0"
              step="0.01"
              placeholder="0,00"
              value={rebuyAmount}
              onChange={(e) => setRebuyAmount(e.target.value)}
              disabled={locks.entryRules}
            />
          </div>
          {allowAddon && (
            <div className="space-y-2">
              <Label htmlFor="addonAmount">Add-on (R$)</Label>
              <Input
                id="addonAmount"
                name="addonAmount"
                type="number"
                min="0"
                step="0.01"
                placeholder="0,00"
                value={addonAmount}
                onChange={(e) => setAddonAmount(e.target.value)}
                disabled={locks.addonAmount}
              />
            </div>
          )}
        </div>
      </section>

      {/* Ranking */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Ranking
        </h2>
        <div className="space-y-2">
          <Label htmlFor="rankingFeeAmount">Taxa de ranking por buy-in (R$)</Label>
          <Input
            id="rankingFeeAmount"
            name="rankingFeeAmount"
            type="number"
            min="0"
            step="0.01"
            placeholder="0,00"
            value={rankingFeeAmount}
            onChange={(e) => setRankingFeeAmount(e.target.value)}
            disabled={locks.entryRules}
          />
          <p className="text-xs text-muted-foreground">
            Valor descontado de cada buy-in para o fundo de ranking. Rebuys e add-ons vao 100% pro pote.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pointsMultiplier">Multiplicador de pontos (x)</Label>
          <Input
            id="pointsMultiplier"
            name="pointsMultiplier"
            type="number"
            min="1"
            max="10"
            step="0.01"
            value={pointsMultiplier}
            onChange={(e) => setPointsMultiplier(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Multiplica os pontos de posicao desta etapa no ranking (ex.: 2 na etapa final). O bonus por Knockout nao
            muda. Padrao 1.
          </p>
        </div>
      </section>

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending
          ? "Salvando..."
          : initialData
          ? "Salvar alteracoes"
          : "Criar torneio"}
      </Button>
    </form>
  );
}
