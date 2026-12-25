#!/bin/sh
# Makes src/math.woff2: the signs of STIX Two Math that formulas in answers use, so that brackets and roots grow on devices without a font for mathematics.
# Needs curl and Python with fonttools and brotli. Usage: sh font.sh
set -e; d=$(mktemp -d); from=https://raw.githubusercontent.com/stipub/stixfonts/v2.13b171
curl -fsSL "$from/fonts/static_otf/STIXTwoMath-Regular.otf" -o "$d/math.otf"; curl -fsSL "$from/OFL.txt" -o src/math-font-licence.txt
python3 -m fontTools.subset "$d/math.otf" --output-file=src/math.woff2 --flavor=woff2 --layout-features=ssty,dtls,flac --no-hinting --desubroutinize \
  --unicodes=20-7E,A0,A7,AC,B0,B1,B4,B7,D7,F7,131,237,2C6,2C7,2D8-2DD,300-304,306-308,30A,30C,338,391-3A9,3B1-3C9,3D1,3D5,3D6,3F0,3F1,3F5,2013,2014,2016,2020-2022,2026,2032-2037,2057,2061-2064,20D7,210E,210F,2111,2113,2115,2118,211A,211C,211D,2124,2102,2119,210D,2130,2131,210B,2110,2112,211B,212C,2133,2135,2190-2199,21A6,21D0-21D5,21C0,21C1,21CC,2200-2209,220B,220F-2213,2216-221A,221D-221E,2220,2223-222E,2234,2235,223C,2243,2245,2248,2254,2260-2265,226A,226B,227A,227B,2282-2287,2295-2299,22A2-22A5,22A8,22C0-22C6,22EE-22F1,2308-230B,23DE,23DF,25A1,25B3,25CA,27E8-27E9,27F5-27FA,2A00-2A02,2A7D,2A7E,2AAF,2AB0,1D400-1D433,1D434-1D467,1D49C-1D4B5,1D538-1D56B,1D6A8-1D6E1,1D6FC-1D71B,1D7CE-1D7E1
ls -l src/math.woff2; rm -r "$d"
