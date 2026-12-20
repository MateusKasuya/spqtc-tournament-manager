import { redirect, notFound } from "next/navigation";
import { getProfile } from "@/lib/get-profile";
import { getPlayerById } from "@/db/queries/players";
import { getPlayerStats, getPlayerSeasonHistory } from "@/db/queries/ranking";
import { getCurrentSeason } from "@/db/queries/seasons";
import { getPlayerBadges } from "@/db/queries/badges";
import { PlayerProfile } from "@/components/player/player-profile";

export default async function PlayerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const profile = await getProfile();
  if (!profile) redirect("/login");

  const { id } = await params;
  const playerId = Number(id);
  if (isNaN(playerId)) notFound();

  const [player, activeSeason] = await Promise.all([
    getPlayerById(playerId).catch((err) => { console.error("getPlayerById error:", err); throw err; }),
    getCurrentSeason().catch((err) => { console.error("getCurrentSeason error:", err); throw err; }),
  ]);

  if (!player) notFound();

  const [stats, seasonHistory, badges] = await Promise.all([
    getPlayerStats(playerId).catch((err) => { console.error("getPlayerStats error:", err); throw err; }),
    (activeSeason
      ? getPlayerSeasonHistory(playerId, activeSeason.id)
      : Promise.resolve([])
    ).catch((err) => { console.error("getPlayerSeasonHistory error:", err); throw err; }),
    getPlayerBadges(playerId).catch((err) => { console.error("getPlayerBadges error:", err); throw err; }),
  ]);

  return (
    <PlayerProfile
      player={player}
      stats={stats}
      seasonHistory={seasonHistory}
      seasonName={activeSeason?.name ?? null}
      badges={badges}
    />
  );
}
