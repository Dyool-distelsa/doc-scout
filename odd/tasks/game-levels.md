# Scout Attack: 100 levels

## Objective
Replace the endless waves of Scout Attack with 100 levels (0 to 99) in which
enemies and weapons evolve, driven by `src/game/assets/game_config.json`.
The levels, enemies and weapons are never coded by hand.

## Decisions (user, 2026-12-30)
- After game over, play resumes at the first level of the reached ten (0, 10,
  20...) with the weapon of that level.
- Behaviors the art guide leaves open follow the proposal below.
- `null` stays worth 0 points.
- One pull request at the end, from the fork.

## Proposal for what the guide does not define
| Enemy | Movement |
| --- | --- |
| `object`, `true`, `null` | Falls, swaying a little |
| `comma` | Falls towards the column of the ship |
| `string` | Wide, slow zigzag |
| `number`, `array` | Falls straight |
| `colon` | Fast, short wobble |
| `escape` | Diagonal, bounces off the sides |
| `trailing_comma` | Falls, then charges at the ship |
| `syntax_error` | Stops near the top and patrols |
| `boss_root` | Patrols; faster at each phase |

- Every `fireIntervalSeconds`, one enemy on screen fires at the ship, picked at
  random. The miniboss fires 3 shots, the boss 3, 5 and 7 by phase.
- A wave appears at once, in its formation (`line`, `v`, `zigzag`, `columns`,
  `circle`, `center`). An enemy that gets past comes back from the top.

## Phases
- [x] 1. Levels and sprites: configuration, waves, formations, evolutions, HUD
      from level 0, victory, restart at the ten.
- [x] 2. Weapons (`src/game/weapons.js`): Regex goes through every enemy; Arrow
      steers to the closest; Stream is a ray that stops at the first enemy;
      Catch erases enemy shots and goes through one enemy; Fork jumps to three
      more; Minify bursts; GC drags enemies in (not bosses) and hurts each once.
- [x] 3. Enemies and bosses: a wave comes in together and fast, explosions, less
      flashing under constant fire.
- [x] 4. Power-ups and lives (`src/game/items.js`). What a level guarantees flies
      to the ship, so it is never lost. A game that starts at a later level keeps
      the life slots of the levels before.
- [x] 5. Saved progress (the ten reached), names of what is picked up, texts in
      both languages. The values of the configuration were not changed: the
      difficulty still has to be judged by playing.

## Art
Only the atlases the game uses are in `src/game/assets/`; the source pack is
not in the repository.
