import { getAccount } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function Home() {
  if (await getAccount()) {
    redirect("/dashboard");
  } else {
    redirect("/login");
  }
}
