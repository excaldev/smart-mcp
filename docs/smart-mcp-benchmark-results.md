# smart-mcp: benchmark results

**Too close to call.** Over the whole set smart-mcp cost 9.2% less than the original
robloxstudio-mcp, and the rule fixed beforehand needs 10%. Both passed all 18 of
their runs.

Run on 2026-12-31 with `claude-sonnet-5-6` at medium effort, 36 runs, $3.51 in
total. The method and rules are in the [plan](smart-mcp-benchmark-plan.md).

## By task

The middle cost of three runs, with the cheapest and dearest in brackets.

| Task | Original | smart-mcp | smart-mcp is |
|---|---|---|---|
| 1, double charge | $0.155 (0.148-0.173) | $0.135 (0.124-0.137) | 13% cheaper |
| 2, rename | $0.112 (0.112-0.112) | $0.094 (0.094-0.097) | 16% cheaper |
| 3, daily reward | $0.134 (0.133-0.141) | $0.134 (0.127-0.135) | about the same |
| 4, obby | $0.025 (0.023-0.027) | $0.029 (0.029-0.029) | 14% dearer |
| 5, settings menu | $0.039 (0.037-0.040) | $0.051 (0.045-0.053) | 31% dearer |
| 6, endless round | $0.148 (0.141-0.153) | $0.113 (0.110-0.117) | 24% cheaper |

On every task except the daily reward, the two servers' ranges do not overlap.

## Where smart-mcp did better

- **Endless round, rename and double charge.** Tool results were smaller, so
  less text was sent back and re-read. The endless round's were about half the
  size.
- **Failed calls.** It had none. The original had 2 or 3 in each rename run and
  1 in a double-charge run.

## Where smart-mcp did worse

- **Settings menu.** All three runs made an extra call to see what was already
  there, and two also took a screenshot. No original run did either. The two
  servers share those tools, so this may come from smart-mcp's guidance or from
  chance; these runs cannot tell which.
- **Obby.** Same number of calls, slightly more text written and loaded. The gap
  is under half a cent.
- **Daily reward.** No saving. Smaller tool results were cancelled out by more
  calls.

The settings menu guidance, the script list and the script hashes were changed after
this run because of it. These results do not include those changes.

## Limits

- Three repeats, one model, one client and one made-up place of 40 scripts. A
  larger game could move the result either way; that was not tested.
- Claude Code loads tools on demand, so smart-mcp's smaller startup size barely
  counts here. A client that loads every tool up front was not tested.
- smart-mcp needs the ROTEX app, and Connect pressed for each unpublished place.
  That effort is not in the cost.
- Over tasks 1, 2, 3 and 6, the ones that touch scripts, smart-mcp cost 13%
  less. That grouping was chosen after seeing the results, so treat it as a
  hint. The plan's own script group (tasks 1 to 3) is also too close to call.

## Middle run for each task

| Task | Server | Passed | Cost | Tokens | Tool calls | Failed calls | Seconds |
|---|---|---|---|---|---|---|---|
| daily-reward | original | 3/3 | $0.134 | 180,692 | 17 | 0 | 47 |
| daily-reward | smart | 3/3 | $0.134 | 196,695 | 21 | 0 | 50 |
| double-charge | original | 3/3 | $0.155 | 175,218 | 14 | 0 | 53 |
| double-charge | smart | 3/3 | $0.135 | 169,773 | 17 | 0 | 47 |
| endless-round | original | 3/3 | $0.148 | 259,745 | 22 | 0 | 91 |
| endless-round | smart | 3/3 | $0.113 | 175,876 | 19 | 0 | 81 |
| obby | original | 3/3 | $0.025 | 18,777 | 2 | 0 | 7 |
| obby | smart | 3/3 | $0.029 | 20,213 | 2 | 0 | 8 |
| rename | original | 3/3 | $0.112 | 95,838 | 20 | 2 | 26 |
| rename | smart | 3/3 | $0.094 | 70,640 | 17 | 0 | 22 |
| settings-menu | original | 3/3 | $0.039 | 21,429 | 2 | 0 | 13 |
| settings-menu | smart | 3/3 | $0.051 | 31,083 | 4 | 0 | 15 |

## Result

- **All:** original 18/18 at $0.614, smart-mcp 18/18 at $0.557. Too close to call: the cost difference is under 10%.
- **Script:** original 9/9 at $0.401, smart-mcp 9/9 at $0.364. Too close to call: the cost difference is under 10%.
- **Studio only:** original 6/6 at $0.065, smart-mcp 6/6 at $0.081. smart-mcp costs 24% more.

## Every run

