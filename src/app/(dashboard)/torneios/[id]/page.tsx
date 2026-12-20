import { notFound, redirect } from "next/navigation";
import { PlayerBadges } from "@/components/badges/player-badges";
import { getProfile } from "@/lib/get-profile";
import { getTournamentById, getBlindStructure, getPrizeStructure } from "@/db/queries/tournaments";
import { getBlindTemplates } from "@/db/queries/blind-templates";
import { getPrizeTemplates } from "@/db/queries/prize-templates";
import { getSeasons } from "@/db/queries/seasons";
import { getParticipants } from "@/db/queries/participants";
import { getTournamentFinancialSummary } from "@/db/queries/transactions";
import { getAllPlayers } from "@/db/queries/players";
import { StatusBadge } from "@/components/tournament/status-badge";
import { BlindStructureTable } from "@/components/tournament/blind-structure-table";
import { BlindStructureEditor } from "@/components/tournament/blind-structure-editor";
import { PrizeStructureEditor } from "@/components/tournament/prize-structure-editor";
import { DeletePrizeStructureButton } from "@/components/tournament/delete-prize-structure-button";
import { ParticipantList } from "@/components/tournament/participant-list";
import { AddParticipantDialog } from "@/components/tournament/add-participant-dialog";
import { FinancialSummary } from "@/components/tournament/financial-summary";
import { PayoutDialog } from "@/components/tournament/payout-dialog";
import { DeleteTournamentButton } from "@/components/tournament/delete-tournament-button";
import { TournamentStatusButton } from "@/components/tournament/tournament-status-button";
import { CancelTournamentButton } from "@/components/tournament/cancel-tournament-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatCurrency, formatChips } from "@/lib/format";
import { calculateRoundedPrizeAmounts } from "@/lib/prize";
import { computePrizePool, computeSaldo } from "@/lib/prize-pool";
import { STATUS_RULES, statusAllows } from "@/lib/tournament-status";
import { allowsAddon, rebuyLimit } from "@/lib/tournament-entries";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowLeft, Pencil, Monitor } from "lucide-react";
import Link from "next/link";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function TorneioPage({ params }: PageProps) {
  const { id } = await params;
  const tournamentId = Number(id);
  if (isNaN(tournamentId)) notFound();

  const [profile, tournament, blindLevels, prizePositions, blindTemplates, prizeTemplatesList, participantsList, financialSummary, allPlayers, seasonsList] = await Promise.all([
    getProfile(),
    getTournamentById(tournamentId),
    getBlindStructure(tournamentId),
    getPrizeStructure(tournamentId),
    getBlindTemplates(),
    getPrizeTemplates(),
    getParticipants(tournamentId),
    getTournamentFinancialSummary(tournamentId),
    getAllPlayers(),
    getSeasons(),
  ]);

  if (!profile) redirect("/login");
  if (!tournament) notFound();

  const season = tournament.seasonId ? seasonsList.find((s) => s.id === tournament.seasonId) ?? null : null;
  const isAdmin = profile?.role === "admin";
  const canEdit = isAdmin && statusAllows(STATUS_RULES.tournamentData, tournament.status);
  const canManageParticipants = isAdmin && statusAllows(STATUS_RULES.registration, tournament.status);
  const canEditStructures = isAdmin && statusAllows(STATUS_RULES.structures, tournament.status);

  const prizeData = prizePositions.map((p) => ({
    position: p.position,
    percentage: Number(p.percentage),
  }));

  const participantPlayerIds = new Set(participantsList.map((p) => p.playerId));
  const availablePlayers = allPlayers.filter((p) => !participantPlayerIds.has(p.id));

  const isBountyTournament = tournament.tournamentType === "bounty_builder";
  const pool = computePrizePool({
    rules: tournament,
    collected: financialSummary,
    participants: participantsList,
  });
  const roundedPrizeAmounts = calculateRoundedPrizeAmounts(
    pool.prizePool,
    prizeData.map((p) => p.percentage)
  );

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/torneios"
            className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold truncate">{tournament.name}</h1>
            {season && (
              <p className="text-sm text-muted-foreground">{season.name}</p>
            )}
          </div>
        </div>
        <StatusBadge status={tournament.status} />
      </div>

      {tournament.status === "running" && (
        <Link
          href={`/torneios/${tournamentId}/mesa`}
          className={buttonVariants({ variant: "default", size: "sm" })}
        >
          <Monitor className="h-4 w-4 mr-2" />
          Mesa ao Vivo
        </Link>
      )}

      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Link
              href={`/torneios/${tournamentId}/editar`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Pencil className="h-4 w-4 mr-2" />
              Editar
            </Link>
          )}
          <TournamentStatusButton
            tournamentId={tournamentId}
            currentStatus={tournament.status}
          />
          <CancelTournamentButton
            tournamentId={tournamentId}
            currentStatus={tournament.status}
          />
          {statusAllows(STATUS_RULES.deletion, tournament.status) && (
            <DeleteTournamentButton tournamentId={tournamentId} />
          )}
        </div>
      )}

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Visao Geral</TabsTrigger>
          <TabsTrigger value="players">
            Jogadores
            {participantsList.length > 0 && (
              <span className="ml-1.5 text-xs bg-muted rounded-full px-1.5 py-0.5">
                {participantsList.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="blinds">Blinds</TabsTrigger>
          <TabsTrigger value="prizes">Premios</TabsTrigger>
        </TabsList>

        {/* Visao Geral */}
        <TabsContent value="overview" className="space-y-4 mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Data</CardTitle>
              </CardHeader>
              <CardContent className="text-lg font-semibold">
                {format(new Date(tournament.date), "d 'de' MMMM yyyy 'as' HH:mm", {
                  locale: ptBR,
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">Buy-in</CardTitle>
              </CardHeader>
              <CardContent className="text-lg font-semibold">
                {formatCurrency(tournament.buyInAmount)}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Configuracao financeira</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-y-2 text-sm">
              <span className="text-muted-foreground">Rebuy</span>
              <span>{formatCurrency(tournament.rebuyAmount)}</span>
              <span className="text-muted-foreground">Add-on</span>
              <span>{allowsAddon(tournament) ? formatCurrency(tournament.addonAmount) : "Nao permitido"}</span>
              <span className="text-muted-foreground">Max rebuys</span>
              <span>{rebuyLimit(tournament) ?? "Ilimitado"}</span>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Fichas</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-y-2 text-sm">
              <span className="text-muted-foreground">Iniciais</span>
              <span>{formatChips(tournament.initialChips)}</span>
              <span className="text-muted-foreground">Rebuy</span>
              <span>{formatChips(tournament.rebuyChips)}</span>
              {allowsAddon(tournament) && (
                <>
                  <span className="text-muted-foreground">Add-on</span>
                  <span>{formatChips(tournament.addonChips)}</span>
                </>
              )}
            </CardContent>
          </Card>

          <FinancialSummary
            summary={financialSummary}
            pool={pool}
            balance={computeSaldo(pool.prizePool, financialSummary.prize)}
            isBounty={isBountyTournament}
          />
        </TabsContent>

        {/* Jogadores */}
        <TabsContent value="players" className="mt-4 space-y-4">
          {canManageParticipants && (
            <div className="flex justify-end">
              <AddParticipantDialog
                tournamentId={tournamentId}
                availablePlayers={availablePlayers}
              />
            </div>
          )}
          <ParticipantList
            participants={participantsList.map((p) => ({
              ...p,
              status: p.status as string,
              finishPosition: p.finishPosition ?? null,
            }))}
            isAdmin={canManageParticipants}
            tournament={{
              allowAddon: tournament.allowAddon,
              bonusChipAmount: tournament.bonusChipAmount,
              buyInAmount: tournament.buyInAmount,
              rebuyAmount: tournament.rebuyAmount,
              maxRebuys: tournament.maxRebuys,
              addonAmount: tournament.addonAmount,
            }}
            isBounty={isBountyTournament}
          />
        </TabsContent>

        {/* Blinds */}
        <TabsContent value="blinds" className="mt-4 space-y-4">
          {canEditStructures && (
            <div className="flex justify-end">
              <BlindStructureEditor
                tournamentId={tournamentId}
                initialLevels={blindLevels}
                savedTemplates={blindTemplates}
              />
            </div>
          )}
          {blindLevels.length > 0 ? (
            <BlindStructureTable levels={blindLevels} />
          ) : (
            <p className="text-muted-foreground text-sm py-8 text-center">
              Nenhuma estrutura de blinds configurada
            </p>
          )}
        </TabsContent>

        {/* Premios */}
        <TabsContent value="prizes" className="mt-4 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Estrutura de premios</h3>
              {canEditStructures && (
                <div className="flex gap-2">
                  {prizeData.length > 0 && (
                    <DeletePrizeStructureButton tournamentId={tournamentId} />
                  )}
                  <PrizeStructureEditor
                    tournamentId={tournamentId}
                    initialPositions={prizeData}
                    savedTemplates={prizeTemplatesList}
                  />
                </div>
              )}
            </div>
            {prizeData.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Posicao</TableHead>
                    <TableHead>Percentual</TableHead>
                    <TableHead>Valor</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {prizeData.map((p, index) => (
                    <TableRow key={p.position}>
                      <TableCell className="font-medium">{p.position}º lugar</TableCell>
                      <TableCell>{p.percentage}%</TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatCurrency(roundedPrizeAmounts[index])}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-muted-foreground text-sm text-center py-6">
                Nenhuma estrutura de premios configurada
              </p>
            )}
          </div>

          {statusAllows(STATUS_RULES.payouts, tournament.status) && isAdmin && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Premios pagos</h3>
                <PayoutDialog
                  tournamentId={tournamentId}
                  prizePool={pool.prizePool}
                  prizePositions={prizeData}
                  participants={participantsList.map((p) => ({
                    playerId: p.playerId,
                    name: p.name,
                    nickname: p.nickname,
                    finishPosition: p.finishPosition ?? null,
                    buyInPaid: p.buyInPaid,
                  }))}
                  totalBountiesCollected={isBountyTournament ? financialSummary.bounty_earned : undefined}
                />
              </div>

              {participantsList.some((p) => p.prizeAmount > 0) && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Posicao</TableHead>
                      <TableHead>Jogador</TableHead>
                      <TableHead>Premio</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {participantsList
                      .filter((p) => p.prizeAmount > 0)
                      .sort((a, b) => (a.finishPosition ?? 99) - (b.finishPosition ?? 99))
                      .map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-medium">{p.finishPosition}º lugar</TableCell>
                          <TableCell>
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              {p.nickname ?? p.name}
                              <PlayerBadges playerId={p.playerId} />
                            </span>
                          </TableCell>
                          <TableCell>{formatCurrency(p.prizeAmount)}</TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              )}
            </div>
          )}

          {statusAllows(STATUS_RULES.payouts, tournament.status) && !isAdmin && participantsList.some((p) => p.prizeAmount > 0) && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Posicao</TableHead>
                  <TableHead>Jogador</TableHead>
                  <TableHead>Premio</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {participantsList
                  .filter((p) => p.prizeAmount > 0)
                  .sort((a, b) => (a.finishPosition ?? 99) - (b.finishPosition ?? 99))
                  .map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium">{p.finishPosition}º lugar</TableCell>
                      <TableCell>
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              {p.nickname ?? p.name}
                              <PlayerBadges playerId={p.playerId} />
                            </span>
                          </TableCell>
                      <TableCell>{formatCurrency(p.prizeAmount)}</TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
