import Channel from '@/components/Channel';
export default async function Page({ params }) { return <Channel id={(await params).id} />; }
