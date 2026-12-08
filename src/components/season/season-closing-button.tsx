"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { closeSeason, reopenSeason } from "@/actions/seasons";
import { toast } from "sonner";
import { Lock, LockOpen } from "lucide-react";

interface SeasonClosingButtonProps {
  seasonId: number;
  closed: boolean;
}

const CONFIRMATION = {
  close: {
    title: "Encerrar temporada",
    description:
      "Tem certeza? O ranking final sera congelado e as Insignias gravadas: o Podio da temporada e o Campeao da etapa final. Os torneios da temporada ficam travados ate ela ser reaberta.",
    confirm: "Sim, encerrar",
    pending: "Encerrando...",
  },
  reopen: {
    title: "Reabrir temporada",
    description: "Tem certeza? As Insignias da temporada serao apagadas e os torneios destravados.",
    confirm: "Sim, reabrir",
    pending: "Reabrindo...",
  },
};

// Encerrar temporada (aberta) ou Reabrir temporada (encerrada), com confirmação.
export function SeasonClosingButton({ seasonId, closed }: SeasonClosingButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const text = closed ? CONFIRMATION.reopen : CONFIRMATION.close;

  function handleConfirm() {
    startTransition(async () => {
      const result = closed ? await reopenSeason(seasonId) : await closeSeason(seasonId);
      if ("error" in result) {
        toast.error(result.error);
      } else if ("success" in result) {
        toast.success(result.success);
      }
      setConfirmOpen(false);
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setConfirmOpen(true)} disabled={isPending}>
        {closed ? <LockOpen className="h-4 w-4 mr-1" /> : <Lock className="h-4 w-4 mr-1" />}
        {closed ? "Reabrir" : "Encerrar"}
      </Button>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{text.title}</DialogTitle>
            <DialogDescription>{text.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={isPending}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleConfirm} disabled={isPending}>
              {isPending ? text.pending : text.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
