# The World in One Day — Sunday, 6 December 2026

[![make.fun · news-image-20261206](https://make.fun/badge/news-image-20261206.svg)](https://make.fun/bounty/news-image-20261206?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)
[![rank](https://make.fun/badge/news-image-20261206/1WEIpeng1/makefun-news-image-20261206/rank.svg)](https://make.fun/bounty/news-image-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)
[![reward](https://make.fun/badge/news-image-20261206/1WEIpeng1/makefun-news-image-20261206/reward.svg)](https://make.fun/bounty/news-image-20261206?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)

One newspaper front page summing up Sunday 6 December 2026, built
for the [make.fun "Sum up 6 December's world news in one image"
bounty](https://make.fun/bounty/news-image-20261206). It carries six
stories, each as reported on the day:

1. **Middle East, war at sea** — The US is investigating whether
   friendly fire brought down the F-16 that crashed over the Strait
   of Hormuz on Friday. Iran says another American jet fired the
   missile, and its Revolutionary Guards say they have seized the
   Corsair drone boat sent to rescue the pilot.
2. **Middle East, shipping** — Iran said five oil tankers caught fire
   and exploded east of the Strait of Hormuz while transferring
   crude oil between vessels.
3. **China** — A truck caught fire in the Jikeng Tunnel in Fujian,
   trapping a bus behind it; 26 people died and 10 were hurt.
4. **Ukraine** — MI6 chief Blaise Metreweli said more than 600,000
   Russian troops have been killed in Ukraine, with 1.6 million
   casualties in all.
5. **Nuclear** — The IAEA said the Zaporizhzhia nuclear plant was
   reconnected to the grid after a damaged power line was repaired.
6. **Australia** — Australia faced a severe heatwave, with
   temperatures above 40C forecast inland and a serious bushfire
   warning in force.

## How to run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# writes out/entry.png — a single 1024x1024 PNG, under 1 MiB
```

`main.ts` needs Node 22 and nothing else — standard library only. It
paints the page procedurally and offline with a small rasteriser, one
flat illustration per story, and type set from `atlas.bin` (glyph
bitmaps rendered at build time from system DejaVu fonts). No network,
no secrets, no clock, no randomness, so two runs write byte-identical
output.

## This entry

- Owner: 1WEIpeng1
- Referral: e9tba3gz
- Competition: news-image-20261206
- License: MIT

## What is in the repository

- `main.ts` — paints `entry.png` (1024x1024) from code plus `atlas.bin`
- `atlas.bin` — the zlib-compressed font atlas (DejaVu Serif Bold,
  DejaVu Sans, DejaVu Sans Bold) that `main.ts` sets its type from
- `LICENSE` — MIT
- `.makefun/owner.json` — the payout wallet
