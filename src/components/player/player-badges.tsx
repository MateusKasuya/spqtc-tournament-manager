import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { badgeLabel, type BadgeType } from "@/lib/season-badges";
import { PodiumMedal, ProMedal } from "@/components/badges/player-badges";

export interface PlayerBadge {
  seasonId: number;
  seasonName: string;
  type: BadgeType;
  position: number | null;
}

// Insígnias do Jogador, uma linha por temporada (a lista já vem ordenada).
export function PlayerBadges({ badges }: { badges: PlayerBadge[] }) {
  if (badges.length === 0) return null;

  const bySeason = new Map<number, { seasonName: string; badges: PlayerBadge[] }>();
  for (const badge of badges) {
    const group = bySeason.get(badge.seasonId) ?? { seasonName: badge.seasonName, badges: [] };
    group.badges.push(badge);
    bySeason.set(badge.seasonId, group);
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Insignias</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {[...bySeason.entries()].map(([seasonId, group]) => (
          <div key={seasonId} className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{group.seasonName}</span>
            <span className="flex flex-wrap justify-end gap-3">
              {group.badges.map((badge) => (
                <span key={`${badge.type}-${badge.position}`} className="flex items-center gap-1.5">
                  {badge.position === 1 && <ProMedal size="md" />}
                  <PodiumMedal position={badge.position ?? 3} size="md" />
                  <span>{badgeLabel(badge)}</span>
                </span>
              ))}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
