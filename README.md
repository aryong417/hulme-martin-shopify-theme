# Hulme Martin — Shopify Theme Showcase

Frontend and Shopify theme development work by Ariel P. Bayson, created in the Stuart client-project workflow.

[Open the public project](https://aryong417.github.io/hulme-martin-shopify-theme/) · [Studio v2 static preview](https://aryong417.github.io/hulme-martin-shopify-theme/preview/)

## Included versions

- `theme/studio-v2/`: Shopify Liquid source matching the 17-page static design preview. Includes native sections, nested theme blocks, templates, font settings and colour schemes.
- `theme/meridian/`: later Meridian development snapshot recovered from the section-rendering-fix archive. This version is supplied as source; the Studio v2 preview does not represent Meridian exactly.
- `preview/`: static Studio v2 HTML/CSS/JavaScript rendering. Catalogue entries are local fixtures. No Shopify backend, real checkout or contact delivery is connected.

## Use locally

Serve the repository with `python -m http.server 8000`, then open `/preview/`. To evaluate a theme in Shopify, ZIP the **contents** of the relevant theme version directory, then upload to an unpublished development theme. Store configuration, products, collections and navigation must be supplied separately.

## Development status

These are portfolio/development snapshots. Official Shopify Theme Check, live editor behaviour, checkout, contact delivery and client approval have not been verified in this publishing task. Meridian retains the development limitations listed in its `THEME-STORE-NOTES.md`. Neither version is advertised as a Theme Store-approved release.

Client identity, text, product names and supplied imagery remain owned by their respective owners. Public visibility does not grant a commercial reuse licence. Private briefs, admin-page exports, conversations, installers and video instructions are excluded.
