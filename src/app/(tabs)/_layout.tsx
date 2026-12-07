import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useAuth } from '../../lib/auth';
import { tr } from '../../lib/i18n';
import { useJobs } from '../../lib/jobsStore';

export default function TabsLayout() {
  const { prefs } = useAuth();
  const { pendingJobs } = useJobs();
  const L = tr(prefs.uiLang);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#0284C7',
        tabBarInactiveTintColor: '#64748B',
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E2E8F0',
          height: 62,
          paddingBottom: 6,
          paddingTop: 4,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: L.tabCamera,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="camera" size={size} color={typeof color === 'string' ? color : '#0284C7'} />
          ),
        }}
      />
      <Tabs.Screen
        name="jobs"
        options={{
          title: L.tabPending,
          tabBarBadge: pendingJobs.length > 0 ? pendingJobs.length : undefined,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="time" size={size} color={typeof color === 'string' ? color : '#0284C7'} />
          ),
        }}
      />
      <Tabs.Screen
        name="missing"
        options={{
          title: L.tabMissing,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="warning" size={size} color={typeof color === 'string' ? color : '#0284C7'} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: L.tabSettings,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="settings" size={size} color={typeof color === 'string' ? color : '#0284C7'} />
          ),
        }}
      />
    </Tabs>
  );
}
