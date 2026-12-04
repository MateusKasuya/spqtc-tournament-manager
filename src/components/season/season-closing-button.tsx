"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { closeSeason, reopenSeason } from "@/actions/seasons";
import { toast } from "sonner";
import { Lock, LockOpen } from "lucide-react";

interface SeasonClosingButtonProps {
  seasonId: number;
  closed: boolean;
}

// Encerrar temporada (aberta) ou Reabrir temporada (encerrada), com confirmação.
export function SeasonClosingButton({ seasonId, closed }: SeasonClosingButtonProps) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    const question = closed
      ? "Reabrir esta temporada? As Insignias dela serao apagadas e os torneios destravados."
      : "Encerrar esta temporada? O ranking final sera congelado e as Insignias de Podio gravadas.";
    if (!confirm(question)) return;

    startTransition(async () => {
      const result = closed ? await reopenSeason(seasonId) : await closeSeason(seasonId);
      if ("error" in result) {
        toast.error(result.error);
      } else if ("success" in result) {
        toast.success(result.success);
      }
    });
  }

  return (
    <Button variant="outline" size="sm" onClick={handleClick} disabled={isPending}>
      {closed ? <LockOpen className="h-4 w-4 mr-1" /> : <Lock className="h-4 w-4 mr-1" />}
      {closed ? "Reabrir" : "Encerrar"}
    </Button>
  );
}
