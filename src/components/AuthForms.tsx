"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

const input = "w-full rounded-xl border border-gray-300 bg-white px-4 py-3 outline-none focus:border-violet-500";

export function LoginForm() {
  const router = useRouter();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/login", { login, password });
      router.push("/");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-2xl border border-gray-200 bg-white p-6">
      <h1 className="text-xl font-bold">Log in</h1>
      <input className={input} placeholder="Username or email" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} />
      <input className={input} type="password" placeholder="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="w-full rounded-xl brand-gradient py-3 font-semibold text-white disabled:opacity-60">
        {busy ? "Logging in…" : "Log in"}
      </button>
      <p className="pt-2 text-center text-sm text-gray-600">
        New here? <Link href="/signup" className="font-semibold text-violet-600">Create an account</Link>
      </p>
    </form>
  );
}

export function SignupForm({ cities }: { cities: string[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ username: "", email: "", password: "", dateOfBirth: "", city: cities[0] || "", agree: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/signup", form);
      router.push("/");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-2xl border border-gray-200 bg-white p-6">
      <h1 className="text-xl font-bold">Create your account</h1>
      <p className="text-sm text-gray-600">Famora is for people aged 18 and over.</p>
      <input className={input} placeholder="Username" autoComplete="username" value={form.username} onChange={set("username")} />
      <input className={input} type="email" placeholder="Email" autoComplete="email" value={form.email} onChange={set("email")} />
      <input className={input} type="password" placeholder="Password (8+ characters)" autoComplete="new-password" value={form.password} onChange={set("password")} />
      <label className="block text-sm text-gray-600">
        Date of birth
        <input className={`${input} mt-1`} type="date" value={form.dateOfBirth} onChange={set("dateOfBirth")} />
      </label>
      <label className="block text-sm text-gray-600">
        Your city
        <select className={`${input} mt-1`} value={form.city} onChange={set("city")}>
          {cities.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label className="flex items-start gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={form.agree} onChange={set("agree")} className="mt-1" />
        <span>
          I&apos;m 18+ and I agree to the <Link href="/rules" target="_blank" className="font-semibold text-violet-600">community rules</Link>.
        </span>
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="w-full rounded-xl brand-gradient py-3 font-semibold text-white disabled:opacity-60">
        {busy ? "Creating…" : "Sign up"}
      </button>
      <p className="pt-2 text-center text-sm text-gray-600">
        Have an account? <Link href="/login" className="font-semibold text-violet-600">Log in</Link>
      </p>
    </form>
  );
}
