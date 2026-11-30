import { useEffect, type ComponentType } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MockupLayout } from './components/MockupLayout';
import type { MockupRoute } from './routes';
import { useHashRoute } from './useHashRoute';
import SelectScreen from './screens/SelectScreen';
import ResultScreen from './screens/ResultScreen';
import CompareScreen from './screens/CompareScreen';
import CatalogScreen from './screens/CatalogScreen';
import TestsScreen from './screens/TestsScreen';
import OwnScreen from './screens/OwnScreen';
import SettingsScreen from './screens/SettingsScreen';

const screens: Record<MockupRoute, ComponentType<{ param?: string }>> = {
  select: SelectScreen,
  result: ResultScreen,
  compare: CompareScreen,
  catalog: CatalogScreen,
  tests: TestsScreen,
  own: OwnScreen,
  settings: SettingsScreen,
};

export default function App() {
  const [name, param] = useHashRoute().split('/');
  const active: MockupRoute = Object.hasOwn(screens, name) ? (name as MockupRoute) : 'select';
  const Screen = screens[active];

  // Новый экран открывается сверху, а не с прокруткой предыдущего
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [name, param]);

  return (
    <TooltipProvider>
      <MockupLayout active={active}>
        <Screen param={param} />
      </MockupLayout>
    </TooltipProvider>
  );
}
