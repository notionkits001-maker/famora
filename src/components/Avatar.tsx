/* eslint-disable @next/next/no-img-element */
export default function Avatar({
  url,
  name,
  size = 32,
  ring = false,
}: {
  url?: string;
  name: string;
  size?: number;
  ring?: boolean;
}) {
  const inner = url ? (
    <img src={url} alt={name} width={size} height={size} className="rounded-full object-cover bg-gray-200" style={{ width: size, height: size }} />
  ) : (
    <div
      className="rounded-full brand-gradient text-white font-semibold flex items-center justify-center"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
  if (!ring) return inner;
  return <div className="rounded-full p-[2px] brand-gradient inline-flex"><div className="rounded-full bg-white p-[2px]">{inner}</div></div>;
}
