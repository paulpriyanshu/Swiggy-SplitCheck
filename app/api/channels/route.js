export const dynamic = 'force-dynamic';

export async function GET(req) {
  const who = new URL(req.url).searchParams.get('who');
  return Response.json(globalThis.splitcheck.channels.all(who));
}
export async function POST(req) {
  try { return Response.json(globalThis.splitcheck.channels.create(await req.json())); }
  catch (e) { return Response.json({ error: e.constructor.name === 'UserError' ? e.message : 'That didn’t work. Try again.' }, { status: 400 }); }
}
