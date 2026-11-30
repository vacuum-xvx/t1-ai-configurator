import { Icon } from '@iconify/react';

export function RejectedVariants({
  rejected,
}: {
  rejected?: { id: string | number; name: string; reason: string; details?: string }[];
}) {
  if (!rejected || rejected.length === 0) return null;

  return (
    <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-4 mt-4">
      <h4 className="font-bold text-destructive-text flex items-center gap-2 mb-2">
        <Icon icon="solar:danger-circle-bold" />
        Не подошли ({rejected.length}):
      </h4>
      <ul className="space-y-1">
        {rejected.map((item) => (
          <li key={item.id} className="text-sm">
            <span className="font-semibold">{item.name}</span> — {item.reason}
            {item.details && (
              <div className="text-xs text-muted-foreground ml-4">{item.details}</div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
