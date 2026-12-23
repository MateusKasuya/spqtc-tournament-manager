"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { changeOwnPassword } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ChangePasswordForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await changeOwnPassword(formData);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      formRef.current?.reset();
      toast.success(result.success);
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="mb-4 font-heading font-semibold uppercase tracking-wide text-foreground">
        Trocar senha
      </h2>

      {error && (
        <p className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <form ref={formRef} action={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="currentPassword" className="text-muted-foreground text-xs uppercase tracking-wider">
            Senha atual
          </Label>
          <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="newPassword" className="text-muted-foreground text-xs uppercase tracking-wider">
            Nova senha
          </Label>
          <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required />
          <p className="text-xs text-muted-foreground">Pelo menos 6 caracteres.</p>
        </div>
        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? "Salvando..." : "Trocar senha"}
        </Button>
      </form>
    </div>
  );
}
