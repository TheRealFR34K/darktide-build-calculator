# FR34K's Darktide Build Calculator

**[Open the calculator](https://therealfr34k.github.io/darktide-build-calculator/)** (runs in your browser, nothing to download)

Build planner and damage calculator for Warhammer 40,000: Darktide, for every class, from Uprising to Havoc 40.

![The Build tab](screenshot.png)

## What it does

- Full talent trees, weapons, marks, blessings, perks and curios for each class
- Your damage against any enemy, including brittle, marked, staggered or burning ones
- What staggers any enemy, for how long, and a combo builder for your melee weapon
- Melee scores try every combo of up to five steps: lights, heavies, specials, block cancels, and pushes as long as stamina keeps up. Sprint attacks (Relic Blade, Blaze Force Greatsword) count as an opener. The Mechanicus Power Sword's charges are counted at every hit
- A cheat sheet that scores every weapon 1 to 10 on Havoc 40, on fixed cut-offs, so a meta weapon can't drag other scores down. U, I and F are Unarmoured, Infested and Flak hordes (enemies killed a second, from the real Havoc 40 mix); the other six are seconds to kill the toughest every-mission enemy with that head armour, named above each column. A "Body shots" switch scores everything with body hits instead. The real kill speed shows under each score
- The same scores for your own build, with your perks, blessings, curios and talents, plus each melee weapon's best horde and single-target combos
- What your combat ability does: damage, reach, stagger, buffs, golden toughness, cooldowns, with every modifier talent you took
- Bleed, burn, grenades, full Meltagun beams, Plasma Gun heat, and damage per second with reloads, venting and quelling counted
- Maelstrom, Havoc, Mortis Trials and Expedition tabs: tick the modifiers your mission has and every number follows, known bugs included
- Blight Marks and the live event
- What enemies do to you, on any difficulty or Havoc rank
- What each class gets for free, before any talents
- Toughness, stamina, ability recharge, revive speed and more
- The hidden details behind talents and blessings: triggers, timers, stack limits

Want your own copy? Get it from the [latest release](https://github.com/TheRealFR34K/darktide-build-calculator/releases/latest) and double-click it. It works offline.

## Is it safe?

You don't have to take anyone's word for it:

- **Nothing to install.** The calculator is one web page.
- **It can't send anything anywhere.** A rule near the top of the file (`Content-Security-Policy: default-src 'none'`) makes your browser block the page from using the internet. It works with your internet turned off, too.
- **No accounts, tracking or ads.** Builds you save stay in your own browser.
- **You can read all of it.** The code is in `src/` and the numbers are in `data/game.json`. `data/ratings.json` holds the cheat sheet scores, worked out ahead of time so they show at once. `index.html` is just those files put together.
- **You can prove that.** `python make.py --check` compares them. GitHub does the same on every change, under Actions.

## Finding your way around

| Folder | What's in it |
|---|---|
| `src/logic` | The math: damage, stagger, toughness, talents, recharge |
| `src/pages` | What each tab shows |
| `data` | Every number from the game ([what the fields mean](docs/data-format.md)) |
| `tests` | Checks against the game's own damage code |
| `how-the-numbers-are-made` | How the numbers are read from the game |
| `mod` | The optional in-game mod |

After changing something, run `python make.py`, then `node tests/run.js`. If the change could move a cheat sheet score (game data, damage math, the scoring), also run `node tests/make-ratings.js` and `python make.py` again; `node tests/make-ratings.js --check` tells you if you forgot. There's nothing to install for either besides Python and Node.

## Where the numbers come from

They're read from the [public Darktide source code dump](https://github.com/Aussiemon/Darktide-Source-Code), version 1.14.3. The tests compare the calculator with the game's own damage and stagger code on 5,000 random hits, ticks and blasts, and it matches on all of them.

The Meltagun, Plasma Guns, bolt weapons and Electrokinetic staff were also measured in the Psykhanium, and the tests include those shots. The blessing lists are the ones Hadron shows. Damage you take uses the game's formulas, but hasn't been measured in game. Neither have combo times or stagger.

The scripts that read the numbers also need files from an installed copy of the game, which aren't included.

Only enemies and events you can run into right now are listed. `how-the-numbers-are-made/in-play.json` controls that.

## Other resources

- [Cogmaxxing](https://cogmaxxing.github.io/) by Keet: Darktide bugs, weapon comparisons, melee combos and patch notes, checked against the game's code. Work in progress.

## License

The code is free to use, change and share under the [MIT license](LICENSE). Keep the license notice with any copy.

That only covers our own work. Darktide's names, text and numbers belong to Fatshark and Games Workshop.

## The optional mod

`mod/slash_build` is separate, and the calculator doesn't need it. It sets up a build in game from a code. It needs the Darktide Mod Loader and Darktide Mod Framework.

Read this first, because it acts on your account through the game's own menus:

- `/build <code>` makes a new loadout, then lists what's missing and the most it could cost. It spends nothing.
- `/build here <code>` replaces your selected loadout, after you confirm.
- `/build export` goes the other way: it copies the build you have equipped (talents, weapons with perks, blessings and dump stat, curios) as a code. Click Paste code in the calculator and paste it. It only reads, changes nothing and works anywhere, even in a mission.
- `/build yes` is the only thing that spends dockets and materials. It can buy weapons from Brunt's, upgrade them at Hadron's, and sacrifice or discard the spare weapons it just bought.
- This is early in development, so it might have some bugs. The buying part is the newest. It worked in the real shop in one test, which turned up a bug that's since been fixed. Read the quote first: maxing one weapon's mastery and building two weapons was quoted at over 1 million dockets.

---

Made by FR34K, with help from Gus, his clanka.

Thanks to Keet, who makes [Cogmaxxing](https://cogmaxxing.github.io/). Keet and his AI assistant Corwin checked this calculator against the game's code and found the 16 mistakes fixed in 1.9.2. Keet also found the bugged talents and blessings marked with a **!**. The details are on [Keet's bug page](https://cogmaxxing.github.io/bugs.html). The longer combo search in 3.0 (block cancels, pushes in a loop, special charges) follows Keet's combo pages on Cogmaxxing.

Fan-made and unofficial. Not affiliated with Fatshark or Games Workshop.
