import { useLocation } from 'react-router';
import { pages } from '@/pages';

export default function StubPage() {
  const page = pages[useLocation().pathname] ?? pages['/'];
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-foreground">{page.title}</h1>
      <p className="text-muted-foreground mt-2">{page.text}</p>
    </div>
  );
}
