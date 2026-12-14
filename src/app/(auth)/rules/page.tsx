import Link from "next/link";

export const metadata = { title: "Community rules — Famora" };

const RULES = [
  ["18+ only", "You must be 18 or older to use Famora."],
  ["No nudity or sexual content", "No nudity, sexual acts, sexual poses, sexual comments, or links to adult sites. Every upload is checked."],
  ["Protect minors", "Never post sexual or suggestive content involving anyone who looks under 18. We report this to the authorities."],
  ["No violence or hate", "No threats, gore, bullying, harassment, or attacks on people for who they are."],
  ["No spam or scams", "No fake giveaways, misleading links, or buying and selling followers."],
  ["Post your own content", "Only post photos and videos you made or have permission to use."],
];

export default function RulesPage() {
  return (
    <div className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-6">
      <h1 className="text-xl font-bold">Community rules</h1>
      <p className="mt-1 text-sm text-gray-600">Famora gives everyone a fair chance. Keep it safe for everyone.</p>
      <ol className="mt-5 space-y-4">
        {RULES.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full brand-gradient text-sm font-bold text-white">{i + 1}</span>
            <div>
              <p className="font-semibold">{title}</p>
              <p className="text-sm text-gray-600">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-6 rounded-xl bg-gray-50 p-4 text-sm text-gray-600">
        <p className="font-semibold text-gray-800">What happens if you break the rules</p>
        <p className="mt-1">Posts that break the rules are removed and you get a warning. Serious or repeated violations can lead to your account being banned by our team.</p>
      </div>
      <Link href="/" className="mt-6 inline-block font-semibold text-violet-600">← Back to Famora</Link>
    </div>
  );
}
