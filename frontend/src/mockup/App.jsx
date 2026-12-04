import { useEffect } from 'react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/sonner';
import { MockupProvider, useMockup } from './store/MockupContext';
import { MockupLayout } from './components/MockupLayout';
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
import ProfileScreen from './screens/ProfileScreen';
import ServiceScreen from './screens/ServiceScreen';
import SharedCalcScreen from './screens/SharedCalcScreen';

const screens = {
  select: SelectScreen,
  result: ResultScreen,
  compare: CompareScreen,
  catalog: CatalogScreen,
  tests: TestsScreen,
  own: OwnScreen,
  stands: StandsScreen,
  settings: SettingsScreen,
  users: UsersScreen,
  profile: ProfileScreen,
  service: ServiceScreen,
};

function MockupRouter() {
  const { currentUser } = useMockup();
  const [name, param] = useHashRoute().split('/');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [name, param, currentUser]);

  // Публичная ссылка на расчёт открывается без входа (только просмотр)
  if (name === 'shared') {
    return <SharedCalcScreen param={param} />;
  }

  if (!currentUser || name === 'login') {
    return <LoginScreen />;
  }

  const active = screens[name] ? name : 'select';
  const Screen = screens[active];

  return (
    <MockupLayout active={active}>
      {/* key: новая ссылка с параметром (#/service/imports) открывает нужную вкладку, даже если экран уже открыт */}
      <Screen key={`${active}/${param ?? ''}`} param={param} />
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
