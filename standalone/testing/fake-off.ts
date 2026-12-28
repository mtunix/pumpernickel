// Open Food Facts as same.test.ts asks it, on both sides alike: one product by its barcode, one of another country in
// the search, nothing else.
const nutriments = { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: 4, fat_100g: 0.2 }
const products = {
  '4000000000010': { code: '4000000000010', product_name: 'Skyr Natur', brands: 'Molkerei', countries_tags: ['en:germany'], nutriments },
  '5000000000019': { code: '5000000000019', product_name: 'Plain skyr', brands: 'Dairy', countries_tags: ['en:united-kingdom'], nutriments },
}

export const fakeOff = (async (url: string | URL | Request) => {
  const { hostname, pathname } = new URL(String(url))
  if (hostname.startsWith('search.')) return Response.json({ hits: [products['5000000000019']] })
  const product = products[pathname.split('/').at(-1) as keyof typeof products]
  return product ? Response.json({ status: 1, product }) : Response.json({ status: 0 }, { status: 404 })
}) as typeof fetch
