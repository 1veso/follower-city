import Link from "next/link";

export default function ReceiptPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#070b14] p-6 text-white">
      <div className="glass max-w-md p-6">
        <h1 className="font-display text-3xl">Payment received</h1>
        <p className="mt-3 text-sm text-white/70">
          The house is unchanged until you open the confirmation link from your email and type the handle. If you paid for someone else&apos;s name, that link is the only way the upgrade is applied, and it still has to match.
        </p>
        <Link href="/" className="mt-4 inline-block text-sm text-cyan-100">
          Back to the city
        </Link>
      </div>
    </main>
  );
}
