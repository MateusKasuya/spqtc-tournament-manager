"use server";

import { changePassword, requireLogin, signIn, signOut, signUp } from "@/lib/auth";
import { redirect } from "next/navigation";
import { z } from "zod";

// Mesma regra de senha no login, no cadastro e na troca em Minha conta.
const passwordSchema = z.string().min(6, "Senha deve ter pelo menos 6 caracteres");

const loginSchema = z.object({
  email: z.string().email("Email invalido"),
  password: passwordSchema,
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
  password: passwordSchema,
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
    return { error: result.emailTaken ? "Email ja cadastrado" : "Nao foi possivel criar a conta" };
  }

  // Sem confirmação de e-mail: a Conta já entra.
  redirect("/dashboard");
}

export async function logout() {
  await signOut();
  redirect("/login");
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Informe a senha atual"),
  newPassword: passwordSchema,
});

// Minha conta: a Conta logada (Admin ou Comum) troca a própria senha.
export async function changeOwnPassword(
  formData: FormData
): Promise<{ error: string } | { success: string }> {
  const auth = await requireLogin();
  if ("error" in auth) return auth;

  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const { ok } = await changePassword(parsed.data);

  if (!ok) {
    return { error: "Senha atual incorreta" };
  }

  return { success: "Senha alterada" };
}
