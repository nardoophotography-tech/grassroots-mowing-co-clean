import { PackagesOverview } from '@/components/PackagesOverview';
import { Link } from 'react-router-dom';

export const Packages = () => (
  <main>
    <div className="max-w-7xl mx-auto px-6 pt-6 text-sm">
      <Link to="/" className="text-primary underline">Back to GrassRoots</Link>
    </div>
    <PackagesOverview />
  </main>
);