| Run | Passed | Cost | New input | Cache write | Cache read | Output | Tool calls | Result size (chars) | Tools at start | Ended |
|---|---|---|---|---|---|---|---|---|---|---|
| daily-reward-original-1 | yes | $0.133 | 20 | 19828 | 157069 | 3775 | 17 | 24441 | 52 | success |
| daily-reward-original-2 | yes | $0.141 | 16 | 22105 | 123870 | 3969 | 16 | 29639 | 52 | success |
| daily-reward-original-3 | yes | $0.134 | 20 | 20406 | 162949 | 3626 | 19 | 24969 | 52 | success |
| daily-reward-smart-1 | yes | $0.134 | 22 | 18982 | 171835 | 4115 | 21 | 21869 | 52 | success |
| daily-reward-smart-2 | yes | $0.135 | 22 | 19710 | 176718 | 3889 | 20 | 22155 | 52 | success |
| daily-reward-smart-3 | yes | $0.127 | 24 | 17717 | 175136 | 3818 | 21 | 20044 | 52 | success |
| double-charge-original-1 | yes | $0.173 | 20 | 28366 | 191246 | 4079 | 13 | 40060 | 52 | success |
| double-charge-original-2 | yes | $0.148 | 20 | 22172 | 148574 | 4452 | 14 | 29110 | 52 | success |
| double-charge-original-3 | yes | $0.155 | 18 | 25971 | 141286 | 3700 | 17 | 42117 | 52 | success |
| double-charge-smart-1 | yes | $0.124 | 18 | 20191 | 142679 | 2857 | 15 | 28425 | 52 | success |
| double-charge-smart-2 | yes | $0.135 | 18 | 21885 | 144536 | 3334 | 18 | 30588 | 52 | success |
| double-charge-smart-3 | yes | $0.137 | 20 | 21777 | 165166 | 3318 | 17 | 30582 | 52 | success |
| endless-round-original-1 | yes | $0.153 | 28 | 22843 | 259679 | 3580 | 22 | 30790 | 52 | success |
| endless-round-original-2 | yes | $0.148 | 26 | 22777 | 233622 | 3320 | 22 | 31498 | 52 | success |
| endless-round-original-3 | yes | $0.141 | 20 | 22945 | 160340 | 3331 | 15 | 32797 | 52 | success |
| endless-round-smart-1 | yes | $0.113 | 24 | 15615 | 156790 | 3447 | 18 | 16057 | 52 | success |
| endless-round-smart-2 | yes | $0.117 | 26 | 16760 | 171453 | 3290 | 20 | 17505 | 52 | success |
| endless-round-smart-3 | yes | $0.110 | 22 | 16122 | 141235 | 3106 | 19 | 18224 | 52 | success |
| obby-original-1 | yes | $0.027 | 6 | 3969 | 13826 | 976 | 2 | 1049 | 52 | success |
| obby-original-2 | yes | $0.023 | 6 | 3406 | 14341 | 746 | 2 | 1067 | 52 | success |
| obby-original-3 | yes | $0.025 | 6 | 3442 | 14337 | 1021 | 2 | 1004 | 52 | success |
| obby-smart-1 | yes | $0.029 | 6 | 4123 | 15005 | 1079 | 2 | 1216 | 52 | success |
| obby-smart-2 | yes | $0.029 | 6 | 4329 | 14148 | 1066 | 2 | 1117 | 52 | success |
| obby-smart-3 | yes | $0.029 | 6 | 4164 | 15005 | 1092 | 2 | 1120 | 52 | success |
| rename-original-1 | yes | $0.112 | 14 | 16723 | 75327 | 3774 | 21 | 21245 | 52 | success |
| rename-original-2 | yes | $0.112 | 14 | 16545 | 75264 | 3829 | 20 | 20985 | 52 | success |
| rename-original-3 | yes | $0.112 | 18 | 15828 | 101072 | 3830 | 20 | 18121 | 52 | success |
| rename-smart-1 | yes | $0.094 | 12 | 14023 | 51852 | 3303 | 17 | 16357 | 52 | success |
| rename-smart-2 | yes | $0.097 | 12 | 14473 | 52946 | 3335 | 17 | 16015 | 52 | success |
| rename-smart-3 | yes | $0.094 | 12 | 14109 | 53249 | 3270 | 17 | 16015 | 52 | success |
| settings-menu-original-1 | yes | $0.037 | 6 | 4332 | 14659 | 1780 | 2 | 1402 | 52 | success |
| settings-menu-original-2 | yes | $0.039 | 6 | 4395 | 14996 | 2032 | 2 | 898 | 52 | success |
| settings-menu-original-3 | yes | $0.040 | 6 | 4674 | 14998 | 1946 | 2 | 1423 | 52 | success |
| settings-menu-smart-1 | yes | $0.045 | 8 | 5402 | 21357 | 2100 | 3 | 900 | 52 | success |
| settings-menu-smart-2 | yes | $0.051 | 8 | 7017 | 22403 | 2111 | 4 | 79235 | 52 | success |
| settings-menu-smart-3 | yes | $0.053 | 8 | 7076 | 21797 | 2202 | 4 | 78495 | 52 | success |
