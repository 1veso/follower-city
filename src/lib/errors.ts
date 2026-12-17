export class HttpError extends Error {
  readonly status: number;
  readonly retryAfter: number | null;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.retryAfter = retryAfter && retryAfter > 0 ? Math.ceil(retryAfter) : null;
  }
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "23505";
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    const headers = new Headers();
    if (error.retryAfter) headers.set("retry-after", String(error.retryAfter));
    return Response.json({ error: error.message }, { status: error.status, headers });
  }
  console.error(error);
  if (error instanceof Error && error.message.includes("DATABASE_URL")) {
    return Response.json({ error: "The city database is not configured." }, { status: 500 });
  }
  return Response.json({ error: "The city couldn't do that. Try again." }, { status: 500 });
}
