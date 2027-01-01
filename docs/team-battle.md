# Team Battle: the rules

1 January 2027. Matches against bots and rooms for friends are built, with jets. The server still has to be put online (section 12).

Two teams of jets fight in short rounds. One team brings a bomb to a target, the other team stops them. It plays like a Counter-Strike round, but in the air, with our own names, places and look.

## 1. Rooms

- **Team Battle** is a button in the menu, on desktop and on phones.
- **With friends**, then **Create a room**, gives a 5-letter code and a link. Friends open the link or type the code.
- Everybody picks a team and a jet. The player who made the room presses **Start battle**.
- Bots fill empty places. A friend who comes while a match is running gets the jet of a bot at once.

| Room | Players | Teams |
| --- | --- | --- |
| With a phone in it | 2 to 4 | 1 against 1, or 2 against 2 (with 3 players, a bot is the fourth) |
| Only computers | 2 to 10 | up to 5 against 5 |

- **Against bots** starts at once, without a room and without the server.

## 2. Teams

- **Ember** (orange) attacks. **Frost** (blue) defends.
- In the middle of the match the teams change jobs, and their colors: orange always attacks, blue always defends.
- You see your teammates' names through mountains. Enemies show only when you can see them.
- You can't hurt your own team.

## 3. One round

1. **Buying, 15 seconds.** Both teams wait on their own side. Nobody can shoot.
2. **Fight, 2 minutes.** One life. If you are shot down, you watch a teammate until the round ends.
3. **Result, 5 seconds.** Then the next round begins.

Ember wins the round if the bomb explodes, or if all of Frost is shot down.

Frost wins the round if all of Ember is shot down before the bomb is set, if time runs out before the bomb is set, or if the bomb is stopped.

## 4. The bomb

- One Ember jet carries it. If that jet is shot down, the bomb falls, and a teammate picks it up by flying through it.
- There are two targets, **A** and **B**. Each one is a big ring of light in the air.
- **Set the bomb:** stay inside the ring for 4 seconds.
- It explodes **40 seconds** later. The round clock no longer counts.
- **Stop the bomb:** a Frost jet stays inside the ring for 7 seconds, or 4 seconds with the tool kit.
- If you leave the ring, you start again from zero.
- In the ring your jet flies slow circles by itself, but you can still aim and shoot. So it works with a thumb too.

## 5. Match length

Every match takes **10 minutes**: two halves of 5 minutes. A round that is running at the end of a half is played to its end, so a match takes 10 to 13 minutes.

- After the first half the teams change jobs.
- Whoever has won more rounds wins. With the same number, the team that has shot down more jets wins. With the same again, it is a draw.
- Bots are Easy, Normal or Hard. On Easy a new player wins more often than not.

## 6. Money

Everybody starts with 800. At the change of jobs, all money and equipment is set back.

| You get money for | Money |
| --- | --- |
| Winning a round | 3000 |
| Losing a round | 1800 |
| Shooting down an enemy | 300 |
| Setting or stopping the bomb | 300 |

The most you can have is 10,000.

## 7. Shop

Every jet has 100 health and the same speed and turning. The jet you choose changes only the look. The gun is free and never runs empty.

| Item | Price | What it does |
| --- | --- | --- |
| Hunter | 300 | One fast missile |
| Swarm | 700 | Eight small missiles |
| Cluster | 900 | Bursts into many blasts |
| Shock | 1200 | Lightning jumps to jets close by |
| Inferno | 2000 | Huge fireball, slow |
| Armour | 650 | 50 more health |
| Flares | 400 | Two times: missiles lose you |
| Strong gun | 1500 | Each hit does a third more damage |
| Tool kit | 400 | Frost only: stops the bomb faster |

You can carry up to three missiles. What you have not used stays with you if you live through the round.

## 8. Different from the missions

These things would be unfair between people, so they are off in Team Battle:

- homing missiles that start by themselves
- the camera that follows a missile, because your own jet can't be hurt during it
- auto pilot and auto shot
- M, N, B and V weapons, drones, power-ups and upgrades from the missions
- changing the weather: each match has one of four (gold sunset, red dusk, moonlight, blood sunset), the same for everybody
- pause: in a room the match goes on while your menu is open. Against bots it really stops

The power missile stays, but it takes half of a full jet's health and not all of it.

## 9. Phone and computer together

- Phones get big buttons for the shop, missiles, flares and nitro.
- Phones get light aim help: the gun pulls a little towards an enemy who is already close to the sight. A computer steered only with the keyboard gets the same help, one with a mouse doesn't.
- The player list shows who is on a phone.
- If this is still unfair in tests, we change the aim help.

## 10. When the internet is bad

- If a player drops out, a bot flies that jet. The game connects again by itself, and the player gets the jet back.
- The same happens while a player has the menu open or looks at another app.
- If the room owner is away, the next player can start the battles. The owner gets this back when they return.
- A room closes when everybody has left, after 10 minutes in which nobody does anything, or 45 seconds after the last player has dropped out of a match.

## 10a. How much the free plan allows

The free plan of Cloudflare counts messages and time each day, and starts again at midnight UTC (6 in the morning in Bangladesh). Measured in tests:

| People in the room | Matches a day |
| --- | --- |
| 2 | about 135 |
| 4 | about 90 |

All rooms together share this. Matches against bots cost nothing, because they run on the player's own device. To save, a game says only ten times a second where its jet is, and nothing in the shop or after being shot down. An empty room costs nothing. If a day is used up, nobody pays anything: rooms just open again the next morning.

## 11. How it is built

Three ways were possible:

1. **A small server for each room (chosen).** It keeps the clock, money, health, bomb, missiles, bots and result, so all players see the same. Each player flies their own jet on their own device, and the hits of their gun are counted there, so that nothing feels late. It runs on Cloudflare.
2. **Phones and computers talk to each other directly.** No server for the match, but it often fails on mobile data, and the match ends when the host leaves.
3. **A ready-made game service.** Quicker at the start, but it depends on another company's prices and rules.

Vercel keeps hosting the game. Your missions stay as they are, because Team Battle has its own rules file.

## 12. Order of work

1. Team Battle against bots, on desktop and phone. **Built and played.** After that the bots became easier and a match became 10 minutes.
2. The server, rooms and link. **Built**, and tested with 2, 3 and 4 players and with slow internet.
3. You put it online (README, "Team Battle") and play with friends. **Next.**

## 13. Not in the first version

- Playing against strangers, ranks and strong protection against cheating
- Voice and text chat
- Boats, jet skis and motorbikes. They follow if it goes well with jets
- Team Battle on the CrazyGames site
