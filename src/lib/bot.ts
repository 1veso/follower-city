const BOT_UA =
  /bot|crawler|spider|curl\/|wget\/|python-requests|python-urllib|go-http-client|scrapy|httpclient|libwww|phantomjs|headlesschrome|semrush|ahrefs|petalbot|bytespider|gptbot|claudebot|bingbot|googlebot|duckduckbot|slurp|facebookexternalhit|twitterbot|discordbot/i;

/** True for an empty agent or a well-known non-browser client. Real browsers pass. */
export function isObviousBot(userAgent: string | null | undefined): boolean {
  const agent = userAgent?.trim() ?? "";
  if (!agent) return true;
  return BOT_UA.test(agent);
}
