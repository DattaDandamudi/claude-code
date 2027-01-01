# Sky, clouds and stars

Built by `src/render/sky/build_assets.py` from the files below into `assets/env/`. The NASA imagery is in the public domain; the star catalogue is factual data that its distributors give away without a licence text.

| File | Made from | Author | Source | Licence |
|---|---|---|---|---|
| `assets/env/stars.bin` | Bright Star Catalogue, 5th revised edition (9096 stars with position, V magnitude and B-V colour) | D. Hoffleit, W. H. Warren Jr., 1991; distributed by NASA's Astronomical Data Center | http://tdc-www.harvard.edu/catalogs/bsc5.html | No licence text accompanies it; treated as public domain (facts of measurement, freely distributed by NASA's Astronomical Data Center since 1991) |
| `assets/env/moon.jpg` (left half) | CGI Moon Kit, `lroc_color_poles_2k.tif` | NASA's Scientific Visualization Studio, Ernie Wright; data NASA/GSFC/Arizona State University, Lunar Reconnaissance Orbiter Camera | https://svs.gsfc.nasa.gov/4720 | Public domain (NASA) |
| `assets/env/moon.jpg` (right half) | CGI Moon Kit, `ldem_16_uint.tif` | NASA's Scientific Visualization Studio, Ernie Wright; data NASA/GSFC/MIT, Lunar Orbiter Laser Altimeter | https://svs.gsfc.nasa.gov/4720 | Public domain (NASA) |
| `assets/env/milkyway.jpg` | Deep Star Maps, `starmap_8k.jpg`, stars removed and reduced to 1024 x 512 | NASA's Scientific Visualization Studio, Ernie Wright; from the Tycho-2, UCAC3 and Bright Star catalogues | https://svs.gsfc.nasa.gov/3895 | Public domain (NASA) |

Cloud noise, ice cloud and the rainbow are computed at load. Nothing is downloaded for them.

Methods written from scratch after published descriptions, no code copied:

- S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique", EGSR 2020. Tables for transmittance, multiple scattering and sky view; atmosphere coefficients.
- A. Schneider, "The Real-time Volumetric Cloudscapes of Horizon: Zero Dawn", SIGGRAPH 2015 course, and "Nubis", 2017. Perlin-Worley base and detail noise, Beer-powder.
- M. Wrenninge, C. Kulla, V. Lundqvist, "Oz: The Great and Volumetric", SIGGRAPH 2013 talk. Octaves of scattering.
- F. J. Ballesteros, "New insights into black bodies", 2012. Star temperature from B-V.
