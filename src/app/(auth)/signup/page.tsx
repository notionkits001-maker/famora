import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { CITIES } from "@/lib/config";
import { SignupForm } from "@/components/AuthForms";

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/");
  return <SignupForm cities={CITIES} />;
}
