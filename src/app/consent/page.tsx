import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { ConsentForm } from "@/components/auth/ConsentForm";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value)) {
      for (const item of value) params.append(key, item);
    }
  }

  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    const qs = params.toString();
    const nextTarget = qs ? `/consent?${qs}` : "/consent";
    redirect(`/sign-in?next=${encodeURIComponent(nextTarget)}`);
  }

  const signed = new Set(["sig", "ba_param", ...params.getAll("ba_param")]);
  const query = new URLSearchParams(
    [...params].filter(([key]) => signed.has(key)),
  ).toString();
  const { secret } = await auth.$context;
  const valid = query ? await verifyOAuthQueryParams(query, secret) : false;

  if (!valid) {
    return (
      <div className="mx-4 mt-8 flex flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-card">
        <h1 className="text-title font-semibold tracking-tight">Invalid consent request</h1>
        <p className="text-body text-text-soft">
          This authorization request is missing or expired. Start again from
          Claude, ChatGPT, or Gemini.
        </p>
      </div>
    );
  }

  const clientId = params.get("client_id");
  const client = clientId
    ? await prisma.oauthClient.findUnique({
        where: { clientId },
        select: { name: true },
      })
    : null;
  const clientName = client?.name?.trim() || clientId || "MCP client";
  const scopes = (params.get("scope") ?? "").split(/\s+/).filter(Boolean);
  // Client names come from unauthenticated registration, so anyone can pick
  // "Claude". The signed redirect_uri host is what the approval actually
  // hands the code to, so show it alongside the name.
  const redirectUri = signed.has("redirect_uri")
    ? params.get("redirect_uri")
    : null;
  let redirectHost: string | null = null;
  if (redirectUri) {
    try {
      const url = new URL(redirectUri);
      redirectHost = url.host || url.protocol.replace(/:$/, "");
    } catch {
      redirectHost = null;
    }
  }

  return (
    <div className="mx-4 mt-8 flex flex-col gap-6 rounded-card border border-border bg-surface p-5 shadow-card">
      <h1 className="text-title font-semibold tracking-tight">Authorize access</h1>
      <ConsentForm
        clientName={clientName}
        redirectHost={redirectHost}
        scopes={scopes}
      />
    </div>
  );
}
