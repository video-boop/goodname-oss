"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Grouped by job: what needs doing today, what's known about this client, and the reference material.
const GROUPS: [string, [string, string][]][] = [
  ["", [["/overview", "Today"], ["/client", "Client"], ["/queue", "Review"], ["/cases", "Takedowns"]]],
  ["Reference", [["/brokers", "Brokers"], ["/playbook", "Playbook"]]],
];

export function Nav({ admin }: { admin?: boolean }) {
  const p = usePathname();
  const groups = admin ? [GROUPS[0], ["Reference", [["/brokers", "Brokers"], ["/playbook", "Playbook"], ["/admin", "Platform"]]] as [string, [string, string][]]] : GROUPS;
  return (
    <nav className="tabs" aria-label="Sections">
      {groups.map(([g, items]) => (
        <div className="grp" key={g}>
          {g && <div className="gh">{g}</div>}
          {items.map(([href, label]) => <Link key={href} href={href} aria-current={p.startsWith(href) || (href === "/client" && ["/crisis", "/footprint", "/fakes", "/leaks", "/assets", "/domains"].some((x) => p.startsWith(x))) ? "page" : undefined}>{label}</Link>)}
        </div>
      ))}
    </nav>
  );
}
