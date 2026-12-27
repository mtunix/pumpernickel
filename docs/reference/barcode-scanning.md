# Barcode scanning

- "Scan" next to the search in the add sheet opens a full-screen camera view (rear camera, `getUserMedia` with
  `facingMode: environment`; a torch button when the camera has one). EAN-13, EAN-8, UPC-A and UPC-E (expanded to its
  UPC-A). A code counts once it was read twice in a row (a blurry frame can be read wrong once).
- Reading: the browser's `BarcodeDetector` when it supports these formats (Chrome on Android); otherwise
  [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), loaded only then (a separate 36 kB chunk plus a 950 kB wasm
  file, 410 kB gzipped). The wasm is bundled into `dist/assets/` and served by the app (Express serves it as
  `application/wasm`), not from zxing-wasm's default CDN, so it works without the internet.
- Then the lookup (`GET /api/foods/barcode/:code`: your foods → `foods.db` → live OFF): found → the amount step (a
  product from live OFF is copied into your foods when logged, with its barcode, so the next scan finds the copy);
  found without its kcal (Open Food Facts has such products) → Create food with what is known filled in, and a note;
  not found → Create food with the barcode filled in; OFF not reachable → the message with Retry / Create food / Scan again.
- Camera denied, no camera, or no camera API (it needs HTTPS) → a message; the barcode can always be typed in below the
  camera. Closing the scanner stops the camera and drops a lookup on its way.
- The own-food form has a Scan button next to "Add barcode" that only fills in the code.
