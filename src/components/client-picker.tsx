"use client";
import { useRouter } from "next/navigation";
export function ClientPicker({ clients, current }: { clients: { id: string; name: string }[]; current: string }) {
  const r = useRouter();
  return (
    <select value={current} onChange={(e) => { document.cookie = `rm_client=${e.target.value}; path=/; max-age=31536000`; r.refresh(); }}>
      {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}
