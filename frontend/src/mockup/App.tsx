import { useEffect, type ComponentType } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { MockupProvider, useMockup } from './store/MockupContext';
import { MockupLayout } from './components/MockupLayout';
import type { MockupRoute } from './routes';
import { useHashRoute } from './useHashRoute';
import LoginScreen from './screens/LoginScreen';
import SelectScreen from './screens/SelectScreen';
import ResultScreen from './screens/ResultScreen';
import CompareScreen from './screens/CompareScreen';
import CatalogScreen from './screens/CatalogScreen';
import TestsScreen from './screens/TestsScreen';
import OwnScreen from './screens/OwnScreen';
import StandsScreen from './screens/StandsScreen';
import SettingsScreen from './screens/SettingsScreen';
import UsersScreen from './screens/UsersScreen';

const screens: Record<MockupRoute, ComponentType<{ param?: string }>> = {
  select: SelectScreen,
  result: ResultScreen,
  compare: CompareScreen,
  catalog: CatalogScreen,
  tests: TestsScreen,
  own: OwnScreen,
  stands: StandsScreen,
  settings: SettingsScreen,
  users: UsersScreen,
};

function MockupRouter() {
  const { currentUser } = useMockup();
  const [name, param] = useHashRoute().split('/');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [name, param, currentUser]);

  if (!currentUser || name === 'login') {
    return <LoginScreen />;
  }

  const active = screens[name] ? name : 'select';
  const Screen = screens[active];

  return (
    <MockupLayout active={active}>
      <Screen param={param} />
    </MockupLayout>
  );
}

export default function App() {
  return (
    <TooltipProvider>
      <MockupProvider>
        <MockupRouter />
        <Toaster
          position="bottom-right"
          toastOptions={{
            className: 'mockup-toast',
          }}
        />
      </MockupProvider>
    </TooltipProvider>
  );
}
