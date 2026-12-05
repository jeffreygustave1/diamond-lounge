export async function onRequest({ params, request }) {
  const code = String(params.code || "").trim();

  if (!/^[A-Za-z0-9_-]+$/.test(code)) {
    return new Response("Invalid invite link.", {
      status: 400,
      headers: { "content-type": "text/plain; charset=utf-8" }
    });
  }

  const destination = new URL("/dashboard.html", request.url);
  destination.searchParams.set("invite", code);

  return Response.redirect(destination.toString(), 302);
}
