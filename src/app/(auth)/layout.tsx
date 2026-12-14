import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-gray-50 flex flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-2 text-4xl font-extrabold brand-text tracking-tight">Famora</Link>
      <p className="mb-8 text-gray-600">Everyone gets a chance.</p>
      {children}
    </div>
  );
}
