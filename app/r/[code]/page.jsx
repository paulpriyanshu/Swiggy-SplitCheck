import RoomGate from '@/components/RoomGate';
export default async function Page({ params }) {
  const { code } = await params;
  return <RoomGate code={decodeURIComponent(code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)} />;
}
