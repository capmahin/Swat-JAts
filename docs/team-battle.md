# Team Battle: the rules

1 January 2027. Two teams of jets fight in the air until one team has no jet left. You play against bots, or with friends in a room. Jets only, for now.

## 1. How to win

- **Shoot down all enemy jets.** The team that has none left loses at once.
- If the time is up first, the team with **more jets left** wins. With the same number, the team whose flying jets have more health and armour wins. With the same again, it is a draw.

There is no bomb, no shop and no money.

## 2. Teams

The teams are **Ember** (orange) and **Frost** (blue). You choose how many jets fly on each side, your own team first:

1 v 1, 1 v 2, 1 v 3, 2 v 2, 2 v 3, 3 v 3, 4 v 4

- You see your teammates' names through mountains. Enemies show only when you can see them, and for a moment every 7 seconds, when the big radar finds everybody.
- You can't hurt your own team.
- **A smaller team gets armour.** Each of its jets has more of it the more it is outnumbered, and it mends itself when nobody has hit the jet for 5 seconds.

| Teams | Armour of each jet in the smaller team |
| --- | --- |
| 2 v 3 | 63 |
| 1 v 2 | 125 |
| 1 v 3 | 250 |

## 3. Time and jets

A match takes **2, 5, 7 or 10 minutes** at most. A longer match has more jets, so that it is not over too soon. Both teams always have the same number:

| Teams | 2 minutes | 5 minutes | 7 minutes | 10 minutes |
| --- | --- | --- | --- | --- |
| 1 v 1 | 1 | 3 | 4 | 5 |
| 1 v 2, 2 v 2 | 2 | 6 | 8 | 10 |
| 1 v 3, 2 v 3, 3 v 3 | 3 | 9 | 12 | 15 |
| 4 v 4 | 4 | 12 | 16 | 20 |

- Before the fight there is a countdown of 5 seconds.
- Who is shot down gets the team's next jet after 5 seconds. For 3 seconds no enemy can hurt it.
- When no jet is left for you, you watch your teammates.

## 4. Ground and sea

A jet that touches the ground or the sea **explodes**, whatever health it had. It counts as a lost jet, but gives nobody a point. A jet that is shot down burns, falls and explodes below.

In the missions it is the same. The auto pilot keeps your jet out of the ground.

## 5. The zone

A wall of red light stands round the arena. It closes in four times, to a place that is different in every match. The radar shows the zone, and a thin circle where it will be next.

| Part of the match | Width of the zone, from its middle | Health lost each second outside |
| --- | --- | --- |
| Start | 2700 m | 4 |
| First time | 1900 m | 5 |
| Second time | 1350 m | 7 |
| Third time | 950 m | 9 |
| Last time | 650 m | 12 |

The health you lose outside is taken from your armour first.

## 6. Crates

Every jet has 100 health, a gun that never runs empty, 2 Hunter missiles and 2 flares. Everything else floats in the arena. **Fly through a crate to take it.** The light beam shows it from afar.

| Crate | What it gives |
| --- | --- |
| 2 Hunter | Two fast missiles |
| Swarm | Eight small missiles |
| Cluster | Bursts into many blasts |
| Shock | Lightning jumps to jets close by |
| Inferno | Huge fireball, slow |
| Armour | 50 armour |
| Repair | Full health |
| Flares | Two flares: missiles lose you |
| Strong gun | Each hit does a third more damage, until you lose this jet |

You can carry up to five missiles and four flares. About 14 seconds after a crate is taken, a new one appears in another place.

All jets fly the same. The one you choose changes only the look.

## 7. Bots

Bots are Easy, Normal or Hard. They fill every empty place.

## 8. Rooms for friends

- **Team Battle**, **With friends**, **Create a room** gives a 5-letter code and a link. Friends open the link or type the code.
- Up to **8 people** can be in a room, on phones and computers together, at most 4 in a team.
- Everybody picks a team and a jet. If the team is full, you change places with somebody.
- Whoever made the room chooses teams, minutes and bots, and presses **Start battle**.
- A friend who comes while a match is running gets the jet of a bot at once.

## 9. Different from the missions

These things would be unfair between people, so they are off in Team Battle:

- homing missiles that start by themselves
- the camera that follows a missile, because your own jet can't be hurt during it
- auto pilot and auto shot
- M, N, B and V weapons, drones, power-ups and upgrades from the missions
- changing the weather: each match has one of four, the same for everybody
- pause: in a room the match goes on while your menu is open. Against bots it really stops

The power missile stays, but it takes 50 health and not everything.

Phones get light aim help: the gun pulls a little towards an enemy who is already close to the sight. A computer steered only with the keyboard gets the same help, one with a mouse doesn't. The player list shows who is on a phone.

## 10. When the internet is bad

- If a player drops out, a bot flies that jet. The game connects again by itself, and the player gets the jet back.
- The same happens while a player has the menu open or looks at another app.
- If the room owner is away, the next player can start the battles. The owner gets this back when they return.
- A room closes when everybody has left, after 10 minutes in which nobody does anything, or 45 seconds after the last player has dropped out of a match.

## 11. How much the free plan allows

The free plan of Cloudflare counts messages and time each day, and starts again at midnight UTC (6 in the morning in Bangladesh). Counted from test matches, for matches that use their whole time:

| People in the room | 5 minutes | 10 minutes |
| --- | --- | --- |
| 2 | about 325 a day | about 165 a day |
| 4 | about 165 a day | about 85 a day |
| 8 | about 80 a day | about 40 a day |

All rooms together share this. Most matches end earlier and use less. Matches against bots cost nothing, because they run on the player's own device. An empty room costs nothing. If a day is used up, nobody pays anything: rooms just open again the next morning.

## 12. How it is built

A small server on Cloudflare keeps one room: clock, zone, crates, health, missiles, bots and result, so all players see the same. Each player flies their own jet on their own device, and the hits of their gun are counted there, so that nothing feels late. Vercel keeps hosting the game.

After every change of these rules the server has to be put online again (README, "Team Battle").

## 13. Not in this version

- Playing against strangers, ranks and strong protection against cheating
- Voice and text chat
- Boats, jet skis and motorbikes
- Team Battle on the CrazyGames site
