"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { generateTemporaryPassword } from "@/actions/accounts";
import { Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";

interface TemporaryPasswordDialogProps {
  accountId: string;
  playerName: string;
}

// A Senha temporária só existe neste estado: some ao fechar o dialog e não volta
// ao recarregar a página.
export function TemporaryPasswordDialog({ accountId, playerName }: TemporaryPasswordDialogProps) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setPassword(null);
  }

  function handleGenerate() {
    startTransition(async () => {
      const result = await generateTemporaryPassword(accountId);
      if ("error" in result) {
        toast.error(result.error);
      } else {
        setPassword(result.password);
      }
    });
  }

  async function handleCopy() {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      toast.success("Senha copiada!");
    } catch {
      toast.error("Nao foi possivel copiar; anote a senha");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label={`Gerar senha temporaria para ${playerName}`}
            className="inline-flex items-center justify-center h-8 w-8 rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
          />
        }
      >
        <KeyRound className="h-3.5 w-3.5" />
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Senha temporaria</DialogTitle>
          <DialogDescription>
            {password
              ? `Repasse esta senha para ${playerName}. Ela aparece so agora.`
              : `A senha atual de ${playerName} deixa de valer e as sessoes abertas sao encerradas.`}
          </DialogDescription>
        </DialogHeader>
        {password ? (
          <div className="space-y-4">
            <output
              aria-label="Senha temporaria gerada"
              className="block rounded-md border bg-muted px-3 py-2 text-center font-mono text-lg tracking-wider select-all"
            >
              {password}
            </output>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={handleCopy}>
                <Copy className="h-3.5 w-3.5" />
                Copiar
              </Button>
              <Button type="button" onClick={() => handleOpenChange(false)}>
                Fechar
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleGenerate} disabled={isPending}>
              {isPending ? "Gerando..." : "Gerar senha"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
