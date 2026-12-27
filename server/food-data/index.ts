// What other features use of the food data: the barcode key both foods.db and your foods index barcodes by, the
// hook your foods give the food search, the look-up of a reference food they are copied from, and the zip reader the ONT import reads its export with.
export { barcodeKey } from './database.ts'
export type { RefFood, YourFoods } from './foods.routes.ts'
export { readZipEntries, readZipText } from './zip.ts'
