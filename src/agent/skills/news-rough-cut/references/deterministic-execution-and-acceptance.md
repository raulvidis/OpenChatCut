# News Rough Cut - Deterministic Execution Template and Acceptance Checklist

> OpenChatCut-native reference. Borrows the common practice of deterministic editing workflows in the industry (environment check -> footage analysis -> generate a single deterministic edit plan -> execute in one pass -> mandatory acceptance).
> Conforms to this skill's SKILL.md rules: faithful to the original footage, no external sound added, speech cut at semantically complete points, objective and restrained news style.

## 1. Execution Order (fixed sequence, do not skip steps)

1. **Environment and footage check (prerequisite, mandatory)**
   - Use `read_project` / `read_timeline` to confirm the current project and timeline exist and contain the target footage clips.
   - Build the allowed-source list: record only the `sourceAssetId` and `src` of news footage the user explicitly specified/selected, plus its original ambient sound. If nothing was explicitly specified, include only the news visuals and ambient sound already on the active timeline. BGM, SFX, dubbing, narration, and other unselected assets in the media pool are never included.
   - Use `transcribe_track` to get a word-level transcript; if a track cannot be transcribed, resolve footage accessibility first, then continue.
   - Use `view_timeline_frames` to verify key shots and footage content.
   - Prerequisites fail -> stop and report what is missing; do not pretend to be done.

2. **Footage analysis and topic decision**
   - Identify: news event / core topic / key people / important conclusions / usable shots.
   - Decide the number of topics: one finished video follows one core news storyline; with multiple topics, pick the one with the highest news value, most complete information, and best visual coverage.
   - Set the upper bound for final duration (driven by information volume and usable speech length, not a rigid fixed value).

3. **Generate the edit plan (plan first, then act)**
   - Following the keep/delete rules, produce **one explicit edit plan**: segments to keep (with sentence boundaries), filler/repetition/ads to delete, cut points to fine-tune.
   - Principles: open directly with the conclusion / latest development / key shot; cut speech only at the end of complete sentences, natural pauses, clear turns, or shot transitions.
   - This step produces a "deterministic plan"; do not ask the user to sign off on every step - the plan is formed in one go.

4. **Execute in one pass**
   - Use batch updates/deletes in `edit_item` to apply trims, ripple deletes, and fades; call `split_item` when a clip needs to be split.
   - Speech cuts must land on complete sentence boundaries (ensured by the word-level transcript).
   - **Do not add** any BGM / narration / sound effects / transition sounds; do not add any `video` / `audio` from the media pool outside the allowed-source list, even if that asset existed before editing.

5. **Final acceptance (mandatory, see below)**
   - Run `read_project` again and compare the `sourceAssetId` / `src` of every final `video` / `audio` item against the allowed-source list; trims, splits, and moves of the same allowed source are valid, while any unselected source (including audio carried by newly added video) is invalid.
   - Play back segment by segment to verify: factual fidelity, complete speech semantics, natural cut transitions, no pops/abrupt cutoffs.

## 2. Mandatory Acceptance Checklist (every final cut must pass each item)

| Check | Pass criterion | On failure |
|---|---|---|
| Project exists and is readable | `read_project` successfully returns the current active project | Stop and report why the project could not be read |
| At least 1 video track clip | The timeline has kept visual clips | State there are no usable visuals; no final cut |
| Duration matches information | No unrelated content padded in for length; no speech/key facts cut to shorten | Rebalance duration and content |
| Opens with the core | First segment is the conclusion / latest development / key shot, no lengthy build-up | Adjust the opening |
| Speech semantically complete | Every kept speech segment expresses a complete thought on its own; no "cut mid-sentence" | Fix the cut points |
| No external sound | Every final `video` / `audio` belongs to the allowed sources (user-selected news footage / original ambient sound); pre-existing but unselected BGM, SFX, dubbing, or narration in the media pool must not be used either | Remove clips from unselected sources and re-run acceptance |
| Cut transitions | No abrupt cutoffs, overlaps, or obvious volume jumps; fine-tune with fadeInSeconds/fadeOutSeconds | Add 1-2 frame fade in/out |
| Facts and logic | Meaning unchanged, not exaggerated or downplayed, no false links, no speculation as fact, no mismatched shots | Go back to the original footage and recut |

## 3. Tool Mapping to SKILL.md

- `read_project` / `read_timeline`, `transcribe_track`, `view_timeline_frames`, `edit_item` (trim / ripple delete / fade), `split_item`, `edit_track`.
- The "no added audio" check must compare the allowed-source list of selected footage built at the start against the final `read_project`; do not use the whole media pool as the baseline, and do not judge by the number of audio track clips.

## 4. Failure Recovery

- Any acceptance item fails -> go back to the "Generate the edit plan" step and replan (not from scratch; locate the step that violated the rules).
- If the timeline gets broken, you may use the project's undo/history to return to the pre-execution state and rerun.
- Only after all acceptance items pass, report "final cut complete" with verifiable results such as final duration, number of kept segments, and number of cut points.
