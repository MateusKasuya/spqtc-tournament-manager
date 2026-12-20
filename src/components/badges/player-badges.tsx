"use client";

import { createContext, useContext } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { badgeLabel } from "@/lib/season-badges";
import { cn } from "@/lib/utils";
import { Trophy } from "lucide-react";
import type { BadgeGroup } from "@/db/queries/badges";

// Insígnias de todos os Jogadores, carregadas uma vez no layout do dashboard,
// para que qualquer tela ponha os selos ao lado de um nome só com o playerId.
const BadgesContext = createContext<Record<number, BadgeGroup[]>>({});

export function BadgesProvider({
  badges,
  children,
}: {
  badges: Record<number, BadgeGroup[]>;
  children: React.ReactNode;
}) {
  return <BadgesContext.Provider value={badges}>{children}</BadgesContext.Provider>;
}

// Cor de medalha do troféu de cada posição do Pódio: ouro, prata e bronze.
const TROPHY_TONE: Record<number, string> = {
  1: "text-amber-400 fill-amber-400/30",
  2: "text-zinc-300 fill-zinc-300/30",
  3: "text-orange-500 fill-orange-500/30",
};

// O troféu de uma posição do Pódio, na cor da medalha, com a contagem quando o
// Jogador tem mais de uma Insígnia dessa posição ("×2"). A posição vai no
// aria-label/tooltip de quem o usa.
export function PodiumMedal({
  position,
  count = 1,
  size = "sm",
}: {
  position: number;
  count?: number;
  size?: "sm" | "md";
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 font-bold tabular-nums leading-none",
        size === "sm" ? "text-[10px]" : "text-xs"
      )}
    >
      <Trophy
        aria-hidden
        strokeWidth={2.25}
        className={cn(size === "sm" ? "h-4 w-4" : "h-5 w-5", TROPHY_TONE[position] ?? TROPHY_TONE[3])}
      />
      {count > 1 && <span className="text-muted-foreground">×{count}</span>}
    </span>
  );
}

// Selo PRO: vem junto com o Pódio de 1º da temporada (CONTEXT.md, PRO);
// não é uma Insígnia gravada à parte.
export function ProMedal({ size = "sm" }: { size?: "sm" | "md" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 font-black italic tracking-wider text-amber-950 ring-1 ring-amber-300/70 shadow-sm leading-none",
        size === "sm" ? "h-[18px] px-1.5 text-[10px]" : "h-6 px-2 text-xs"
      )}
    >
      PRO
    </span>
  );
}

const PRO_LABEL = "PRO: campeao da temporada";

// Selos de Insígnia de um Jogador, para pôr ao lado do nome em qualquer tela.
// O tooltip abre no hover e no toque (celular), listando as temporadas. Dentro
// de um link ou botão (linha clicável), use `interactive={false}`: o selo vira
// texto com `title`, sem um botão aninhado.
export function PlayerBadges({
  playerId,
  interactive = true,
  className,
}: {
  playerId: number | null | undefined;
  interactive?: boolean;
  className?: string;
}) {
  const all = useContext(BadgesContext);
  const groups = playerId == null ? undefined : all[playerId];
  if (!groups || groups.length === 0) return null;
  const champion = groups.find((g) => g.position === 1);

  if (!interactive) {
    return (
      <span className={cn("inline-flex shrink-0 items-center gap-1 align-middle", className)}>
        {champion && (
          <span title={`${PRO_LABEL}: ${champion.seasons.map((s) => s.seasonName).join(", ")}`}>
            <ProMedal />
          </span>
        )}
        {groups.map((group) => (
          <span
            key={group.position}
            title={`${badgeLabel({ position: group.position })}: ${group.seasons.map((s) => s.seasonName).join(", ")}`}
          >
            <PodiumMedal position={group.position} count={group.count} />
          </span>
        ))}
      </span>
    );
  }

  return (
    <span className={cn("inline-flex shrink-0 flex-wrap items-center gap-1 align-middle", className)}>
      {champion && (
        <Popover>
          <PopoverTrigger
            openOnHover
            delay={100}
            aria-label={`${PRO_LABEL}: ${champion.seasons.map((s) => s.seasonName).join(", ")}`}
            className="flex rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ProMedal />
          </PopoverTrigger>
          <PopoverContent side="top" className="w-auto max-w-64 gap-1">
            <p className="font-medium">PRO · Campeao da temporada</p>
            <ul className="text-muted-foreground">
              {champion.seasons.map((s) => (
                <li key={s.seasonId}>{s.seasonName}</li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
      {groups.map((group) => {
        const label = badgeLabel({ position: group.position });
        const seasonNames = group.seasons.map((s) => s.seasonName);
        return (
          <Popover key={group.position}>
            <PopoverTrigger
              openOnHover
              delay={100}
              aria-label={`${label}: ${seasonNames.join(", ")}`}
              className="flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PodiumMedal position={group.position} count={group.count} />
            </PopoverTrigger>
            <PopoverContent side="top" className="w-auto max-w-64 gap-1">
              <p className="font-medium">{label}</p>
              <ul className="text-muted-foreground">
                {seasonNames.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        );
      })}
    </span>
  );
}
