import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy · Follower City",
  description: "What Follower City stores when you sign in with X.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-xl px-5 py-16 text-white">
      <p className="text-xs uppercase tracking-[0.16em] text-cyan-200">Follower City</p>
      <h1 className="mt-2 font-display text-4xl">Privacy</h1>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-white/75">
        <p>
          Signing in uses X&apos;s OAuth screen. We store the X user id, the current username, the display name, and the profile image URL so the house can stay on the same lot if the username changes. We do not receive the X password, and we do not post on your behalf.
        </p>
        <p>
          The session is an httpOnly cookie on this site. Sign out deletes it. The city map, including your username and profile image, is visible to anyone who opens the site. Sponsorship analytics use a separate visitor id only after you accept the consent banner.
        </p>
        <p>
          House upgrades are processed by Stripe when that is turned on. We keep the receipt against the X account that was signed in at checkout.
        </p>
      </div>
      <Link href="/" className="mt-8 inline-block text-sm text-cyan-100">
        Back to the city
      </Link>
    </main>
  );
}
