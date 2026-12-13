import type { LoadProfile } from '@/api-types';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { loadProfiles } from '@/load-profiles';

const profiles: LoadProfile[] = ['CHAT', 'RAG', 'BATCH', 'MANUAL'];

export default function LoadProfileSelect({
  value,
  onChange,
}: {
  value: LoadProfile;
  onChange: (profile: LoadProfile) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(next) => {
        const profile = profiles.find((item) => item === next);
        if (profile) onChange(profile);
      }}
      aria-label="Профиль нагрузки"
      className="max-w-full flex-wrap gap-1 bg-muted p-1"
    >
      {profiles.map((profile) => (
        <ToggleGroupItem
          key={profile}
          value={profile}
          title={loadProfiles[profile].description}
          className="h-8 rounded-md px-3 text-sm data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs"
        >
          {loadProfiles[profile].label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
