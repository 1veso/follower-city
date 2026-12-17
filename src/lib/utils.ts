import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function housePath(display: string): string {
  return `/@${display}`;
}

export function shareBlurb(display: string, origin: string): { text: string; url: string } {
  const url = `${origin.replace(/\/$/, "")}${housePath(display)}`;
  const text = `I claimed a lot in Follower City. Come see @${display}'s house.`;
  return { text, url };
}

export function xIntentUrl(text: string, url: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(`${text} ${url}`)}`;
}
