# Notices

Pumpernickel, a training log and nutrition tracker.
Copyright © 2026 the Pumpernickel contributors.

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the
implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [LICENSE](LICENSE) for the full text.

SPDX identifier: `AGPL-3.0-or-later`.

## Running a changed version for others

The AGPL (section 13) asks that people who use a changed version over a network can get its source. The app links
"Source code" in More → About; the link is `repository.url` in `package.json`. If you run a fork for anyone but
yourself, point that field at your fork's public source before you build.

The energy and nutrient figures are estimates, not medical advice.

## Data sources

The AGPL covers the code. The data below keep their own licences.

### BLS 4.0 (generic foods)

Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank.
Karlsruhe. DOI: [10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0).
Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source: <https://blsdb.de>.

- Not shipped: the food import downloads it to each server and builds `foods.db` from it.
- The app without a server gets them as a food pack (see Food packs).
- Used only when the food country is Germany (`FOOD_COUNTRY=DE` or Germany picked in the app, the default); for other
  countries it is neither downloaded nor shown.
- Changes: only energy, seven nutrients per 100 g (protein, carbohydrate, sugar, fat, saturated fat, fibre, salt) and
  alcohol are kept; "<LOD", "<LOQ" and traces count as 0; missing salt is sodium × 2.5.
- `server/food-data/fixtures/bls-sample.zip` holds 11 rows of it as a test fixture, under the same licence.

### USDA FoodData Central (generic foods)

U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center. FoodData
Central. [Internet]. [cited 2026 Dec 16]. Available from <https://fdc.nal.usda.gov/>.
Datasets: SR Legacy (April 2018) and Foundation Foods (October 2026).
In the public domain, published under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); FDC asks to be
named as the source (the citation above, as suggested on its home page).

- Not shipped: the food import downloads it to each server and builds `foods.db` from it.
- The app without a server gets them as a food pack (see Food packs).
- Used only when the food country is the United States, the United Kingdom, Ireland, Canada, Australia or New Zealand;
  for other countries it is neither downloaded nor shown.
- Changes: only energy, seven nutrients per 100 g, alcohol and the household portions are kept; carbohydrate is by
  difference minus fibre; salt is sodium × 2.5; the note "(Includes foods for USDA's Food Distribution Program)" is
  taken off names; a food named alike in both datasets is kept once.
- `server/food-data/fixtures/usda-sample.zip` holds rows of 30 of its foods as a test fixture, also under CC0 1.0.

### Open Food Facts (products)

Contains information from [Open Food Facts](https://world.openfoodfacts.org), which is made available here under the
[Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Individual product entries are
under the [Database Contents License (DbCL) 1.0](https://opendatacommons.org/licenses/dbcl/1-0/). Product data
© the Open Food Facts contributors. The app uses no product images.

- Not shipped: the food import downloads the export to each server; barcodes and the "other countries" search are
  looked up live through the Open Food Facts API.
- `foods.db` built from the export is a derived database under the ODbL. Keeping it for your own use needs nothing
  more. If you make it public, offer it, or the means to rebuild it, under the ODbL: `server/food-data/import.ts` is
  that means.
- The food packs of the app without a server are such public databases (see Food packs).
- `server/food-data/fixtures/off-sample.csv.gz` holds 13 rows of the export as a test fixture, under the ODbL.

### Food packs

The app without a server has nothing to run the food import on, so the site it is on offers the foods as files made
from the sources above (`scripts/food-packs.ts`). Whoever publishes such a site shares these databases:

- `off-<country>-….jsonl.gz`: made from the Open Food Facts export, a derived database, made available under the
  [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/), its contents under the
  [Database Contents License (DbCL) 1.0](https://opendatacommons.org/licenses/dbcl/1-0/). Contains data from
  [Open Food Facts](https://openfoodfacts.org), available under the Open Database License. Anyone may download, use and
  share the files under the same terms; they are the whole derived database, in a machine-readable form.
- `bls-….jsonl.gz`: made from the BLS 4.0, under CC BY 4.0, with the citation and the changes above.
- `usda-….jsonl.gz`: made from USDA FoodData Central, under CC0 1.0.
- Each file starts with its source, licence and what was changed; `README.txt` next to them says the same, and More →
  About names the sources in the app.

### 2024 Adult Compendium of Physical Activities (activities and MET values)

Herrmann SD, Willis EA, Ainsworth BE, et al. (2024): 2024 Adult Compendium of Physical Activities: A third update of
the energy costs of human activities. Journal of Sport and Health Science 13(1):6–12.
DOI: [10.1016/j.jshs.2023.10.010](https://doi.org/10.1016/j.jshs.2023.10.010). Website: <https://pacompendium.com>.

- Shipped as `server/activities/compendium-2024.json`: all 1,111 activities, codes, MET values and descriptions
  copied unchanged from the official PDF (`server/activities/convert-compendium.ts`).
- The Compendium's terms: free to use, also commercially; don't change MET values or combine activities with
  different MET levels; cite the website or publication.

## Third-party software

- Browser app: the build writes `third-party-licenses.txt` (`licenses-plugin.ts`) beside it, in `dist/` and, for the app
  without a server, `dist-standalone/`, with the name, version and licence text of every npm package in the bundle. The
  app serves it at `/third-party-licenses.txt`, linked from More → About. All are permissive: MIT, ISC, 0BSD,
  Apache-2.0, and the Geist font under the SIL Open Font License 1.1.
- The barcode reader's WebAssembly is [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) (Apache-2.0), compiled by
  zxing-wasm (MIT). Its licence: [licenses/zxing-cpp.txt](licenses/zxing-cpp.txt).
- The app without a server has the parts of the server it runs in the browser (MikroORM and Kysely, both MIT) and
  [SQLite](https://www.sqlite.org) compiled to WebAssembly by the package `@sqlite.org/sqlite-wasm`: SQLite is in the
  [public domain](https://www.sqlite.org/copyright.html), the package's own code under Apache-2.0. All of them are in its
  `third-party-licenses.txt`.
- Server: the npm packages keep their own licence files in `node_modules`, in the Docker image too.
