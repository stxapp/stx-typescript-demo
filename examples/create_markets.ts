// Create spread and player-prop markets on an upcoming NBA game, as your app.
//
// 1. Reads the market types your app can create and picks the next NBA game
//    with a published roster.
// 2. Sends a dry run: the home team's full-game, 1st half and 1st quarter
//    spreads, a player points line and a whole-number spread. Every check runs
//    on STX and nothing is created; the whole-number spread is rejected with
//    invalid_line.
// 3. With --create, creates the markets that passed, then sends them again to
//    show that a repeat answers exists with the same market_id.
//
// Creating markets needs an app (OAuth client) that STX has granted the
// markets.write scope, called from an address on its IP allow-list. An API key
// cannot create markets. See https://docs.stxapp.io/apps/creating-markets/
//
// Run: STX_CLIENT_ID=... STX_CLIENT_SECRET=... npm run create-markets
//      STX_CLIENT_ID=... STX_CLIENT_SECRET=... npm run create-markets -- --create

import { baseUrlFor, type CreateMarketResult, creatableOn, type NewMarket, Spreads, Stats } from "@stxapp/stx-typescript";
import { AppScopes, OAuthClient } from "@stxapp/stx-typescript/oauth";

const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
};

const show = (results: CreateMarketResult[]): void => {
  for (const r of results) {
    const what = `${r.market.stat ?? r.market.rule} ${r.market.line}`;
    const detail = r.status === "rejected" ? r.reason : (r.market_id ?? "");
    console.log(`  ${r.index}  ${r.status.padEnd(8)} ${what.padEnd(20)} ${detail}`);
  }
};

const oauth = new OAuthClient({
  clientId: need("STX_CLIENT_ID"),
  clientSecret: need("STX_CLIENT_SECRET"),
  // The exchange, as STX_REGION and STX_ENV (default US demo), or STX_HOST.
  baseUrl: baseUrlFor(process.env.STX_REGION ?? "us", process.env.STX_ENV ?? "demo", process.env.STX_HOST),
});
const stx = oauth.appClient([AppScopes.EVENTS, AppScopes.MARKETS_WRITE]);

// 1. Spreads run on the event types marketTypes() lists for them.
const types = await stx.marketTypes();
console.log("Spreads can be created on:", creatableOn(types.spread));

const { items: events } = await stx.events({ status: "scheduled", competitions: ["NBA"], limit: 50 });
let game: (typeof events)[number] | undefined;
let roster: Awaited<ReturnType<typeof stx.eventPlayers>> | undefined;
for (const event of events) {
  const players = await stx.eventPlayers(event.event_id!);
  if (players.teams.length) {
    game = event;
    roster = players;
    break;
  }
}
if (!game || !roster) {
  console.log("No scheduled NBA game with a published roster.");
  process.exit(0);
}
const home = game.participants?.find((p) => p.role === "home")?.name ?? "the home team";
const player = roster.teams[0]!.players[0]!;
console.log(`${game.title} ${game.event_id}, starts ${game.start_time_iso}`);

// 2. Spread lines are the home team's: -6.5 means it wins by 7 or more.
const markets: NewMarket[] = [
  { rule: Spreads.FULL_GAME, line: -6.5 },
  { rule: Spreads.FULL_GAME, line: 4.5 },
  { rule: Spreads.FIRST_HALF, line: -3.5 },
  { rule: Spreads.Q1, line: -1.5 },
  { playerId: player.player_id, stat: Stats.Basketball.POINTS, line: 24.5 },
  { rule: Spreads.FULL_GAME, line: -6 }, // a whole number can push, so it is rejected
];
console.log(`\nDry run (${home} spreads, ${player.name} points):`);
const checked = await stx.createMarkets(game.event_id!, markets, { dryRun: true });
show(checked);

// 3. Create the ones that passed, then send them again.
if (process.argv.includes("--create")) {
  const ok = markets.filter((_, i) => checked[i]!.status !== "rejected");
  console.log("\nCreating:");
  show(await stx.createMarkets(game.event_id!, ok));
  console.log("\nSending again:");
  show(await stx.createMarkets(game.event_id!, ok));
}
