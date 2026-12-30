# What's in game.json

Everything here is read from the game's code by `how-the-numbers-are-made/`. Nothing is typed in by hand. Field names are short to keep the page small.

## Top level

| Field | What it is |
|---|---|
| `ver` | Darktide version |
| `weapons` | Every weapon mark, at 80% in all five stats |
| `fams` | Blessings, by weapon family |
| `perks` | Weapon and curio perks |
| `classes` | Talent tree, base stats and abilities for each class |
| `breeds` | Enemies |
| `threats` | Enemy attacks |
| `havoc` | Modifiers for each Havoc rank |
| `maelstrom` | What each Maelstrom modifier changes |
| `rotten`, `marks` | Rotten Armour, and the Blight Marks bosses can get |
| `event` | The live event, if there is one |
| `stagger` | Which staggers each kind of attack can cause (`kinds`), how strong they are (`impact`), and the thresholds of missions with tougher enemies |
| `ticks` | Bleed, burn and other damage over time |
| `grenades` | Grenades and other thrown blitzes |
| `bosses` | Ids of the enemies that count as bosses |
| `debuffs` | Debuffs that raise the whole team's damage |
| `timers`, `blitz`, `psyblitz` | Recharge timers, and handling while holding a blitz |

Armour lists always go: Unarmoured, Flak, Unyielding, Maniac, Carapace, Infested.

## Weapons

`fam` family id, `slot` melee or ranged, `cls` classes that can use it, `stats` its five stats, `card` the damage on the in-game card, `clip` and `res` ammo, `rl` reload time, `dodge` [good dodges, distance, limit], `stam` stamina, `sprint` sprint cost, `push` the stamina a push costs, `tr` and `td` toughness regen speed and delay, `bu` whether it can stop unblockable attacks, `inb` built-in debuffs, `oneSwing` whether its special only powers up one swing, `repower` whether you can power up again before every swing, `staysOn` whether its special stays on until you switch it back, `blessed` what blessing the weapon gives you, `poison` how many poison stacks each hit adds and the blast when a poisoned enemy dies, `charge` how the Sister's mace builds charge and burn, `specialCooldown` seconds before you can use the special again, `charges` how many special charges it holds, how many a special swing uses, the seconds before they start coming back after one is spent (`wait` plus `every`), one every `every` seconds after that, and the `gap` the game wants between two special swings, `vents` how a Plasma Gun cools off and how much that burns you, `dump` what changes when each stat drops to 60.

**Actions** (`acts`): `k` kind, `c` what it chains into and when, `on` what's different about that while the special is on, `turns` whether the attack switches the special on or off, `cost` the Faith it uses, `peril` the Peril a staff cast or full charge builds (0 to 1), `burnStacks` extra burn stacks, `stun` how long a powered hit stuns you, `stopsOn` which enemies always stop a powered swing (they take the `stopping hit` profile), `si` starting input, `ts` speed, `tt` total time, `ds` and `de` when its damage window starts and ends, `spends` whether it uses up a special charge as it starts, `mh` the least time a block lasts once started, `cc` extra crit chance, `ammo` ammo per shot, `fr` time between shots, `ms` shots per burst, `cd` charge time, `heat` heat it adds, `hold` heat per second while holding a full charge, `lightning` how long a lightning zap lasts, how often it sparks, how far it jumps and its average damage roll, `p` damage profiles.

**Damage profiles**: `l` which part of the attack it is, `st` light or heavy, `hm` cleave, `pel` pellets, `armours` the only armours that set off this blast, `arm` metres a bolt flies before it can explode, `cnt` ticks, `sg` its stagger rules, `t` one entry for each enemy hit in the same swing.

**Each enemy hit**: `d` damage up close, `f` damage far away, `a` and `c` armour multipliers (normal and crit), `af` and `cf` the same far away, `fb`, `fn`, `cb`, `cm`, `cv` weakspot and crit bonuses, `i` stagger strength, `ia` and `ic` stagger armour multipliers (normal and crit).

**Stagger rules** (`sg`): `kind` the kind of attack, `push`, `pierces` ignores what the enemy shrugs off, `carry` how much a hit that didn't stagger adds to the next one, `resist` and `resistHead` threshold multipliers, `always` the one stagger it causes, `never` enemies it can't stagger, `longer`, `extraTime` and `optIn` how long it lasts.

**Enemy balance** (`balance`): `at` strength needed for each stagger (below 0 means never), `lasts` and `immune` seconds staggered and immune, `resist` threshold multiplier, `melee`, `ranged`, `head` and `midAttack` what it shrugs off, `carry` and `carryHead` how earlier hits add up, `tougher` gets harder to stagger each time, `pushed` always staggered by pushes, `decay` and `delay` how earlier hits fade.

## Damage over time

**Ticks**: `every` seconds between ticks, `dur` duration, `m` max stacks, `even` whether every stack does the same damage, `burns` whether it counts as burning, `p` damage profile.

Their damage profiles can also have `sb` and `psb` (stats that raise them) and `pw` (power).

## Talents, blessings and perks

Each class also has `built`: what it gets for free. `until_you_take` is the kind of talent that replaces it.

`n` name, `ds` description, `b` effects, `h` hidden details. Talents also have `x` and `y`, `par` and `ch` (what they connect to), `ty` type, `cost`, `q` points needed first, and `ex` a group you can only pick one from.

**Effects**: `s` the stat, `v` its value, `m` max stacks, `d` duration, `ty` how it adds up with others, and `k` when it's active:

| `k` | Active |
|---|---|
| `on` | Always |
| `stack` | Builds up in stacks |
| `proc` | After something sets it off |
| `cond` | While a condition is met |
| `scale` | Grows with something, like peril |

**Hidden details**: `ev` what sets it off, `ck` and `cf` conditions, `dur` duration, `cd` cooldown, `ms` max stacks, `kw` special effects.

## Enemies

`hp` health on each difficulty, `a` armour, `oz` body parts with different armour, `hm` cleave used up, `hz` body part damage multipliers, `tg` tags.

**Attacks**: `b` enemy id, `l` attack, `ty` type, `d` base damage, `pl` power on each difficulty, `tm` and `mtm` toughness multipliers, `unb` can't be blocked normally, `ig` ignores toughness, `perm` share that becomes corruption, `dur` and `hits` attack timing, `tps`, `ns` and `cd` gun timing, `hz` damaging area, `iv` seconds between its ticks.
