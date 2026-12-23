"use server";

import { signIn, signOut, signUp } from "@/lib/auth";
import { redirect } from "next/navigation";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().email("Email invalido"),
  password: z.string().min(6, "Senha deve ter pelo menos 6 caracteres"),
});

export async function login(formData: FormData) {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const { ok } = await signIn(parsed.data);

  if (!ok) {
    return { error: "Email ou senha incorretos" };
  }

  redirect("/dashboard");
}

const signupSchema = z.object({
  email: z.string().email("Email invalido"),
  password: z.string().min(6, "Senha deve ter pelo menos 6 caracteres"),
});

export async function signup(formData: FormData) {
  const parsed = signupSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const result = await signUp(parsed.data);

  if (!result.ok) {
    return { error: "Não foi possível criar a conta" };
  }

  // Se há sessão, o usuário já está logado (confirmação de email desativada)
  if (result.signedIn) {
    redirect("/dashboard");
  }

  // Confirmação de email ativada — avisar o usuário
  return { success: true };
}

export async function logout() {
  await signOut();
  redirect("/login");
}
