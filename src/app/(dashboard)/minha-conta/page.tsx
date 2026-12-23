import { redirect } from "next/navigation";
import { getAccount } from "@/lib/auth";
import { ChangePasswordForm } from "@/components/account/change-password-form";

export default async function MinhaContaPage() {
  const profile = await getAccount();
  if (!profile) redirect("/login");

  return (
    <div className="space-y-6 max-w-md">
      <div>
        <h1 className="text-2xl font-bold">Minha conta</h1>
        <p className="text-sm text-muted-foreground mt-1">{profile.name}</p>
      </div>

      <ChangePasswordForm />
    </div>
  );
}
