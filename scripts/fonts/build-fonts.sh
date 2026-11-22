#!/bin/sh
# Lager fontfilene i src/assets/fonts/ fra de publiserte kildepakkene (design/SPEC.md del 2).
#
# Kjøres for hånd når et tegnutvalg skal endres; resultatet sjekkes inn, så verken bygging
# eller appen trenger nettet eller Python. Krever fontTools med brotli:
#   python3 -m venv .venv && .venv/bin/pip install fonttools brotli
#   PYFTSUBSET=.venv/bin/pyftsubset scripts/fonts/build-fonts.sh
#
# Kilder (alle SIL OFL 1.1; lisenstekstene ligger ved siden av filene):
#   source-sans@3.52.0                  Adobe, uendret (navnet «Source» er reservert)
#   @expo-google-fonts/stix-two-text@0.4.2  STIX Two Text SemiBold, original TTF -> delsett
#   @fontsource/stix-two-math@5.3.0     STIX Two Math, latin-filen -> delsett (fagtegn)
#   @fontsource-variable/noto-sans@5.3.0  Noto Sans, latin-ext -> delsett (bare ᵢ)
#
# Tegnutvalget må dekke alle ikke-ASCII-tegn i content/, layout/, structures/ og src/.
# tests/fonts.test.ts kontrollerer det mot filene som er sjekket inn.
set -eu

PYFTSUBSET=${PYFTSUBSET:-pyftsubset}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT="$ROOT/src/assets/fonts"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

cd "$WORK"
for pkg in source-sans@3.52.0 @expo-google-fonts/stix-two-text@0.4.2 \
  @fontsource/stix-two-math@5.3.0 @fontsource-variable/noto-sans@5.3.0; do
  dir=$(echo "$pkg" | tr '/@' '__')
  mkdir -p "$dir"
  # Med FONT_TARBALLS brukes pakker som allerede er lastet ned (samme navn som npm pack gir).
  if [ -n "${FONT_TARBALLS:-}" ]; then
    tgz="$FONT_TARBALLS/$(echo "$pkg" | sed -e 's/^@//' -e 's#/#-#' -e 's/@/-/').tgz"
  else
    tgz=$(npm pack --silent "$pkg")
  fi
  tar -xzf "$tgz" -C "$dir"
done

# Grensesnittet: Source Sans 3, variabel (200–900), opprett og kursiv. Brukes uendret.
cp source-sans_3.52.0/package/WOFF2/VF/SourceSans3VF-Upright.ttf.woff2 "$OUT/"
cp source-sans_3.52.0/package/WOFF2/VF/SourceSans3VF-Italic.ttf.woff2 "$OUT/"
cp source-sans_3.52.0/package/LICENSE.md "$OUT/LICENSE-source-sans.txt"

# Titler og nøkkeltall: STIX Two Text 600. Latin, latin-ext, gresk, hevet og senket skrift,
# typografiske tegn og minus. Ekte ₀–₉ ⁰–⁹ ⁺ ⁻ fra samme tegning (subs, sups).
"$PYFTSUBSET" _expo-google-fonts_stix-two-text_0.4.2/package/600SemiBold/STIXTwoText_600SemiBold.ttf \
  --unicodes='U+0020-007E,U+00A0-017F,U+0218-021B,U+037E,U+0384-03FF,U+2010-2052,U+2057,U+2070-208E,U+2122,U+2212' \
  --layout-features='kern,liga,subs,sups' \
  --flavor=woff2 --output-file="$OUT/mk-display-600.woff2"
cp _expo-google-fonts_stix-two-text_0.4.2/package/LICENSE_FONT "$OUT/LICENSE-stix-two.txt"

# Fagtegn Source Sans og STIX Two Text mangler, og piler og ≤ ≥ med serif til titlene.
# unicode-range i src/fonts.css må være det samme utvalget.
"$PYFTSUBSET" _fontsource_stix-two-math_5.3.0/package/files/stix-two-math-latin-400-normal.woff2 \
  --unicodes='U+2190-2194,U+21BA,U+21C4,U+21CC,U+2248,U+2264-2265,U+22A3,U+24C5,U+25CC,U+25F7,U+2605' \
  --flavor=woff2 --output-file="$OUT/mk-symbols.woff2"

# ᵢ (Pᵢ): verken Source Sans eller STIX har tegnet.
"$PYFTSUBSET" _fontsource-variable_noto-sans_5.3.0/package/files/noto-sans-latin-ext-wght-normal.woff2 \
  --unicodes='U+1D62' \
  --flavor=woff2 --output-file="$OUT/mk-sub.woff2"
cp _fontsource-variable_noto-sans_5.3.0/package/LICENSE "$OUT/LICENSE-noto-sans.txt"

ls -l "$OUT"
