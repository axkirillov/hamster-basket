# Icon sources

- **Hamster:** original app artwork in `public/hamster.svg`.
- **Basket:** pure-SVG replica of the original app artwork in `public/basket.png`,
  kept in `basket.svg`.
- **Combined icon:** `icon.svg` (legacy rounded icon), `icon-round.svg` (round icon),
  `icon-foreground.svg` (transparent adaptive foreground layer). The basket handle sits
  behind the original hamster SVG, the hamster sits in the basket, and the rim/body sit in
  front so the lower body is hidden. All are SVG sources and were rasterised to the
  Android mipmaps, splash screens and favicon from these files. The in-app header logo is
  `public/logo.svg`, using the same composition without the rounded badge background.
