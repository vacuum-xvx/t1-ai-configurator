import { useEffect } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MockupLayout } from './components/MockupLayout';
import { useHashRoute } from './useHashRoute';
import SelectScreen from './screens/SelectScreen';
import ResultScreen from './screens/ResultScreen';
import CompareScreen from './screens/CompareScreen';
import CatalogScreen from './screens/CatalogScreen';
import TestsScreen from './screens/TestsScreen';
import OwnScreen from './screens/OwnScreen';
import SettingsScreen from './screens/SettingsScreen';
import StandScreen from './screens/StandScreen';

const screens = {
  select: SelectScreen,
  result: ResultScreen,
  compare: CompareScreen,
  catalog: CatalogScreen,
  tests: TestsScreen,
  own: OwnScreen,
  settings: SettingsScreen,
  stand: StandScreen,
};

export default function App() {
  const [name, param] = useHashRoute().split('/');
  const active = screens[name] ? name : 'select';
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
