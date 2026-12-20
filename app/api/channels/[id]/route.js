export const dynamic = 'force-dynamic';
const fail = (e) => Response.json({ error: e.constructor.name === 'UserError' ? e.message : 'That didn’t work. Try again.' }, { status: 400 });

export async function GET(req, { params }) {
  const { channels } = globalThis.splitcheck;
  try { return Response.json(channels.view(channels.get((await params).id), new URL(req.url).searchParams.get('who'))); } catch (e) { return fail(e); }
}
export async function POST(req, { params }) {
  const { channels } = globalThis.splitcheck, { id } = await params;
  try {
    const { follow, who, key, ...post } = await req.json();
    return Response.json(follow === undefined ? channels.post(id, key, post) : channels.follow(id, who, !!follow));
  } catch (e) { return fail(e); }
}
