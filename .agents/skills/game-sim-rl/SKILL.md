---
name: game-sim-rl
description: Train an AI agent or bot for a single-player game by porting the relevant game logic into a fast simulator, checking the simulator against real traces, training there (PPO, search or planning), and running the result back in the real game through a mod. Covers choosing between RL and plain search, reading the rules from the decompile, vectorized numpy/numba ports, trace replay, float and frame-timing traps, observation and action design, policy export to C#/C++/Lua, and sim-to-real checks. Use when the user wants a bot, an AI opponent, an auto-player, an optimizer for an idle or incremental game, or "an RL agent that beats X".
---

# Game → simulator → agent → back into the game

The real game is far too slow for learning: 60 frames a second with rendering. A faithful port of only the
part that matters runs thousands of times faster. The worked example is
`knowledge/games/terraria/eye-of-cthulhu-rl-agent.md`:
- Terraria's Eye of Cthulhu fight was ported from the decompile into a vectorized simulator (~170k steps/s).
- PPO trained in the sim to a 99.7% win rate.
- The policy was exported to C# and plays inside the real game through a tModLoader mod.

Read that note first. Its gotchas (off-by-one frame actions, float32 vs float64, a hidden buff) are what
this method exists to catch.

Run the **mod-any-game** loop around this skill. The in-game half (observe, act, log) is a normal mod, built
with the **game-automation** bridge pattern.

## Rules
- **Single-player, offline, or a server the user controls.** Never build bots for online games with other
  players, ranked modes or economies, and never for games whose terms forbid automation. That is cheating
  under the hard rules, whatever the genre. If the user's game is online, offer a private or offline mode,
  or stop.
- The decompile stays private (outside the repo), as always. The simulator is your own code written from your
  understanding. Port the rules, don't paste the source.

## 0. Is RL the right tool?
Answer this first and write it in MODLOG.md:
- **Idle, incremental and economy games:** usually deterministic and fully observable. A simulator plus
  **search** (greedy best-return-on-cost, beam search, dynamic programming over upgrade orders, or MCTS) is
  often optimal, much cheaper and easier to explain than RL. Try it first. RL earns its place when there is
  hidden information, randomness that matters, or real-time control.
- **Real-time combat, platforming, dodging:** RL (PPO) in a simulator is the proven route.
- **Too big to port** (an open world, a full RTS): narrow the task to one fight, one level or one build
  order, or use imitation learning from recorded play instead.

## 1. Extract the rules
- Decompile with the **reverse-engineering** tools. Find the update functions for the entities in scope:
  AI state machines, movement and physics constants, damage formulas, timers, RNG calls, the economy tick.
- Write a **rules spec** in plain words in `SIM_SPEC.md`. For each mechanic: the variables, the per-tick
  update, constants with units, the source function name, and edge cases (caps, rounding, integer vs float).
- **Check versions.** Pin the game build. If a loader ships a different base version, diff the two
  decompiles for the functions you port (the Terraria note found them identical apart from refactors).
- **Hidden modifiers:** buffs, difficulty multipliers, world flags, frame-rate-dependent code. List
  everything that touches the variables you port.

## 2. Build the simulator
- Start with a plain, readable Python/numpy version that steps **N environments at once** (arrays of shape
  `[N, ...]`). Speed it up later (numba, JAX, C) only once it is proven, and test the fast one against the
  readable one.
- **Match the game's number types.** C# `float` is float32. Use float32 arrays *and* float32 constants
  (`np.float32(0.2)`), or your sim drifts.
- **Match the RNG where it matters.** Port the game's RNG if outcomes depend on exact rolls. Otherwise
  sample from the same distributions.
- **Frame order:** the order the game updates player, NPCs, projectiles and collisions is part of the rules.
  Copy it.

## 3. Prove the simulator (trace replay)
This is the oracle. Your reading of the code is not.
1. Add logging to the in-game mod: every frame (or tick), write the full state you simulate plus the action
   taken, as JSON lines.
2. Replay: set the sim to the real state at frame t, apply the real action, step once, and compare the sim's
   t+1 with the real t+1, **per variable**.
3. Report agreement per variable (e.g. "boss velocity 99.9% within 1e-3"). Fix the biggest disagreement
   first. Typical causes: action timing (the action at t takes effect at t+1), float types, a missed
   modifier, update order.
4. **Prove the bench can fail:** break the sim on purpose (change a constant) and check the replay catches
   it. See `knowledge/techniques/prove-your-replay-bench-can-fail-mutant-builds-exposed-four-.md`.

Don't start training until replay agreement is high on the variables the agent depends on.

## 4. Train
- **Observation:** the state a player could see (or the full state, if you accept a "perfect information"
  bot), normalized. Keep it small: the Terraria agent used 52 floats.
- **Action:** what the game's input allows, per decision tick. Discrete or MultiDiscrete is easiest
  (move × jump × fire × aim bucket). Decide every N frames, as a human would.
- **Reward:** the actual goal (win, survive, resources per hour) plus small shaping terms. Watch for reward
  hacking in the sim by looking at replays, not only at the curve.
- **Library:** PufferLib or Stable-Baselines3 for PPO; a plain Python search for economy games. Fix seeds,
  and log runs (TensorBoard or CSV).
- **Hardware:** a local GPU is enough for small MLP policies; most time goes to the sim. Ask before using
  paid cloud GPUs.

## 5. Back into the real game
- **Export the policy** as plain weights (JSON or binary) and write a tiny inference function in the
  game's language: matrix multiplies and activations, no ML runtime needed for an MLP. Check that it gives
  the same outputs as PyTorch on 100 saved observations.
- The mod reads the same observation the sim used, every N frames, and drives the player's controls (or the
  game's own input methods), never the OS mouse, if the loader allows it.
- **Sim-to-real check:** run many episodes in the real game (a scripted arena with automatic resets) and
  compare the win rate or score with the sim's. A big gap means the sim is still wrong: go back to trace
  replay with the failing episodes.

## Field note
Cover: what was ported (functions, by name), steps/s, the replay agreement table, training steps vs result,
sim vs real numbers, and every gotcha as symptom → cause → fix. Put the reward and obs design in "How the game
works".
