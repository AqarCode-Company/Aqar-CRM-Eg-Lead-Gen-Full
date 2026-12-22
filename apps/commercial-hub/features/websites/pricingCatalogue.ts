/**
 * Where the published catalogue is read from.
 *
 * The API is not always this app's origin: providers.tsx points the api client at
 * NEXT_PUBLIC_API_BASE_URL when it is set, and the public pricing read has to go to the same host.
 * Reading a relative path instead would leave the quote builder with no catalogue on a split
 * deployment, while the editor that published it worked fine.
 */
export function pricingCatalogueUrl(base: string | undefined = process.env.NEXT_PUBLIC_API_BASE_URL): string {
  return `${base || '/api/db'}/website-pricing-public`;
}
