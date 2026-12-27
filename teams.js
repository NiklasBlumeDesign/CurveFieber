// 2 vs 2. A team's points are those of its two members together, and points only come
// from the other team's crashes.
export const TEAMS = [
  { name: 'Blue', color: '#3399FF', colors: ['#66FFFF', '#3399FF'] },
  { name: 'Red', color: '#FF2A2A', colors: ['#FF2A2A', '#FF9900'] }
];
export const TEAM_PLAYERS = 4;
export const TEAM_ERROR = '2 vs 2 needs exactly four players.';

// Who plays with the first player: the second, the third or the fourth.
const PAIRINGS = [[0, 0, 1, 1], [0, 1, 0, 1], [0, 1, 1, 0]];

// Gives four players their teams, and colors that show who belongs together.
export function assignTeams(players, pairing) {
  if (players.length !== TEAM_PLAYERS) return players;
  const taken = [0, 0];
  return players.map((player, i) => {
    const team = PAIRINGS[pairing % PAIRINGS.length][i];
    return { ...player, team, color: TEAMS[team].colors[taken[team]++] };
  });
}

export function areFoes(a, b) { return a !== b && (a.team == null || a.team !== b.team); }

// Whoever scores together: { name, color, score, players }, every player alone without teams.
export function sidesOf(players) {
  if (players[0]?.team == null) return players.map(player => ({ name: player.name, color: player.color, score: player.score, players: [player] }));
  return TEAMS.map((team, i) => {
    const members = players.filter(player => player.team === i);
    return { name: `Team ${team.name}`, color: team.color, score: members.reduce((sum, player) => sum + player.score, 0), players: members };
  });
}
