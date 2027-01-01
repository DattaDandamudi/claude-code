# Weather: sources

No third-party images, footage, sound, models or code. Everything in `src/fx/wind.js`, `rain.js` and `weather.js` was made for this project. The streak texture, splashes, drips, rivulets and gusts are computed at run time; dust, leaves, ash and bolts use the sheets and particles of `src/fx/fx.js` (see `fx.md`).

Published ideas the code builds on: Henyey and Greenstein's phase function (1941); raindrops acting as lenses that show the sky behind them, and streaks as their motion-blurred image (Garg and Nayar 2007); scrolling streak layers for distant rain (Tatarchuk, "Artist-Directable Real-Time Rain Rendering in City Environments", 2006); two-phase flow mapping for running water (Vlachos 2010); wet surfaces that darken and smooth out (Lagarde's "Water drop" articles, 2012-2013).
