"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { badgeIcon, badgeLabel } from "@/lib/season-badges";
import type { RankingBadgeGroup } from "@/db/queries/badges";

// Insígnias ao lado do nome no ranking: um ícone por grupo, com a contagem.
// O tooltip abre no hover e no toque (celular), listando as temporadas.
export function RankingBadges({ groups }: { groups: RankingBadgeGroup[] | undefined }) {
  if (!groups || groups.length === 0) return null;

  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs">
      {groups.map((group) => {
        const label = badgeLabel(group);
        return (
          <Popover key={`${group.type}-${group.position}`}>
            <PopoverTrigger
              openOnHover
              delay={100}
              aria-label={`${label}: ${group.seasons.map((s) => s.seasonName).join(", ")}`}
              className="flex items-center whitespace-nowrap rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span aria-hidden>{badgeIcon(group)}</span>
              <span className="text-muted-foreground">×{group.count}</span>
            </PopoverTrigger>
            <PopoverContent side="top" className="w-auto max-w-64 gap-1">
              <p className="font-medium">{label}</p>
              <ul className="text-muted-foreground">
                {group.seasons.map((season) => (
                  <li key={season.seasonId}>{season.seasonName}</li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        );
      })}
    </span>
  );
}
