import { redirect } from 'next/navigation';

/** `/` belongs to CRM & Sales on the product's address, so this application's home has a path of its own. */
export default function RootPage() {
  redirect('/growth-operations');
}
